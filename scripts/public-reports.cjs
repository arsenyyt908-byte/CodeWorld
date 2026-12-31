// Rebuild public examples exclusively from published revisions and the
// checked-in coverage snapshot, regardless of the current checkout name.
const fs = require("node:fs");
const { gunzipSync } = require("node:zlib");
const template = require("../cli/template.cjs");
const {
  reportGit,
  compareGit,
  gitHistory,
  gitImpact,
} = require("../vscode/git.js");
const { reportData, renderReport } = require("../cli/report.cjs");
const { impactModel } = require("../impact.mjs");
const output = require("node:path").resolve(__dirname, "../docs");
const repo = require("node:path").resolve(__dirname, "..");
const base = "c6d6c3e82477cc0fe4daf08341278a3b06cfa8e5";
const head = "5e94dcc884e53290499073974eee111c9b47fe22";
const release = "393d46c18299620c7a5a416ac0c6f80ca70bd212"; // v2.5.0
async function generate() {
  const signal = new AbortController().signal;
  const html = gunzipSync(
    Buffer.from(await template(require("../build.cjs")), "base64"),
  ).toString("utf8");
  const review = reportData("CodeWorld", await reportGit(repo, base, head));
  const pair = await compareGit(repo, base, head, signal, { lineStats: false });
  const snaps = await gitImpact(repo, pair.blobs, signal);
  const impact = impactModel(pair.city.files, snaps).search();
  const timeline = await gitHistory(repo, {
    head: release,
    steps: 21,
    redact: false,
  });
  const history = { local: true, name: "CodeWorld", redacted: false, timeline };
  const { coverageExample, ...coverage } = require("../coverage-demo.json");
  coverage.name = "Test coverage";
  if (
    !coverageExample ||
    timeline.steps.length !== 21 ||
    review.review.head !== head
  )
    throw Error(
      "Expected the complete public sample history and coverage snapshot.",
    );
  const pages = {
    "history.html": renderReport(history, html),
    "coverage.html": renderReport(coverage, html),
    "review.html": renderReport(review, html, {
      ...impact,
      skipped: snaps.base.skipped + snaps.head.skipped,
      capped: snaps.base.capped + snaps.head.capped,
    }),
  };
  fs.mkdirSync(output, { recursive: true });
  for (const [file, text] of Object.entries(pages))
    fs.writeFileSync(output + "/" + file, text);
  console.log("Updated history, coverage and review demos.");
}
generate().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
