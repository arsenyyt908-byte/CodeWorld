const fs = require("node:fs/promises"),
  path = require("node:path");
const { promisify } = require("node:util");
const exec = promisify(require("node:child_process").execFile);
const { localGitEnv } = require("./git-env.cjs");
const { language } = require("../language.mjs"),
  { readSource, MAX_FILES } = require("../data.mjs");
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
async function scan(root, signal) {
  const files = [],
    queue = [""];
  let skipped = 0,
    partial = false;
  const hits = history(root, signal);
  outer: while (queue.length) {
    signal.throwIfAborted();
    const dir = queue.shift();
    let entries;
    try {
      entries = await fs.readdir(path.join(root, dir), { withFileTypes: true });
    } catch {
      skipped++;
      continue;
    }
    for (const entry of entries) {
      signal.throwIfAborted();
      const name = dir + entry.name;
      if (entry.isDirectory()) {
        if (!skip.has(entry.name)) queue.push(name + "/");
        continue;
      }
      if (!entry.isFile() || !language(name)) continue;
      if (files.length >= MAX_FILES) {
        partial = true;
        break outer;
      }
      try {
        const file = path.join(root, name),
          { size } = await fs.stat(file);
        if (size >= 500000) {
          skipped++;
          continue;
        }
        const text = await fs.readFile(file, "utf8");
        if (text.includes("\0")) {
          skipped++;
          continue;
        }
        files.push(readSource(name, size, text));
      } catch {
        skipped++;
      }
    }
  }
  if (!files.length)
    throw Error(
      "No supported text files smaller than 500 KB. Save a source file and refresh.",
    );
  const changes = await hits;
  for (const f of files) f.changes = changes?.get(f.path) || 0;
  return {
    files,
    skipped,
    partial,
    name: path.basename(root),
    local: true,
    historyAvailable: !!changes,
  };
}
module.exports = { scan, inside };
