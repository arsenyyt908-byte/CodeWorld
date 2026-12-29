import history from "./timeline.json" with { type: "json" };
import { api, parseTree, MAX_FILES } from "./data.mjs";
import { sameSizeEdits } from "./history-data.mjs";
import { objectId } from "./comparison.mjs";

export function sequence(frames) {
  if (frames.length < 2)
    throw Error("Time Machine needs at least two revisions.");
  const all = new Map();
  let previous = new Map();
  for (const frame of frames) {
    const sizes = new Map(frame.files);
    frame.sizes = sizes;
    if (frame.equal) {
      const edits = new Set(frame.equal.map((i) => frame.files[i][0]));
      for (const [path, size] of sizes)
        if (previous.get(path) !== size) edits.add(path);
      for (const path of previous.keys()) if (!sizes.has(path)) edits.add(path);
      frame.edits = edits;
    }
    previous = sizes;
    for (const [path, size] of sizes) {
      all.set(path, Math.max(all.get(path) || 0, size));
      if (all.size > MAX_FILES)
        throw Error("Over 3,500 distinct paths. Try a smaller repository.");
    }
  }
  return {
    frames,
    files: Array.from(all, ([path, size]) => ({ path, size })),
    exact: frames.every((f) => !!f.edits),
  };
}

export async function snapshots(city, signal, progress) {
  if (city.demo) return sequence(history.map((f) => ({ ...f })));
  const commits = await api(city.name, "commits?per_page=12", signal);
  if (!Array.isArray(commits) || commits.length > 12)
    throw Error("Unexpected Git history.");
  const frames = [];
  let previous;
  for (const c of commits.slice().reverse()) {
    signal.throwIfAborted();
    progress(frames.length + 1, commits.length);
    const tree = await api(
      city.name,
      "git/trees/" + objectId(c.commit?.tree?.sha ?? c.sha) + "?recursive=1",
      signal,
    );
    const { files, partial, skipped } = parseTree(tree);
    if (partial || skipped)
      throw Error(
        "This history has incomplete trees. Try a smaller repository.",
      );
    const entries = new Map();
    for (const entry of tree.tree) {
      if (entry.type !== "blob") continue;
      objectId(entry.sha);
      if (
        !Number.isSafeInteger(entry.size) ||
        entry.size < 0 ||
        entries.has(entry.path)
      )
        throw Error("Missing file metadata in Git history.");
      entries.set(entry.path, entry);
    }
    const pairs = files.map((f) => [f.path, f.size]);
    frames.push({
      ref: objectId(c.sha),
      date: c.commit.committer.date.slice(0, 10),
      files: pairs,
      equal: sameSizeEdits(previous, entries, pairs),
    });
    previous = entries;
  }
  return sequence(frames);
}
