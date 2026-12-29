import { api, MAX_FILES, repository } from "./data.mjs";

export const statusNames = ["added", "modified", "removed", "unchanged"];
export const statusColors = {
  added: "#54ffbc",
  modified: "#ffbb52",
  removed: "#ff5158",
  unchanged: "#55769a",
  renamed: "#ba9aff",
  copied: "#61b4ff",
};

export function revision(input) {
  const name = typeof input === "string" ? input.trim() : "";
  // Only names and object IDs, plus HEAD~N for a quick local comparison.
  if (
    !name ||
    name.length > 255 ||
    name.startsWith("-") ||
    name.startsWith("/") ||
    name.endsWith("/") ||
    name.endsWith(".") ||
    name.includes("..") ||
    name.includes("//") ||
    name.includes("@{") ||
    /[\x00-\x20\x7f:\\^?*\[]/.test(name) ||
    (name.includes("~") && !/^HEAD~[1-9]\d{0,4}$/.test(name))
  )
    throw Error("Enter a branch, tag or commit ID.");
  return name;
}

export function objectId(sha) {
  if (typeof sha !== "string" || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(sha))
    throw Error("Missing Git object ID. Try another revision.");
  return sha;
}

function treeMap(tree) {
  if (tree.truncated || tree.partial)
    throw Error("Incomplete tree. Try a smaller project.");
  if (!Array.isArray(tree.tree)) throw Error("Unexpected Git tree.");
  const files = new Map();
  for (const entry of tree.tree) {
    if (entry?.type !== "blob") continue;
    const { path, size, sha } = entry;
    if (
      typeof path !== "string" ||
      !path ||
      files.has(path) ||
      !Number.isSafeInteger(size) ||
      size < 0
    )
      throw Error("Invalid file metadata in Git tree.");
    objectId(sha);
    files.set(path, entry);
    if (files.size > MAX_FILES)
      throw Error("More than 3,500 paths. Try a smaller project.");
  }
  return files;
}

// Compare two complete snapshots, not the merge base or an API's capped patch list.
// No file contents or internal blob IDs are needed in the rendered result.
export function diffTrees(base, head) {
  const a = treeMap(base),
    b = treeMap(head);
  const names = new Set([...a.keys(), ...b.keys()]);
  if (!names.size) throw Error("Both revisions have no files.");
  if (names.size > MAX_FILES)
    throw Error("More than 3,500 distinct paths. Try a smaller project.");
  const counts = { added: 0, modified: 0, removed: 0, unchanged: 0 };
  const files = Array.from(names, (path) => {
    const old = a.get(path),
      current = b.get(path);
    const status = !old
      ? "added"
      : !current
        ? "removed"
        : old.sha !== current.sha || old.mode !== current.mode
          ? "modified"
          : "unchanged";
    counts[status]++;
    return {
      path,
      status,
      before: old?.size ?? null,
      after: current?.size ?? null,
      size: (current || old).size,
    };
  });
  const info = ({ label, sha }) => ({ label, sha: objectId(sha) });
  return { files, comparison: { base: info(base), head: info(head), counts } };
}

export async function publicSnapshot(name, input, signal) {
  const label = revision(input);
  const rows = await api(
    name,
    "commits?sha=" + encodeURIComponent(label) + "&per_page=1",
    signal,
  );
  if (!Array.isArray(rows) || !rows.length)
    throw Error("Revision not found. Check both branch names.");
  const sha = objectId(rows[0]?.sha);
  const treeId = objectId(rows[0].commit?.tree?.sha);
  const result = await api(
    name,
    "git/trees/" + treeId + "?recursive=1",
    signal,
  );
  return { ...result, sha, label };
}

export async function comparePublic(input, base, head, signal) {
  const name = repository(input);
  const a = revision(base),
    b = revision(head);
  const [before, after] = await Promise.all([
    publicSnapshot(name, a, signal),
    publicSnapshot(name, b, signal),
  ]);
  return { name, ...diffTrees(before, after) };
}

export async function branchNames(input, signal) {
  const name = repository(input);
  const rows = await api(name, "branches?per_page=100", signal);
  if (!Array.isArray(rows)) throw Error("Unable to list branches.");
  return rows.map((r) => r?.name).filter((n) => typeof n === "string" && n);
}
