// Small source recognizers for local project links. Never run a compiler,
// import a module or treat a reported path as permission to read it.
const kinds = new Map(
  Object.entries({
    go: "go",
    cs: "cs",
    java: "java",
    kt: "kotlin",
    kts: "kotlin",
    rs: "rust",
    dart: "dart",
    gd: "godot",
    zig: "zig",
    rb: "ruby",
    php: "php",
    css: "css",
    scss: "sass",
    sass: "sass",
    html: "html",
    htm: "html",
  }),
);
export function moduleKind(path) {
  if (path === "go.mod" || path.endsWith("/go.mod")) return "module";
  const dot = path.lastIndexOf(".");
  return dot < 0 ? undefined : kinds.get(path.slice(dot + 1).toLowerCase());
}
const word = /^[A-Za-z_][A-Za-z0-9_]*$/;
const single = /[ \t\r\f\v]+|\n|[A-Za-z_][A-Za-z0-9_]*|::|[^\n]/gy;
const style = (kind) => kind === "css" || kind === "sass";
const jvm = (kind) => kind === "kotlin" || kind === "java";

// Tokenize one source at a time. Comments and literals are recognized before
// keywords, including Rust raw strings and nested comments. A line separator
// matters to Ruby, Go and GDScript. Non-literal arguments never become links.
function tokens(text, kind, offsets) {
  const result = [];
  function push(value, offset) {
    result.push(value);
    offsets?.push(offset);
  }
  const hash = kind === "godot" || kind === "ruby" || kind === "php";
  const slash = kind !== "godot" && kind !== "ruby" && kind !== "css";
  const nested = kind === "rust" || kind === "kotlin" || kind === "dart";
  const triple = kind === "godot" || kind === "dart" || jvm(kind);
  const match = new RegExp(single);
  for (let i = 0; i < text.length; ) {
    const c = text[i],
      pair = text.slice(i, i + 2);
    if ((hash && c === "#") || (slash && pair === "//")) {
      const end = text.indexOf("\n", i + 1);
      if (end < 0) break;
      i = end;
      continue;
    }
    if (
      pair === "/*" &&
      kind !== "ruby" &&
      kind !== "godot" &&
      kind !== "zig"
    ) {
      let depth = 1;
      i += 2;
      while (i < text.length && depth) {
        if (text[i] === "*" && text[i + 1] === "/") {
          depth--;
          i += 2;
        } else if (nested && text[i] === "/" && text[i + 1] === "*") {
          depth++;
          i += 2;
        } else i++;
      }
      continue;
    }
    if (kind === "zig" && pair === "\\\\") {
      const end = text.indexOf("\n", i + 2);
      if (end === -1) break;
      i = end;
      continue;
    }
    if (kind === "rust" && (c === "r" || pair === "br")) {
      const begin = i + (c === "r" ? 1 : 2);
      let at = begin;
      while (text[at] === "#") at++;
      if (text[at] === '"') {
        const term = '"' + text.slice(begin, at),
          end = text.indexOf(term, at + 1);
        if (end < 0) break;
        push("?", i);
        i = end + term.length;
        continue;
      }
    }
    if (c === '"' || c === "'" || c === "\x60") {
      if (
        kind === "rust" &&
        c === "'" &&
        text[i + 2] !== "'" &&
        text[i + 1] !== "\\"
      ) {
        push("'", i);
        i++;
        continue;
      }
      if (triple && text.startsWith(c.repeat(3), i)) {
        const end = text.indexOf(c.repeat(3), i + 3);
        if (end < 0) break;
        push("?", i);
        i = end + 3;
        continue;
      }
      const start = i++;
      while (i < text.length && text[i] !== c) {
        if (text[i] === "\\" && c !== "\x60") i += 2;
        else i++;
      }
      if (i >= text.length) break;
      push(i - start > 513 ? "?" : text.slice(start, i + 1), start);
      i++;
      continue;
    }
    match.lastIndex = i;
    const val = match.exec(text)[0];
    i = match.lastIndex;
    if (val === "\n") {
      if (result.at(-1) !== "\n") push(val, i - val.length);
    } else if (val.trim()) push(val, i - val.length);
  }
  return result;
}
function literal(token, kind) {
  if (!token) return;
  const c = token[0];
  if (
    c !== '"' &&
    !(
      c === "'" &&
      ["dart", "godot", "ruby", "php", "css", "sass"].includes(kind)
    ) &&
    !(kind === "go" && c === "\x60")
  )
    return;
  const value = token.slice(1, -1);
  if (!value || value.length > 512 || /[\x00-\x1f\\]/.test(value)) return;
  if (
    (kind === "dart" || kind === "php" || kind === "sass") &&
    value.includes("$")
  )
    return;
  if (kind === "ruby" && c === '"' && /#(?:\{|@|\$)/.test(value)) return;
  return value;
}
const skipNL = (a, i) => {
  while (a[i] === "\n") i++;
  return i;
};
const endLine = (t) => !t || t === "\n" || t === ";";
function goImports(a, add) {
  for (let i = 0; i < a.length; i++)
    if (a[i] === "import") {
      let j = skipNL(a, i + 1),
        group = a[j] === "(";
      if (group) j++;
      do {
        j = skipNL(a, j);
        if (a[j] === ")") break;
        if (a[j] === "." || word.test(a[j] || "")) j++;
        const path = literal(a[j], "go");
        if (!path || !(endLine(a[j + 1]) || (group && a[j + 1] === ")"))) break;
        add(path, j);
        j++;
        if (a[j] === ";") j++;
      } while (group && j < a.length);
      i = Math.max(i, j - 1);
    }
}
// A bare using opens a namespace, which is not a dependency on every
// source file in it. Limit C# links to static imports and explicit aliases.
function csImports(a, add) {
  let namespace;
  for (let i = 0; i < a.length; i++) {
    const declaration = a[i] === "namespace";
    if (!declaration && a[i] !== "using") continue;
    let j = i + 1;
    if (!declaration) {
      if (a[j] === "static") j++;
      else if (word.test(a[j] || "") && a[j + 1] === "=") j += 2;
      else continue;
      if (a[j] === "global" && a[j + 1] === "::") j += 2;
    }
    const parts = [];
    while (word.test(a[j] || "") && parts.length < 64) {
      parts.push(a[j++]);
      if (a[j] !== ".") break;
      j++;
    }
    const target = parts.join(".");
    if (!target || target.length > 512) continue;
    if (declaration) {
      if (namespace) return;
      const end = skipNL(a, j);
      if (a[end] === ";" || a[end] === "{") namespace = target;
    } else if (a[j] === ";") add(target, i);
  }
  return namespace;
}
function jvmImports(a, kind, add) {
  let namespace;
  for (let i = 0; i < a.length; i++) {
    const directive = a[i];
    if (directive !== "package" && directive !== "import") continue;
    let j = i + 1;
    const member =
      a[j] === "static" && kind === "java" && directive === "import";
    if (member) j++;
    const parts = [];
    while (word.test(a[j] || "")) {
      parts.push(a[j++]);
      if (a[j] !== ".") break;
      if (a[j + 1] === "*") {
        parts.push("*");
        j += 2;
        break;
      }
      j++;
    }
    if (a[j] === "as" && kind === "kotlin" && word.test(a[j + 1] || "")) j += 2;
    if (!parts.length || !endLine(a[j])) continue;
    if (directive === "package") {
      if (parts.join(".").length <= 512 && !parts.includes("*"))
        namespace = parts.join(".");
    } else {
      if (member) parts.pop();
      if (parts.length && !parts.includes("*")) add(parts.join("."), i);
    }
    i = j - 1;
  }
  return namespace;
}
function rustImports(a, add) {
  let depth = 0;
  for (let i = 0; i < a.length; i++) {
    const t = a[i];
    if (t === "{") depth++;
    if (t === "}") depth = Math.max(0, depth - 1);
    if (
      t === "mod" &&
      !depth &&
      word.test(a[i + 1] || "") &&
      a[i + 2] === ";"
    ) {
      let j = i - 1;
      if (a[j] === "pub") j--;
      else if (a[j] === ")" && a[j - 2] === "(" && a[j - 3] === "pub") j -= 4;
      while (a[j] === "\n") j--;
      if (
        a[j] === "]" &&
        a[j - 3] === "path" &&
        a[j - 2] === "=" &&
        a[j - 4] === "[" &&
        a[j - 5] === "#"
      ) {
        const value = literal(a[j - 1], "rust");
        if (value) add("path:" + value, j - 1);
      } else add("mod:" + a[i + 1], i);
    }
    if (
      t === "use" &&
      ["crate", "self", "super"].includes(a[i + 1]) &&
      a[i + 2] === "::"
    ) {
      const p = [a[i + 1]];
      let j = i + 2;
      while (a[j] === "::" && word.test(a[j + 1] || "") && p.length < 64) {
        p.push(a[j + 1]);
        j += 2;
      }
      if (
        p.length >= 2 &&
        (endLine(a[j]) ||
          a[j] === "as" ||
          (a[j] === "::" && ["*", "{"].includes(a[j + 1])))
      )
        add("use:" + p.join("/"), i);
      i = j - 1;
    }
  }
}

function directives(a, kind, add) {
  const str = (i) => literal(a[i], kind);
  for (let i = 0; i < a.length; i++) {
    const key = a[i];
    if (kind === "godot") {
      if (key === "extends") add(str(i + 1), i + 1);
      if (
        (key === "preload" || key === "load") &&
        a[i + 1] === "(" &&
        a[i - 1] !== "."
      ) {
        const j = skipNL(a, i + 2);
        if (a[skipNL(a, j + 1)] === ")") add(str(j), j);
      }
    } else if (kind === "zig") {
      if (key === "@" && a[i + 1] === "import" && a[i + 2] === "(") {
        const j = skipNL(a, i + 3);
        if (a[skipNL(a, j + 1)] === ")") add(str(j), j);
      }
    } else if (kind === "dart") {
      if (
        ["import", "export", "part"].includes(key) &&
        [";", "deferred", "as", "show", "hide"].includes(a[i + 2])
      )
        add(str(i + 1), i + 1);
    } else if (kind === "ruby") {
      if (key !== "require_relative" || !endLine(a[i - 1])) continue;
      let j = i + 1;
      const paren = a[j] === "(";
      if (paren) j = skipNL(a, j + 1);
      if (paren ? a[skipNL(a, j + 1)] === ")" : endLine(a[j + 1]))
        add(str(j), j);
    } else if (kind === "php") {
      if (!/^(?:require|include)(?:_once)?$/i.test(key)) continue;
      let j = skipNL(a, i + 1);
      const paren = a[j] === "(";
      if (paren) j = skipNL(a, j + 1);
      const anchored = a[j]?.toUpperCase() === "__DIR__" && a[j + 1] === ".";
      if (anchored) j = skipNL(a, j + 2);
      const value = str(j);
      if (!value) continue;
      let end = skipNL(a, j + 1);
      if (paren) {
        if (a[end] !== ")") continue;
        end = skipNL(a, end + 1);
      }
      if (a[end] && a[end] !== ";" && !(a[end] === "?" && a[end + 1] === ">"))
        continue;
      if (anchored && value[0] !== "/") continue;
      add(anchored ? "." + value : value, j);
    } else if (style(kind) && key === "@") {
      const rule = a[i + 1];
      if (
        rule !== "import" &&
        !(kind === "sass" && (rule === "use" || rule === "forward"))
      )
        continue;
      const j = skipNL(a, i + 2);
      if (rule === "import" && a[j] === "url" && a[j + 1] === "(") {
        const k = skipNL(a, j + 2);
        if (str(k) && a[skipNL(a, k + 1)] === ")") add(str(k), k);
        else {
          let value = "",
            p = k;
          while (
            p < a.length &&
            value.length <= 512 &&
            /^[a-zA-Z0-9_./?#&=+-]+$/.test(a[p])
          )
            value += a[p++];
          if (a[skipNL(a, p)] === ")" && !value.startsWith("//")) add(value, k);
        }
      } else add(str(j), j);
    }
  }
}

// Inspect only literal script sources and linked stylesheets. Ignore body
// text in raw-text elements, comments, inline JS and event handlers.
function htmlImports(text, add) {
  const tags = /<!--|<([a-zA-Z][\w:-]*)\b/g;
  for (let match; (match = tags.exec(text)); ) {
    if (match[0] === "<!--") {
      const close = text.indexOf("-->", tags.lastIndex);
      if (close < 0) break;
      tags.lastIndex = close + 3;
      continue;
    }
    const name = match[1].toLowerCase();
    let j = tags.lastIndex;
    for (; j < text.length && text[j] !== ">"; j++) {
      if (text[j] !== '"' && text[j] !== "'") continue;
      j = text.indexOf(text[j], j + 1);
      if (j < 0) return;
    }
    if (j === text.length) break;
    if ((name === "link" || name === "script") && j - tags.lastIndex < 8192) {
      const attrs = new Map();
      const input = text.slice(tags.lastIndex, j);
      // A sticky scan consumes boolean attributes in one pass and never
      // reinterprets text inside a quoted value as another attribute.
      const attr =
        /\s+([^\s"'=/<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>\x60]+)))?/y;
      for (let part; (part = attr.exec(input)); ) {
        const key = part[1].toLowerCase();
        if (!attrs.has(key))
          attrs.set(key, {
            value: part[2] ?? part[3] ?? part[4] ?? "",
            offset: tags.lastIndex + part.index + part[0].search(/\S/),
          });
      }
      const link =
        name === "script"
          ? attrs.get("src")
          : attrs
                .get("rel")
                ?.value.toLowerCase()
                .split(/\s+/)
                .includes("stylesheet")
            ? attrs.get("href")
            : undefined;
      if (link) add(link.value, link.offset);
    }
    tags.lastIndex = j + 1;
    if (["script", "style", "textarea", "title"].includes(name)) {
      const end = new RegExp("</" + name + "\\s*>", "ig");
      end.lastIndex = j + 1;
      if (!end.exec(text)) break;
      tags.lastIndex = end.lastIndex;
    }
  }
}

export function moduleImports(kind, text, limit, positions) {
  const deps = new Set();
  // Only the currently opened source needs token positions.
  const offsets = positions && kind !== "html" ? [] : undefined;
  const add = (spec, at) => {
    if (spec && spec.length <= 512 && deps.size < limit && !deps.has(spec)) {
      deps.add(spec);
      positions?.set(spec, offsets ? offsets[at] : at);
    }
  };
  let namespace;
  if (kind === "html") htmlImports(text, add);
  else if (kind === "module") {
    const match =
      /^[ \t]*module[ \t]+(?:"([^"\\\r\n]+)"|([^\s"]+))[ \t]*(?:\/\/[^\r\n]*)?\r?$/m.exec(
        text,
      );
    const name = match?.[1] || match?.[2];
    if (name && name.length <= 512 && validModule(name)) namespace = name;
  } else {
    const a = tokens(text, kind, offsets);
    if (kind === "go") goImports(a, add);
    else if (jvm(kind)) namespace = jvmImports(a, kind, add);
    else if (kind === "cs") namespace = csImports(a, add);
    else if (kind === "rust") rustImports(a, add);
    else directives(a, kind, add);
  }
  return { deps: [...deps], ...(namespace ? { namespace } : {}) };
}
const validModule = (name) =>
  !/[\\:\s]/.test(name) &&
  !name.split("/").some((s) => !s || s === "." || s === "..");

