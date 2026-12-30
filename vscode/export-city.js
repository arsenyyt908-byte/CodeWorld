const vscode = require("vscode");
const path = require("node:path");
const fs = require("node:fs/promises");
const { inside } = require("./scan.js");
const { scanCity, writeCity } = require("../portable-node.cjs");

// The extension host owns the picker, selected workspace and output path.
// No webview message can request a write or nominate a directory to read.
async function exportCity(selection) {
  const folders = vscode.workspace.workspaceFolders;
  if (!folders?.length || vscode.workspace.isTrusted === false)
    return vscode.window.showInformationMessage(
      "Open a trusted local folder first.",
    );
  if (selection && selection.scheme !== "file") return;
  const folder = selection
    ? vscode.workspace.getWorkspaceFolder(selection)
    : folders.length === 1
      ? folders[0]
      : await vscode.window.showWorkspaceFolderPick();
  if (!folder) return;
  if (folder.uri.scheme !== "file")
    return vscode.window.showWarningMessage(
      "Choose a local workspace to export.",
    );
  let dir;
  try {
    const root = await fs.realpath(folder.uri.fsPath);
    dir = selection ? await fs.realpath(selection.fsPath) : root;
    if (
      (dir !== root && !inside(root, dir)) ||
      !(await fs.stat(dir)).isDirectory()
    )
      throw Error();
  } catch {
    return vscode.window.showWarningMessage(
      "Choose a folder inside this workspace.",
    );
  }
  const choice = await vscode.window.showQuickPick(
    [
      {
        label: "Hide names",
        description: "Recommended for sharing",
        detail:
          "Keeps sizes, line counts, folder structure and import links. Hides names and extensions.",
        names: false,
      },
      {
        label: "Keep relative paths",
        description: "Includes file and folder names",
        detail:
          "Review paths before sharing. Source text is excluded in both modes.",
        names: true,
      },
    ],
    {
      title: "CodeWorld · Save an offline city",
      placeHolder: "Which details should the file contain?",
      ignoreFocusOut: true,
    },
  );
  if (!choice) return;
  const destination = await vscode.window.showSaveDialog({
    title: "Save the 3D city and printable table",
    defaultUri: vscode.Uri.file(
      path.join(
        path.dirname(dir),
        choice.names ? "CodeWorld-City.html" : "CodeWorld-Private.html",
      ),
    ),
    saveLabel: "Save city",
    filters: { HTML: ["html"] },
  });
  if (!destination) return;
  if (
    destination.scheme !== "file" ||
    path.extname(destination.fsPath).toLowerCase() !== ".html"
  )
    return vscode.window.showWarningMessage("Choose a new local .html file.");
  try {
    const controller = new AbortController();
    const result = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: "CodeWorld · Reading saved files",
        cancellable: true,
      },
      async (_progress, token) => {
        const listener = token.onCancellationRequested(() =>
          controller.abort(),
        );
        try {
          if (token.isCancellationRequested) controller.abort();
          return await scanCity(
            dir,
            { names: choice.names },
            controller.signal,
          );
        } finally {
          listener.dispose();
        }
      },
    );
    if (controller.signal.aborted) return;
    await writeCity(destination.fsPath, result.city);
    const { city, count, skipped } = result;
    await vscode.window.showInformationMessage(
      "Saved " +
        city.files.length +
        (city.files.length === 1 ? " file and " : " files and ") +
        count +
        (count === 1 ? " link. " : " links. ") +
        (city.redacted ? "Names hidden." : "Relative paths included.") +
        (skipped ? " Skipped " + skipped + " files or folders." : ""),
    );
  } catch (e) {
    if (e.name !== "AbortError")
      vscode.window.showWarningMessage(e.message || "Could not save the city.");
  }
}
module.exports = { exportCity };
