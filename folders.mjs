import { api, repository, parseTree } from "./data.mjs";
import {
  projectPath,
  publicPage,
  byPath,
  MAX_FILES,
  parentOf,
} from "./scope.mjs";
import sample from "./vscode-demo.json" with { type: "json" };

const hash = /^[\da-f]{40}$/i;
let cached;
export async function codeSample(scope = "", page = 1) {
  if (!cached) {
    if (typeof DecompressionStream !== "function")
      throw Error(
        "Update your browser to open the compressed VS Code example.",
      );
    const bytes = Uint8Array.from(atob(sample.files), (c) => c.charCodeAt(0));
    const stream = new Blob([bytes])
      .stream()
      .pipeThrough(new DecompressionStream("gzip"));
    const pairs = await new Response(stream).json();
    if (pairs.length !== sample.count)
      throw Error("Incomplete VS Code example.");
    cached = pairs.map(([path, size]) => ({ path, size })).sort(byPath);
  }
  return publicPage(
    {
      name: sample.name,
      ref: sample.commit,
      treeId: sample.tree,
      sampleTag: sample.tag,
      index: { entries: cached },
    },
    scope,
    page,
  );
}

// Parse the original path before any URL normalization. Only the revision
// component may encode a slash. A path component cannot escape its folder.
function gitPath(input, kind) {
  const match =
    /^(?:https?:\/\/github\.com\/)?([\w.-]+\/[\w.-]+)\/(tree|blob)\/([^/?#]+)(?:\/([^?#]*))?(?:\?([^#]*))?(?:#(.*))?$/i.exec(
      input.trim(),
    );
  if (!match || match[2].toLowerCase() !== kind) return null;
  const raw = match[4] || "";
  let ref, path;
  try {
    ref = decodeURIComponent(match[3]);
    path = (kind === "tree" ? raw.replace(/\/+$/, "") : raw)
      .split("/")
      .map((s) => {
        const part = decodeURIComponent(s);
        if (part.includes("/")) throw Error();
        return part;
      })
      .join("/");
    if (!projectPath(ref) || ((path || kind === "blob") && !projectPath(path)))
      throw Error();
  } catch {
    throw Error(
      kind === "tree"
        ? "Invalid GitHub folder URL."
        : "Invalid GitHub file URL.",
    );
  }
  return {
    name: repository(match[1]),
    ref,
    path,
    query: match[5],
    fragment: match[6],
  };
}

export function folderSpec(input) {
  const parsed = gitPath(input, "tree");
  if (!parsed) return null;
  const { name, ref, path: scope } = parsed;
  return { name, ref, scope };
}

// Keep only GitHub's plain-text switch and a positive, ordered line range.
// Never forward unrelated query strings or arbitrary fragments into a city.
export function sourceFocus(path, fragment, plain) {
  if (!projectPath(path)) return null;
  const m = /^L([1-9]\d{0,8})(?:-L([1-9]\d{0,8}))?$/i.exec(fragment || "");
  let lines = "";
  if (m && (!m[2] || Number(m[2]) >= Number(m[1])))
    lines = "L" + m[1] + (m[2] && m[2] !== m[1] ? "-L" + m[2] : "");
  return { path, lines, plain: plain === "1" };
}

export function fileSpec(input) {
  const parsed = gitPath(input, "blob");
  if (!parsed) return null;
  const { name, ref, path, fragment, query } = parsed;
  return {
    name,
    ref,
    focus: sourceFocus(path, fragment, new URLSearchParams(query).get("plain")),
  };
}

export function sourceLink(name, ref, path, focus) {
  let url =
    "https://github.com/" +
    name +
    "/blob/" +
    ref +
    "/" +
    path.split("/").map(encodeURIComponent).join("/");
  if (focus?.path === path) {
    if (focus.plain) url += "?plain=1";
    if (focus.lines) url += "#" + focus.lines;
  }
  return url;
}

export async function resolveFolderRef(name, ref, signal, expected) {
  if (hash.test(ref)) return ref;
  const rows = await api(
    repository(name),
    "commits?per_page=1" +
      (ref === "HEAD" ? "" : "&sha=" + encodeURIComponent(ref)),
    signal,
  );
  const commit = rows?.[0];
  if (!hash.test(commit?.sha))
    throw Error("Cannot resolve this Git revision. Try a full commit ID.");
  if (expected && commit.commit?.tree?.sha !== expected)
    throw Error(
      "This repository has moved. Rebuild the city before opening a folder.",
    );
  return commit.sha;
}

async function childTrees(name, id, signal) {
  const listing = await api(name, "git/trees/" + id, signal);
  if (!Array.isArray(listing?.tree) || listing.truncated)
    throw Error(
      "Incomplete GitHub folder listing. Open a smaller project locally.",
    );
  const map = new Map();
  for (const e of listing.tree)
    if (
      e?.type === "tree" &&
      projectPath(e.path) &&
      !e.path.includes("/") &&
      hash.test(e.sha)
    )
      map.set(e.path, e.sha);
  return map;
}

async function readTree(name, ref, id, scope, signal) {
  const tree = await api(name, "git/trees/" + id + "?recursive=1", signal);
  const city = { ...parseTree(tree, scope), name, ref };
  if (tree.truncated) {
    const children = await childTrees(name, tree.sha, signal);
    city.index.children = [...children.keys()].map((part) =>
      scope ? scope + "/" + part : part,
    );
    city.index.ids = children;
  }
  return city;
}

export async function fetchCity(name, ref, signal) {
  if (ref !== "HEAD" && !hash.test(ref)) throw Error("Invalid commit ID.");
  return readTree(repository(name), ref, ref, "", signal);
}

export async function publicScope(city, scope, page, signal) {
  if (scope && !projectPath(scope)) throw Error("Invalid folder path.");
  const { index, name } = city;
  if (city.demo || city.sampleTag) return publicPage(city, scope, page);
  const ref = await resolveFolderRef(name, city.ref, signal, city.treeId);
  if (
    index &&
    (scope === (index.prefix || "") ||
      (!index.truncated &&
        (!index.prefix || scope.startsWith(index.prefix + "/"))))
  )
    return publicPage({ ...city, ref }, scope, page);

  // The full tree exceeded the GitHub limit, or this is a direct folder
  // link. Walk only the requested branch without fetching any file blobs.
  let id = ref;
  const parts = scope ? scope.split("/") : [];
  if (parts.length > 32)
    throw Error("Folder link is too deep. Open a local folder instead.");
  let branch = "";
  for (const part of parts) {
    signal.throwIfAborted();
    const available =
      index?.ids && index.prefix === branch
        ? index.ids
        : await childTrees(name, id, signal);
    id = available.get(part);
    if (!id) throw Error("This folder is missing from this revision.");
    branch += (branch ? "/" : "") + part;
  }
  const next = await readTree(name, ref, id, scope, signal);
  return publicPage(next, scope, page);
}

export async function folderURLCity(spec, page, signal) {
  const name = repository(spec.name);
  const { ref, path } = await pathRevision(name, spec, signal);
  return publicScope({ name, ref }, path, page, signal);
}

// In a pasted URL, feature/ui/src may mean the folder src on feature/ui.
// A tree URL can also end at the branch itself. A blob must have a filename.
async function pathRevision(name, spec, signal) {
  const { ref, focus } = spec;
  const path = focus ? focus.path : spec.scope;
  if (
    path &&
    !hash.test(ref) &&
    ref !== "HEAD" &&
    !ref.includes("/") &&
    (!focus || path.includes("/"))
  ) {
    const matches = await api(
      name,
      "git/matching-refs/heads/" + encodeURIComponent(ref),
      signal,
    );
    if (!Array.isArray(matches)) throw Error("Unexpected GitHub branch data.");
    const full = ref + "/" + path;
    let branch;
    for (const item of matches) {
      if (
        !item?.ref?.startsWith("refs/heads/") ||
        item.object?.type !== "commit" ||
        !hash.test(item.object.sha)
      )
        continue;
      const label = item.ref.slice("refs/heads/".length);
      if (!projectPath(label)) continue;
      if (!full.startsWith(label + "/") && (focus || full !== label)) continue;
      if (branch)
        throw Error(
          "Ambiguous branch name. Use a GitHub URL with a full commit ID.",
        );
      branch = {
        ref: item.object.sha,
        path: full.slice(label.length + 1),
      };
    }
    if (branch) return branch;
  }
  return { ref: await resolveFolderRef(name, ref, signal), path };
}

// GitHub file links identify a single tower. Pin its revision before finding
// the page so an advancing branch cannot change the target during navigation.
export async function fileURLCity(spec, signal) {
  const name = repository(spec.name);
  const { ref, path } = await pathRevision(name, spec, signal);
  const parent = parentOf(path);
  let city = await fetchCity(name, ref, signal);
  if (city.index.truncated && parent) {
    signal.throwIfAborted();
    city = await publicScope(city, parent, 1, signal);
  }
  const offset = city.index.entries.findIndex((entry) => entry.path === path);
  if (offset < 0) {
    if (city.index.truncated)
      throw Error(
        "GitHub returned a partial tree without this file. Try opening the project locally.",
      );
    throw Error(
      "File not found at this revision. For branches with slashes, copy a GitHub permalink with Y.",
    );
  }
  const page = 1 + Math.floor(offset / MAX_FILES);
  return {
    ...publicPage(city, city.scope, page),
    sourceFocus: { ...spec.focus, path },
  };
}
