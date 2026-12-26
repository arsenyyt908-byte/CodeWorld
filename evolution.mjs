import history from "./timeline.json" with { type: "json" };
import { api, parseTree, MAX_FILES } from "./data.mjs";

export function sequence(frames) {
  if (frames.length < 2)
    throw Error("Time Machine needs at least two revisions.");
  const all = new Map();
  for (const frame of frames) {
    const sizes = new Map(frame.files);
    frame.sizes = sizes;
    for (const [path, size] of sizes) {
      all.set(path, Math.max(all.get(path) || 0, size));
      if (all.size > MAX_FILES)
        throw Error("Over 3,500 distinct paths. Try a smaller repository.");
    }
  }
  return { frames, files: Array.from(all, ([path, size]) => ({ path, size })) };
}

export async function snapshots(city, signal, progress) {
  if (city.demo) return sequence(history.map((f) => ({ ...f })));
  const commits = await api(city.name, "commits?per_page=12", signal);
  const frames = [];
  for (const c of commits.slice().reverse()) {
    signal.throwIfAborted();
    progress(frames.length + 1, commits.length);
    const tree = await api(
      city.name,
      "git/trees/" + c.sha + "?recursive=1",
      signal,
    );
    const { files, partial } = parseTree(tree);
    if (partial)
      throw Error(
        "This history has incomplete trees. Try a smaller repository.",
      );
    frames.push({
      ref: c.sha,
      date: c.commit.committer.date.slice(0, 10),
      files: files.map((f) => [f.path, f.size]),
    });
  }
  return sequence(frames);
}
