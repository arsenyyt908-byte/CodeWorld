import test from "node:test";
import assert from "node:assert/strict";
import { readSource } from "./data.mjs";
import { importGraph, traceFrom } from "./trace.mjs";
import { exampleProject } from "./import-examples.mjs";
import examples from "./imports-demo.json" with { type: "json" };
import {
  portableCity,
  openPortable,
  portablePage,
  savedView,
  cityStats,
} from "./portable.mjs";
import { renderPortable } from "./portable-html.mjs";
import { MAX_FILES } from "./scope.mjs";

const source = (path, body = "") =>
  readSource(path, Buffer.byteLength(body), body);
const fixture = () => [
  source(
    "secret-908/app.ts",
    "import './lib/step.js';\nimport 'unresolved-451-private';",
  ),
  source(
    "secret-908/lib/step.ts",
    "import '../app.js';import './other.js';\n// ip-private-432",
  ),
  source("secret-908/lib/other.ts", "import './step.js';"),
  source("test-350/spec.ts", "import '../secret-908/app.js';"),
  source("empty-782.lua"),
];
const tree = (city) =>
  importGraph(city.index.entries, city.files, city.graphLinks);

test("export allowlist removes file names, extensions, type names, raw references and extra metadata", () => {
  const files = fixture();
  Object.assign(files[0], {
    namespace: "hidden-941",
    text: "not-source-146",
    owner: "not-owner-524",
    color: "not-theme-126",
  });
  Object.defineProperty(files[0], "file", {
    get() {
      throw Error("do not read");
    },
  });
  const city = portableCity(files, {
    focus: files[0].path,
    theme: 2,
    folders: true,
  });
  assert(city.redacted);
  assert.deepEqual(
    city.files.map((f) => f.path),
    [
      "Folder 01/File 0001",
      "Folder 01/Folder 02/File 0002",
      "Folder 01/Folder 02/File 0003",
      "Folder 03/File 0004",
      "File 0005",
    ],
  );
  assert.equal(city.portable.focus, 0);
  assert.equal(city.portable.theme, 2);
  assert.deepEqual(city.portable.links, [[1], [0, 2], [1], [0], []]);
  assert.deepEqual(
    city.files.map((f) => f.group),
    [1, 1, 1, 1, 2],
  );
  assert.equal(city.files[4].lines, 0);
  const data = JSON.stringify(city);
  for (const secret of [
    "secret-908",
    "test-350",
    "empty-782",
    ".ts",
    ".lua",
    "app.js",
    "unresolved-451",
    "ip-private",
    "hidden-941",
    "not-source",
    "not-owner",
    "not-theme",
    "TypeScript",
    "Lua",
  ])
    assert(!data.includes(secret), secret);
  for (const file of city.files)
    assert.deepEqual(Object.keys(file).sort(), [
      "group",
      "lines",
      "path",
      "size",
    ]);
  const view = openPortable(JSON.parse(data));
  assert.equal(savedView(view).focus, city.files[0].path);
  assert(view.folderColors);
  const folder = portablePage(view, "Folder 01/Folder 02");
  assert.equal(folder.files.length, 2);
  assert.equal(tree(folder).edges, 2);
  assert.equal(tree(portablePage(folder, "")).edges, 5);
  assert.throws(() => portablePage(view, "../outside"));
  for (const f of view.files) assert(!("deps" in f));
});

test("the serialized map has the same shortest paths as every working language example", async () => {
  for (const example of examples) {
    const { files } = await exampleProject(
      example,
      new AbortController().signal,
    );
    const expected = traceFrom(
      importGraph(files),
      example.start,
      "imports",
    ).route(example.end);
    for (const names of [false, true])
      for (const direction of ["imports", "users"]) {
        const reverse = direction === "users";
        const packed = portableCity(files, {
          names,
          route: {
            direction,
            start: reverse ? example.end : example.start,
            end: reverse ? example.start : example.end,
          },
        });
        const city = openPortable(JSON.parse(JSON.stringify(packed)));
        const { route } = savedView(city);
        const path = traceFrom(tree(city), route.start, route.direction).route(
          route.end,
        );
        assert.deepEqual(
          path,
          expected.map(
            (key) => city.files[files.findIndex((f) => f.path === key)].path,
          ),
          example.id,
        );
        if (names) assert.deepEqual(path, expected);
        else assert(!JSON.stringify(packed).includes(example.start));
      }
  }
});

