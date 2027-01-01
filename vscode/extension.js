const vscode = require("vscode");
const fs = require("node:fs/promises");
const path = require("node:path");
const { randomBytes } = require("node:crypto");
const { exportCity } = require("./export-city.js");
const { attachCoverage } = require("./coverage.js");
const { attachProblems } = require("./problems.js");
const { scan, inside } = require("./scan.js");
const { importLine } = require("../imports.mjs");
const { MAX_SOURCE_BYTES } = require("../data.mjs");
const {
  refs,
  compareGit,
  readBlob,
  gitImpact,
  gitHistory,
} = require("./git.js");

// Read-only editors receive text from a blob already in the visible comparison.
// The webview never receives source code, absolute paths or arbitrary Git access.
function snapshotViewer(context) {
  const contents = new Map();
  const scheme = "codeworld-snapshot";
  context.subscriptions.push(
    vscode.workspace.registerTextDocumentContentProvider(scheme, {
      provideTextDocumentContent(uri) {
        return contents.get(uri.toString());
      },
    }),
    vscode.workspace.onDidCloseTextDocument((doc) => {
      if (doc.uri.scheme === scheme) contents.delete(doc.uri.toString());
    }),
  );
  return async (root, pair, signal) => {
    const entries =
      pair.base?.sha === pair.head?.sha && pair.base?.mode === pair.head?.mode
        ? [pair.head]
        : [pair.base, pair.head].filter(Boolean);
    const files = await Promise.all(
      entries.map((e) => readBlob(root, e, signal)),
    );
    signal.throwIfAborted();
    const token = randomBytes(12).toString("hex");
    const uris = entries.map((file, i) => {
      const uri = vscode.Uri.from({
        scheme,
        path: "/" + token + "/" + i + "/" + file.path,
      });
      contents.set(uri.toString(), files[i]);
      return uri;
    });
    try {
      if (uris.length === 2)
        await vscode.commands.executeCommand(
          "vscode.diff",
          uris[0],
          uris[1],
          entries[0].path + " · Base ↔ Head",
          { viewColumn: vscode.ViewColumn.Beside, preview: true },
        );
      else
        await vscode.window.showTextDocument(
          await vscode.workspace.openTextDocument(uris[0]),
          vscode.ViewColumn.Beside,
        );
    } catch (error) {
      for (const uri of uris) contents.delete(uri.toString());
      throw error;
    }
  };
}

