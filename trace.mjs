import { createImportResolver } from "./imports.mjs";
import { byPath } from "./scope.mjs";

// Resolve against the whole loaded page, then apply the display filter.
// Otherwise hiding a .js file could invent an edge to an identically named .ts.
export function importGraph(files, visible = files, snapshot) {
  const paths = new Map(files.map((f) => [f.path, f]));
  const resolve = createImportResolver(paths);
  const nodes = new Map(
    visible.map((f) => [f.path, { file: f, imports: [], users: [] }]),
  );
  let edges = 0,
    capped = 0,
    busiest;
  for (const [path, node] of nodes) {
    let targets;
    if (snapshot) targets = snapshot.get(path) || [];
    else {
      const result = resolve(node.file);
      if (result.capped) capped++;
      targets = Array.from(result.targets, (f) => f.path);
    }
    const seen = new Set();
    for (const target of targets) {
      const other = nodes.get(target);
      if (!other || other === node || seen.has(other)) continue;
      seen.add(other);
      node.imports.push(other.file);
      other.users.push(node.file);
      edges++;
    }
  }
  for (const n of nodes.values()) {
    n.users.sort(byPath);
    n.imports.sort(byPath);
    if (
      !busiest ||
      n.users.length > busiest.users.length ||
      (n.users.length === busiest.users.length &&
        byPath(n.file, busiest.file) < 0)
    )
      busiest = n;
  }
  return { nodes, edges, capped, busiest: busiest?.file };
}

// One breadth-first tree per direction. Keep one predecessor per file even
// in a diamond or a cycle. Only materialize a full route when requested.
export function traceFrom(graph, start, direction = "users") {
  if (!graph.nodes.has(start) || !["users", "imports"].includes(direction))
    return null;
  const queue = [start],
    parents = new Map([[start, null]]);
  const depth = new Map([[start, 0]]);
  let closing;
  for (let i = 0; i < queue.length; i++) {
    const current = queue[i];
    for (const { path } of graph.nodes.get(current)[direction]) {
      if (path === start) closing ??= current;
      if (parents.has(path)) continue;
      parents.set(path, current);
      depth.set(path, depth.get(current) + 1);
      queue.push(path);
    }
  }
  const direct = graph.nodes.get(start)[direction].length;
  const results = queue.slice(1);
  function route(end) {
    // Return edges in actual import order, including in reverse searches.
    if (!parents.has(end)) return [];
    const path = [];
    for (let at = end; at !== null; at = parents.get(at)) path.push(at);
    return direction === "users" ? path : path.reverse();
  }
  const cycle =
    closing === undefined
      ? []
      : direction === "users"
        ? [start, ...route(closing)]
        : [...route(closing), start];
  return {
    start,
    direction,
    direct,
    indirect: results.length - direct,
    results,
    depth,
    parents,
    route,
    cycle,
  };
}
