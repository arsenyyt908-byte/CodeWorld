const fs = require("node:fs");
const { spawnSync } = require("node:child_process");
const { readCoverage } = require("../coverage-node.cjs");
const { percent, branchView } = require("../coverage.mjs");
async function run() {
  const files = fs
    .readdirSync(".")
    .filter((name) => name.endsWith(".test.mjs"))
    .sort();
  if (!files.length) throw Error("Run from the CodeWorld project directory.");
  fs.mkdirSync("dist", { recursive: true });
  const path = "dist/lcov.info";
  const result = spawnSync(
    process.execPath,
    [
      "--experimental-test-coverage",
      "--test-coverage-exclude=**/*.test.mjs",
      "--test-reporter=spec",
      "--test-reporter-destination=stdout",
      "--test-reporter=lcov",
      "--test-reporter-destination=" + path,
      "--test",
      ...files,
    ],
    { stdio: "inherit", windowsHide: true },
  );
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw Error("Module tests failed. Do not use the partial LCOV result.");
  const { coverage, files: measured } = await readCoverage(path);
  console.log(
    "Open " +
      path +
      " in CodeWorld · " +
      measured.length +
      " measured files · " +
      percent(coverage) +
      " lines · " +
      percent(branchView(coverage)) +
      " branches",
  );
}
run().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
