import test from "node:test";
import assert from "node:assert/strict";
import { readSource, localSource } from "./data.mjs";
import {
  scansImports,
  importLine,
  sourceImports,
  resolveImport,
  SPEC_LIMIT,
} from "./imports.mjs";
import { exampleProject } from "./import-examples.mjs";
import examples from "./imports-demo.json" with { type: "json" };
import { importGraph, traceFrom } from "./trace.mjs";
import { archiveImpact, compareArchives } from "./archive.mjs";
import { impactModel } from "./impact.mjs";
import zip from "./scripts/zip-fixture.cjs";

const list = (entries) =>
  Object.entries(entries).map(([path, s]) =>
    readSource(path, Buffer.byteLength(s), s),
  );
const links = (entries, start) =>
  importGraph(list(entries))
    .nodes.get(start)
    .imports.map((f) => f.path);
const signal = new AbortController().signal;
test("every sample is an indexed local project with a reproducible route", async () => {
  assert.equal(examples.length, 21);
  assert.equal(new Set(examples.map((e) => e.id)).size, examples.length);
  for (const sample of examples) {
    const city = await exampleProject(sample, signal);
    assert.equal(city.files.length, Object.keys(sample.files).length);
    for (const f of city.files) {
      assert(localSource(f.path), f.path);
      assert(!("text" in f));
      assert.equal(f.size, Buffer.byteLength(sample.files[f.path]));
    }
    const graph = importGraph(city.files);
    const files = new Map(city.files.map((f) => [f.path, f]));
    // Every discovered edge must point back at a real source line, even
    // when earlier lines and CRLF endings move that line to another page.
    for (const [from, { imports }] of graph.nodes) {
      for (const target of imports) {
        const body = sample.files[from];
        const line = importLine(files, from, target.path, body);
        assert.ok(
          line && body.split("\n")[line - 1]?.trim(),
          from + " → " + target.path,
        );
        assert.equal(
          importLine(
            files,
            from,
            target.path,
            "\r\n".repeat(180) + body.replaceAll("\n", "\r\n"),
          ),
          line + 180,
          from,
        );
      }
    }
    const path = traceFrom(graph, sample.start, "imports").route(sample.end);
    assert.equal(path.length, sample.id === "luau" ? 4 : 3, sample.label);
    assert.deepEqual(traceFrom(graph, sample.end).route(sample.start), path);
  }
});

test("source jumps ignore commented duplicates and use the current buffer", () => {
  for (const [path, target, body, line] of [
    [
      "main.js",
      "a.ts",
      "// import './a.js'\nimport {\n color\n} from './a.js'",
      4,
    ],
    ["app.py", "src/b.py", '"""import b\nignore"""\r\nimport a, b as bee', 3],
    ["app.py", "pkg/b.py", "from pkg import (\n a,\n b,\n)", 3],
    ["c.cpp", "hit.h", '/*\n#include "hit.h"\n*/\r\n#include "hit.h"', 4],
    [
      "app.luau",
      "ui/init.luau",
      '--require("ui")\n\nrequire(script.Parent:WaitForChild("ui"))',
      3,
    ],
    [
      "home.html",
      "go.js",
      '<script defer title="src=a"\n  src="go.js"></script>',
      2,
    ],
    [
      "main.rs",
      "other.rs",
      '/*\n mod direct; */\n#[path = "other.rs"]\nmod direct;',
      3,
    ],
    ["main.css", "ui.css", "@import url(\n  ui.css\n);", 2],
    ["app.rb", "abc.rb", "# hi\nrequire_relative(\n 'abc'\n)", 3],
    ["start.ts", "child.ts", "\n".repeat(390) + "import './child.js'", 391],
  ]) {
    const paths = new Map([
      [path, { path }],
      [target, { path: target }],
    ]);
    assert.equal(importLine(paths, path, target, body), line, path);
    assert.equal(importLine(paths, path, target, ""), undefined);
    assert.equal(importLine(paths, path, "ignored", body), undefined);
    assert.equal(importLine(paths, path, path, body), undefined);
  }
});