test("only exported paths can be selected or joined, with resolution before filtering", () => {
  const files = [
    source("main.ts", "import './unit.js';"),
    source("unit.js"),
    source("unit.ts"),
  ];
  const city = portableCity(files, {
    visible: [files[0], files[2]],
    names: true,
  });
  assert.equal(city.portable.subset, true);
  assert.deepEqual(city.portable.links, [[], []]);
  assert(!JSON.stringify(city).includes("unit.js"));
  assert.equal(city.portable.theme, 0);
  assert.throws(
    () => portableCity(files, { visible: [files[0]], focus: "unit.js" }),
    /focus/,
  );
  assert.throws(
    () => portableCity(files, { route: { start: "unit.js", end: "main.ts" } }),
    /No import/,
  );
  assert.throws(
    () => portableCity(files, { route: { start: "unknown" } }),
    /No import/,
  );
  assert.throws(
    () => portableCity(files, { route: { start: "unit.js", cycle: true } }),
    /No import/,
  );
  const short = portableCity(files, {
    route: { start: "unit.js", direction: "users" },
  });
  assert.equal(short.portable.route.start, 1);
  assert.equal(short.portable.route.direction, "users");
});

test("cycle filter counts participants only, not files leading into a cycle", () => {
  const files = fixture();
  const city = portableCity(files, {
    route: { start: files[0].path, direction: "users", cycle: true },
  });
  const report = openPortable(city),
    { route } = savedView(report);
  assert.equal(route.cycle, true);
  assert.equal(
    traceFrom(tree(report), route.start, route.direction).cycle.length,
    3,
  );
  const stats = cityStats(city);
  assert.equal(stats.clusters, 1);
  assert.equal(stats.cyclic, 3);
  assert.equal(stats.count, 5);
  assert.equal(
    stats.lines,
    files.reduce((n, f) => n + f.lines, 0),
  );
  assert.deepEqual(
    stats.rows.map((r) => [r.index, r.cycle]),
    [
      [1, true],
      [0, true],
      [2, true],
      [3, false],
      [4, false],
    ],
  );
});

test("a full page of linked files, loops and branches fits without recursion", () => {
  const files = Array.from({ length: MAX_FILES }, (_, i) =>
    source("f" + i + ".js", "import './f" + ((i + 1) % MAX_FILES) + ".js'"),
  );
  const city = portableCity(files);
  assert.equal(cityStats(city).cyclic, MAX_FILES);
  city.portable.links.at(-1).length = 0;
  assert.equal(cityStats(city).cyclic, 0);
  assert.equal(cityStats(city).count, MAX_FILES - 1);
  assert.throws(() => portableCity([...files, source("last.js")]), /3,500/);
});

test("untrusted file labels stay literal in HTML, JSON and templating placeholders", () => {
  const f = source(
    "team<&>/odd-\u202e-<img src=x onerror=alert(1)>-$&.ts",
    "// do-not-send-001",
  );
  const city = portableCity([f], { names: true });
  const html = renderPortable(
    city,
    "<title>CodeWorld · Offline Git review</title><!--cw-data-->",
  );
  assert.match(html, /Offline city/);
  assert.equal(html.split("<script").length, 2);
  assert(!html.includes("<img"));
  assert(!html.includes("do-not-send"));
  assert.match(html, /&lt;img src=x/);
  assert.deepEqual(
    JSON.parse(html.split('id="offline-report">')[1].split("</script>")[0]),
    city,
  );
  assert.throws(() => renderPortable(city, "not a viewer"), /unavailable/);
});

test("invalid paths, unknown files and invalid numeric data do not enter a report", () => {
  for (const path of [
    "/private/file",
    "C:/path/file",
    "test\\file",
    "../outside",
    "x\0z",
    ".././f",
  ])
    assert.throws(() => portableCity([source(path)]));
  const files = fixture();
  for (const key of ["size", "lines"])
    for (const value of [-1, 1.5, Infinity, 500000, "123"])
      assert.throws(() => portableCity([{ ...files[0], [key]: value }]));
  assert.throws(() => portableCity([]));
  assert.throws(() => portableCity([files[0], files[0]]));
  assert.throws(() => portableCity(files, { visible: [source("other.ts")] }));
  const c = portableCity(files, {
    names: "false",
    theme: "private-label",
    route: { start: files[0].path, direction: "private-label" },
  });
  assert(c.redacted);
  assert(!JSON.stringify(c).includes("private-label"));
});
