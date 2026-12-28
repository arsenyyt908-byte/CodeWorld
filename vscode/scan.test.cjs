const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { scan } = require("../dist/scan.cjs");
test("workspace folders filter project-relative paths and ignore dependencies, symlinks and missing files", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cw-read-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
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
  await assert.rejects(scan(root, signal, "../outside"), /Invalid/);
  await assert.rejects(scan(root, signal, "lib", 2), /outside/);
  await assert.rejects(scan(root, signal, "missing"), /No matching/);
  ac.abort();
  await assert.rejects(scan(root, signal), { name: "AbortError" });
});
