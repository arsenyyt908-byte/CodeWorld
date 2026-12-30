// Static hints only. Reading a file never evaluates user code or follows a path on disk.
import { luaDeps, luaTarget } from "./language.mjs";
import {
  moduleKind,
  moduleImports,
  moduleIndex,
  localTargets,
} from "./module-imports.mjs";

const js = /\.(jsx?|tsx?|[mc][jt]s|svelte|vue)$/i;
const python = /\.pyi?$/i;
const cpp = /\.(?:[ch](?:pp|\+\+|xx|h|c)?|inl|ipp|m|mm|cu|cuh)$/i;
export const SPEC_LIMIT = 128;
export const scansImports = (path) =>
  js.test(path) ||
  python.test(path) ||
  cpp.test(path) ||
  /\.luau?$/i.test(path) ||
  !!moduleKind(path);

export function sourceDependencies(path, text, positions) {
  const kind = moduleKind(path);
  return kind
    ? moduleImports(kind, text, SPEC_LIMIT, positions)
    : { deps: legacyImports(path, text, positions) };
}

export function sourceImports(path, text) {
  return sourceDependencies(path, text).deps;
}

function legacyImports(path, text, positions) {
  if (/\.luau?$/i.test(path)) return luaDeps(text, positions);
  const found = new Set();
  function add(spec, at) {
    if (
      spec &&
      spec.length <= 512 &&
      found.size < SPEC_LIMIT &&
      !found.has(spec)
    ) {
      found.add(spec);
      positions?.set(spec, at);
    }
  }
  // Retain character offsets and line endings while masking comments.
  const mask = (value) => value.replace(/[^\r\n]/g, " ");
  if (js.test(path)) {
    // Consume comments and unrelated literals in the same pass. A computed
    // argument like require("./" + name) does not describe a static edge.
    const tokens =
      /\/\/[^\r\n]*|\/\*[\s\S]*?(?:\*\/|$)|\x60(?:\\[\s\S]|[^\x60\\])*(?:\x60|$)|"(?:(?:\\.)|[^"\\\r\n])*"|'(?:(?:\\.)|[^'\\\r\n])*'|\b(?:from\s*|import\s*(?!\()|(?:require|import)\s*\(\s*(?=['"][^"'\r\n]{1,512}['"]\s*(?:\)|,)))['"](\.{1,2}(?:\/[^'"\r\n]{0,510})?)['"]/g;
    for (const match of text.matchAll(tokens)) {
      if (match[1])
        add(match[1], match.index + match[0].length - match[1].length - 2);
      if (found.size >= SPEC_LIMIT) break;
    }
  } else if (python.test(path)) {
    // Restrict this to import statements. Keep the leading dots so a module
    // cannot resolve outside the selected project. A colon separates the
    // possibly imported submodule from its fallback module.
    const clean = text
      .replace(
        /"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|#[^\r\n]*|"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'/g,
        mask,
      )
      .replace(/\\\r?\n/g, (s) => " ".repeat(s.length));
    const lines =
      /^[ \t]*(?:from[ \t]+([\w.]+)[ \t]+)?import[ \t]+(?:\(([^)]{1,8192})\)|([^\n\r;]+))/gm;
    for (const match of clean.matchAll(lines)) {
      const [, base, wrapped, bare] = match;
      const names = wrapped || bare;
      let offset =
        match.index + match[0].length - names.length - (wrapped ? 1 : 0);
      for (const name of names.split(",")) {
        const at = offset + name.search(/\S/);
        offset += name.length + 1;
        const item = name.trim().split(/\s+/)[0];
        if (!/^(?:[\w.]+|\*)$/.test(item)) continue;
        add(base ? base + ":" + item : item, at);
        if (found.size >= SPEC_LIMIT) break;
      }
      if (found.size >= SPEC_LIMIT) break;
    }
  } else if (cpp.test(path)) {
    // Only quoted includes, with no preprocessor expansion or system lookup.
    const clean = text.replace(/\/\/[^\r\n]*|\/\*[\s\S]*?(?:\*\/|$)/g, mask);
    for (const m of clean.matchAll(
      /^[ \t]*#[ \t]*include[ \t]*"([^"\r\n]{1,512})"/gm,
    )) {
      add(m[1], m.index);
      if (found.size >= SPEC_LIMIT) break;
    }
  }
  return [...found];
}

function joined(dir, spec) {
  const parts = dir.slice();
  for (const item of spec.split("/")) {
    if (!item || item === ".") continue;
    if (item === "..") {
      if (!parts.length) return;
      parts.pop();
    } else parts.push(item);
  }
  return parts.join("/");
}

