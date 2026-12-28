import { language, luaDeps, luaTarget } from "./language.mjs";
import { projectPath, publicPage, byPath, folderPage } from "./scope.mjs";
export { MAX_FILES } from "./scope.mjs";
export const MAX_LINKS = 430;
export function repository(value) {
  const name = value
    .trim()
    .replace(/^https?:\/\/github\.com\//i, "")
    .split(/[?#]/, 1)[0]
    .replace(/\/+$/, "")
    .replace(/\.git$/i, "");
  if (
    !/^[\w.-]+\/[\w.-]+$/.test(name) ||
    name.split("/").some((x) => /^\.+$/.test(x))
  )
    throw Error("Enter owner/repo or a GitHub repository URL.");
  return name;
}

export function parseTree(tree, prefix = "") {
  if (
    !Array.isArray(tree?.tree) ||
    !/^[0-9a-f]{40,64}$/i.test(tree.sha) ||
    (prefix && !projectPath(prefix))
  )
    throw Error("Unexpected repository data.");
  const entries = [];
  let skipped = 0;
  for (const entry of tree.tree) {
    if (entry?.type !== "blob") continue;
    if (!projectPath(entry.path)) {
      skipped++;
      continue;
    }
    entries.push({
      path: prefix ? prefix + "/" + entry.path : entry.path,
      size: Number.isSafeInteger(entry.size) && entry.size > 0 ? entry.size : 0,
    });
  }
  if (!entries.length) throw Error("This revision has no files.");
  const index = {
    entries: entries.sort(byPath),
    prefix,
    truncated: Boolean(tree.truncated),
  };
  return publicPage({ index, treeId: tree.sha, skipped }, prefix);
}

export async function api(name, path, signal) {
  return request("repos/" + name + "/" + path, signal);
}
async function request(endpoint, signal) {
  const timeout = AbortSignal.timeout(20000);
  try {
    const r = await fetch("https://api.github.com/" + endpoint, {
      signal: AbortSignal.any([signal, timeout]),
      credentials: "omit",
    });
    if (
      (r.status === 403 || r.status === 429) &&
      r.headers?.get("x-ratelimit-remaining") === "0"
    ) {
      const after =
        Number(r.headers.get("x-ratelimit-reset")) * 1000 - Date.now();
      const wait =
        Number.isFinite(after) && after > 0 && after <= 86400000
          ? " Try again in about " + Math.ceil(after / 60000) + " min."
          : " Try again later.";
      throw Error(
        "GitHub request limit reached." +
          wait +
          " You can still open a local folder or demo.",
      );
    }
    if (!r.ok)
      throw Error(
        {
          404: endpoint.startsWith("users/")
            ? "GitHub profile not found."
            : "Repository or revision not found. Check the URL and public access.",
          403: "GitHub denied access or the request limit was reached.",
          429: "GitHub rate limit reached. Try again later.",
          409: "This Git repository has no commits.",
        }[r.status] || "GitHub returned HTTP " + r.status + ". Try again.",
      );
    return await r.json();
  } catch (error) {
    if (timeout.aborted)
      throw Error("GitHub timed out. Try again or open a local folder.");
    if (error instanceof TypeError)
      throw Error(
        "Cannot reach GitHub. Check your connection or open a local folder.",
      );
    throw error;
  }
}

export async function profile(input, signal) {
  const login = input
    .trim()
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/^@/, "")
    .replace(/[?#].*$/, "")
    .replace(/\/+$/, "");
  if (!/^[a-z0-9][a-z0-9-]{0,38}$/i.test(login)) return null;
  const files = [],
    seen = new Set();
  let partial = false;
  for (let page = 1; page <= 35; page++) {
    const rows = await request(
      "users/" +
        login +
        "/repos?type=owner&sort=full_name&per_page=100&page=" +
        page,
      signal,
    );
    if (!Array.isArray(rows)) throw Error("Unexpected GitHub profile data.");
    for (const row of rows) {
      if (row.private || !/^[\w.-]+$/.test(row.name) || seen.has(row.name))
        continue;
      seen.add(row.name);
      files.push({
        path: row.name,
        language: row.language || "Unclassified",
        size: row.size * 1024,
        stars: row.stargazers_count,
        forks: row.forks_count,
      });
    }
    if (rows.length < 100) break;
    partial = page === 35;
  }
  if (!files.length) throw Error("No public repositories on this profile.");
  return { profile: true, name: "@" + login, files, partial };
}

export function groupBy(files, key) {
  const groups = new Map();
  for (const file of files) {
    const k = key(file);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(file);
  }
  return groups;
}

const skip = /(^|\/)(node_modules|\.git|dist|build|vendor|\.venv)\//;
export function readSource(path, size, text) {
  let lines = 0;
  if (text) {
    lines = 1;
    for (let i = 0; i < text.length; i++)
      if (text[i] === "\n" || (text[i] === "\r" && text[i + 1] !== "\n"))
        lines++;
    if (/[\r\n]$/.test(text)) lines--;
  }
  const deps = /\.luau?$/i.test(path) ? luaDeps(text) : new Set();
  if (/\.(jsx?|tsx?|mjs|cjs|mts|cts|svelte|vue)$/i.test(path)) {
    for (const match of text.matchAll(
      /\b(?:from\s*|import\s*(?:\(\s*)?|require\s*\(\s*)['"](\.\.?\/[^'"\r\n]{1,512})['"]/g,
    )) {
      deps.add(match[1]);
      if (deps.size >= 128) break;
    }
  }
  return { path, size, lines, deps: [...deps] };
}

export async function indexFolder(files, signal, progress) {
  const entries = [];
  let skipped = 0;
  for (const file of files) {
    signal.throwIfAborted();
    const path = file.webkitRelativePath.split("/").slice(1).join("/");
    if (!projectPath(path) || skip.test(path) || !language(path)) continue;
    if (file.size >= 500000) {
      skipped++;
      continue;
    }
    entries.push({ file, path });
  }
  if (!entries.length)
    throw Error("No supported source files under 500 KB in this folder.");
  const index = {
    entries: entries.sort(byPath),
    skipped,
    name: files[0].webkitRelativePath.split("/")[0],
  };
  return localPage(index, "", 1, signal, progress);
}

export async function localPage(index, scope, page, signal, progress) {
  const { selection: selected, view } = folderPage(index, scope, page);
  let skipped = index.skipped;
  const data = [];
  for (let i = 0; i < selected.length; i += 8) {
    signal.throwIfAborted();
    const batch = await Promise.all(
      selected.slice(i, i + 8).map(async ({ file, path }) => {
        try {
          const text = await file.text();
          if (!text.includes("\0")) return readSource(path, file.size, text);
        } catch {
          /* inaccessible or deleted since selection */
        }
        skipped++;
        return null;
      }),
    );
    signal.throwIfAborted();
    data.push(...batch.filter(Boolean));
    if (i % 80 === 0)
      progress(Math.min(i + 8, selected.length), selected.length);
  }
  if (!data.length) throw Error("Could not read the selected files.");
  return {
    name: index.name,
    files: data,
    ...view,
    skipped,
    local: true,
    index,
  };
}

export function resolveImport(paths, from, spec) {
  if (/\.luau?$/i.test(from)) return luaTarget(paths, from, spec);
  const parts = from.split("/");
  parts.pop();
  for (const item of spec.split(/[?#]/, 1)[0].split("/")) {
    if (!item || item === ".") continue;
    if (item === "..") {
      if (!parts.length) return;
      parts.pop();
    } else parts.push(item);
  }
  const name = parts.join("/");
  for (const ext of [
    "",
    ".js",
    ".ts",
    ".tsx",
    ".jsx",
    ".mjs",
    ".cjs",
    "/index.js",
    "/index.ts",
    "/index.tsx",
    "/index.jsx",
  ]) {
    const file = paths.get(name + ext);
    if (file) return file;
  }
}
