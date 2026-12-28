// Build two small snapshots from pinned commits of this repository.
// The selections are intentionally narrow so the demo also runs offline.
const { execFileSync } = require("node:child_process");
const { writeFileSync } = require("node:fs");
const before = "e6d9d4c6a38bdd449a6322dba826e9d6c3713c15";
const after = "c6d6c3e82477cc0fe4daf08341278a3b06cfa8e5";
const shared = [
  "build.cjs",
  "package.json",
  "data.mjs",
  "scope.mjs",
  "folders.mjs",
  "flight.mjs",
  "language.mjs",
  "fixture-lua",
  "fixture",
  "cli/build.cjs",
  "vscode/build.cjs",
  "vscode/scan.js",
  "vscode/git-env.cjs",
  "scripts/vscode-demo.cjs",
];
function snapshot(version, commit, files) {
  const prefix = "CodeWorld-" + version;
  const bytes = execFileSync("git", [
    "archive",
    "--format=zip",
    "-9",
    "--prefix=" + prefix + "/",
    commit,
    "--",
    ...files,
  ]);
  return {
    name: prefix + ".zip",
    commit,
    files,
    base64: bytes.toString("base64"),
  };
}
const sample = [
  snapshot("2.2", before, shared),
  snapshot("2.3", after, [
    ...shared,
    "imports.mjs",
    "trace.mjs",
    "scripts/png-test.cjs",
  ]),
];
writeFileSync("zip-demo.json", JSON.stringify(sample, null, 2) + "\n");
