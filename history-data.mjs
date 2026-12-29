// The portable format stores each path once. Every later step only records
// additions, edits (even with an unchanged size) and removals as [id, null].
import { MAX_FILES, byPath } from "./scope.mjs";

export const MAX_STEPS = 32;
// The Express fixture already stores paths and byte lengths in each frame.
// Keep only the extra row indexes needed to distinguish equal-length edits.
export function sameSizeEdits(before, after, files) {
  const ids = [];
  if (!before) return ids;
  for (const [i, [path, size]] of files.entries()) {
    const current = after.get(path),
      previous = before.get(path);
    if (
      previous &&
      current &&
      previous.size === size &&
      (previous.sha !== current.sha || previous.mode !== current.mode)
    )
      ids.push(i);
  }
  return ids;
}
export function historyWriter(redact = false) {
  const paths = [],
    steps = [],
    ids = new Map(),
    groups = new Map();
  let previous = new Map(),
    characters = 0;
  function number(path) {
    if (ids.has(path)) return ids.get(path);
    if (ids.size >= MAX_FILES)
      throw Error(
        "Over 3,500 distinct paths. Try a smaller folder or fewer snapshots.",
      );
    const id = paths.length;
    ids.set(path, id);
    if (redact) {
      const group = path.includes("/") ? path.slice(0, path.indexOf("/")) : "";
      if (group && !groups.has(group))
        groups.set(
          group,
          "District " + String(groups.size + 1).padStart(2, "0") + "/",
        );
      path =
        (groups.get(group) || "") + "File " + String(id + 1).padStart(4, "0");
    }
    characters += path.length;
    if (characters > 2 * 1024 * 1024)
      throw Error("The paths are too long. Try a smaller folder.");
    paths.push(path);
    return id;
  }
  function append(ref, date, entries) {
    if (steps.length >= MAX_STEPS) throw Error("Too many snapshots.");
    const next = new Map(),
      delta = [];
    for (const file of entries) {
      const id = number(file.path);
      if (next.has(id) || !Number.isSafeInteger(file.size) || file.size < 0)
        throw Error("Invalid Git history entry.");
      next.set(id, file);
      const old = previous.get(id);
      if (
        !old ||
        old.sha !== file.sha ||
        old.mode !== file.mode ||
        old.size !== file.size
      )
        delta.push(id, file.size);
    }
    for (const id of previous.keys()) if (!next.has(id)) delta.push(id, null);
    steps.push(redact ? { delta } : { ref, date, delta });
    previous = next;
  }
  function finish() {
    if (steps.length < 2)
      throw Error(
        "Time Machine needs at least two commits touching this folder. Check the available Git history.",
      );
    if (!paths.length) throw Error("No committed files in these snapshots.");
    return { paths, steps };
  }
  return { append, finish };
}

// Used by both the static table and the WebGL viewer. Source text, blob IDs
// and patch data are never part of the history format.
export function unpackHistory({ paths, steps }) {
  if (paths.length > MAX_FILES || steps.length > MAX_STEPS || steps.length < 2)
    throw Error("Invalid timeline size.");
  const sizes = new Map();
  return steps.map(({ ref, date, delta }, index) => {
    const edits = new Set();
    let added = 0,
      removed = 0,
      modified = 0,
      sameSize = 0;
    for (let i = 0; i < delta.length; i += 2) {
      const file = paths[delta[i]],
        size = delta[i + 1];
      if (
        typeof file !== "string" ||
        edits.has(file) ||
        (size !== null && (!Number.isSafeInteger(size) || size < 0))
      )
        throw Error("Invalid snapshot entry.");
      edits.add(file);
      if (size === null) {
        if (!sizes.delete(file)) throw Error("Unknown removed file.");
        removed++;
      } else {
        if (sizes.has(file)) {
          modified++;
          if (sizes.get(file) === size) sameSize++;
        } else if (index) added++;
        sizes.set(file, size);
      }
    }
    return {
      date: date || "Snapshot " + (index + 1),
      ref: ref || "",
      files: Array.from(sizes),
      edits,
      summary: { added, modified, removed, sameSize },
    };
  });
}

export function stepChanges(frames, index) {
  const current = frames[index],
    before = frames[index - 1]?.sizes || new Map();
  const paths =
    current.edits || new Set([...before.keys(), ...current.sizes.keys()]);
  const rows = [];
  for (const path of paths) {
    const old = before.get(path),
      size = current.sizes.get(path);
    if (!current.edits && size === old) continue;
    const status = !index
      ? "initial"
      : size === undefined
        ? "removed"
        : old === undefined
          ? "added"
          : "modified";
    rows.push({ path, status, before: old, after: size, equal: old === size });
  }
  return rows.sort(byPath);
}

export function changedAt(frames, index, path) {
  if (!index) return false;
  return (
    frames[index].edits?.has(path) ??
    frames[index - 1].sizes.get(path) !== frames[index].sizes.get(path)
  );
}
