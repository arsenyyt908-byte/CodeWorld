const fs = require("node:fs");
const path = require("node:path");
const { parseArgs } = require("node:util");
const { scanCity, writeCity } = require("../portable-node.cjs");
const {
  reportGit,
  compareGit,
  gitImpact,
  gitHistory,
} = require("../vscode/git.js");
const { MAX_STEPS } = require("../history-data.mjs");
const { impactModel } = require("../impact.mjs");
const { readCoverage } = require("../coverage-node.cjs");
const { percent, missed, branchView } = require("../coverage.mjs");
const { version } = require("../package.json");
const { reportData, renderReport } = require("./report.cjs");

const help = [
  "CodeWorld CLI " +
    version +
    " · Save a city, check coverage, review changes or replay Git history offline.",
  "",
  "  node CodeWorld-CLI.cjs --city [folder] [--names] [--focus path [--to path]] [-o city.html]",
  "  node CodeWorld-CLI.cjs [folder] [--base HEAD~1] [--head HEAD] [--out review.html]",
  "  node CodeWorld-CLI.cjs [folder] --timeline [--head HEAD] [--steps 12] [-o history.html]",
  "",
  "  node CodeWorld-CLI.cjs --coverage lcov.info [-o coverage.html] [--redact]",
  "",
  "  --city         Export local files and import links without Git (default: codeworld-city.html)",
  "  --names        Include relative paths in --city. Names are hidden by default",
  "  --focus <path> Select a file in --city using its project-relative path",
  "  --to <path>    Start --city on an import path from --focus to this file",
  "  --coverage     Read a local LCOV file without Git (default output: codeworld-coverage.html)",
  "  --repo <dir>   Repository or subdirectory (default: current folder)",
  "  --base <ref>   Older branch, tag or commit (default: HEAD~1)",
  "  --head <ref>   Newer branch, tag or commit (default: HEAD)",
  "  --out, -o      New HTML file (default: codeworld-review.html or codeworld-history.html)",
  "  --redact       Hide repository, path names and commit IDs in the report",
  "  --impact       Find unchanged files linked to changes via static imports",
  "  --timeline     Replay first-parent Git history. Use without --impact or --base",
  "  --steps <n>    Recent commits touching this folder (2–" +
    MAX_STEPS +
    ", default: 12)",
  "  --version, -v  Print the version",
  "  --help, -h     Print help",
  "",
  "Git modes use local commits only. No checkout or upload.",
  "Git and coverage reports include paths by default. Review before sharing.",
].join("\n");
async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    strict: true,
    options: {
      city: { type: "boolean" },
      names: { type: "boolean" },
      focus: { type: "string" },
      to: { type: "string" },
      repo: { type: "string" },
      base: { type: "string" },
      head: { type: "string" },
      coverage: { type: "string" },
      out: { type: "string", short: "o" },
      redact: { type: "boolean" },
      impact: { type: "boolean" },
      timeline: { type: "boolean" },
      steps: { type: "string" },
      version: { type: "boolean", short: "v" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) return console.log(help);
  if (values.version) return console.log(version);
  if (values.city) {
    if (
      positionals.length > 1 ||
      (positionals.length && values.repo !== undefined) ||
      ["base", "head", "steps", "timeline", "impact", "coverage"].some(
        (k) => values[k] !== undefined,
      )
    )
      throw Error(
        "Use --city with a single folder and no Git or coverage options.",
      );
    if (values.names && values.redact)
      throw Error("Use either --names or --redact.");
    if (values.to !== undefined && !values.focus)
      throw Error("--to requires --focus.");
    const root = values.repo ?? positionals[0] ?? ".";
    if (!root || !fs.statSync(root, { throwIfNoEntry: false })?.isDirectory())
      throw Error("Choose an existing folder for --city.");
    const out = values.out ?? "codeworld-city.html";
    const target = path.resolve(out);
    if (path.extname(target).toLowerCase() !== ".html")
      throw Error("--out must be a new .html file.");
    const relative = (p) => p?.replaceAll("\\", "/").replace(/^\.\//, "");
    const { city, count, cyclic, skipped } = await scanCity(root, {
      names: values.names,
      focus: relative(values.focus),
      to: relative(values.to),
    });
    await writeCity(target, city);
    console.log("Created " + JSON.stringify(out));
    const units = (amount, noun) =>
      amount + " " + noun + (amount === 1 ? "" : "s");
    console.log(
      units(city.files.length, "file") +
        " · " +
        units(count, "import link") +
        " · " +
        units(cyclic, "file") +
        " in cycles · " +
        skipped +
        " skipped",
    );
    console.log(
      city.redacted
        ? "Names hidden. Sizes, line counts, folder structure and import links retained."
        : "Includes relative paths, sizes, line counts, folder structure and import links.",
    );
    return;
  }
  if (values.names || values.focus !== undefined || values.to !== undefined)
    throw Error("--names, --focus and --to require --city.");
  if (values.coverage !== undefined) {
    if (
      !values.coverage ||
      positionals.length ||
      ["repo", "base", "head", "timeline", "steps", "impact"].some(
        (key) => values[key] !== undefined,
      )
    )
      throw Error("Use --coverage <lcov.info> with --redact and --out only.");
    const out = values.out ?? "codeworld-coverage.html";
    const target = path.resolve(out);
    if (path.extname(target).toLowerCase() !== ".html")
      throw Error("--out must be a new .html file.");
    const city = await readCoverage(values.coverage, { redact: values.redact });
    save(target, out, renderReport(city));
    console.log(
      percent(city.coverage) +
        " line coverage · " +
        city.coverage.hit +
        "/" +
        city.coverage.lines +
        " hit · " +
        missed(city.coverage) +
        " missed · " +
        city.files.length +
        " files",
    );
    if (city.coverage.branches) {
      const b = branchView(city.coverage);
      console.log(
        percent(b) +
          " branch coverage · " +
          b.hit +
          "/" +
          b.lines +
          " taken · " +
          missed(b) +
          " missed",
      );
    }
    console.log(
      city.redacted
        ? "File names hidden. Counts, line numbers and district grouping retained."
        : "Includes source paths and missed line numbers. Use --redact to hide names.",
    );
    return;
  }
  values.head ??= "HEAD";
  if (values.timeline && (values.impact || values.base !== undefined))
    throw Error(
      "Use --timeline with --head and --steps, without --base or --impact.",
    );
  if (values.steps !== undefined && !values.timeline)
    throw Error("--steps requires --timeline.");
  if (values.steps !== undefined && !/^[1-9]\d?$/.test(values.steps))
    throw Error("--steps must be an integer from 2 to " + MAX_STEPS + ".");
  values.out ??= values.timeline
    ? "codeworld-history.html"
    : "codeworld-review.html";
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
  if (values.timeline) {
    const timeline = await gitHistory(root, {
      head: values.head,
      steps: Number(values.steps ?? 12),
      redact: values.redact,
    });
    const city = {
      local: true,
      name: values.redact
        ? "Private timeline"
        : path.basename(root) || "Git history",
      redacted: !!values.redact,
      timeline,
    };
    save(target, values.out, renderReport(city));
    console.log(
      timeline.steps.length +
        " snapshots · " +
        timeline.paths.length +
        " distinct paths",
    );
    console.log(
      values.redact
        ? "Names, commit IDs and dates hidden. File sizes and district grouping retained."
        : "Includes file paths, commit IDs and dates. Use --redact to hide them.",
    );
    return;
  }
  const changes = await reportGit(root, values.base ?? "HEAD~1", values.head);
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
  save(target, values.out, renderReport(city, undefined, impact));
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
function save(target, out, html) {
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
  console.log("Created " + JSON.stringify(out));
}
main().catch((e) => {
  console.error("CodeWorld: " + e.message);
  process.exitCode = 1;
});
