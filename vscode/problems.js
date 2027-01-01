const path = require("node:path");
const fs = require("node:fs/promises");
const vscode = require("vscode");
const { inside, workspaceIndex } = require("./scan.js");
const { MAX_FILES } = require("../scope.mjs");
const { MAX_PROBLEMS, editorFinding, problemCity } = require("../problems.mjs");

// A view can request an index in the most recent host-owned snapshot.
// Neither its filenames nor its positions are used for opening a document.
function attachProblems(panel, root, origin) {
  const view = panel.webview;
  let disposed = false,
    ready = false,
    index,
    timer,
    task,
    version = 0,
    allowed = [],
    last = "";
  const relative = (file) =>
    path.relative(root, file).split(path.sep).join("/");
  function local(uri) {
    return uri?.scheme === "file" && inside(root, uri.fsPath);
  }
  async function refresh(reindex = false) {
    if (disposed) return;
    clearTimeout(timer);
    task?.abort();
    const { signal } = (task = new AbortController());
    try {
      if (!index || reindex) {
        const inventory = await workspaceIndex(root, signal);
        signal.throwIfAborted();
        index = {
          ...inventory,
          names: new Set(inventory.entries.map((e) => e.path)),
        };
      }
      const affected = new Map(),
        targets = [];
      let capped = false;
      for (const [uri, diagnostics] of vscode.languages.getDiagnostics()) {
        if (!local(uri)) continue;
        const name = relative(uri.fsPath);
        if (!index.names.has(name)) continue;
        for (const d of diagnostics) {
          const item = editorFinding(d, targets.length);
          if (!item) continue;
          if (
            targets.length >= MAX_PROBLEMS ||
            (!affected.has(name) && affected.size >= MAX_FILES)
          ) {
            capped = true;
            continue;
          }
          if (!affected.has(name)) affected.set(name, []);
          affected.get(name).push(item);
          targets.push({ name, item, range: d.range });
        }
      }
      // Prioritize flagged files even when they sort beyond the first page.
      const records = [...affected].map(([path, issues]) => ({ path, issues }));
      for (const { path } of index.entries) {
        if (records.length >= MAX_FILES) break;
        if (!affected.has(path)) records.push({ path, issues: [] });
      }
      if (!records.length)
        throw Error(
          "No supported saved files yet. Save a file and refresh the problem map.",
        );
      const city = problemCity(records, {
        live: true,
        total: index.entries.length,
        partial:
          index.truncated ||
          !!index.skipped ||
          index.entries.length > records.length,
        capped,
      });
      const stamp = JSON.stringify(city);
      if (signal.aborted || disposed) return;
      if (!reindex && stamp === last) {
        return;
      }
      last = stamp;
      allowed = targets;
      city.problems.version = ++version;
      let focus;
      if (origin && local(origin.uri)) {
        const name = relative(origin.uri.fsPath);
        const hit = targets.find(
          (t) => t.name === name && t.range.contains(origin.position),
        );
        if (hit) focus = hit.item.slot;
      }
      origin = undefined;
      await view.postMessage({ type: "city", city, focus });
    } catch (error) {
      if (disposed || signal.aborted) return;
      allowed = [];
      last = "";
      version++;
      await view.postMessage({
        type: "error",
        message: error.code
          ? "Cannot read the workspace. Refresh the problem map."
          : error.message,
      });
    }
  }
  function schedule(reindex) {
    if (!ready || disposed) return;
    if (reindex) index = undefined;
    clearTimeout(timer);
    timer = setTimeout(() => refresh(), 240);
  }
  const changed = vscode.languages.onDidChangeDiagnostics(({ uris }) => {
    const here = uris.filter(local);
    if (here.length)
      schedule(here.some((uri) => !index?.names.has(relative(uri.fsPath))));
  });
  const listeners = [
    vscode.workspace.onDidCreateFiles?.((e) => {
      if (e.files.some(local)) schedule(true);
    }),
    vscode.workspace.onDidDeleteFiles?.((e) => {
      if (e.files.some(local)) schedule(true);
    }),
    vscode.workspace.onDidRenameFiles?.((e) => {
      if (e.files.some((f) => local(f.oldUri) || local(f.newUri)))
        schedule(true);
    }),
  ];
  const listener = view.onDidReceiveMessage(async (m) => {
    if (disposed) return;
    if (m?.type === "ready" || m?.type === "refresh") {
      ready = true;
      return refresh(true);
    }
    if (
      m?.type !== "problem" ||
      !Number.isSafeInteger(m.slot) ||
      m.version !== version
    )
      return;
    const entry = allowed[m.slot];
    if (!entry) return;
    const current = () =>
      !disposed && version === m.version && allowed[m.slot] === entry;
    try {
      const full = await fs.realpath(path.join(root, entry.name));
      if (!inside(root, full) || relative(full) !== entry.name) return;
      const info = await fs.stat(full);
      if (!info.isFile() || info.size >= 500000) throw Error();
      if (!current()) return;
      const doc = await vscode.workspace.openTextDocument(
        vscode.Uri.file(full),
      );
      if (!current()) return;
      const target = vscode.languages.getDiagnostics(doc.uri).find((d) => {
        const hit = editorFinding(d, m.slot);
        return (
          hit &&
          hit.level === entry.item.level &&
          hit.rule === entry.item.rule &&
          hit.line === entry.item.line &&
          hit.column === entry.item.column &&
          entry.range.end.line === d.range.end.line &&
          entry.range.end.character === d.range.end.character
        );
      });
      if (!target || !doc.validateRange(target.range).isEqual(target.range)) {
        vscode.window.showInformationMessage(
          "This diagnostic changed. Refreshing the map.",
        );
        return refresh(true);
      }
      await vscode.window.showTextDocument(doc, {
        viewColumn: vscode.ViewColumn.Beside,
        preview: true,
        selection: target.range,
      });
    } catch {
      if (current())
        vscode.window.showWarningMessage(
          "Use a saved local file under 500 KB. Refresh and try again.",
        );
    }
  });
  panel.onDidDispose(() => {
    disposed = true;
    task?.abort();
    clearTimeout(timer);
    allowed = [];
    last = "";
    index = undefined;
    changed.dispose();
    listener.dispose();
    for (const l of listeners) l?.dispose();
  });
}
module.exports = { attachProblems };
