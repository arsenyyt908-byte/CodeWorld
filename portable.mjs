// A portable city is a new allowlisted object, never a copy of the live scene.
// Source text, unresolved specifiers, project labels and the file index stay out.
import { importGraph, traceFrom } from "./trace.mjs";
import { folderPage, projectPath, MAX_FILES } from "./scope.mjs";
import { language } from "./language.mjs";

const label = (value, digits) => String(value).padStart(digits, "0");
const validCount = (n) => Number.isSafeInteger(n) && n >= 0 && n < 500000;

function aliases() {
  const root = new Map();
  let count = 0;
  return (path, index) => {
    const segments = path.split("/");
    let tree = root;
    for (let i = 0; i < segments.length - 1; i++) {
      const name = segments[i];
      if (!tree.has(name)) {
        if (++count > 100000)
          throw Error("Too many folders. Choose a smaller directory.");
        tree.set(name, {
          name: "Folder " + label(count, 2),
          children: new Map(),
        });
      }
      const current = tree.get(name);
      segments[i] = current.name;
      tree = current.children;
    }
    segments[segments.length - 1] = "File " + label(index + 1, 4);
    return segments.join("/");
  };
}

export function portableCity(files, options = {}) {
  const visible = options.visible ?? files;
  if (!visible.length || files.length > MAX_FILES || visible.length > MAX_FILES)
    throw Error("Save a city with 1 to 3,500 files. Choose a smaller folder.");
  const redacted = options.names !== true;
  const alias = aliases();
  const map = new Map(),
    groups = new Map();
  const inPage = new Set(files);
  let chars = 0;
  const rows = visible.map((file, i) => {
    const { path, size, lines } = file;
    if (
      !inPage.has(file) ||
      !projectPath(path) ||
      /^[A-Za-z]:/.test(path) ||
      map.has(path) ||
      !validCount(size) ||
      !validCount(lines)
    )
      throw Error("Invalid city entry. Reopen the folder or ZIP.");
    map.set(path, i);
    const display = redacted ? alias(path, i) : path;
    chars += display.length;
    if (chars > 8000000 || display.length > 4096)
      throw Error("File paths are too long. Choose a smaller directory.");
    if (!redacted) return { path: display, lines, size };
    // A group ID preserves matching colors without exporting extensions.
    const group = language(path) || "Other files";
    if (!groups.has(group)) groups.set(group, groups.size + 1);
    return { path: display, lines, size, group: groups.get(group) };
  });
  const graph = importGraph(files, visible);
  const links = visible.map(({ path }) =>
    graph.nodes.get(path).imports.map((target) => map.get(target.path)),
  );
  const portable = {
    links,
    capped: graph.capped,
    subset: visible.length !== files.length || !!options.subset,
    folders: !!options.folders,
    theme: [0, 1, 2, 3].includes(options.theme) ? options.theme : 0,
  };
  if (options.route) {
    const { start, end, cycle } = options.route;
    const direction = options.route.direction === "users" ? "users" : "imports";
    const walk = traceFrom(graph, start, direction);
    if (
      !walk ||
      (cycle && !walk.cycle.length) ||
      (end !== undefined && walk.route(end).length < 2)
    )
      throw Error("No import path between these files on this page.");
    portable.route = {
      start: map.get(start),
      direction,
      ...(cycle
        ? { cycle: true }
        : end !== undefined
          ? { end: map.get(end) }
          : {}),
    };
  } else if (options.focus != null) {
    if (!map.has(options.focus))
      throw Error("The focus file is outside this city.");
    portable.focus = map.get(options.focus);
  }
  return {
    local: true,
    redacted,
    name: redacted ? "Private city" : "Project city",
    files: rows,
    portable,
  };
}

// Rehydrate only the in-memory metadata. Folder navigation does not need a
// file handle and cannot widen the set of files in the original export.
export function openPortable(city) {
  const { files, portable } = city;
  const edges = new Map(
    files.map(({ path }, i) => [
      path,
      portable.links[i].map((target) => files[target].path),
    ]),
  );
  const state = {
    ...city,
    graphLinks: edges,
    folderColors: portable.folders,
    index: { entries: files },
  };
  return portablePage(state, "");
}

export function portablePage(city, scope) {
  const { selection, view } = folderPage(city.index, scope);
  return { ...city, ...view, files: selection };
}

export function savedView(city) {
  const { focus, route } = city.portable;
  const { entries } = city.index;
  return route
    ? {
        route: {
          start: entries[route.start].path,
          direction: route.direction,
          end: entries[route.end]?.path,
          cycle: !!route.cycle,
        },
      }
    : { focus: entries[focus]?.path };
}

// Iterative strongly connected components. A chain of 3,500 towers should
// not need 3,500 nested JS function calls. Self-edges are never exported.
export function cityStats(city) {
  const links = city.portable.links;
  const back = links.map(() => []);
  let count = 0,
    lines = 0;
  for (const [i, list] of links.entries()) {
    for (const j of list) back[j].push(i);
    count += list.length;
    lines += city.files[i].lines;
  }
  const order = [],
    seen = new Set();
  for (let i = 0; i < links.length; i++) {
    if (seen.has(i)) continue;
    seen.add(i);
    const stack = [{ node: i, next: 0 }];
    while (stack.length) {
      const item = stack.at(-1);
      if (item.next === links[item.node].length) {
        order.push(stack.pop().node);
        continue;
      }
      const target = links[item.node][item.next++];
      if (!seen.has(target)) {
        seen.add(target);
        stack.push({ node: target, next: 0 });
      }
    }
  }
  const cycles = new Set();
  let clusters = 0;
  seen.clear();
  while (order.length) {
    const i = order.pop();
    if (seen.has(i)) continue;
    const group = [i];
    seen.add(i);
    for (let at = 0; at < group.length; at++)
      for (const user of back[group[at]])
        if (!seen.has(user)) {
          group.push(user);
          seen.add(user);
        }
    if (group.length > 1) {
      clusters++;
      for (const id of group) cycles.add(id);
    }
  }
  const rows = city.files
    .map((file, i) => ({
      file,
      index: i,
      imports: links[i].length,
      users: back[i].length,
      cycle: cycles.has(i),
    }))
    .sort(
      (a, b) => b.users - a.users || b.imports - a.imports || a.index - b.index,
    );
  return { rows, count, lines, clusters, cyclic: cycles.size };
}