test("HTML attributes and ambiguous Sass candidates never invent links", () => {
  const examples = {
    "index.html":
      '<script data-attr="src=hidden.js" defer async src="ok.js" src="hidden.js"></script><script src src=hidden.js></script><link rel=stylesheet media=print href="style.css">',
    "hidden.js": "",
    "ok.js": "",
    "style.css": "",
    "main.scss": '@use "dupe"; @use "multi"; @use "ok"; @use "theme.scss";',
    "dupe.scss": "",
    "_dupe.sass": "",
    "multi/_index.sass": "",
    "multi/index.scss": "",
    "ok/_index.scss": "",
    "theme.scss": "",
    "theme.sass": "",
  };
  assert.deepEqual(links(examples, "index.html"), ["ok.js", "style.css"]);
  assert.deepEqual(links(examples, "main.scss"), [
    "ok/_index.scss",
    "theme.scss",
  ]);
  assert.deepEqual(
    sourceImports(
      "wide.html",
      "<script " + "b".repeat(7000) + ' src="ok.js"></script>',
    ),
    ["ok.js"],
  );
});

test("Go package edges use the nearest module and skip tests and nested modules", () => {
  const main = "projects/a/cmd/main.go";
  const entries = {
    [main]:
      'package main\nimport (\n alias "demo.org/map/internal/widget"\n . "demo.org/map/sub/other"\n _ "demo.org/mapish/ui"\n "fmt"\n)\nimport "demo.org/map/tile"\n',
    "projects/a/internal/widget/one.go": "package widget",
    "projects/a/internal/widget/two.go": "package widget",
    "projects/a/internal/widget/one_test.go": "package widget",
    "projects/a/internal/widget/_stale.go": "package widget",
    "projects/a/internal/widget/.skip.go": "package widget",
    "projects/a/sub/go.mod": "module other.org/sub",
    "projects/a/sub/other/a.go": "package other",
    "projects/b/tile/tile.go": "package tile",
    "projects/a/tile/tile.go": "package tile",
    "projects/a/go.mod":
      '// module wrong.org\nmodule "demo.org/map"  // local\n',
    "go.mod": "module root.org/test",
  };
  assert.deepEqual(links(entries, main), [
    "projects/a/internal/widget/one.go",
    "projects/a/internal/widget/two.go",
    "projects/a/tile/tile.go",
  ]);
  assert.deepEqual(
    links({ ...entries, "projects/a/go.mod": "not a module" }, main),
    [],
  );
  assert.deepEqual(
    links({ ...entries, [main]: "import \x60demo.org/map/tile\x60" }, main),
    ["projects/a/tile/tile.go"],
  );
  assert.deepEqual(
    links(
      {
        ...entries,
        [main]: 'import "demo.org/map/../b/tile"\nimport "demo.org/map/cmd"',
      },
      main,
    ),
    [],
  );
});

test("a large Go package uses a deterministic cap before the visible filter", () => {
  const files = { "go.mod": "module a.io/p", "main.go": 'import "a.io/p/lib"' };
  for (let i = 180; i >= 0; i--)
    files["lib/f" + String(i).padStart(3, "0") + ".go"] = "package lib";
  const all = list(files),
    graph = importGraph(all);
  assert.equal(graph.capped, 1);
  assert.equal(graph.edges, SPEC_LIMIT);
  assert.equal(graph.nodes.get("main.go").imports.at(-1).path, "lib/f127.go");
  assert.equal(
    importGraph(
      all,
      all.filter((f) => f.path === "main.go" || f.path === "lib/f140.go"),
    ).edges,
    0,
  );
});

test("Rust module files, #[path], raw strings and crate, self and super paths", () => {
  const entries = {
    "src/lib.rs":
      'pub mod data;\n#[path = "beta.rs"]\npub(crate) mod cache;\n/* mod ghost; /*comment*/ mod other; */\nconst T: &str = r##"mod ghost;"##;\nmod inline { mod ghost; }',
    "src/beta.rs": "use crate::data::item::Plan;",
    "src/cache.rs": "",
    "src/ghost.rs": "",
    "src/other.rs": "",
    "src/data.rs": "pub mod item;\nuse self::unit::Size;\nuse external::ghost;",
    "src/data/unit.rs": "",
    "src/data/item/mod.rs":
      "use super::unit::Size;\nuse crate::beta::Cache;\nmod nested;",
    "src/data/item/nested.rs": "",
  };
  assert.deepEqual(links(entries, "src/lib.rs"), [
    "src/beta.rs",
    "src/data.rs",
  ]);
  assert.deepEqual(links(entries, "src/beta.rs"), ["src/data/item/mod.rs"]);
  assert.deepEqual(links(entries, "src/data.rs"), [
    "src/data/item/mod.rs",
    "src/data/unit.rs",
  ]);
  assert.deepEqual(links(entries, "src/data/item/mod.rs"), [
    "src/beta.rs",
    "src/data/item/nested.rs",
    "src/data/unit.rs",
  ]);
  assert.deepEqual(
    links({ ...entries, "src/data/item.rs": "" }, "src/data.rs"),
    ["src/data/unit.rs"],
  );
});

