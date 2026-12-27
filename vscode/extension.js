const vscode = require("vscode");
const fs = require("node:fs/promises");
const path = require("node:path");
const { randomBytes } = require("node:crypto");
const { scan, inside } = require("./scan.js");

exports.activate = (context) => {
  const register = (name, fn) =>
    context.subscriptions.push(vscode.commands.registerCommand(name, fn));
  register("codeworld.open", async () => {
    const roots = vscode.workspace.workspaceFolders;
    if (!roots?.length)
      return vscode.window.showInformationMessage("Open a folder first.");
    const folder =
      roots.length === 1
        ? roots[0]
        : await vscode.window.showWorkspaceFolderPick();
    if (!folder) return;
    if (folder.uri.scheme !== "file")
      return vscode.window.showErrorMessage("CodeWorld needs a local folder.");
    const root = await fs.realpath(folder.uri.fsPath);
    const panel = vscode.window.createWebviewPanel(
      "codeworld",
      "CodeWorld · " + folder.name,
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
    let allowed = new Set(),
      timer,
      disposed = false,
      version = 0,
      controller;
    async function refresh() {
      if (disposed) return;
      const id = ++version;
      controller?.abort();
      controller = new AbortController();
      try {
        const city = await scan(root, controller.signal);
        if (disposed || id !== version) return;
        allowed = new Set(city.files.map((f) => f.path));
        await view.postMessage({ type: "city", city });
      } catch (error) {
        if (!disposed && id === version) {
          allowed.clear();
          await view.postMessage({ type: "error", message: error.message });
        }
      }
    }
    const message = view.onDidReceiveMessage(async (m) => {
      if (m?.type === "ready" || m?.type === "refresh") return refresh();
      if (m?.type !== "open" || !allowed.has(m.path)) return;
      try {
        const file = await fs.realpath(path.join(root, m.path));
        if (!inside(root, file)) return;
        const doc = await vscode.workspace.openTextDocument(
          vscode.Uri.file(file),
        );
        await vscode.window.showTextDocument(doc, vscode.ViewColumn.Beside);
      } catch {
        vscode.window.showWarningMessage(
          "File unavailable. Refresh CodeWorld and try again.",
        );
      }
    });
    const save = vscode.workspace.onDidSaveTextDocument((doc) => {
      if (doc.uri.scheme !== "file" || !inside(root, doc.uri.fsPath)) return;
      clearTimeout(timer);
      timer = setTimeout(refresh, 600);
    });
    panel.onDidDispose(() => {
      disposed = true;
      clearTimeout(timer);
      controller?.abort();
      message.dispose();
      save.dispose();
    });
    view.html = template.replaceAll("__CW_NONCE__", nonce);
    return panel;
  });
};
