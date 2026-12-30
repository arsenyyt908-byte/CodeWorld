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

// Read only static child names. A dynamic lookup, chained call or incomplete
// expression must not silently resolve to a shorter parent path.
const dotChild = /\s*\.\s*([A-Za-z_]\w*)/y;
const bracketChild = /\s*\[\s*(["'])([^"'\r\n/\\]{1,180})\1\s*\]/y;
const namedChild =
  /\s*:\s*(WaitForChild|FindFirstChild)\s*\(\s*(["'])([^"'\r\n/\\]{1,180})\2\s*(,\s*\d+(?:\.\d+)?\s*)?\)/y;
function literalScript(text, start) {
  const nodes = [];
  let offset = start;
  while (nodes.length < 48 && offset - start < 512) {
    dotChild.lastIndex = bracketChild.lastIndex = namedChild.lastIndex = offset;
    const direct = dotChild.exec(text),
      bracket = direct ? null : bracketChild.exec(text);
    const call = direct || bracket ? null : namedChild.exec(text);
    if (!direct && !bracket && !call) break;
    if (call?.[4] && call[1] !== "WaitForChild") return;
    const name = direct?.[1] ?? bracket?.[2] ?? call[3];
    if (
      name === "." ||
      name === ".." ||
      name.includes("\0") ||
      (call && name === "Parent")
    )
      return;
    nodes.push(name);
    offset += (direct || bracket || call)[0].length;
  }
  if (
    !nodes.length ||
    offset - start > 512 ||
    !/^\s*\)/.test(text.slice(offset, offset + 520))
  )
    return;
  return {
    offset,
    spec:
      "@script:script." +
      nodes
        .map((n) => n.replaceAll("%", "%25").replaceAll(".", "%2E"))
        .join("."),
  };
}
export function luaDeps(text, positions) {
  const deps = new Set();
  const record = (spec, at) => {
    if (deps.has(spec)) return;
    deps.add(spec);
    positions?.set(spec, at);
  };
  const tokens =
    /--\[(=*)\[[\s\S]*?(?:\]\1\]|$)|--[^\r\n]*|\[(=*)\[[\s\S]*?(?:\]\2\]|$)|"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|\x60(?:\\.|[^\x60\\])*(?:\x60|$)|\brequire\s*(?:(\()\s*)?(?:"([^"\\\r\n]{1,512})"|'([^'\\\r\n]{1,512})'|(script)\b)/g;
  for (let m; (m = tokens.exec(text)); ) {
    if ((m[4] || m[5] || m[6]) && /[.:]/.test(text[m.index - 1] || ""))
      continue;
    const spec = m[4] || m[5];
    if (spec) {
      if (
        !m[3] ||
        /^\s*\)/.test(text.slice(tokens.lastIndex, tokens.lastIndex + 520))
      )
        record(spec, m.index);
    } else if (m[6] && m[3]) {
      const literal = literalScript(text, tokens.lastIndex);
      if (literal) {
        tokens.lastIndex = literal.offset;
        record(literal.spec, m.index);
      }
    }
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
      } else dir.push(n.replaceAll("%2E", ".").replaceAll("%25", "%"));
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
