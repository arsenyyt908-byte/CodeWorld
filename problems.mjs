import { MAX_FILES, byPath } from "./scope.mjs";
import { labels, sourceName } from "./report-paths.mjs";

export const MAX_REPORT = 16 * 1024 * 1024;
export const MAX_PROBLEMS = 25000;
export const reportSizeError = "Choose an ESLint JSON report up to 16 MiB.";
export const tones = ["#4385a7", "#ffbe50", "#ff4669"];
export const issueLevel = (f) => (f.errors ? 2 : f.warnings ? 1 : 0);
export const issueHeight = (f) => 0.48 + Math.log2(1 + f.issues.length) * 1.55;
export const issueOrder = (a, b) =>
  b.level - a.level ||
  (a.line || Infinity) - (b.line || Infinity) ||
  a.column - b.column ||
  a.rule.localeCompare(b.rule);
export const fileOrder = (a, b) =>
  b.errors - a.errors || b.warnings - a.warnings || byPath(a, b);
export const countLabel = (n, label) =>
  n.toLocaleString("en") + " " + label + (n === 1 ? "" : "s");
export const issueSummary = (f) =>
  f.issues.length
    ? [
        f.errors && countLabel(f.errors, "error"),
        f.warnings && countLabel(f.warnings, "warning"),
      ]
        .filter(Boolean)
        .join(" · ")
    : "None reported";

// Only send the 3D view a compact model. Never keep a raw ESLint result,
// its source text, suggested edits or a VS Code Diagnostic object here.
export function problemCity(records, options = {}) {
  let errors = 0,
    warnings = 0,
    affected = 0;
  const files = records.map(({ path, issues }) => {
    const e = issues.reduce((n, x) => n + Number(x.level === 2), 0),
      w = issues.length - e;
    if (issues.length) affected++;
    errors += e;
    warnings += w;
    return { path, issues: issues.sort(issueOrder), errors: e, warnings: w };
  });
  return {
    name: options.live ? "Workspace problems" : "ESLint report",
    local: true,
    files: files.sort(byPath),
    problems: { errors, warnings, affected, ...options },
  };
}

const clean = (s, max) =>
  typeof s === "string"
    ? s
        .slice(0, max)
        .replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, " ")
        .trim()
    : "";
const coordinate = (n) =>
  Number.isSafeInteger(n) && n > 0 && n <= 2147483647 ? n : 0;
function finding(m) {
  if (!m || (m.severity !== 1 && m.severity !== 2))
    throw Error(
      "Invalid ESLint message. Use the json or json-with-metadata formatter.",
    );
  const line = coordinate(m.line);
  return {
    level: m.severity,
    line,
    column: line ? coordinate(m.column) : 0,
    rule: clean(m.ruleId, 140) || (m.fatal ? "Parsing error" : "ESLint"),
    message: clean(m.message, 480),
  };
}

export function parseProblems(input) {
  if (input?.byteLength > MAX_REPORT || input?.length > MAX_REPORT)
    throw Error(reportSizeError);
  let json;
  try {
    if (typeof input !== "string")
      input = new TextDecoder("utf-8", { fatal: true }).decode(input);
    else if (new TextEncoder().encode(input).length > MAX_REPORT)
      throw Error(reportSizeError);
    json = JSON.parse(input.replace(/^\ufeff/, ""));
  } catch (error) {
    if (error.message === reportSizeError) throw error;
    throw Error("Choose a UTF-8 ESLint JSON report.");
  }
  const results = Array.isArray(json) ? json : json?.results;
  if (!Array.isArray(results) || !results.length)
    throw Error(
      "No ESLint results. Use the json or json-with-metadata formatter.",
    );
  if (results.length > MAX_FILES)
    throw Error("The report exceeds 3,500 files. Lint a smaller folder.");
  let count = 0;
  const records = results.map((row) => {
    if (!Array.isArray(row?.messages))
      throw Error(
        "Missing ESLint messages. Use the json or json-with-metadata formatter.",
      );
    if ((count += row.messages.length) > MAX_PROBLEMS)
      throw Error("The report exceeds 25,000 problems. Lint a smaller folder.");
    return {
      ...sourceName(row.filePath, "ESLint"),
      issues: row.messages.map(finding),
    };
  });
  const paths = labels(records, false, "ESLint");
  return problemCity(
    records.map(({ issues }, i) => ({ path: paths[i], issues })),
  );
}

// VS Code uses zero-based positions, ESLint uses one-based positions.
// Provider messages and code targets can contain arbitrary project data.
// Keep only short identifiers. The complete diagnostic stays in VS Code.
export function editorFinding(d, slot) {
  if (d?.severity !== 0 && d?.severity !== 1) return null;
  const line = coordinate(d.range?.start?.line + 1);
  const column = coordinate(d.range?.start?.character + 1);
  if (!line || !column) return null;
  const id = typeof d.code === "object" ? d.code?.value : d.code;
  const tag = (value) =>
    typeof value === "string" &&
    /^[@a-z0-9_][\w.@+-]*(?:\/[\w.@+-]+)?$/i.test(value) &&
    value.length <= 112
      ? value
      : "";
  const code = Number.isSafeInteger(id) ? String(id) : tag(id);
  const source = tag(d.source);
  return {
    level: d.severity === 0 ? 2 : 1,
    rule: [source, code].filter(Boolean).join(" · ") || "VS Code",
    line,
    column,
    slot,
  };
}

export function matchingRows(files, level, query) {
  const term = query.trim().toLowerCase();
  const rows = [];
  for (const file of [...files].sort(fileOrder)) {
    const found = !term || file.path.toLowerCase().includes(term);
    file.issues.forEach((issue, index) => {
      if (level && issue.level !== level) return;
      if (
        !found &&
        !(issue.rule + " " + (issue.message || "")).toLowerCase().includes(term)
      )
        return;
      rows.push({ file, issue, index });
    });
  }
  return rows.sort((a, b) => b.issue.level - a.issue.level);
}
