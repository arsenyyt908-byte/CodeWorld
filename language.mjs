import catalog from "./languages.json" with { type: "json" };
export { catalog };
const names = new Map(),
  extensions = new Map();
for (const [name, , exts, files] of catalog) {
  for (const file of files) names.set(file, name);
  for (const ext of exts) {
    if (!extensions.has(ext)) extensions.set(ext, []);
    extensions.get(ext).push(name);
  }
}
const preferred = {
  ".h": "C / C++",
  ".C": "C++",
  ".H": "C++",
  ".m": "Objective-C / MATLAB",
  ".cs": "C#",
  ".rs": "Rust",
  ".gd": "GDScript",
  ".ts": "TypeScript",
  ".tsx": "TSX",
  ".sql": "SQL",
  ".php": "PHP",
  ".sh": "Shell",
  ".pl": "Perl",
  ".md": "Markdown",
  ".txt": "Text",
  ".html": "HTML",
  ".htm": "HTML",
  ".yml": "YAML",
  ".yaml": "YAML",
  ".json": "JSON",
  ".xml": "XML",
  ".rb": "Ruby",
  ".r": "R",
  ".v": "Verilog / V",
  ".mm": "Objective-C++",
  ".fs": "F#",
  ".asm": "Assembly",
  ".ini": "INI",
  ".toml": "TOML",
  ".kt": "Kotlin",
  ".py": "Python",
  ".go": "Go",
  ".js": "JavaScript",
  ".css": "CSS",
  ".bat": "Batchfile",
  ".ps1": "PowerShell",
  ".ejs": "EJS",
  ".dart": "Dart",
  ".swift": "Swift",
  ".zig": "Zig",
  ".jl": "Julia",
  ".scala": "Scala",
  ".ex": "Elixir",
  ".inc": "Include",
  ".mod": "Module",
};
export function language(path) {
  const base = path.slice(path.lastIndexOf("/") + 1);
  if (names.has(base)) return names.get(base);
  for (let i = base.indexOf("."); i >= 0; i = base.indexOf(".", i + 1)) {
    const suffix = base.slice(i),
      ext = extensions.has(suffix) ? suffix : suffix.toLowerCase();
    if (preferred[ext]) return preferred[ext];
    const list = extensions.get(ext);
    if (list) return list.slice(0, 3).join(" / ");
  }
  return null;
}

export function luaDeps(text) {
  const deps = new Set();
  // Skip ordinary strings, long bracket literals and comments before matching require.
  const tokens =
    /--\[(=*)\[[\s\S]*?\]\1\]|--[^\r\n]*|\[(=*)\[[\s\S]*?\]\2\]|"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|\brequire\s*(?:\(\s*)?(?:"([^"\r\n]{1,512})"|'([^'\r\n]{1,512})'|(script(?:\.[A-Za-z_]\w*)+))/g;
  for (const m of text.matchAll(tokens)) {
    const spec = m[3] || m[4];
    if (spec) deps.add(spec);
    if (m[5]) deps.add("@script:" + m[5]);
    if (deps.size >= 128) break;
  }
  return [...deps];
}
export function luaTarget(paths, from, spec) {
  let dir = from.split("/").slice(0, -1);
  if (spec.startsWith("@script:")) {
    const nodes = spec.slice(8).split(".").slice(1);
    if (!/(^|\/)init\.(lua|luau)$/i.test(from))
      dir.push(
        from
          .split("/")
          .pop()
          .replace(/(?:\.(client|server))?\.(lua|luau)$/i, ""),
      );
    for (const n of nodes) {
      if (n === "Parent") {
        if (!dir.length) return;
        dir.pop();
      } else dir.push(n);
    }
    return find(dir.join("/"));
  }
  const relative = /^\.\.?\//.test(spec);
  const parts = relative ? dir : [];
  const module =
    spec.includes("/") || /\.luau?$/i.test(spec)
      ? spec
      : spec.replaceAll(".", "/");
  for (const part of module.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (!parts.length) return;
      parts.pop();
    } else parts.push(part);
  }
  return (
    find(parts.join("/")) ||
    (!relative && dir.length ? find(dir.join("/") + "/" + module) : undefined)
  );
  function find(key) {
    for (const ext of from.toLowerCase().endsWith(".luau")
      ? ["", ".luau", ".lua", "/init.luau", "/init.lua"]
      : ["", ".lua", ".luau", "/init.lua", "/init.luau"]) {
      const f = paths.get(key + ext);
      if (f && /\.luau?$/i.test(key + ext)) return f;
    }
  }
}
