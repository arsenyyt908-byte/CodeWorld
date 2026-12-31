const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { scan } = require("../dist/scan.cjs");
test("workspace folders filter project-relative paths and ignore dependencies, symlinks and missing files", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cw-read-"));
  t.after(() =>
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }),
  );
  const root = path.join(dir, "project");
  for (const name of ["lib", "lib/a", "lib2", "node_modules", "lib/dist"])
    fs.mkdirSync(path.join(root, name), { recursive: true });
  for (const name of [
    "lib/sub.js",
    "lib/a/inside.js",
    "lib2/out.js",
    "node_modules/no.js",
    "lib/dist/drop.js",
  ])
    fs.writeFileSync(
      path.join(root, name),
      "// sensitive source text\nexport default 2\n",
    );
  fs.writeFileSync(path.join(root, "lib/main.ts"), "import './sub.js';");
  fs.writeFileSync(path.join(root, "lib/broken.js"), Buffer.from([1, 0, 2]));
  fs.mkdirSync(path.join(dir, "outside"));
  fs.writeFileSync(path.join(dir, "outside/no.ts"), "secret");
  fs.symlinkSync(
    path.join(dir, "outside"),
    path.join(root, "excluded"),
    process.platform === "win32" ? "junction" : "dir",
  );
  const ac = new AbortController(),
    signal = ac.signal;
  const city = await scan(root, signal, "lib", 1);
  assert.equal(city.files.length, 3);
  assert.equal(city.total, 4);
  assert.equal(city.skipped, 1);
  assert.equal(city.index.entries.length, 5);
  assert.equal(city.name, "project");
  assert(city.files.every((f) => f.path.startsWith("lib/")));
  assert.deepEqual(city.files.find((f) => f.path === "lib/main.ts").deps, [
    "./sub.js",
  ]);
  assert(!JSON.stringify(city).includes("sensitive source text"));
  assert(!JSON.stringify(city).includes("outside"));
  assert(!JSON.stringify(city).includes("excluded"));
  assert.equal((await scan(root, signal, "lib/a")).files.length, 1);
  assert.equal((await scan(root, signal, "", 1, "lib/sub.js")).page, 1);
  await assert.rejects(
    scan(root, signal, "", 1, "lib/broken.js"),
    /saved text/,
  );
  await assert.rejects(scan(root, signal, "", 1, "excluded/no.ts"), /index/);
  await assert.rejects(scan(root, signal, "", 1, "../outside/no.ts"), /index/);
  await assert.rejects(scan(root, signal, "../outside"), /Invalid/);
  await assert.rejects(scan(root, signal, "lib", 2), /outside/);
  await assert.rejects(scan(root, signal, "missing"), /No matching/);
  ac.abort();
  await assert.rejects(scan(root, signal), { name: "AbortError" });
});

test("Trace Imports opens the selected file's page without reading earlier pages", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cw-trace-"));
  t.after(() =>
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }),
  );
  for (let i = 0; i < 3500; i++)
    fs.writeFileSync(path.join(dir, i + ".js"), "");
  fs.writeFileSync(path.join(dir, "z.ts"), "import './zz'");
  fs.writeFileSync(path.join(dir, "zz.ts"), "export default 1");
  const city = await scan(dir, new AbortController().signal, "", 1, "z.ts");
  assert.equal(city.page, 2);
  assert.equal(city.pages, 2);
  assert.deepEqual(
    city.files.map((f) => f.path),
    ["z.ts", "zz.ts"],
  );
  assert.deepEqual(city.files[0].deps, ["./zz"]);
});

test("packaged workspace scanner matches the browser for every example, including Luau child names and module boundaries", async (t) => {
  const { exampleProject } = await import("../import-examples.mjs");
  const { importGraph, traceFrom } = await import("../trace.mjs");
  const fixtures = require("../imports-demo.json");
  const tmp = fs.realpathSync(os.tmpdir());
  const dir = fs.mkdtempSync(path.join(tmp, "cw-imports-"));
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync(dir)), tmp);
    assert.match(path.basename(dir), /^cw-imports-/);
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  });
  const fixedLengths = new Map([
    ["go", 3],
    ["luau", 4],
    ["kotlin", 3],
    ["rust", 3],
    ["csharp", 3],
    ["godot", 3],
  ]);
  const signal = new AbortController().signal;
  const links = (node) => node.imports.map((f) => f.path).sort();
  for (const sample of fixtures) {
    const target = sample.id;
    assert.match(target, /^[a-z0-9-]+$/);
    const project = path.join(dir, target);
    for (const [relative, text] of Object.entries(sample.files)) {
      const file = path.resolve(project, relative);
      assert.ok(file.startsWith(project + path.sep));
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text);
    }
    const city = await scan(project, signal, "", 1, sample.start);
    const graph = importGraph(city.files);
    const browser = importGraph((await exampleProject(sample, signal)).files);
    assert.deepEqual(
      [...graph.nodes.keys()].sort(),
      Object.keys(sample.files).sort(),
      target,
    );
    for (const [name, node] of graph.nodes) {
      assert.deepEqual(
        links(node),
        links(browser.nodes.get(name)),
        target + " " + name,
      );
    }
    const route = traceFrom(graph, sample.start, "imports").route(sample.end);
    assert.equal(route.at(-1), sample.end, target);
    assert.deepEqual(
      route,
      traceFrom(browser, sample.start, "imports").route(sample.end),
      target,
    );
    if (fixedLengths.has(target))
      assert.equal(route.length, fixedLengths.get(target), target);
    assert(!JSON.stringify(city.files).includes("#ffc364"));
  }
});
