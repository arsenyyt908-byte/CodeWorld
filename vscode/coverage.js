const vscode = require("vscode");
const path = require("node:path");
const fs = require("node:fs/promises");
const { readCoverage } = require("../coverage-node.cjs");
const { workspaceIndex, inside } = require("./scan.js");

// This panel accepts only a reload or an explicitly selected missed range.
// Resolve against the host's trusted file inventory, never a basename match
// or a path received from the report renderer.
function attachCoverage(panel, root, file) {
  const view = panel.webview;
  let task,
    disposed = false,
    allowed = new Map();
  async function refresh() {
    task?.abort();
    const next = (task = new AbortController()),
      { signal } = next;
    allowed.clear();
    try {
      const entries = await workspaceIndex(root, signal),
        known = new Map(),
        matched = new Map();
      for (const entry of entries.entries) {
        known.set(entry.path, entry.path);
        known.set(
          path.join(root, entry.path).split(path.sep).join("/"),
          entry.path,
        );
      }
      const city = await readCoverage(
        file,
        {
          bind(raw, label) {
            const relative = known.get(raw);
            if (!relative) return false;
            matched.set(label, relative);
            return true;
          },
        },
        signal,
      );
      if (signal.aborted || disposed) return;
      for (const item of city.files)
        if (item.inWorkspace)
          allowed.set(item.path, {
            relative: matched.get(item.path),
            gaps: item.gaps,
            branches: item.branches?.gaps,
          });
      await view.postMessage({ type: "city", city });
    } catch (error) {
      if (disposed || signal.aborted) return;
      await view.postMessage({
        type: "error",
        message: error.code
          ? "Cannot read the selected LCOV report."
          : error.message,
      });
    }
  }
  const listener = view.onDidReceiveMessage(async (m) => {
    if (disposed) return;
    if (m?.type === "ready" || m?.type === "refresh") return refresh();
    if (m?.type !== "coverageLine" || !Number.isSafeInteger(m.line)) return;
    const item = allowed.get(m.path);
    const gaps = m.branch ? item?.branches : item?.gaps;
    if (!gaps?.some((v, i) => i % 2 === 0 && v === m.line)) return;
    const { signal } = task;
    try {
      const absolute = await fs.realpath(path.join(root, item.relative));
      if (
        !inside(root, absolute) ||
        path.relative(root, absolute).split(path.sep).join("/") !==
          item.relative
      )
        return;
      const info = await fs.stat(absolute);
      if (!info.isFile() || info.size >= 500000) throw Error();
      if (disposed || signal.aborted) return;
      const doc = await vscode.workspace.openTextDocument(
        vscode.Uri.file(absolute),
      );
      if (disposed || signal.aborted) return;
      if (m.line > doc.lineCount) {
        vscode.window.showWarningMessage(
          "Line no longer exists. Regenerate coverage for the current revision.",
        );
        return;
      }
      await vscode.window.showTextDocument(doc, {
        viewColumn: vscode.ViewColumn.Beside,
        preview: true,
        selection: new vscode.Range(m.line - 1, 0, m.line - 1, 0),
      });
    } catch {
      if (!signal.aborted && !disposed)
        vscode.window.showWarningMessage(
          "Source unavailable. Use a local text file under 500 KB and refresh.",
        );
    }
  });
  panel.onDidDispose(() => {
    disposed = true;
    allowed.clear();
    task?.abort();
    listener.dispose();
  });
}
module.exports = { attachCoverage };
