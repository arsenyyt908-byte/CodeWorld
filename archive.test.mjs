import test from "node:test";
import assert from "node:assert/strict";
import zip from "./scripts/zip-fixture.cjs";
import { archiveIndex, openArchive, compareArchives } from "./archive.mjs";
import { localPage } from "./data.mjs";
import { importGraph } from "./trace.mjs";
import { MAX_FILES } from "./scope.mjs";

const file = (rows, name = "project.zip", comment = "") =>
  new File([zip(rows, comment)], name);
const signal = new AbortController().signal;
const open = (rows) => openArchive(file(rows), signal);
const compare = (a, b, trim) =>
  compareArchives(
    file(a, "v1.zip"),
    file(b, "v2.zip"),
    signal,
    undefined,
    trim,
  );

test("opens Deflate, Store, descriptors, UTF-8, empty text and Git-style comments without a filesystem", async () => {
  const city = await openArchive(
    file(
      [
        ["app-main/", "", { mode: 0x41ed, method: 0 }],
        [
          "app-main/main.ts",
          "import './lib/util.js';\r\n",
          { descriptor: true },
        ],
        ["app-main/lib/util.ts", "export const a=42;\n", { method: 0 }],
        ["app-main/игра.файл.luau", "return 1\nprint('hello')\r\n"],
        ["app-main/empty.js", ""],
        ["app-main/bin.js", "\0x"],
        ["app-main/node_modules/pkg/a.ts", "ignore"],
        ["app-main/.git/log.js", "ignore"],
        ["app-main/vendor/v.js", "ignore"],
        ["app-main/data.xyz_unknown", "ignore"],
        ["__MACOSX/._app-main.js", "ignore"],
        ["app-main/lib/._util.ts", "ignore"],
      ],
      "code.zip",
      "abc".repeat(20),
    ),
    signal,
  );
  assert.equal(city.name, "app-main");
  assert(city.local && city.index.archive);
  assert.deepEqual(
    city.files.map((f) => [f.path, f.lines]),
    [
      ["empty.js", 0],
      ["lib/util.ts", 1],
      ["main.ts", 1],
      ["игра.файл.luau", 2],
    ],
  );
  assert.equal(city.skipped, 1);
  assert.equal(importGraph(city.files).edges, 1);
  assert.equal(
    city.files.find((f) => f.path === "main.ts").size,
    Buffer.byteLength("import './lib/util.js';\r\n"),
  );
  const scoped = await localPage(city.index, "lib", 1, signal, () => {});
  assert.deepEqual(
    scoped.files.map((f) => f.path),
    ["lib/util.ts"],
  );
});

test("preserves relative paths, skips invalid names, symbolic links and oversized sources", async () => {
  const unsafe = [
    "../../bad.js",
    "/absolute.js",
    "\\.\\foo.js",
    "dir/C:/drive.js",
    "dir/./a.js",
    "C:/a.js",
    "nul\0.ts",
    "dir//d.js",
  ];
  const city = await open([
    ["a.js"],
    ["src/b.js"],
    ...unsafe.map((p) => [p]),
    ["link.js", "a.js", { mode: 0xa1ff }],
    ["huge.ts", "a".repeat(500000)],
  ]);
  assert.equal(city.name, "project");
  assert.equal(city.skipped, unsafe.length + 2);
  assert.deepEqual(
    city.files.map((f) => f.path),
    ["a.js", "src/b.js"],
  );
  await assert.rejects(open([["empty.bin"]]), /No supported/);
  await assert.rejects(open([["app.js"], ["app.js"]]), /duplicate/);
  await assert.rejects(open([[Buffer.from([0xff, 0x61])]]), /UTF-8/);
});

test("a ZIP page only reads the requested entries and validates them on demand", async () => {
  const many = Array.from({ length: MAX_FILES }, (_, i) => [
    "src/" + i + ".js",
    "",
    { method: 0 },
  ]);
  const index = await archiveIndex(
    file([...many, ["zz.js", "broken", { crc: 0 }]]),
    signal,
  );
  assert.equal(index.entries.length, 3501);
  assert.equal(index.entries.at(-1).path, "zz.js");
  const first = await localPage(index, "src", 1, signal, () => {});
  assert.equal(first.files.length, MAX_FILES);
  await assert.rejects(
    localPage(index, "", 2, signal, () => {}),
    /damaged/,
  );
  await assert.rejects(compare(many, [["zz.js"]], false), /3,500/);
});

