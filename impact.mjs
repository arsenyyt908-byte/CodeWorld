// A file can import a different module at the same path in two snapshots.
// Resolve each side independently, even when we read the source only once.
import { byPath, MAX_FILES } from "./scope.mjs";
import { localSource, MAX_SOURCE_BYTES } from "./data.mjs";
import {
  sourceDependencies,
  createImportResolver,
  scansImports,
} from "./imports.mjs";
import { importGraph } from "./trace.mjs";

const sides = ["head", "base"];
const exists = (f, side) => f[side === "base" ? "before" : "after"] !== null;
const sizeOf = (f, side) => f[side === "base" ? "before" : "after"];
const sizeLimit = 64 * 1024 * 1024;
const MAX_BATCH_BYTES = 4 * 1024 * 1024;

export async function scanImpact(
  files,
  readBatch,
  signal,
  progress = () => {},
) {
  signal.throwIfAborted();
  if (files.length > MAX_FILES)
    throw Error("Compare up to 3,500 paths to check impact.");
  const sorted = [...files].sort(byPath),
    paths = { base: new Map(), head: new Map() };
  const data = {},
    requests = [];
  for (const side of sides)
    data[side] = { links: [], scanned: 0, skipped: 0, capped: 0 };
  let total = 0;
  const add = (i, f, side, both = false) => {
    const size = sizeOf(f, side);
    if (!Number.isSafeInteger(size) || size < 0)
      throw Error("Invalid source length.");
    total += size;
    if (total > sizeLimit)
      throw Error(
        "Over 64 MiB of scripts. Compare a smaller project to check impact.",
      );
    requests.push({ i, path: f.path, side, size, both });
  };
  for (const [i, f] of sorted.entries()) {
    const active = [];
    for (const side of sides) {
      if (!exists(f, side)) continue;
      const script = scansImports(f.path);
      if (!localSource(f.path) || f[side + "Regular"] === false) {
        if (script) data[side].skipped++;
        continue;
      }
      paths[side].set(f.path, { id: i, path: f.path });
      if (!script) continue;
      if (sizeOf(f, side) >= MAX_SOURCE_BYTES) {
        data[side].skipped++;
        continue;
      }
      active.push(side);
    }
    if (f.status === "unchanged" && active.length === 2)
      add(i, f, "head", true);
    else for (const side of active) add(i, f, side);
  }
  const decoder = new TextDecoder("utf-8", { fatal: true });
  for (let start = 0; start < requests.length; ) {
    signal.throwIfAborted();
    let end = start,
      length = 0;
    while (
      end < requests.length &&
      end - start < 80 &&
      length + requests[end].size <= MAX_BATCH_BYTES
    )
      length += requests[end++].size;
    const batch = requests.slice(start, end);
    const bytes = await readBatch(batch);
    signal.throwIfAborted();
    if (bytes.length !== batch.length)
      throw Error("Incomplete import data. Reopen the comparison.");
    for (let j = 0; j < batch.length; j++) {
      const { i, path, side, size, both } = batch[j];
      if (bytes[j]?.length !== size)
        throw Error("File changed during the scan. Reopen the comparison.");
      let text;
      if (!bytes[j].includes(0)) {
        try {
          text = decoder.decode(bytes[j]);
        } catch (e) {
          if (!(e instanceof TypeError)) throw e;
        }
      }
      const specs =
        text === undefined ? undefined : sourceDependencies(path, text);
      for (const which of both ? sides : [side]) {
        const snapshot = data[which];
        if (!specs) {
          snapshot.skipped++;
          continue;
        }
        snapshot.scanned++;
        Object.assign(paths[which].get(path), specs);
      }
    }
    progress(end, requests.length);
    start = end;
  }
  signal.throwIfAborted();
  // Package declarations can appear later in the scan. Index each revision
  // independently so renaming a module cannot leak into the other side.
  for (const side of sides) {
    const resolve = createImportResolver(paths[side]);
    for (const file of paths[side].values()) {
      if (!file.deps?.length) continue;
      const { targets, capped } = resolve(file);
      if (capped) data[side].capped++;
      if (targets.size)
        data[side].links.push([
          file.id,
          ...Array.from(targets, (target) => target.id),
        ]);
    }
  }
  return data;
}

// Send numeric adjacency lists across the editor boundary. Neither source
// text nor raw import specifiers are part of the result.
function expand(sorted, snapshot, side) {
  const nodes = sorted.filter((f) => exists(f, side));
  const edges = new Map(
    snapshot.links.map(([from, ...to]) => [
      sorted[from].path,
      to.map((i) => sorted[i].path),
    ]),
  );
  const graph = importGraph(nodes, nodes, edges);
  graph.capped = snapshot.capped;
  return graph;
}

export function testPath(path) {
  return (
    /(?:^|\/)(?:__tests__|tests?|specs?)\//i.test(path) ||
    /(?:^|[./_-])(?:test|spec)(?:[._-]|$)/i.test(path.split("/").pop())
  );
}

function codePath(path) {
  const clean = path.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, " ");
  const runs = clean.match(/`+/g) || [];
  const fence = "`".repeat(
    1 + runs.reduce((n, run) => Math.max(n, run.length), 0),
  );
  return fence + " " + clean + " " + fence;
}

// A bounded, user-initiated copy. No clipboard access during a scan.
export function checklist(items) {
  const lines = ["### Files to check", ""];
  let chars = 0,
    count = 0;
  for (const { file, root, side, depth } of items) {
    const line =
      "- [ ] " +
      codePath(file.path) +
      " → " +
      codePath(root.path) +
      " (" +
      (side === "base" ? "base" : "head") +
      ", " +
      (depth === 1 ? "direct" : depth + " hops") +
      ")";
    if ((chars += line.length) > 64000 || count >= 200) break;
    lines.push(line);
    count++;
  }
  if (count < items.length)
    lines.push(
      "",
      "Showing " + count + " of " + items.length + " matching paths.",
    );
  return { text: lines.join("\n"), count };
}

export function impactModel(files, data) {
  const sorted = [...files].sort(byPath);
  const changed = sorted.filter((f) => f.status !== "unchanged");
  const graphs = {};
  for (const side of sides) graphs[side] = expand(sorted, data[side], side);

  // Multi-source reverse BFS picks the shortest evidence for each unchanged
  // file. Head wins ties across snapshots. Never chain edges across revisions.
  function search(origin = "", revision = "both") {
    const matches = new Map();
    for (const side of sides) {
      if (revision !== "both" && revision !== side) continue;
      const graph = graphs[side];
      const queue = (
        origin ? changed.filter((f) => f.path === origin) : changed
      )
        .filter((f) => graph.nodes.has(f.path))
        .map((file) => ({ file, root: file, depth: 0 }));
      const seen = new Set(queue.map((x) => x.file.path));
      for (let i = 0; i < queue.length; i++) {
        const { file, root, depth } = queue[i];
        for (const user of graph.nodes.get(file.path).users) {
          if (seen.has(user.path)) continue;
          seen.add(user.path);
          const item = { file: user, root, depth: depth + 1, side };
          queue.push(item);
          if (user.status !== "unchanged") continue;
          const previous = matches.get(user.path);
          if (!previous || previous.depth > item.depth)
            matches.set(user.path, item);
        }
      }
    }
    const rows = [...matches.values()].sort(
      (a, b) => a.depth - b.depth || byPath(a.file, b.file),
    );
    const direct = rows.filter((r) => r.depth === 1).length;
    const tests = rows.filter((r) => testPath(r.file.path)).length;
    return { rows, direct, indirect: rows.length - direct, tests };
  }
  return { graphs, changed, search };
}