test("Java and Kotlin imports follow matching package and filename, never guess a duplicate", () => {
  const entries = {
    "public/app/A.java":
      "package app;\nimport static lib.B.VALUE;\nimport static lib.B.*;\nimport lib.*;\nimport demo.C;\n// import fake.Old;",
    "public/app/K.kt":
      "package app\nimport lib.B as Bean\nimport demo.C\nimport lib.*",
    "other/source/B.kt": "package lib\nobject B",
    "other/source/C.java": "package demo;\nclass C {}",
    "fake/Old.java": "package fake; class Old {}",
    "other/Same.java": "package lib; class Same {}",
    "cs/B.cs": "namespace lib; public class B {}",
  };
  for (const file of ["public/app/A.java", "public/app/K.kt"])
    assert.deepEqual(links(entries, file), [
      "other/source/B.kt",
      "other/source/C.java",
    ]);
  entries["second/B.java"] = "package lib; class B {}";
  assert.deepEqual(links(entries, "public/app/K.kt"), ["other/source/C.java"]);
  assert.equal(
    importGraph(
      list(entries),
      list(entries).filter((f) => !f.path.startsWith("second")),
    ).nodes.get("public/app/A.java").imports.length,
    1,
  );
});

test("C# static and explicitly aliased types stay separate from JVM types and bare namespaces", () => {
  const entries = {
    "App.cs":
      "using Palette;\nglobal using static global::City.Grid;\nusing Key = Palette.Key;\nusing System;\nnamespace App;",
    "lib/Grid.cs": "namespace City\n{ public static class Grid {} }",
    "bad/Grid.kt": "package City\nobject Grid",
    "ui/Key.cs": "namespace Palette; class Key {}",
    "ui/Other.cs": "namespace Palette; class Other {}",
  };
  assert.deepEqual(links(entries, "App.cs"), ["lib/Grid.cs", "ui/Key.cs"]);
  assert.deepEqual(
    links(
      { ...entries, "ui/Key.cs": "namespace A {} namespace B {}" },
      "App.cs",
    ),
    ["lib/Grid.cs"],
  );
});

test("Luau follows literal Roblox child chains but rejects unresolved expressions", () => {
  const files = {
    "app/Start.client.luau":
      '-- require(script.Parent.Missing)\nlocal lib = require(script.Parent:WaitForChild("Grid.UI", 2)["Stats"]:FindFirstChild("Count Me"))\nrequire(script.Parent["Player"])\nrequire(script.Parent:WaitForChild(name))\nrequire(script.Parent.Player:FindFirstChild("No", true))\nrequire(script.Parent.Missing .. x)\nrequire("Missing" .. name)\nloader.require("Missing")',
    "app/Grid.UI/Stats/Count Me.luau": "return 0",
    "app/Player/init.lua": "return {}",
    "app/Missing.lua": "return nil",
  };
  assert.deepEqual(links(files, "app/Start.client.luau"), [
    "app/Grid.UI/Stats/Count Me.luau",
    "app/Player/init.lua",
  ]);
  for (const s of [
    'require(script.Parent[".."])',
    'require(script.Parent:WaitForChild("../x"))',
    'require(script.Parent:FindFirstChild("No", true))',
    "require(script.Parent.Player[variable])",
    "require(script.Parent:WaitForChild(name))",
    "require(script.Parent.X or script.Parent.Y)",
    'require("./lib" .. name)',
    "--[=[ require(script.Parent.X)",
  ])
    assert.deepEqual(sourceImports("a.luau", s), [], s);
});