exports.activate = (context) => {
  const showSnapshot = snapshotViewer(context);
  const register = (name, fn) =>
    context.subscriptions.push(vscode.commands.registerCommand(name, fn));
  register("codeworld.open", () => openCity());
  register("codeworld.problems", () => openCity({ problems: true }));
  register("codeworld.exportCity", exportCity);
  register("codeworld.openFolder", (uri) => openCity({ selection: uri }));
  register("codeworld.timeMachine", () => openCity({ playHistory: true }));
  register("codeworld.coverage", async () => {
    const [report] =
      (await vscode.window.showOpenDialog({
        title: "Open LCOV test coverage",
        openLabel: "Open coverage",
        canSelectMany: false,
        canSelectFiles: true,
        canSelectFolders: false,
        filters: { "LCOV reports": ["info", "lcov"] },
      })) || [];
    if (!report) return;
    if (report.scheme !== "file")
      return vscode.window.showWarningMessage("Choose a local LCOV file.");
    return openCity({ coverageFile: report.fsPath });
  });
  register("codeworld.traceImports", (uri) => {
    const file = uri || vscode.window.activeTextEditor?.document.uri;
    if (file?.scheme !== "file" || !vscode.workspace.getWorkspaceFolder(file))
      return vscode.window.showInformationMessage(
        "Open a saved file inside a local workspace first.",
      );
    return openCity({ selection: file, tracing: true });
  });
  async function openCity({
    selection,
    tracing = false,
    playHistory = false,
    coverageFile,
    problems = false,
  } = {}) {
    const roots = vscode.workspace.workspaceFolders;
    if (!roots?.length)
      return vscode.window.showInformationMessage("Open a folder first.");
    // Capture the cursor before opening the webview changes the active tab.
    const active = problems ? vscode.window.activeTextEditor : undefined;
    const uri = active?.document.uri;
    const origin =
      uri?.scheme === "file" && active.selection?.active
        ? { uri, position: active.selection.active }
        : undefined;
    const preferred = origin && vscode.workspace.getWorkspaceFolder(origin.uri);
    const folder = selection
      ? vscode.workspace.getWorkspaceFolder(selection)
      : preferred ||
        (roots.length === 1
          ? roots[0]
          : await vscode.window.showWorkspaceFolderPick());
    if (!folder) return;
    if (folder.uri.scheme !== "file")
      return vscode.window.showErrorMessage("CodeWorld needs a local folder.");
    const root = await fs.realpath(folder.uri.fsPath);
    let initialScope = "",
      tracePath;
    if (selection) {
      if (selection.scheme !== "file") return;
      try {
        const selected = await fs.realpath(selection.fsPath);
        if (selected !== root && !inside(root, selected)) throw Error();
        const stat = await fs.stat(selected);
        const relative = path
          .relative(root, selected)
          .split(path.sep)
          .join("/");
        if (tracing && stat.isFile()) tracePath = relative;
        else if (!tracing && stat.isDirectory()) initialScope = relative;
        else throw Error();
      } catch {
        return vscode.window.showWarningMessage(
          tracing
            ? "Select a saved file inside the current workspace."
            : "Select a directory inside the current workspace.",
        );
      }
    }
    const panel = vscode.window.createWebviewPanel(
      "codeworld",
      (problems
        ? "Problems · "
        : coverageFile
          ? "Coverage · "
          : "CodeWorld · ") + folder.name,
      vscode.ViewColumn.Active,
      {
        enableScripts: true,
        localResourceRoots: [],
        retainContextWhenHidden: true,
      },
    );
    const view = panel.webview;
    const template = await fs.readFile(
      context.asAbsolutePath("city.html"),
      "utf8",
    );
    const nonce = randomBytes(20).toString("hex");
    if (coverageFile || problems) {
      if (problems) attachProblems(panel, root, preferred ? origin : undefined);
      else attachCoverage(panel, root, coverageFile);
      view.html = template.replaceAll("__CW_NONCE__", nonce);
      return panel;
    }
    let allowed = new Map(),
      snapshots = null,
      pending = null,
      comparing = false,
      impactTask,
      historyTask,
      refController,
      timer,
      disposed = false,
      version = 0,
      controller;
    let currentScope = initialScope,
      currentPage = 1;
    function closeHistory() {
      historyTask?.controller.abort();
      historyTask = undefined;
    }
    async function refresh(
      scope = currentScope,
      page = currentPage,
      focus,
      notice,
      trace,
      history = false,
    ) {
      if (disposed) return;
      closeHistory();
      const id = ++version;
      impactTask?.abort();
      comparing = false;
      pending = null;
      clearTimeout(timer);
      controller?.abort();
      controller = new AbortController();
      try {
        const city = await scan(root, controller.signal, scope, page, trace);
        if (disposed || id !== version) return;
        allowed = new Map(
          city.files.map(({ path, namespace }) => [path, { path, namespace }]),
        );
        snapshots = null;
        currentScope = city.scope;
        currentPage = city.page;
        const target = allowed.has(trace || focus) ? trace || focus : undefined;
        await view.postMessage({
          type: "city",
          city,
          path: target,
          notice,
          trace: !!trace,
          history,
        });
      } catch (error) {
        if (!disposed && id === version) {
          if (
            scope === currentScope &&
            page === currentPage &&
            (scope || page !== 1)
          )
            return refresh(
              "",
              1,
              undefined,
              "Folder unavailable. Showing the workspace root.",
            );
          if (allowed.size) {
            await view.postMessage({
              type: "scopeError",
              message: error.message,
            });
          } else
            await view.postMessage({ type: "error", message: error.message });
        }
      }
    }
    const message = view.onDidReceiveMessage(async (m) => {
      if (m?.type === "ready")
        return refresh(
          initialScope,
          1,
          undefined,
          undefined,
          tracePath,
          playHistory,
        );
      if (m?.type === "refresh") return refresh();
      if (m?.type === "scope") {
        if (
          typeof m.scope !== "string" ||
          !Number.isSafeInteger(m.page) ||
          comparing ||
          snapshots ||
          pending
        )
          return;
        return refresh(m.scope, m.page, m.path);
      }
      if (m?.type === "refs") {
        refController?.abort();
        refController = new AbortController();
        const signal = refController.signal;
        try {
          const names = await refs(root, signal);
          if (!disposed && !signal.aborted)
            await view.postMessage({ type: "refs", names });
        } catch (error) {
          if (!disposed && !signal.aborted)
            await view.postMessage({ type: "refs", error: error.message });
        }
        return;
      }
      if (m?.type === "cancelComparison") {
        if (comparing || pending) {
          ++version;
          controller?.abort();
          controller = new AbortController();
          pending = null;
          comparing = false;
        }
        return;
      }
      if (m?.type === "acceptComparison") {
        // A cancelled or superseded request must not replace the visible files.
        if (pending && pending.request === m.request) {
          snapshots = pending.blobs;
          allowed.clear();
          pending = null;
        }
        return;
      }
      if (m?.type === "compare") {
        if (!Number.isSafeInteger(m.request)) return;
        closeHistory();
        impactTask?.abort();
        clearTimeout(timer);
        const id = ++version;
        comparing = true;
        pending = null;
        controller?.abort();
        controller = new AbortController();
        try {
          const { city, blobs } = await compareGit(
            root,
            m.base,
            m.head,
            controller.signal,
          );
          if (id !== version || disposed) return;
          pending = { blobs, request: m.request };
          await view.postMessage({ type: "city", city, request: m.request });
        } catch (error) {
          if (!disposed && id === version)
            await view.postMessage({
              type: "comparisonError",
              request: m.request,
              error: error.message,
            });
        } finally {
          if (id === version) comparing = false;
        }
        return;
      }
      if (m?.type === "history") {
        if (!Number.isSafeInteger(m.request)) return;
        const request = m.request;
        if (comparing || pending || snapshots || !allowed.size) {
          await view.postMessage({
            type: "historyResult",
            request,
            error: "Open a workspace folder before replaying Git history.",
          });
          return;
        }
        clearTimeout(timer);
        closeHistory();
        const task = (historyTask = {
          request,
          controller: new AbortController(),
          versions: [],
          ready: false,
          accepted: false,
        });
        const signal = task.controller.signal;
        try {
          const data = await gitHistory(root, {
            scope: currentScope,
            signal,
            progress(current, total) {
              if (!signal.aborted && !disposed)
                void view.postMessage({
                  type: "historyProgress",
                  request,
                  current,
                  total,
                });
            },
            remember(files) {
              task.versions.push(files);
            },
          });
          if (disposed || signal.aborted) return;
          task.ready = true;
          await view.postMessage({ type: "historyResult", request, data });
        } catch (e) {
          if (!disposed && !signal.aborted) {
            closeHistory();
            await view.postMessage({
              type: "historyResult",
              request,
              error: e.message,
            });
          }
        }
        return;
      }
      if (m?.type === "cancelHistory") {
        if (historyTask?.request === m.request) closeHistory();
        return;
      }
      if (m?.type === "acceptHistory") {
        if (historyTask?.ready && historyTask.request === m.request)
          historyTask.accepted = true;
        return;
      }
      if (m?.type === "historyFile") {
        // Only the host's accepted trees can supply a blob. Never use a path
        // from the webview as a filesystem path or take object IDs from it.
        const task = historyTask;
        if (
          !task?.accepted ||
          task.request !== m.request ||
          !Number.isInteger(m.index) ||
          m.index < 0 ||
          m.index >= task.versions.length
        )
          return;
        const entry = task.versions[m.index].get(m.path);
        if (!entry) return;
        try {
          await showSnapshot(root, { head: entry }, task.controller.signal);
        } catch (error) {
          if (!disposed && !task.controller.signal.aborted)
            vscode.window.showWarningMessage(error.message);
        }
        return;
      }
      if (m?.type === "cancelImpact") {
        impactTask?.abort();
        return;
      }
      if (m?.type === "impact") {
        if (!Number.isSafeInteger(m.request)) return;
        const request = m.request;
        if (!snapshots || pending || comparing) {
          await view.postMessage({
            type: "impactResult",
            request,
            error: "Reopen the Git comparison.",
          });
          return;
        }
        impactTask?.abort();
        const task = (impactTask = new AbortController());
        const id = version;
        try {
          const data = await gitImpact(root, snapshots, task.signal);
          if (!disposed && id === version && !task.signal.aborted)
            await view.postMessage({ type: "impactResult", request, data });
        } catch (error) {
          if (!disposed && id === version && !task.signal.aborted)
            await view.postMessage({
              type: "impactResult",
              request,
              error: error.message,
            });
        } finally {
          if (impactTask === task) impactTask = null;
        }
        return;
      }
      if (m?.type === "snapshot") {
        const pair = snapshots?.get(m.path);
        if (!pair || comparing) return;
        const id = version;
        try {
          await showSnapshot(root, pair, controller.signal);
        } catch (error) {
          if (!disposed && id === version)
            vscode.window.showWarningMessage(error.message);
        }
        return;
      }
      if (m?.type !== "open" || historyTask?.accepted || !allowed.has(m.path))
        return;
      try {
        const id = version;
        const file = await fs.realpath(path.join(root, m.path));
        if (!inside(root, file)) return;
        const doc = await vscode.workspace.openTextDocument(
          vscode.Uri.file(file),
        );
        if (disposed || id !== version) return;
        // Use the open buffer so that a pending edit cannot send the cursor
        // to a stale location. Only resolve targets already in this city.
        let options = vscode.ViewColumn.Beside;
        if (allowed.has(m.importTarget) && doc.lineCount <= MAX_SOURCE_BYTES) {
          const text = doc.getText();
          const line =
            text.length < MAX_SOURCE_BYTES
              ? importLine(allowed, m.path, m.importTarget, text)
              : undefined;
          if (line && line <= doc.lineCount)
            options = {
              viewColumn: vscode.ViewColumn.Beside,
              selection: doc.lineAt(line - 1).range,
            };
        }
        await vscode.window.showTextDocument(doc, options);
      } catch {
        vscode.window.showWarningMessage(
          "File unavailable. Refresh CodeWorld and try again.",
        );
      }
    });
    const save = vscode.workspace.onDidSaveTextDocument((doc) => {
      if (comparing || pending || snapshots || historyTask) return;
      if (doc.uri.scheme !== "file" || !inside(root, doc.uri.fsPath)) return;
      clearTimeout(timer);
      timer = setTimeout(() => refresh(), 600);
    });
    panel.onDidDispose(() => {
      disposed = true;
      closeHistory();
      impactTask?.abort();
      clearTimeout(timer);
      controller?.abort();
      refController?.abort();
      message.dispose();
      save.dispose();
    });
    view.html = template.replaceAll("__CW_NONCE__", nonce);
    return panel;
  }
};
