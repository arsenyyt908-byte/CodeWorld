import test from "node:test";
import assert from "node:assert/strict";
import { sourceRows, sourceText } from "./source.mjs";

const check = (a, b) => {
  const diff = sourceRows(a, b);
  assert.equal(
    diff.rows
      .filter((r) => r.left !== null)
      .map((r) => r.text)
      .join(""),
    a ?? "",
  );
  assert.equal(
    diff.rows
      .filter((r) => r.right !== null)
      .map((r) => r.text)
      .join(""),
    b ?? "",
  );
  let left = 0,
    right = 0;
  for (const row of diff.rows) {
    if (row.kind !== 1) assert.equal(row.left, ++left);
    if (row.kind !== -1) assert.equal(row.right, ++right);
  }
  return diff;
};

test("local source preserves original line endings, BOMs, empty files and line numbers", () => {
  const a = "\ufeffconst one=1;\r\n\rfoo\nbar";
  const b = "\ufeffconst one=1;\n\rfoo\nbar\n";
  const { changes, removed, added } = check(a, b);
  assert.deepEqual(changes, [0, 4]);
  assert.equal(removed, 2);
  assert.equal(added, 2);
  assert.equal(check(null, "").rows.length, 0);
  assert.equal(check("abc\n", null).removed, 1);
  assert.equal(check("same", "same").changes.length, 0);
  assert.deepEqual(
    sourceRows(null, "one\ntwo", false).rows.map((r) => r.right),
    [1, 2],
  );
  assert.throws(() => sourceRows("\n".repeat(50001), ""), /50,000/);
});

test("line groups reconstruct both sides through repeats, additions and removals", () => {
  let seed = 73;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0);
  const sample = () =>
    Array.from({ length: rand() % 35 }, () => String(rand() % 7) + "\n").join(
      "",
    );
  for (let i = 0; i < 200; i++) {
    const a = sample(),
      b = sample();
    const res = check(a, b);
    assert.equal(res.coarse, false);
    assert.equal(
      res.added - res.removed,
      b.split("\n").length - a.split("\n").length,
    );
    assert.deepEqual(
      res.changes,
      res.rows.flatMap(({ kind }, i) =>
        kind && !res.rows[i - 1]?.kind ? [i] : [],
      ),
    );
  }
});

test("large files use unique anchors and group expensive replacements within a bounded budget", () => {
  const n = 6000;
  const a = Array.from({ length: n }, (_, i) => "value" + i + "\n");
  const b = a.map((row, i) => (i % 200 === 0 ? "replacement\n" : row));
  const d = check(a.join(""), b.join(""));
  assert.equal(d.changes.length, 30);
  assert.equal(d.added, 30);
  assert(!d.coarse);
  const coarse = check("a\n".repeat(2000), "b\n".repeat(2000));
  assert(coarse.coarse);
  assert.deepEqual(coarse.changes, [0]);
});

test("local reader supports UTF-8 and declines binary, invalid encodings and cancelled reads", async () => {
  const file = new File(["\ufeffтест = 1"], "ok.py");
  const index = {
    entries: [
      { path: "ok.py", file },
      { path: "raw.js", file: new File([Buffer.from([0, 1])], "raw.js") },
      { path: "other.ts", file: new File([Buffer.from([255])], "other.ts") },
    ],
  };
  const ac = new AbortController();
  const read = (p) => sourceText(index, p, ac.signal);
  assert.equal(await read("ok.py"), "\ufeffтест = 1");
  assert.equal(await read("absent"), null);
  await assert.rejects(read("raw.js"), /Cannot display/);
  await assert.rejects(read("other.ts"), /UTF-8/);
  ac.abort();
  await assert.rejects(read("ok.py"), { name: "AbortError" });
});
test("large reordered blocks keep stable common anchors and preserve both inputs", () => {
  const lines = Array.from(
    { length: 1500 },
    (_, i) => "let item" + i + " = " + i + ";\n",
  );
  const block = lines.slice(300, 1300);
  const swapped = [
    ...block,
    ...lines.slice(0, 300),
    ...lines.slice(1300).reverse(),
  ];
  const diff = check(lines.join(""), swapped.join(""));
  assert(diff.rows.filter((r) => r.kind === 0).length >= block.length);
  assert.equal(diff.added, diff.removed);
});
