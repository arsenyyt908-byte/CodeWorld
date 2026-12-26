import test from "node:test";
import assert from "node:assert/strict";
import {
  repository,
  parseTree,
  indexFolder,
  readSource,
  resolveImport,
  MAX_FILES,
} from "./data.mjs";
test("accept GitHub URLs and reject invalid addresses", () => {
  assert.equal(
    repository(" https://github.com/threejs/test.git/?a=b "),
    "threejs/test",
  );
  assert.equal(repository("a/b"), "a/b");
  for (let s of [
    "../test",
    "bad",
    "org/repo/pull/10",
    "https://githubXcom/org/repo",
  ])
    assert.throws(() => repository(s));
});
test("filter trees, bound scene size, preserve partial flag", () => {
  let sha = "a".repeat(40),
    tree = Array.from({ length: MAX_FILES + 1 }, (_, i) => ({
      path: "src/" + i,
      type: "blob",
      size: 123,
    }));
  assert.equal(parseTree({ tree, sha }).files.length, MAX_FILES);
  assert(parseTree({ tree, sha }).partial);
  assert(parseTree({ tree: tree.slice(0, 2), sha, truncated: true }).partial);
  assert.throws(() => parseTree({ tree: [], sha }));
  assert.throws(() => parseTree({ tree: [{ type: "tree", path: "a" }], sha }));
});
test("count lines with or without trailing newline", () => {
  for (const [s, n] of [
    ["", 0],
    ["a", 1],
    ["\r\n", 1],
    ["a\r\nb\r\n", 2],
    ["a\n\n", 2],
  ]) {
    assert.equal(readSource("a.js", s.length, s).lines, n);
  }
});
test("deduplicate imports and resolve relative modules without URL conversion", () => {
  const info = readSource(
    "a.ts",
    30,
    "import './b';import('./b');require('../c')",
  );
  assert.deepEqual(info.deps, ["./b", "../c"]);
  const paths = new Map([
    ["src/#1/b/index.tsx", 1],
    ["c.js", 2],
  ]);
  assert.equal(resolveImport(paths, "src/#1/a.ts", "./b"), 1);
  assert.equal(resolveImport(paths, "src/a.ts", "../c"), 2);
  assert.equal(resolveImport(paths, "src/a.ts", "../../c"), undefined);
});
test("skip heavy, unreadable and generated files, handle repeat cancellation", async () => {
  const make = (path, size = 1, text = async () => "x") => ({
    webkitRelativePath: "demo/" + path,
    size,
    text,
  });
  let signal = new AbortController().signal;
  const data = await indexFolder(
    [
      make("a.ts"),
      make("a.mjs", 500000),
      make("dist/out.js"),
      make("err.js", 3, async () => {
        throw Error();
      }),
    ],
    signal,
    () => {},
  );
  assert.equal(data.files.length, 1);
  assert.equal(data.skipped, 2);
  await assert.rejects(indexFolder([make("a.png")], signal, () => {}));
  const c = new AbortController();
  await assert.rejects(
    indexFolder(
      [
        make("a.ts", 1, async () => {
          c.abort();
          return "a";
        }),
      ],
      c.signal,
      () => {},
    ),
    { name: "AbortError" },
  );
});
