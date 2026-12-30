const fs = require("node:fs/promises"),
  path = require("node:path");
const { promisify } = require("node:util");
const exec = promisify(require("node:child_process").execFile);
const { localGitEnv } = require("./git-env.cjs");
const { language } = require("../language.mjs"),
  { readSource } = require("../data.mjs");
const { folderPage, projectPath, byPath, MAX_FILES } = require("../scope.mjs");
const skip = new Set([
  ".git",
  ".hg",
  ".svn",
  "node_modules",
  "dist",
  "build",
  "vendor",
  ".venv",
  "coverage",
  "__pycache__",
  ".next",
  "target",
]);
function inside(root, file) {
  const rel = path.relative(root, file);
  return (
    !!rel &&
    !path.isAbsolute(rel) &&
    rel !== ".." &&
    !rel.startsWith(".." + path.sep)
  );
}
async function history(root, signal) {
  try {
    const { stdout } = await exec(
      "git",
      [
        "--no-pager",
        "--no-replace-objects",
        "-C",
        root,
        "log",
        "-50",
        "--relative",
        "--format=",
        "--no-ext-diff",
        "--no-textconv",
        "--no-renames",
        "--name-only",
        "-z",
        "--",
        ".",
      ],
      {
        env: localGitEnv(),
        windowsHide: true,
        signal,
        timeout: 6000,
        maxBuffer: 5000000,
      },
    );
    const counts = new Map();
    for (const name of stdout.split("\0"))
      if (name) counts.set(name, 1 + (counts.get(name) || 0));
    return counts;
  } catch {
    return null;
  }
}
// First collect relative paths, including those outside the active 3D page.
// A folder request is an index filter, never a path for fs.readdir().
async function workspaceIndex(root, signal) {
  const entries = [],
    queue = [""];
  let cursor = 0,
    skipped = 0,
    chars = 0,
    truncated = false;
  outer: while (cursor < queue.length) {
    signal.throwIfAborted();
    const batch = queue.slice(cursor, cursor + 12);
    cursor += batch.length;
    const groups = await Promise.all(
      batch.map(async (dir) => {
        try {
          const full = path.join(root, dir);
          if (dir && !inside(root, await fs.realpath(full))) return [];
          return await fs.readdir(full, { withFileTypes: true });
        } catch {
          skipped++;
          return [];
        }
      }),
    );
    for (const [i, group] of groups.entries()) {
      for (const entry of group) {
        signal.throwIfAborted();
        const name = batch[i] + entry.name;
        if (!projectPath(name)) continue;
        if (entry.isDirectory()) {
          if (skip.has(entry.name)) continue;
          if (queue.length >= 50000) {
            truncated = true;
            continue;
          }
          queue.push(name + "/");
        } else if (entry.isFile() && language(name)) {
          chars += name.length;
          if (entries.length >= 100000 || chars > 8000000) {
            truncated = true;
            break outer;
          }
          entries.push({ path: name });
        }
      }
    }
  }
  return { entries: entries.sort(byPath), truncated, skipped };
}
async function scan(
  root,
  signal,
  scope = "",
  page = 1,
  tracePath,
  { cityOnly = false } = {},
) {
  root = await fs.realpath(root);
  signal.throwIfAborted();
  const index = await workspaceIndex(root, signal);
  const noFiles =
    "No supported text files smaller than 500 KB. Save a source file and refresh.";
  if (!index.entries.length) throw Error(noFiles);
  if (tracePath) {
    const i = index.entries.findIndex((entry) => entry.path === tracePath);
    if (i === -1)
      throw Error("This file is not in the supported workspace index.");
    scope = "";
    page = 1 + Math.floor(i / MAX_FILES);
  }
  const { selection, view } = folderPage(index, scope, page);
  if (cityOnly && view.partial)
    throw Error(
      "The folder exceeds one city page. Choose a smaller folder with at most 3,500 candidate paths.",
    );
  const files = [];
  let skipped = index.skipped;
  for (let i = 0; i < selection.length; i += 12) {
    signal.throwIfAborted();
    const batch = await Promise.all(
      selection.slice(i, i + 12).map(async ({ path: name }) => {
        try {
          const file = await fs.realpath(path.join(root, name));
          if (!inside(root, file)) return null;
          const stat = await fs.stat(file);
          if (!stat.isFile() || stat.size >= 500000) return null;
          const text = await fs.readFile(file, { encoding: "utf8", signal });
          if (!text.includes("\0")) return readSource(name, stat.size, text);
        } catch {
          /* unreadable or removed between indexing and display */
        }
        return null;
      }),
    );
    signal.throwIfAborted();
    for (const file of batch)
      if (file) files.push(file);
      else skipped++;
  }
  if (!files.length) throw Error(noFiles);
  if (tracePath && !files.some((f) => f.path === tracePath))
    throw Error("Choose a saved text file smaller than 500 KB.");
  // A missing file or invalid scope must not leave a Git process holding
  // the workspace open, especially on Windows.
  const changes = cityOnly ? null : await history(root, signal);
  signal.throwIfAborted();
  for (const f of files) f.changes = changes?.get(f.path) || 0;
  return {
    files,
    index,
    ...view,
    skipped,
    name: path.basename(root),
    local: true,
    historyAvailable: !!changes,
  };
}
module.exports = { scan, inside, workspaceIndex };