test("GDScript resolves res:// at the project root and only literal scene loads", () => {
  const a = "games/map/scenes/world.gd";
  const files = {
    [a]: 'extends "res://base.gd"\nconst Hud = preload(\\n "res://ui/hud.tscn"\\n)\nvar mesh = load("res://tile.tres")\n# preload("res://ghost.gd")\nvar text = """load("res://ghost.gd")"""\nvar a=load("res://ghost.gd" + x)\nvar z=load("res://../ghost.gd")'.replaceAll(
      "\\n",
      "\n",
    ),
    "games/map/project.godot": "",
    "games/map/base.gd": "",
    "games/map/ui/hud.tscn": "",
    "games/map/tile.tres": "",
    "games/map/ghost.gd": "",
    "base.gd": "",
    "games/ghost.gd": "",
  };
  assert.deepEqual(links(files, a), [
    "games/map/base.gd",
    "games/map/tile.tres",
    "games/map/ui/hud.tscn",
  ]);
});

test("Dart, Zig, Ruby and PHP use exact static local paths", () => {
  const files = {
    "app/a.dart":
      'part "part.dart"; import "b.dart" as b; export "../out.dart" show Car; import "package:missing/foo.dart"; import "\${name}.dart";',
    "app/part.dart": "",
    "app/b.dart": "",
    "out.dart": "",
    "src/foo.zig":
      'const lib = @import("lib.zig"); const std = @import("std");\n// @import("a.zig")\nconst s =\n\\\\@import("a.zig")\n;',
    "src/lib.zig": "",
    "src/std": "",
    "src/a.zig": "",
    "src/top.rb":
      'require_relative "one"\nrequire_relative("../out.rb")\nrequire_relative "two" + a\nrequire_relative "#{name}.rb"\n# require_relative "no"',
    "src/one.rb": "",
    "src/two.rb": "",
    "src/no.rb": "",
    "out.rb": "",
    "web/index.php":
      '<?php\ninclude_once("../common.php");\nrequire __DIR__ . "/site.php";\ninclude "$file";\ninclude __DIR__ . "/lib.php" . $suffix;\n// require "lib.php";\n?>',
    "common.php": "",
    "web/site.php": "",
    "web/lib.php": "",
  };
  assert.deepEqual(links(files, "app/a.dart"), [
    "app/b.dart",
    "app/part.dart",
    "out.dart",
  ]);
  assert.deepEqual(links(files, "src/foo.zig"), ["src/lib.zig"]);
  assert.deepEqual(links(files, "src/top.rb"), ["out.rb", "src/one.rb"]);
  assert.deepEqual(links(files, "web/index.php"), [
    "common.php",
    "web/site.php",
  ]);
});

test("HTML and CSS track local links, skip inline markup, fragments and remote URLs", () => {
  const files = {
    "index.html":
      '<!-- <script src="ghost.js"></script> --><SCRIPT data-src="ghost.js" src="./ui/app.js?v=2"></SCRIPT><link data-note="x > foo" rel="alternate stylesheet" href="style.css"><link rel=preload href=ghost.js><script>const t = \'<script src="ghost.js">\'</script><script src="https://site/ui/app.js"></script>',
    "style.css":
      '/* @import "ghost.css"; */\n@import "theme.css#color"; @import url(ui/cards.css); @import "https://site/a.css"; .app{content:"@import \'ghost.css\'"}',
    "ui/app.js": "",
    "theme.css": "",
    "ui/cards.css": "",
    "ghost.js": "",
    "ghost.css": "",
  };
  assert.deepEqual(links(files, "index.html"), ["style.css", "ui/app.js"]);
  assert.deepEqual(links(files, "style.css"), ["theme.css", "ui/cards.css"]);
  assert.deepEqual(
    links(
      { ...files, "style.css": '@import url("ui/cards.css");' },
      "style.css",
    ),
    ["ui/cards.css"],
  );
});

