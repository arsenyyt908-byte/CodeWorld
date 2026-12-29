import test from "node:test";
import assert from "node:assert/strict";
import { impactModel, scanImpact, testPath, checklist } from "./impact.mjs";
import { archiveImpact, compareArchives } from "./archive.mjs";
import { traceFrom } from "./trace.mjs";
import sample from "./impact-demo.json" with { type: "json" };
import zip from "./scripts/zip-fixture.cjs";

const signal = new AbortController().signal;
async function compare(old, now) {
  const archive = (files) => new File([zip(Object.entries(files))], "test.zip");
  const city = await compareArchives(archive(old), archive(now), signal);
  const packed = await archiveImpact(city, signal);
  return { packed, model: impactModel(city.files.reverse(), packed) };
}
const names = (result) => result.rows.map((x) => x.file.path);

test("a checklist is limited, protects Markdown syntax and contains no source content", () => {
  const row = {
    file: { path: "test`name.ts", text: "private" },
    root: { path: "app.ts\n# title" },
    depth: 2,
    side: "base",
  };
  const out = checklist(Array(205).fill(row));
  assert.equal(out.count, 200);
  assert(out.text.includes("`` test`name.ts ``"));
  assert(out.text.includes("base, 2 hops"));
  assert(out.text.endsWith("Showing 200 of 205 matching paths."));
  assert(!out.text.includes("private"));
  assert(!out.text.includes("\n# title"));
});

test("pinned 2.3 to 2.4 comparison contains 20 unchanged files with reproducible routes", () => {
  const model = impactModel(sample.files, sample.impact);
  const result = model.search();
  assert.deepEqual(
    [result.rows.length, result.direct, result.indirect, result.tests],
    [20, 15, 5, 6],
  );
  for (const { file, root, depth, side } of result.rows) {
    assert.equal(file.status, "unchanged");
    assert.notEqual(root.status, "unchanged");
    const path = traceFrom(model.graphs[side], root.path).route(file.path);
    assert.equal(path.length, depth + 1);
    assert.equal(path[0], file.path);
    assert.equal(path.at(-1), root.path);
    if (file.path === "review.test.mjs")
      assert.deepEqual(path, ["review.test.mjs", "review.mjs", "data.mjs"]);
  }
  assert.equal(model.search("package.json").rows.length, 3);
  assert.equal(model.search("file-not-there").rows.length, 0);
});

test("deletions use base edges and additions use head edges, with no path crossing snapshots", async () => {
  const shared = {
    "src/client.ts": "import './old';",
    "src/bridge.ts": "import './new';",
    "src/check.spec.ts": "import './client';",
  };
  const old = { ...shared, "src/old.ts": "export const old=1;" };
  const now = { ...shared, "src/new.ts": "export const current=1;" };
  const { model } = await compare(old, now);
  assert.deepEqual(names(model.search("old.ts", "base")), [
    "client.ts",
    "check.spec.ts",
  ]);
  assert.deepEqual(names(model.search("old.ts", "head")), []);
  assert.deepEqual(names(model.search("new.ts", "base")), []);
  assert.deepEqual(names(model.search("new.ts", "head")), ["bridge.ts"]);
  assert.deepEqual(
    model.search().rows.map((r) => r.side),
    ["head", "base", "base"],
  );
  const changes = await compare(
    { "x.js": "old", "mid.js": "import './x';", "ui.js": "import './mid';" },
    {
      "x.js": "new",
      "mid.js": "export const v=1;",
      "ui.js": "import './mid';",
    },
  );
  assert.equal(changes.model.search("x.js", "base").rows[0].depth, 2);
  assert.equal(changes.model.search("x.js", "head").rows.length, 0);
  assert.equal(changes.model.search().rows[0].root.path, "mid.js");
});

test("an unchanged importer resolves against both snapshots without rereading unchanged source", async () => {
  const files = [
    { path: "x.js", before: 1, after: null, status: "removed" },
    { path: "x.ts", before: null, after: 1, status: "added" },
    { path: "client.ts", before: 15, after: 15, status: "unchanged" },
  ];
  const reads = [];
  const data = await scanImpact(
    files,
    async (batch) =>
      batch.map((f) => {
        reads.push(f.path);
        return Buffer.from(f.path === "client.ts" ? "import './x.js'" : "1");
      }),
    signal,
  );
  assert.equal(reads.filter((p) => p === "client.ts").length, 1);
  const model = impactModel(files, data);
  assert.equal(model.search("", "head").rows[0].root.path, "x.ts");
  assert.equal(model.search("", "base").rows[0].root.path, "x.js");
  assert.equal(model.search().rows.length, 1);
  assert.equal(model.search().rows[0].side, "head");
  assert(!JSON.stringify(data).includes("client.ts"));
});

