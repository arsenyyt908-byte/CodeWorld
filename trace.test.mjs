import test from "node:test";
import assert from "node:assert/strict";
import { readSource, MAX_LINKS } from "./data.mjs";
import { importGraph, traceFrom } from "./trace.mjs";
import { sourceImports, SPEC_LIMIT } from "./imports.mjs";
import demo from "./demo.json" with { type: "json" };
import edges from "./express-imports.json" with { type: "json" };

const scan = (entries) =>
  Object.entries(entries).map(([path, text]) =>
    readSource(path, text.length, text),
  );
const city = (entries) => importGraph(scan(entries));
const targets = (graph, path) =>
  graph.nodes.get(path).imports.map((file) => file.path);
const graphOf = (pairs) =>
  importGraph(
    Object.keys(pairs).map((path) => ({ path })),
    undefined,
    new Map(Object.entries(pairs)),
  );

test("real Express import paths point at the same pinned demo, including CommonJS directory imports", () => {
  assert.equal(edges.commit, demo.sha);
  const graph = importGraph(demo.files, demo.files, new Map(edges.links));
  assert.equal(graph.edges, 154);
  assert.equal(
    graph.edges,
    edges.links.reduce((n, p) => n + p[1].length, 0),
  );
  const trace = traceFrom(graph, "lib/utils.js");
  assert.equal(trace.direct, 7);
  assert.equal(trace.indirect, 114);
  const expected = [
    "examples/hello-world/index.js",
    "index.js",
    "lib/express.js",
    "lib/application.js",
    "lib/utils.js",
  ];
  assert.deepEqual(trace.route(expected[0]), expected);
  assert.deepEqual(
    traceFrom(graph, expected[0], "imports").route(expected.at(-1)),
    expected,
  );
  assert.deepEqual(trace.cycle, []);
  assert.deepEqual(trace.route("README.md"), []);
});

test("stable shortest routes ignore duplicate imports, self-links and repeated visits", () => {
  const links = {
    src: ["z", "b", "a", "a", "src", "missing"],
    b: ["target"],
    a: ["target"],
    z: ["y"],
    y: ["target"],
    target: [],
    isolated: [],
  };
  for (const set of [
    links,
    Object.fromEntries(Object.entries(links).reverse()),
  ]) {
    const g = graphOf(set);
    assert.equal(g.edges, 7);
    const incoming = traceFrom(g, "target");
    assert.equal(incoming.direct, 3);
    assert.equal(incoming.indirect, 2);
    assert.deepEqual(incoming.route("src"), ["src", "a", "target"]);
    assert.deepEqual(traceFrom(g, "src", "imports").route("target"), [
      "src",
      "a",
      "target",
    ]);
    assert.deepEqual(traceFrom(g, "isolated").results, []);
    assert.equal(traceFrom(g, "invalid"), null);
    assert.equal(traceFrom(g, "src", "other"), null);
  }
});

test("cycles are finite, shortest through the root and ordered by actual import direction", () => {
  const g = graphOf({
    root: ["d", "a"],
    a: ["b"],
    b: ["root"],
    d: ["root"],
    outside: ["root"],
  });
  for (const dir of ["users", "imports"]) {
    const t = traceFrom(g, "root", dir);
    assert.deepEqual(t.cycle, ["root", "d", "root"]);
    assert.ok(!t.results.includes("root"));
    assert.deepEqual(traceFrom(g, "a", dir).cycle, ["a", "b", "root", "a"]);
    assert.deepEqual(traceFrom(g, "outside", dir).cycle, []);
  }
});

test("long chains exceed the render cap and use iterative searches", () => {
  const links = Object.fromEntries(
    Array.from({ length: 3500 }, (_, i) => [
      String(i),
      [String((i + 1) % 3500)],
    ]),
  );
  const g = graphOf(links);
  const t = traceFrom(g, "0");
  assert(g.edges > MAX_LINKS);
  assert.equal(t.results.length, 3499);
  assert.equal(t.depth.get("1"), 3499);
  assert.equal(t.route("1").length, 3500);
  assert.equal(t.cycle.length, 3501);
  assert.equal(t.direct, 1);
});

