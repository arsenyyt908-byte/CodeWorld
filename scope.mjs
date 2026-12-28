// Paths in the index always start at the project root. Filtering a folder
// never changes the identifiers used by source links or import resolution.
export const MAX_FILES = 3500;

export function projectPath(value) {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= 4096 &&
    !/[\x00-\x1f\\]/.test(value) &&
    value.split("/").every((part) => part && part !== "." && part !== "..")
  );
}

export function parentOf(path) {
  return path.slice(0, Math.max(0, path.lastIndexOf("/")));
}

export function byPath(a, b) {
  return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
}

export function folderPage(index, scope = "", page = 1) {
  if (scope !== "" && !projectPath(scope)) throw Error("Invalid folder path.");
  const prefix = scope ? scope + "/" : "";
  const matches = prefix
    ? index.entries.filter((e) => e.path.startsWith(prefix))
    : index.entries;
  if (!matches.length) throw Error("No matching files in this folder.");
  const pages = Math.ceil(matches.length / MAX_FILES);
  if (!Number.isSafeInteger(page) || page < 1 || page > pages)
    throw Error("This page is outside the current folder.");
  const start = (page - 1) * MAX_FILES;
  return {
    selection: matches.slice(start, start + MAX_FILES),
    view: {
      scope,
      page,
      pages,
      total: matches.length,
      partial: !!index.truncated || pages > 1,
    },
  };
}

export function publicPage(city, scope = "", page = 1) {
  const { selection, view } = folderPage(city.index, scope, page);
  return {
    ...city,
    ...view,
    files: selection.map(({ path, size }) => ({ path, size })),
  };
}

// Group file counts in one pass. Unfiltered rows show the next level,
// while a text query can jump to any nested folder in this index.
export function folderRows(index, scope = "", deep = false) {
  const prefix = scope ? scope + "/" : "";
  const groups = new Map();
  for (const { path } of index.entries) {
    if (!path.startsWith(prefix)) continue;
    let slash = path.indexOf("/", prefix.length);
    while (slash !== -1) {
      const key = path.slice(0, slash);
      groups.set(key, (groups.get(key) || 0) + 1);
      if (!deep) break;
      slash = path.indexOf("/", slash + 1);
    }
  }
  // GitHub may omit entire subtrees from a recursive response. The
  // non-recursive listing still allows these folders to be opened.
  if (scope === (index.prefix || ""))
    for (const path of index.children || [])
      if (!groups.has(path)) groups.set(path, 0);
  return Array.from(groups, ([path, count]) => ({ path, count })).sort(
    (a, b) => b.count - a.count || byPath(a, b),
  );
}

export function currentDistrict(path, scope) {
  const local =
    scope && path.startsWith(scope + "/") ? path.slice(scope.length + 1) : path;
  const slash = local.indexOf("/");
  return slash < 0 ? "" : local.slice(0, slash);
}

// A whole page can fall under one top-level folder. In that case the
// first level that actually separates its files makes a useful map.
export function districtBase(files, scope = "") {
  if (files.length < 2) return scope;
  let base = parentOf(files[0].path);
  for (let i = 1; i < files.length && base !== scope; i++) {
    while (base && base !== scope && !files[i].path.startsWith(base + "/"))
      base = parentOf(base);
  }
  return base || scope;
}
