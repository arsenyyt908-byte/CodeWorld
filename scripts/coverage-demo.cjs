const fs = require("node:fs");
const { readCoverage } = require("../coverage-node.cjs");
// Generate the trace with Node 22.22.0 in the v2.6.0 checkout. See README.
async function main() {
  if (!process.argv[2])
    throw Error("Pass the LCOV info file from the v2.6.0 module tests.");
  const city = await readCoverage(process.argv[2]);
  const data = city.files.find((f) => f.path === "data.mjs");
  if (
    city.files.length !== 16 ||
    city.coverage.lines !== 2427 ||
    city.coverage.hit !== 2289 ||
    city.coverage.branches.total !== 1067 ||
    city.coverage.branches.hit !== 987 ||
    data?.lines !== 223 ||
    data.hit !== 164 ||
    !city.files.every(
      (f) =>
        /^(?:scripts\/)?[a-z-]+\.(?:mjs|cjs)$/.test(f.path) &&
        fs.existsSync(f.path),
    )
  )
    throw Error("Unexpected coverage data. Use the pinned test run.");
  city.name = "CodeWorld 2.6 · Module tests";
  city.coverageExample = true;
  fs.writeFileSync("coverage-demo.json", JSON.stringify(city) + "\n");
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