function pythonTarget(paths, from, spec) {
  const [base, item] = spec.split(":");
  const dots = base.match(/^\.+/)?.[0].length || 0;
  const parent = from.split("/").slice(0, -1);
  if (dots > parent.length) return;
  const head = dots ? parent.slice(0, parent.length - dots + 1) : [];
  const parts = base.slice(dots).split(".").filter(Boolean);
  const roots = dots ? [head] : [[], ["src"]];
  for (const root of roots) {
    const dir = [...root, ...parts];
    const candidates = item && item !== "*" ? [[...dir, item], dir] : [dir];
    for (const parts of candidates) {
      const name = parts.join("/");
      if (!name) continue;
      for (const end of ["/__init__.py", ".py", "/__init__.pyi", ".pyi"]) {
        const file = paths.get(name + end);
        if (file) return file;
      }
    }
  }
}

// A Go import names a package. Its local files share the same import edge
// budget as all other languages. Consumers build one index per snapshot.
export function createImportResolver(paths) {
  let index;
  return function resolve(file) {
    const deps = file.deps || [],
      targets = new Set(),
      kind = moduleKind(file.path);
    let capped = deps.length >= SPEC_LIMIT;
    for (const spec of deps) {
      const found = kind
        ? localTargets(
            (index ??= moduleIndex(paths)),
            paths,
            file.path,
            spec,
            kind,
            joined,
          )
        : [legacyTarget(paths, file.path, spec)];
      for (const target of found) {
        if (!target || target.path === file.path) continue;
        if (targets.size >= SPEC_LIMIT) {
          capped = true;
          break;
        }
        targets.add(target);
      }
      if (targets.size >= SPEC_LIMIT) {
        capped = true;
        break;
      }
    }
    return { targets, capped };
  };
}

// Re-scan just the open file. The city, reports and editor webview never
// need to store source snippets or per-token offsets for the whole project.
export function importLine(paths, from, to, text) {
  if (!paths.has(from) || !paths.has(to) || from === to) return;
  const positions = new Map();
  const { deps } = sourceDependencies(from, text, positions);
  const resolve = createImportResolver(paths);
  const target = paths.get(to);
  for (const spec of deps) {
    if (!resolve({ path: from, deps: [spec] }).targets.has(target)) continue;
    const offset = positions.get(spec);
    if (Number.isInteger(offset) && offset >= 0 && offset < text.length)
      return 1 + (text.slice(0, offset).match(/\r\n?|\n/g)?.length || 0);
  }
}

export function resolveImport(paths, from, spec) {
  const kind = moduleKind(from);
  if (!kind) return legacyTarget(paths, from, spec);
  const files = localTargets(
    moduleIndex(paths),
    paths,
    from,
    spec,
    kind,
    joined,
  );
  return files.length === 1 ? files[0] : undefined;
}

function legacyTarget(paths, from, spec) {
  if (/\.luau?$/i.test(from)) return luaTarget(paths, from, spec);
  if (python.test(from)) return pythonTarget(paths, from, spec);
  const parent = from.split("/").slice(0, -1);
  if (cpp.test(from)) {
    if (spec.startsWith("/") || spec.includes("\\")) return;
    return paths.get(joined(parent, spec)) || paths.get(joined([], spec));
  }
  if (!/^\.{1,2}(?:\/|$)/.test(spec)) return;
  const request = spec.split(/[?#]/, 1)[0];
  const name = joined(parent, request);
  if (name === undefined) return;
  if (name && !/(?:^|\/)\.{0,2}$/.test(request)) {
    const exact = paths.get(name);
    if (exact) return exact;
    const ext = /\.([mc]?)js$/i.exec(name);
    if (ext) {
      const stem = name.slice(0, -ext[0].length);
      const ts =
        paths.get(stem + "." + ext[1] + "ts") ||
        (!ext[1] && paths.get(stem + ".tsx"));
      if (ts) return ts;
    }
    for (const suffix of [
      ".js",
      ".ts",
      ".tsx",
      ".jsx",
      ".mjs",
      ".cjs",
      ".mts",
      ".cts",
      ".json",
    ]) {
      const file = paths.get(name + suffix);
      if (file) return file;
    }
  }
  const index = (name ? name + "/" : "") + "index";
  for (const suffix of [
    ".js",
    ".ts",
    ".tsx",
    ".jsx",
    ".mjs",
    ".cjs",
    ".mts",
    ".cts",
    ".json",
  ]) {
    const file = paths.get(index + suffix);
    if (file) return file;
  }
}