function moduleFile(paths, from, spec, kind, join) {
  if (spec.startsWith("/") || spec.includes("\\")) return;
  let dir = from.split("/").slice(0, -1);
  if (kind === "godot" && spec.startsWith("res://")) {
    spec = spec.slice(6);
    while (dir.length && !paths.has([...dir, "project.godot"].join("/")))
      dir.pop();
    if (!validModule(spec)) return;
  }
  if (/^[a-zA-Z]+:/.test(spec)) return;
  if (kind === "html" || style(kind)) spec = spec.split(/[?#]/, 1)[0];
  if (!spec || spec.includes("\0")) return;
  const name = join(dir, spec);
  if (!name) return;
  if (kind === "ruby") return paths.get(name) || paths.get(name + ".rb");
  if (kind === "zig" && !name.endsWith(".zig")) return;
  if (kind === "sass") {
    const parts = name.split("/"),
      stem = parts.pop(),
      root = parts.length ? parts.join("/") + "/" : "";
    const explicit = /\.(?:s[ac]ss|css)$/i.test(name);
    const suffixes = explicit ? [""] : [".scss", ".sass", ".css"];
    const candidates = new Set();
    for (const suffix of suffixes)
      for (const file of [name + suffix, root + "_" + stem + suffix])
        if (paths.has(file)) candidates.add(paths.get(file));
    if (!explicit && !candidates.size)
      for (const suffix of suffixes)
        for (const index of ["/_index", "/index"]) {
          const file = paths.get(name + index + suffix);
          if (file) candidates.add(file);
        }
    // Do not choose between two extensions or a file and its partial.
    return candidates.size === 1 ? candidates.values().next().value : undefined;
  }
  return paths.get(name);
}
function rustFile(paths, from, spec, join) {
  const dir = from.split("/"),
    base = dir.pop().slice(0, -3);
  if (spec.startsWith("path:"))
    return moduleFile(paths, from, spec.slice(5), "rust", join);
  if (!["lib", "main", "mod"].includes(base)) dir.push(base);
  let names;
  if (spec.startsWith("mod:")) names = [spec.slice(4)];
  else if (spec.startsWith("use:")) {
    names = spec.slice(4).split("/");
    if (names[0] === "crate") {
      names.shift();
      while (
        dir.length &&
        !["main.rs", "lib.rs"].some((n) => paths.has([...dir, n].join("/")))
      )
        dir.pop();
      if (!dir.length && !paths.has("lib.rs") && !paths.has("main.rs")) return;
    } else if (names[0] === "self") names.shift();
    else
      while (names[0] === "super") {
        if (!dir.length) return;
        names.shift();
        dir.pop();
      }
  } else return;
  while (names.length) {
    const n = [...dir, ...names].join("/");
    const flat = paths.get(n + ".rs"),
      sub = paths.get(n + "/mod.rs");
    if (flat || sub) return flat && sub ? undefined : flat || sub;
    names.pop();
  }
}

// Index once, before applying any display filters. Duplicate qualified
// names and nested modules must not accidentally point to a different file.
export function moduleIndex(paths) {
  const types = new Map(),
    packages = new Map(),
    roots = new Map();
  for (const [path, file] of paths) {
    const namespace = file?.namespace;
    const kind = moduleKind(path);
    const dir = path.slice(0, path.lastIndexOf("/") + 1);
    if ((jvm(kind) || kind === "cs") && namespace) {
      const name =
        (kind === "cs" ? "cs:" : "jvm:") +
        namespace +
        "." +
        path.slice(dir.length, path.lastIndexOf("."));
      types.set(name, types.has(name) ? null : file);
    } else if (kind === "go" && !/(?:^|\/)[_.]|_test\.go$/i.test(path)) {
      if (!packages.has(dir)) packages.set(dir, []);
      packages.get(dir).push(path);
    }
  }
  for (const group of packages.values()) group.sort();
  for (const [dir, group] of packages)
    packages.set(
      dir,
      group.map((path) => paths.get(path)),
    );
  function goRoot(dir) {
    if (roots.has(dir)) return roots.get(dir);
    let parent = dir;
    while (parent && !paths.has(parent + "go.mod"))
      parent = parent.slice(0, parent.lastIndexOf("/", parent.length - 2) + 1);
    const value = {
      root: parent,
      module: paths.get(parent + "go.mod")?.namespace,
    };
    roots.set(dir, value);
    return value;
  }
  return { types, goRoot, packages };
}
export function localTargets(index, paths, from, spec, kind, join) {
  if (kind === "go") {
    const dir = from.slice(0, from.lastIndexOf("/") + 1);
    const { root, module } = index.goRoot(dir);
    if (
      !module ||
      !validModule(spec) ||
      !(spec === module || spec.startsWith(module + "/"))
    )
      return [];
    const target =
      root + (spec === module ? "" : spec.slice(module.length + 1) + "/");
    if (
      !index.packages.has(target) ||
      index.goRoot(target).root !== root ||
      target === dir
    )
      return [];
    return index.packages.get(target);
  }
  let file;
  if (jvm(kind) || kind === "cs")
    file = index.types.get((kind === "cs" ? "cs:" : "jvm:") + spec);
  else if (kind === "rust") file = rustFile(paths, from, spec, join);
  else file = moduleFile(paths, from, spec, kind, join);
  return file ? [file] : [];
}