test("shortest evidence wins in a diamond or cycle, including test labels and same-length changes", async () => {
  const files = {
    "core.js": "const secretValue=1",
    "a.js": "import './core';import './b';",
    "b.js": "import './a';import './core';",
    "tests/t.js": "import '../b';import '../a';",
    "contest.js": "export const n=42;",
    "c.py": "x=1",
    "test_c.py": "from c import x",
    "plain.h": "#pragma once",
    "main.cpp": '#include "plain.h"',
    "lib.lua": "return 1",
    "app.lua": "require('lib')",
  };
  const nu = {
    ...files,
    "core.js": "const secretValue=2",
    "c.py": "x=2",
    "plain.h": "// hi",
    "lib.lua": "return 2",
  };
  const { model, packed } = await compare(files, nu);
  const all = model.search();
  assert.deepEqual(names(all), [
    "a.js",
    "app.lua",
    "b.js",
    "main.cpp",
    "test_c.py",
    "tests/t.js",
  ]);
  assert.deepEqual([all.direct, all.indirect, all.tests], [5, 1, 2]);
  assert(!JSON.stringify(packed).includes("secretValue"));
  for (const p of [
    "foo.spec.ts",
    "tests/start.c",
    "src/specs/ab.js",
    "test_app.py",
    "pkg/__tests__/run.js",
  ])
    assert(testPath(p), p);
  for (const p of ["contest.js", "testing.js", "src/spectrum.lua"])
    assert(!testPath(p), p);
});

test("bounded batches exclude generated files, invalid UTF-8, symlinks, binary and oversized scripts", async () => {
  const huge = Array.from({ length: 136 }, (_, i) => ({
    path: i + ".js",
    before: 499999,
    after: 499999,
    status: "unchanged",
  }));
  await assert.rejects(
    scanImpact(huge, () => assert.fail("read before size check"), signal),
    /64 MiB/,
  );
  const paths = [
    "node_modules/a.js",
    "src/b.ts",
    "symlink.py",
    "raw.js",
    "bad.lua",
    "big.ts",
    "readme.md",
  ];
  const files = paths.map((path, i) => ({
    path,
    after: i === 5 ? 500000 : 1,
    before: null,
    status: "added",
    headRegular: i !== 2,
  }));
  const seen = [];
  const data = await scanImpact(
    files,
    async (batch) =>
      batch.map((x) => {
        seen.push(x.path);
        return Buffer.from([
          x.path === "raw.js" ? 0 : x.path === "bad.lua" ? 255 : 65,
        ]);
      }),
    signal,
  );
  assert.deepEqual(seen, ["bad.lua", "raw.js", "src/b.ts"]);
  assert.equal(data.head.scanned, 1);
  assert.equal(data.head.skipped, 5);
  await assert.rejects(
    scanImpact(files, async () => [], signal),
    /Incomplete/,
  );
  await assert.rejects(
    scanImpact(
      files,
      async (batch) => batch.map(() => Buffer.alloc(2)),
      signal,
    ),
    /changed/,
  );
  const ac = new AbortController();
  await assert.rejects(
    scanImpact(
      files,
      async () => {
        ac.abort();
        return [];
      },
      ac.signal,
    ),
    { name: "AbortError" },
  );
});

test("an impact scan yields between bounded batches and stops on cancellation", async () => {
  const rows = Array.from({ length: 300 }, (_, i) => ({
    path: "f" + i + ".ts",
    before: null,
    after: 1,
    status: "added",
  }));
  const ac = new AbortController();
  let calls = 0;
  await assert.rejects(
    scanImpact(
      rows,
      async (batch) => {
        assert(batch.length <= 80);
        calls++;
        return batch.map(() => Buffer.from("1"));
      },
      ac.signal,
      () => ac.abort(),
    ),
    { name: "AbortError" },
  );
  assert.equal(calls, 1);
});
