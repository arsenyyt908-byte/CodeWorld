// Run npm run extension first. The fixture contains only the two pinned
// commits' relative paths, sizes, status and resolved numeric import links.
const { compareGit, gitImpact } = require("../dist/git.cjs");
const { writeFileSync } = require("node:fs");
const assert = require("node:assert/strict");
(async () => {
  const base = "c6d6c3e82477cc0fe4daf08341278a3b06cfa8e5";
  const head = "5e94dcc884e53290499073974eee111c9b47fe22";
  const signal = new AbortController().signal;
  const { city, blobs } = await compareGit(process.cwd(), base, head, signal);
  const data = await gitImpact(process.cwd(), blobs, signal);
  const { impactModel } = await import("../impact.mjs");
  const model = impactModel(city.files, data),
    all = model.search();
  assert.deepEqual([all.direct, all.indirect, all.tests], [15, 5, 6]);
  city.comparison.base.label = "v2.3.0";
  city.comparison.head.label = "v2.4.0";
  const out = {
    name: "arsenyyt908-byte/CodeWorld",
    sampleImpact: true,
    comparison: city.comparison,
    files: city.files.map(({ path, status, before, after, size }) => ({
      path,
      status,
      before,
      after,
      size,
    })),
    impact: data,
  };
  writeFileSync("impact-demo.json", JSON.stringify(out, null, 2) + "\n");
  console.log(
    all.rows.length +
      " unchanged dependents across " +
      city.files.length +
      " paths",
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
