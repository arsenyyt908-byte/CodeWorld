import { api, repository, parseTree } from "./data.mjs";
import { projectPath, publicPage, byPath } from "./scope.mjs";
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

// Resolve only a github.com tree URL. An encoded slash is allowed inside
// the branch component, never as an extra segment in a directory name.
export function folderSpec(input) {
  const match =
    /^(?:https?:\/\/github\.com\/)?([\w.-]+\/[\w.-]+)\/tree\/([^/?#]+)(?:\/([^?#]*))?(?:[?#].*)?$/i.exec(
      input.trim(),
    );
  if (!match) return null;
  let ref, scope;
  try {
    ref = decodeURIComponent(match[2]);
    scope = (match[3] || "")
      .replace(/\/+$/, "")
      .split("/")
      .map((s) => {
        const part = decodeURIComponent(s);
        if (part.includes("/")) throw Error();
        return part;
      })
      .join("/");
  } catch {
    throw Error("Invalid GitHub folder URL.");
  }
  if (!projectPath(ref) || (scope && !projectPath(scope)))
    throw Error("Invalid GitHub folder URL.");
  return { name: repository(match[1]), ref, scope };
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
  const ref = await resolveFolderRef(name, spec.ref, signal);
  return publicScope({ name, ref }, spec.scope, page, signal);
}
