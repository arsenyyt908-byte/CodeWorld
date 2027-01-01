import test from "node:test";
import assert from "node:assert/strict";
import demo from "./problems-demo.json" with { type: "json" };
import {
  parseProblems,
  editorFinding,
  matchingRows,
  MAX_PROBLEMS,
  MAX_REPORT,
  issueHeight,
  issueLevel,
  issueSummary,
} from "./problems.mjs";

const record = (filePath, messages = []) => ({ filePath, messages });
const parse = (rows) => parseProblems(JSON.stringify(rows));
test("ESLint json and json-with-metadata keep the same relative paths, locations and active findings", () => {
  const records = [
    {
      ...record("C:\\Users\\Analyst\\app\\lib\\same.js", [
        { ruleId: "a", severity: 1, line: 3, column: 2, message: "Warning" },
        {
          ruleId: "b",
          severity: 2,
          line: 3,
          column: 9,
          message: "Unknown name",
          fix: { text: "private-fix" },
        },
        {
          ruleId: "c",
          severity: 2,
          line: 3,
          column: 5,
          message: "Other error",
        },
      ]),
      source: "private-source",
      output: "private-output",
      suppressedMessages: [{ message: "suppressed" }],
    },
    record("C:/Users/Analyst/app/src/same.js"),
  ];
  const normal = parse(records);
  const data = new TextEncoder().encode(
    "\ufeff" +
      JSON.stringify({
        results: records,
        metadata: { rulesMeta: { "private-rule": {} } },
      }),
  );
  assert.deepEqual(parseProblems(data.buffer), normal);
  assert.deepEqual(
    normal.files.map((f) => f.path),
    ["lib/same.js", "src/same.js"],
  );
  assert.deepEqual(normal.problems, { errors: 2, warnings: 1, affected: 1 });
  assert.equal(normal.local, true);
  assert.deepEqual(
    normal.files[0].issues.map((i) => i.column),
    [5, 9, 2],
  );
  assert.doesNotMatch(
    JSON.stringify(normal),
    /private|suppressed|Analyst|Users/,
  );
  assert.equal(issueLevel(normal.files[0]), 2);
  assert.equal(issueLevel(normal.files[1]), 0);
  assert.equal(issueSummary(normal.files[1]), "None reported");
  assert(issueHeight(normal.files[0]) > issueHeight(normal.files[1]));
});
test("missing coordinates and fatal parser errors never invent a line or trust the summary counters", () => {
  const city = parse([
    record("/home/me/x.js", [
      { severity: 2, ruleId: null, fatal: true, line: -1, column: 80 },
    ]),
    {
      ...record("/home/me/y.js", [{ severity: 1, message: "ignored file" }]),
      warningCount: 123,
    },
  ]);
  assert.deepEqual(city.problems, { errors: 1, warnings: 1, affected: 2 });
  assert.deepEqual(city.files[0].issues[0], {
    level: 2,
    rule: "Parsing error",
    line: 0,
    column: 0,
    message: "",
  });
  assert.equal(issueLevel(city.files[1]), 1);
  assert.equal(city.files[1].issues[0].line, 0);
  assert.deepEqual(parse([record("ok.js")]).problems, {
    errors: 0,
    warnings: 0,
    affected: 0,
  });
});
test("bad paths, ambiguous reports, oversized input and malformed diagnostics fail early", () => {
  for (const bad of [
    "",
    null,
    12,
    {},
    "https://site.example/x.js",
    "src/../x.js",
    "a\u202eb.js",
    "\0bad",
    "a/./../../x",
  ]) {
    assert.throws(() => parse([record(bad)]), /path/);
  }
  assert.throws(() => parse([record("x.js"), record("./x.js")]), /overlap/);
  assert.throws(() => parseProblems("[]"), /No ESLint/);
  assert.throws(() => parse([{ filePath: "a.js" }]), /messages/);
  assert.throws(() => parse([record("test.js", [{ severity: 0 }])]), /message/);
  assert.throws(() => parseProblems(new Uint8Array([0xff])), /UTF-8/);
  assert.throws(() => parseProblems(new ArrayBuffer(MAX_REPORT + 1)), /16 MiB/);
  assert.throws(() => parse(Array(3501).fill(record("a.js"))), /3,500/);
  assert.throws(
    () =>
      parse([record("a.js", Array(MAX_PROBLEMS + 1).fill({ severity: 1 }))]),
    /25,000/,
  );
});
test("the Night Transit example finds both diagnostics on one line without mixing up the columns", () => {
  assert.equal(demo.files.length, 25);
  assert.deepEqual(demo.problems, { errors: 8, warnings: 8, affected: 9 });
  const results = matchingRows(demo.files, 0, "PLAN.JS").filter(
    (r) => r.issue.line === 3,
  );
  assert.deepEqual(
    results.map((row) => [row.issue.level, row.issue.column, row.index]),
    [
      [2, 31, 0],
      [1, 12, 3],
    ],
  );
  assert.equal(matchingRows(demo.files, 1, "eqeqeq").length, 3);
  assert.equal(matchingRows(demo.files, 2, "nightRoute").length, 1);
  const levels = matchingRows(demo.files, 0, "").map((row) => row.issue.level);
  assert.deepEqual(levels, [...Array(8).fill(2), ...Array(8).fill(1)]);
});
test("editor diagnostics convert positions once, omit messages and ignore information and hints", () => {
  const d = {
    severity: 0,
    source: "ts",
    message: "secret",
    code: { value: 2304, target: "private" },
    range: { start: { line: 0, character: 5 } },
  };
  assert.deepEqual(editorFinding(d, 6), {
    level: 2,
    line: 1,
    column: 6,
    rule: "ts · 2304",
    slot: 6,
  });
  assert.equal(
    editorFinding(
      { ...d, source: "C:\\private", code: "/private", severity: 1 },
      7,
    ).rule,
    "VS Code",
  );
  assert.equal(editorFinding({ ...d, severity: 1 }, 8).level, 1);
  for (const severity of [2, 3, 4, null])
    assert.equal(editorFinding({ ...d, severity }, 9), null);
  assert.equal(editorFinding({ ...d, range: {} }, 99), null);
});