test("rejects malformed headers, truncated data and corrupt or unsupported members before committing", async () => {
  const valid = zip([["lib/f.js", "example\n"]]);
  const bad = async (buffer) =>
    assert.rejects(openArchive(new Blob([buffer]), signal), /damaged|ZIP64/);
  await bad(Buffer.from("no data"));
  await bad(valid.subarray(0, -1));
  for (const offset of [0, 8, 14, 30, valid.length - 10, valid.length - 6]) {
    const b = Buffer.from(valid);
    b[offset] ^= 1;
    await bad(b);
  }
  await assert.rejects(open([["src.ts", "x", { crc: 0 }]]), /damaged/);
  await assert.rejects(
    open([["src.ts", "x".repeat(150000), { size: 12 }]]),
    /damaged/,
  );
  await assert.rejects(open([["src.ts", "x", { method: 12 }]]), /Deflate/);
  await assert.rejects(open([["src.ts", "x", { flags: 1 }]]), /password/);
  await assert.rejects(
    archiveIndex({ size: 128 * 1024 * 1024 + 1 }, signal),
    /128 MiB/,
  );
  await assert.rejects(
    archiveIndex(
      file(
        Array.from({ length: 404 }, (_, i) => [
          i + ".ts",
          "",
          { size: 499999 },
        ]),
      ),
      signal,
    ),
    /192 MiB/,
  );
  const split = Buffer.from(valid);
  split.writeUInt16LE(1, split.length - 18);
  await bad(split);
  const wide = Buffer.from(valid);
  wide.writeUInt32LE(0xffffffff, wide.length - 6);
  await bad(wide);
});

test("ZIP comparison detects equal-length edits, empty files, byte changes and new roots", async () => {
  const a = [
    ["code-1/src/a.ts", "v1"],
    ["code-1/old.lua", ""],
    ["code-1/readme.md", "ok"],
    ["code-1/bom.py", "\ufeffA"],
  ];
  const b = [
    ["code-2/src/a.ts", "v2"],
    ["code-2/new.lua", ""],
    ["code-2/readme.md", "ok", { method: 0 }],
    ["code-2/bom.py", "A"],
  ];
  const city = await compare(a, b);
  assert.equal(city.local, true);
  assert.deepEqual(city.comparison.counts, {
    modified: 2,
    added: 1,
    removed: 1,
    unchanged: 1,
  });
  assert.equal(city.comparison.head.label, "v2.zip");
  assert.deepEqual(
    city.files.find((f) => f.path === "src/a.ts"),
    { path: "src/a.ts", status: "modified", size: 2, before: 2, after: 2 },
  );
  assert.equal(city.files.find((f) => f.path === "new.lua").before, null);
  assert.equal(city.files.find((f) => f.path === "old.lua").before, 0);
  assert.equal(city.archiveDiff.base.root, "code-1/");
  assert.equal((await compare(a, b, false)).comparison.counts.added, 4);
});

test("excludes unreadable paths on both sides, preserving accurate comparison totals", async () => {
  const city = await compare(
    [
      ["main.js", "a"],
      ["b.ts", "ok"],
      ["c.ts", "ok"],
      ["d.ts", "ok"],
    ],
    [
      ["main.js", "a"],
      ["b.ts", "bin\0ary"],
      ["c.ts", "ok", { size: 500000 }],
      ["d.ts", "main.js", { mode: 0xa1ff }],
    ],
  );
  assert.deepEqual(city.comparison.counts, {
    modified: 0,
    added: 0,
    removed: 0,
    unchanged: 1,
  });
  assert.equal(city.skipped, 3);
  await assert.rejects(
    compare([["x.py", "\0"]], [["x.py", "ok"]]),
    /No comparable/,
  );
});

test("added-only and removed-only snapshots work with an empty ZIP", async () => {
  assert.equal(
    (await compare([], [["first.rs", "fn main(){}"]])).comparison.counts.added,
    1,
  );
  assert.equal(
    (await compare([["last.ts", ""]], [])).comparison.counts.removed,
    1,
  );
  await assert.rejects(compare([], []), /No comparable/);
});

test("cancellation interrupts indexing, decompression and comparison", async () => {
  const batch = file(
    Array.from({ length: 1030 }, (_, i) => [i + ".js", "export default " + i]),
  );
  const ac = new AbortController();
  await assert.rejects(
    archiveIndex(batch, ac.signal, () => ac.abort()),
    { name: "AbortError" },
  );
  const bc = new AbortController();
  const index = await archiveIndex(batch, bc.signal);
  const work = index.entries[0].file.text(bc.signal);
  bc.abort();
  await assert.rejects(work, { name: "AbortError" });
  const cc = new AbortController();
  await assert.rejects(
    compareArchives(batch, batch, cc.signal, (i, n, part) => {
      if (part === "compare") cc.abort();
    }),
    { name: "AbortError" },
  );
});
test("without decompression, explain the missing feature and keep stored files usable", async (t) => {
  const compressed = file([["src/a.js", "const size = 1;", { method: 8 }]]);
  const stored = file([["src/a.js", "const size = 2;", { method: 0 }]]);
  const { codeSample } = await import("./folders.mjs");
  const descriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    "DecompressionStream",
  );
  t.after(() =>
    Object.defineProperty(globalThis, "DecompressionStream", descriptor),
  );
  Object.defineProperty(globalThis, "DecompressionStream", {
    configurable: true,
    value: undefined,
  });
  await assert.rejects(codeSample(), /Update your browser/);
  await assert.rejects(openArchive(compressed, signal), /Update your browser/);
  assert.equal((await openArchive(stored, signal)).files.length, 1);
});
