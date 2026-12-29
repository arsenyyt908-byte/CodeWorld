const fs = require("node:fs");
const path = require("node:path");
const { parseArgs } = require("node:util");
const { reportGit, compareGit, gitImpact } = require("../vscode/git.js");
const { impactModel } = require("../impact.mjs");
const { version } = require("../package.json");
const { reportData, renderReport } = require("./report.cjs");

const help = [
  "CodeWorld CLI " +
    version +
    " · Review two local Git commits in an offline 3D city.",
  "",
  "  node CodeWorld-CLI.cjs [folder] [--base HEAD~1] [--head HEAD] [--out review.html]",
  "",
  "  --repo <dir>   Repository or subdirectory (default: current folder)",
  "  --base <ref>   Older branch, tag or commit (default: HEAD~1)",
  "  --head <ref>   Newer branch, tag or commit (default: HEAD)",
  "  --out, -o      New HTML file (default: codeworld-review.html)",
  "  --redact       Hide repository, path names and commit IDs in the report",
  "  --impact       Find unchanged files linked to changes via static imports",
  "  --version, -v  Print the version",
  "  --help, -h     Print help",
  "",
  "Uses the Git executable and local commits only. No checkout or upload.",
  "Reports include file paths and commit IDs by default. Review before sharing.",
].join("\n");
async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    strict: true,
    options: {
      repo: { type: "string" },
      base: { type: "string", default: "HEAD~1" },
      head: { type: "string", default: "HEAD" },
      out: { type: "string", short: "o", default: "codeworld-review.html" },
      redact: { type: "boolean" },
      impact: { type: "boolean" },
      version: { type: "boolean", short: "v" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) return console.log(help);
  if (values.version) return console.log(version);
  if (
    positionals.length > 1 ||
    (positionals.length && values.repo !== undefined)
  )
    throw Error("Use one folder or --repo. See --help.");
  const dir = values.repo ?? positionals[0] ?? ".";
  if (!dir || !fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory())
    throw Error("Choose an existing repository directory.");
  const root = fs.realpathSync(dir);
  const target = path.resolve(values.out);
  if (path.extname(target).toLowerCase() !== ".html")
    throw Error("--out must be a new .html file.");
  const changes = await reportGit(root, values.base, values.head);
  if (!changes.files.length)
    return console.log("No changed files in this folder. No report written.");
  const city = reportData(
    path.basename(root) || "Git comparison",
    changes,
    values.redact,
  );
  let impact;
  if (values.impact) {
    // Use the exact commits selected above even if a branch moves mid-run.
    const signal = new AbortController().signal;
    const pair = await compareGit(root, changes.base, changes.head, signal, {
      lineStats: false,
    });
    const snapshots = await gitImpact(root, pair.blobs, signal);
    const result = impactModel(pair.city.files, snapshots).search();
    impact = {
      direct: result.direct,
      indirect: result.indirect,
      tests: result.tests,
      skipped: snapshots.base.skipped + snapshots.head.skipped,
      capped: snapshots.base.capped + snapshots.head.capped,
      rows: values.redact ? [] : result.rows,
    };
  }
  const html = renderReport(city, undefined, impact);
  try {
    fs.writeFileSync(target, html, {
      encoding: "utf8",
      flag: "wx",
      mode: 0o600,
    });
  } catch (error) {
    if (error.code === "EEXIST")
      throw Error("Output already exists. Choose a new file with --out.");
    throw Error(
      "Cannot write the report. Choose an existing writable output folder.",
    );
  }
  console.log("Created " + JSON.stringify(values.out));
  if (impact)
    console.log(
      "Import impact · " +
        impact.direct +
        " direct / " +
        impact.indirect +
        " indirect / " +
        impact.tests +
        " with test names",
    );
  console.log(
    city.files.length +
      (city.files.length === 1 ? " file" : " files") +
      " · +" +
      city.review.additions +
      " / -" +
      city.review.deletions,
  );
  console.log(
    city.redacted
      ? "Names and commit IDs hidden. Counts and district grouping retained."
      : "Includes file paths and commit IDs. Use --redact to hide them.",
  );
}
main().catch((e) => {
  console.error("CodeWorld: " + e.message);
  process.exitCode = 1;
});
