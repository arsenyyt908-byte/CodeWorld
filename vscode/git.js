const path = require("node:path");
const exec = require("node:util").promisify(
  require("node:child_process").execFile,
);
const { revision, objectId, diffTrees } = require("../comparison.mjs");

async function git(root, args, signal, maxBuffer = 8 * 1024 * 1024) {
  try {
    const { stdout } = await exec(
      "git",
      ["--no-pager", "--no-replace-objects", ...args],
      {
        cwd: root,
        windowsHide: true,
        signal,
        timeout: 12000,
        maxBuffer,
        encoding: "buffer",
        env: {
          ...process.env,
          GIT_OPTIONAL_LOCKS: "0",
          GIT_TERMINAL_PROMPT: "0",
          GIT_NO_LAZY_FETCH: "1",
        },
      },
    );
    return stdout;
  } catch (error) {
    signal?.throwIfAborted();
    if (error.code === "ENOENT")
      throw Error("Install Git or add it to PATH to compare revisions.");
    if (error.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER")
      throw Error("This repository is too large to compare.");
    throw Error(
      "Check that both revisions exist in this local Git repository.",
    );
  }
}

async function refs(root, signal) {
  const out = await git(
    root,
    [
      "for-each-ref",
      "--sort=-committerdate",
      "--format=%(refname:short)",
      "--count=100",
      "refs/heads",
      "refs/remotes",
      "refs/tags",
    ],
    signal,
  );
  return out.toString().split(/\r?\n/).filter(Boolean);
}
async function treeAt(root, input, signal) {
  const label = revision(input);
  const sha = objectId(
    (
      await git(
        root,
        ["rev-parse", "--verify", "--end-of-options", label + "^{commit}"],
        signal,
      )
    )
      .toString()
      .trim(),
  );
  const raw = await git(
    root,
    ["ls-tree", "-r", "-l", "-z", sha, "--", "."],
    signal,
  );
  const text = new TextDecoder("utf-8", { fatal: true }).decode(raw);
  const tree = [];
  for (const entry of text.split("\0")) {
    if (!entry) continue;
    const i = entry.indexOf("\t");
    const [mode, type, id, length] = entry.slice(0, i).split(/ +/);
    if (type !== "blob") continue;
    const filename = entry.slice(i + 1);
    if (
      i < 0 ||
      !filename ||
      filename.startsWith("/") ||
      filename.split("/").includes("..")
    )
      throw Error("Unsupported Git filename.");
    tree.push({
      path: filename,
      mode,
      type,
      sha: objectId(id),
      size: Number(length),
    });
  }
  return { tree, sha, label };
}
async function compareGit(root, from, to, signal) {
  const [base, head] = await Promise.all([
    treeAt(root, from, signal),
    treeAt(root, to, signal),
  ]);
  const result = diffTrees(base, head);
  const blobs = new Map();
  for (const [side, data] of [
    ["base", base],
    ["head", head],
  ]) {
    for (const entry of data.tree) {
      if (!blobs.has(entry.path)) blobs.set(entry.path, {});
      blobs.get(entry.path)[side] = entry;
    }
  }
  return { city: { name: path.basename(root), local: true, ...result }, blobs };
}
async function readBlob(root, entry, signal) {
  if (entry.size >= 500000) throw Error("Open snapshots under 500 KB.");
  if (!/^100(644|755)$/.test(entry.mode))
    throw Error("Only regular files can be previewed.");
  const content = await git(
    root,
    ["cat-file", "blob", objectId(entry.sha)],
    signal,
    500000,
  );
  if (content.includes(0))
    throw Error("Binary snapshots cannot be displayed as text.");
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(content);
  } catch {
    throw Error("Only UTF-8 snapshots can be displayed.");
  }
}
module.exports = { refs, compareGit, readBlob };
