const path = require("node:path");
const exec = require("node:util").promisify(
  require("node:child_process").execFile,
);
const { revision, objectId, diffTrees } = require("../comparison.mjs");
const { localGitEnv } = require("./git-env.cjs");
const { scanImpact } = require("../impact.mjs");
const { historyWriter, MAX_STEPS } = require("../history-data.mjs");
const { projectPath } = require("../scope.mjs");

async function git(root, args, signal, maxBuffer = 8 * 1024 * 1024, input) {
  try {
    const task = exec(
      "git",
      ["--no-pager", "--no-replace-objects", "-C", root, ...args],
      {
        windowsHide: true,
        signal,
        timeout: 12000,
        maxBuffer,
        encoding: "buffer",
        env: localGitEnv(),
      },
    );
    if (input !== undefined && task.child?.stdin) {
      // A cancelled or unavailable Git process may close the pipe early.
      // The exit status and complete record checks below handle either case.
      task.child.stdin.on("error", () => {});
      task.child.stdin.end(input);
    }
    return (await task).stdout;
  } catch (error) {
    signal?.throwIfAborted();
    if (error.code === "ENOENT")
      throw Error("Install Git or add it to PATH to compare revisions.");
    if (error.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER")
      throw Error("This repository is too large to compare.");
    if (error.killed)
      throw Error("Git timed out. Try running in a smaller subdirectory.");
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
async function resolveCommit(root, input, signal) {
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
  return { sha, label };
}
async function treeAt(root, input, signal) {
  const { sha, label } = await resolveCommit(root, input, signal);
  return { tree: await commitTree(root, sha, signal), sha, label };
}
async function commitTree(root, sha, signal, scope = "") {
  const prefix = scope ? scope + "/" : "";
  const raw = await git(
    root,
    [
      "--literal-pathspecs",
      "ls-tree",
      "-r",
      "-l",
      "-z",
      sha,
      "--",
      prefix || ".",
    ],
    signal,
  );
  const text = new TextDecoder("utf-8", { fatal: true }).decode(raw);
  const tree = [];
  for (const entry of text.split("\0")) {
    if (!entry) continue;
    const i = entry.indexOf("\t");
    const [mode, type, id, length] = entry.slice(0, i).split(/ +/);
    if (type !== "blob") continue;
    const fullPath = entry.slice(i + 1);
    const filename = fullPath.slice(prefix.length);
    if (
      i < 0 ||
      !fullPath.startsWith(prefix) ||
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
  return tree;
}
// Resolve the head once. Every tree is read by its fixed commit ID even
// if a branch advances while the timeline is being built.
async function gitHistory(
  root,
  {
    head = "HEAD",
    steps = 12,
    scope = "",
    redact = false,
    signal,
    progress,
    remember,
  } = {},
) {
  if (!Number.isInteger(steps) || steps < 2 || steps > MAX_STEPS)
    throw Error("--steps must be an integer from 2 to " + MAX_STEPS + ".");
  if (scope !== "" && !projectPath(scope))
    throw Error("Invalid history folder.");
  signal?.throwIfAborted();
  const { sha } = await resolveCommit(root, head, signal);
  const log = await git(
    root,
    [
      "--literal-pathspecs",
      "log",
      "--first-parent",
      "--no-decorate",
      "--no-color",
      "--no-show-signature",
      "--no-notes",
      "--format=%H%x09%cs",
      "--max-count=" + steps,
      sha,
      "--",
      scope || ".",
    ],
    signal,
  );
  const revisions = log
    .toString()
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .reverse();
  const writer = historyWriter(redact);
  for (const [index, row] of revisions.entries()) {
    signal?.throwIfAborted();
    const [ref, date] = row.split("\t");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw Error("Invalid Git date.");
    progress?.(index + 1, revisions.length);
    const entries = await commitTree(root, objectId(ref), signal, scope);
    writer.append(ref, date, entries);
    if (!redact)
      remember?.(new Map(entries.map((entry) => [entry.path, entry])));
  }
  signal?.throwIfAborted();
  return writer.finish();
}
// Paths in both sections are NUL-delimited, including names with tabs or
// line breaks. Refuse a partial report if the records cannot be paired.
const changeKinds = { A: "added", D: "removed", M: "modified", T: "modified" };
function parseChanges(raw) {
  const entries = new TextDecoder("utf-8", { fatal: true })
    .decode(raw)
    .split("\0");
  if (entries.pop() !== "") throw Error("Incomplete Git output.");
  let i = 0;
  const statuses = new Map(),
    files = [];
  while (entries[i]?.startsWith(":")) {
    const header = entries[i++],
      path = entries[i++];
    const status = changeKinds[header.split(" ").at(-1)];
    if (!path || !status || statuses.has(path))
      throw Error("Unsupported Git change.");
    statuses.set(path, status);
  }
  for (; i < entries.length; i++) {
    const match = /^(\d+|-)\t(\d+|-)\t([\s\S]+)$/.exec(entries[i]);
    if (!match || !statuses.has(match[3]))
      throw Error("Unmatched Git line count.");
    const [, add, del, path] = match;
    const binary = add === "-" && del === "-";
    if (!binary && (add === "-" || del === "-"))
      throw Error("Incomplete Git line counts.");
    const status = statuses.get(path);
    files.push({
      path,
      status,
      additions: binary ? 0 : Number(add),
      deletions: binary ? 0 : Number(del),
      ...(binary ? { binary: true } : {}),
    });
    statuses.delete(path);
  }
  if (statuses.size) throw Error("Missing Git line counts.");
  return files;
}
async function changedFiles(root, base, head, signal) {
  const bytes = await git(
    root,
    [
      "diff",
      "--raw",
      "--numstat",
      "-z",
      "--no-renames",
      "--no-color",
      "--no-ext-diff",
      "--no-textconv",
      "--ignore-submodules=all",
      "--relative",
      base,
      head,
      "--",
      ".",
    ],
    signal,
  );
  return parseChanges(bytes);
}
// For a report only the changes are needed. Large unrelated directories
// must not count towards the viewer's file limit.
async function reportGit(root, from, to, signal) {
  const [base, head] = await Promise.all([
    resolveCommit(root, from, signal),
    resolveCommit(root, to, signal),
  ]);
  const files = await changedFiles(root, base.sha, head.sha, signal);
  return { base: base.sha, head: head.sha, files };
}
// The extension still offers ordinary comparison if a diff would be too
// costly or no line counts are available.
async function lineStats(root, changes, base, head, signal) {
  if (
    !changes.length ||
    changes.reduce((sum, f) => sum + (f.before || 0) + (f.after || 0), 0) >
      64 * 1024 * 1024
  )
    return false;
  const rows = await changedFiles(root, base, head, signal);
  const stats = new Map(rows.map((row) => [row.path, row]));
  if (
    changes.length !== rows.length ||
    !changes.every((f) => stats.get(f.path)?.status === f.status)
  )
    return false;
  for (const file of changes) Object.assign(file, stats.get(file.path));
  return true;
}
async function compareGit(
  root,
  from,
  to,
  signal,
  { lineStats: includeLines = true } = {},
) {
  const [base, head] = await Promise.all([
    treeAt(root, from, signal),
    treeAt(root, to, signal),
  ]);
  const result = diffTrees(base, head);
  try {
    result.lineStats =
      includeLines &&
      (await lineStats(
        root,
        result.files.filter((f) => f.status !== "unchanged"),
        base.sha,
        head.sha,
        signal,
      ));
  } catch {
    signal?.throwIfAborted();
    result.lineStats = false;
  }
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

// The browser cannot submit paths or object IDs for this scan. Only the
// already accepted pair of committed trees supplies file names and IDs.
async function gitImpact(root, blobs, signal) {
  const regular = (e) => /^100(644|755)$/.test(e?.mode);
  const files = Array.from(blobs, ([path, { base, head }]) => ({
    path,
    before: base?.size ?? null,
    after: head?.size ?? null,
    baseRegular: regular(base),
    headRegular: regular(head),
    status:
      base && head && base.mode === head.mode && base.sha === head.sha
        ? "unchanged"
        : "changed",
  }));
  return scanImpact(
    files,
    async (batch) => {
      const ids = batch.map(({ path, side }) =>
        objectId(blobs.get(path)[side].sha),
      );
      const raw = await git(
        root,
        ["cat-file", "--batch"],
        signal,
        5 * 1024 * 1024,
        ids.join("\n") + "\n",
      );
      let at = 0;
      const invalid = "Incomplete Git object data. Reopen the comparison.";
      const result = batch.map(({ size }, i) => {
        const end = raw.indexOf(10, at);
        if (
          end < at ||
          end - at > 100 ||
          raw.toString("ascii", at, end) !== ids[i] + " blob " + size ||
          raw[end + size + 1] !== 10
        )
          throw Error(invalid);
        const data = raw.subarray(end + 1, end + 1 + size);
        at = end + size + 2;
        return data;
      });
      if (at !== raw.length) throw Error(invalid);
      return result;
    },
    signal,
  );
}
module.exports = {
  refs,
  compareGit,
  readBlob,
  reportGit,
  parseChanges,
  gitImpact,
  gitHistory,
};
