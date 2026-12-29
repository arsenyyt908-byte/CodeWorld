import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_COVERAGE,
  branchView,
  parseCoverage,
  decodeCoverage,
  percent,
  band,
  missed,
  byMissed,
  gapPreview,
} from "./coverage.mjs";
import demo from "./coverage-demo.json" with { type: "json" };
const record = (name, ...hits) =>
  [
    "TN:ignored",
    "SF:" + name,
    ...hits.map((row) => "DA:" + row),
    "end_of_record",
    "",
  ].join("\n");

test("LCOV merges repeated tests by file and line, and reports measured lines only", () => {
  const one = record("src/a.ts", "9,0", "4,0,abc", "7,0", "3,1", "6,0");
  const two = record("./src\\a.ts", "3,0", "4,200,abc", "10,0");
  const raw =
    "\uFEFF" +
    one +
    two +
    record("src/b.ts", "42,0") +
    record("no-data.cpp") +
    record("hit.lua", "2,956");
  const data = parseCoverage(raw.replaceAll("\n", "\r\n"));
  assert.deepEqual(data.coverage, { hit: 3, lines: 8, empty: 1, merged: 1 });
  assert.equal(percent(data.coverage), "37.5%");
  const sorted = data.files.sort(byMissed);
  assert.deepEqual(
    sorted.map((f) => [f.path, band(f), missed(f)]),
    [
      ["src/a.ts", "low", 4],
      ["src/b.ts", "none", 1],
      ["hit.lua", "full", 0],
      ["no-data.cpp", "empty", 0],
    ],
  );
  assert.equal(gapPreview(sorted[0]), "6–7, 9–10");
  assert.equal(gapPreview(sorted[0], 1), "6–7, …");
  assert.equal(gapPreview(sorted[1]), "42");
  assert.equal(gapPreview(sorted[2]), "All measured lines hit");
  assert.equal(percent(sorted[3]), "No data");
  assert.equal(percent({ lines: 25001, hit: 25000 }), ">99.9%");
  assert.equal(percent({ lines: 25001, hit: 1 }), "<0.1%");
  assert.equal(band({ lines: 10, hit: 9 }), "high");
});
test("LCOV normalizes platform labels without mixing roots, and redaction omits original values", () => {
  const raw =
    record("D:\\secret-22\\work\\lib\\index.js", "2,0,code-check-90") +
    record("D:/secret-22/work/test/спека.lua", "4,1") +
    record("/home/other/source.luau", "4,1");
  const log = [];
  const city = parseCoverage(raw, {
    bind: (id, path) => {
      log.push([id, path]);
      return path.endsWith(".js");
    },
  });
  assert.deepEqual(log, [
    ["D:/secret-22/work/lib/index.js", "Root 1/lib/index.js"],
    ["D:/secret-22/work/test/спека.lua", "Root 1/test/спека.lua"],
    ["/home/other/source.luau", "Root 2/source.luau"],
  ]);
  assert.doesNotMatch(JSON.stringify(city), /secret-22|home|code-check-90/);
  assert.equal(city.files.filter((f) => f.inWorkspace).length, 1);
  const hidden = parseCoverage(raw, {
    redact: true,
    bind: () => assert.fail("redacted files must not bind"),
  });
  assert.doesNotMatch(
    JSON.stringify(hidden),
    /спека|index.js|other|secret-22|code-check-90|luau|source/,
  );
  assert.deepEqual(hidden.coverage, city.coverage);
  assert.deepEqual(hidden.files[0].gaps, [2, 2]);
  assert.throws(
    () =>
      parseCoverage(
        record("/opt/site/path.js", "1,0") + record("path.js", "1,1"),
      ),
    /overlap/,
  );
});
test("LCOV rejects empty, malformed, conflicting, oversized and truncated input", () => {
  for (const v of [
    "",
    "SF:only.ts\nLF:1\nLH:0\nend_of_record",
    "DA:1,0",
    "SF:xyz\nDA:1,1\n",
    "SF:a\nSF:b",
    record("../x.java", "1,0"),
    record("src\0x.md", "1,0"),
    record("u\u202ej", "1,0"),
    record("x.js", "0,1"),
    record("x.js", "-2,0"),
    record("x.js", "1,-1"),
    record("x.js", "1,bad"),
    record("x.js", "12.3,1"),
    record("p.ts", "2,0,aaa", "2,1,bbb"),
    record("x.js", "2147483648,0"),
  ])
    assert.throws(() => parseCoverage(v), /LCOV/);
  assert.throws(() => decodeCoverage(Uint8Array.of(0xff)), /UTF-8/);
  assert.throws(
    () => decodeCoverage(new Uint8Array(MAX_COVERAGE + 1)),
    /16 MiB/,
  );
  assert.throws(
    () =>
      parseCoverage(
        Array.from({ length: 3501 }, (_, i) => record("p" + i, "1,0")).join(""),
      ),
    /3,500/,
  );
  assert.throws(
    () =>
      parseCoverage("SF:one\n" + "DA:1,1\n".repeat(500001) + "end_of_record"),
    /500,000/,
  );
});
test("compressed missing ranges exactly reconstruct the union of uncovered lines", () => {
  for (let step = 1; step <= 29; step++) {
    const rows = [],
      measured = new Set(),
      seen = new Set();
    for (let i = 0; i < 140; i++) {
      const n = 1 + ((step * 31 + 53 * i * i) % 128),
        hit = (i + step) % 5 === 0;
      rows.push(n + "," + (hit ? 1 : 0));
      measured.add(n);
      if (hit) seen.add(n);
    }
    const city = parseCoverage(record("scope.py", ...rows)),
      { gaps, lines, hit } = city.files[0],
      out = [];
    for (let i = 0; i < gaps.length; i += 2)
      for (let line = gaps[i]; line <= gaps[i + 1]; line++) out.push(line);
    assert.equal(lines, measured.size);
    assert.equal(hit, seen.size);
    assert.deepEqual(
      out,
      [...measured].filter((n) => !seen.has(n)).sort((a, b) => a - b),
    );
  }
});
test("pinned module test example counts line hits and gaps independently", () => {
  assert.equal(demo.files.length, 16);
  let total = 0,
    hits = 0;
  for (const f of demo.files) {
    let count = 0;
    for (let i = 0; i < f.gaps.length; i += 2)
      count += f.gaps[i + 1] - f.gaps[i] + 1;
    assert.equal(count, missed(f));
    total += f.lines;
    hits += f.hit;
  }
  assert.deepEqual(
    [hits, total, percent(demo.coverage)],
    [2289, 2427, "94.3%"],
  );
  assert.equal(demo.files.slice().sort(byMissed)[0].path, "data.mjs");
});
test("LCOV preserves missed branches on hit lines without copying expressions into the report", () => {
  const file = "src/api.rs";
  const a = [
    "SF:" + file,
    "DA:4,1",
    "DA:7,1",
    "BRDA:4,0,private_ok(a,b),-",
    "BRDA:4,0,other,0",
    "BRDA:4,e1,exception,0",
    "BRDA:7,0,0,1",
    "end_of_record",
  ];
  const b = [
    "SF:" + file,
    "DA:4,0",
    "BRDA:4,0,private_ok(a,b),4",
    "BRDA:7,0,0,0",
    "end_of_record",
  ];
  const report = parseCoverage(
    [...a, ...b, record("other.css", "3,0")].join("\n"),
  );
  const hit = report.files.find((f) => f.path === file);
  assert.equal(percent(hit), "100%");
  assert.equal(percent(branchView(hit)), "50%");
  assert.equal(missed(branchView(hit)), 2);
  assert.deepEqual(hit.branches.gaps, [4, 2]);
  assert.equal(gapPreview(branchView(hit)), "4 (×2)");
  assert.equal(
    gapPreview(branchView(report.files.find((f) => f.path !== file))),
    "No branch data",
  );
  assert.deepEqual(report.coverage.branches, { hit: 2, total: 4, empty: 1 });
  assert.doesNotMatch(JSON.stringify(report), /private_ok|exception/);
  for (const bad of [
    "BRDA:0,1,2,3",
    "BRDA:8,0,,0",
    "BRDA:8,1,2,-4",
    "BRDA:8,c,2,3",
  ]) {
    assert.throws(
      () =>
        parseCoverage(
          ["SF:" + file, "DA:8,1", bad, "end_of_record"].join("\n"),
        ),
      /LCOV/,
    );
  }
  assert.equal(percent(branchView(demo.coverage)), "92.5%");
  assert.equal(missed(branchView(demo.coverage)), 80);
});