test("Sass and SCSS partials, directory indexes and namespace imports", () => {
  const files = {
    "main.scss":
      '@use "sass:math"; @use "./ui"; @forward "mix"; @use "ambiguous"; @use "theme" as *;',
    "ui/_index.scss": "",
    "_mix.sass": "",
    "ambiguous.scss": "",
    "_ambiguous.scss": "",
    "theme.scss": "",
  };
  assert.deepEqual(links(files, "main.scss"), [
    "_mix.sass",
    "theme.scss",
    "ui/_index.scss",
  ]);
  assert.deepEqual(
    links(
      {
        ...files,
        "main.scss":
          '@use "../../theme"; @use "/theme"; @use "https://site/theme";',
      },
      "main.scss",
    ),
    [],
  );
});

test("malformed and oversized declarations are bounded and ignored", () => {
  const paths = new Map([["ui/grid.dart", 1]]);
  assert.equal(resolveImport(paths, "main.dart", "ui/grid.dart"), 1);
  assert.equal(resolveImport(paths, "main.dart", "missing.dart"), undefined);
  for (const name of [
    "scene.gd",
    "a.rb",
    "a.cs",
    "a.go",
    "go.mod",
    "a.php",
    "a.kt",
    "a.rs",
    "a.zig",
    "a.dart",
    "a.scss",
    "a.html",
  ])
    assert(scansImports(name), name);
  assert(!scansImports("src/data.png"));
  assert.deepEqual(
    sourceImports(
      "a.dart",
      'import "' + "a".repeat(800) + '";\nimport "a.dart";',
    ),
    ["a.dart"],
  );
  assert.deepEqual(sourceImports("a.dart", 'import "unclosed'), []);
  assert.deepEqual(sourceImports("main.rs", 'let b = r##"mod test;'), []);
  assert.deepEqual(sourceImports("main.rb", 'require_relative "../x" + y'), []);
  assert.deepEqual(
    sourceImports(
      "main.kt",
      "/* import example.A\n /* import example.X */ import example.B */",
    ),
    [],
  );
  assert.equal(
    sourceImports(
      "main.zig",
      Array.from(
        { length: 200 },
        (_, i) => "const x" + i + '=@import("lib' + i + '.zig");',
      ).join("\n"),
    ).length,
    SPEC_LIMIT,
  );
  assert.deepEqual(sourceImports("index.html", '<!-- <script src="a.js">'), []);
  assert.deepEqual(
    sourceImports("index.htm", '<div title="three > two"><script src="lost'),
    [],
  );
});

test("ZIP impact uses separate Go module indexes even for unchanged importers", async () => {
  const archive = (files) => new File([zip(Object.entries(files))], "test.zip");
  const old = {
    "cmd/main.go": 'package main\nimport "local.dev/grid/colors"',
    "go.mod": "module local.dev/grid",
    "colors/palette.go": "package colors\nconst Label=1",
  };
  const now = {
    ...old,
    "go.mod": "module local.dev/sky",
    "colors/palette.go": "package colors\nconst Label=2",
  };
  const comparison = await compareArchives(archive(old), archive(now), signal);
  const data = await archiveImpact(comparison, signal);
  const impact = impactModel(comparison.files, data);
  assert.equal(data.base.links.length, 1);
  assert.equal(data.head.links.length, 0);
  assert.equal(
    impact.search("colors/palette.go", "base").rows[0].file.path,
    "cmd/main.go",
  );
  assert.equal(impact.search("colors/palette.go", "head").rows.length, 0);
  assert(!JSON.stringify(data).includes("local.dev/"));
});

test("declarations in a later batch still resolve for both sides of a Kotlin change", async () => {
  const archive = (files) => new File([zip(Object.entries(files))], "test.zip");
  const old = {
    "a/A.kt": "package app\nimport paint.Color",
    "z/Color.kt": "package paint\nobject Color { const val id=1 }",
  };
  for (let i = 0; i < 92; i++)
    old["b/lib" + i + ".kt"] = "package extras\nval name" + i + " = 0";
  const now = {
    ...old,
    "z/Color.kt": "package paint\nobject Color { const val id=2 }",
  };
  const comparison = await compareArchives(archive(old), archive(now), signal);
  const data = await archiveImpact(comparison, signal);
  assert.deepEqual(data.base.links, data.head.links);
  assert.equal(data.base.links.length, 1);
  assert.equal(
    impactModel(comparison.files, data).search().rows[0].file.path,
    "a/A.kt",
  );
});