test("resolve JavaScript and TypeScript, preserving real extensions across the language filter", () => {
  const files = scan({
    "index.js": "",
    "views/index.ts": "",
    "pkg/index.mjs": "",
    "dir/sub.ts":
      "require('..'); import '../pkg/'; import v from '../views'; import('./t.js');export * from './a.mjs'; require('./x.cjs'); import './conf.json'; import './actual.js'; import '../../views';",
    "dir/actual.js": "",
    "dir/actual.ts": "",
    "dir/t.tsx": "",
    "dir/a.mts": "",
    "dir/x.cts": "",
    "dir/conf.json": "",
  });
  const graph = importGraph(files);
  assert.deepEqual(targets(graph, "dir/sub.ts"), [
    "dir/a.mts",
    "dir/actual.js",
    "dir/conf.json",
    "dir/t.tsx",
    "dir/x.cts",
    "index.js",
    "pkg/index.mjs",
    "views/index.ts",
  ]);
  assert.equal(
    importGraph(
      files,
      files.filter((f) => f.path.endsWith(".ts")),
    ).edges,
    1,
  );
  assert.deepEqual(
    sourceImports(
      "main.ts",
      [
        "// import './ignored'",
        "/* return require('./no') */",
        "const test = \"import './not-code'\"",
        "const value = " +
          String.fromCharCode(96) +
          "require('./ignored')" +
          String.fromCharCode(96),
        "require('./computed' + tail)",
        "import('external')",
        "export { x } from './keep'; import './other';",
      ].join("\n"),
    ),
    ["./keep", "./other"],
  );
});

test("Python simple absolute and relative paths, packages and aliases with no source in the graph", () => {
  const graph = city({
    "src/alpha/__init__.py": "",
    "src/alpha/mod.py": "",
    "src/alpha/helper.py": "",
    "src/proj/sub/client.py": [
      '"""',
      "import spy",
      '"""',
      "# import spy",
      "from alpha import (mod, helper as a,)",
      "from . import local",
      "from ..util import run",
      "import alpha.mod as m, other",
      "from .... import spy",
      "print('sensitive marker')",
    ].join("\n"),
    "src/proj/sub/local.py": "",
    "src/proj/util.py": "",
    "src/other/__init__.py": "",
    "spy.py": "",
  });
  const path = "src/proj/sub/client.py";
  assert.deepEqual(targets(graph, path), [
    "src/alpha/helper.py",
    "src/alpha/mod.py",
    "src/other/__init__.py",
    "src/proj/sub/local.py",
    "src/proj/util.py",
  ]);
  assert(!JSON.stringify(graph.nodes.get(path)).includes("sensitive marker"));
});

test("C and C++ quoted includes use exact relative or project-root paths only", () => {
  const graph = city({
    "src/app.cpp":
      '# include "local.hpp"\n#include "shared/common.h"\n#include <vector>\n// #include "other.h"\n/*\n#include "unused.h"\n*/',
    "src/local.hpp": '#include "../shared/common.h"\n#include "../../other.h"',
    "local.hpp": "",
    "shared/common.h": "",
    "unused.h": "",
    "other.h": "",
  });
  assert.deepEqual(targets(graph, "src/app.cpp"), [
    "shared/common.h",
    "src/local.hpp",
  ]);
  assert.deepEqual(targets(graph, "src/local.hpp"), ["shared/common.h"]);
});

test("Lua and Luau resolve Roblox parents and dotted paths, with scan limits per file", () => {
  const g = city({
    "src/main.server.luau": "local x = require(script.Parent.Tools)",
    "src/Tools/init.luau": "return require('common.math')",
    "common/math.lua": "return {}",
  });
  assert.deepEqual(
    traceFrom(g, "common/math.lua").route("src/main.server.luau"),
    ["src/main.server.luau", "src/Tools/init.luau", "common/math.lua"],
  );
  const many = Array.from(
    { length: 210 },
    (_, i) => "import './" + i + "';",
  ).join("");
  assert.equal(sourceImports("entry.mjs", many).length, SPEC_LIMIT);
  assert.equal(city({ "a.ts": many }).capped, 1);
});
