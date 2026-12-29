import { MAX_FILES, byPath, projectPath } from "./scope.mjs";

export const MAX_COVERAGE = 16 * 1024 * 1024;
const MAX_RECORDS = 500_000;

export function decodeCoverage(bytes) {
  if (bytes.byteLength > MAX_COVERAGE)
    throw Error("LCOV reports must be at most 16 MiB.");
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw Error("Choose a UTF-8 LCOV report.");
  }
}

function sourceName(raw) {
  if (
    !raw ||
    raw.length > 4096 ||
    /[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(raw)
  )
    throw Error("Invalid source path in LCOV.");
  // These are labels only. They are not file system instructions.
  const value = raw.replaceAll("\\", "/");
  const root = value.match(/^(?:[a-zA-Z]:\/|\/\/[^/]+\/|\/)/)?.[0] || "";
  const parts = value
    .slice(root.length)
    .split("/")
    .filter((p) => p && p !== ".");
  if (!parts.length || parts.includes("..") || /^(?:[a-z]+:)/i.test(parts[0]))
    throw Error("Use project-relative or absolute LCOV paths without '..'.");
  return { root, parts, id: root + parts.join("/") };
}

// Strip a shared machine-specific prefix only from absolute paths. Keep the
// original identity for merging and editor lookups, never serialize it.
function labels(records, redact) {
  const roots = new Map(),
    groups = new Map();
  for (const { root, parts } of records)
    if (root) {
      const group = roots.get(root);
      if (!group)
        roots.set(root, { common: parts.slice(0, -1), num: roots.size + 1 });
      else {
        let n = 0;
        while (
          n < group.common.length &&
          n < parts.length - 1 &&
          group.common[n] === parts[n]
        )
          n++;
        group.common.length = n;
      }
    }
  const used = new Set();
  return records.map(({ root, parts }, i) => {
    const bucket = roots.get(root);
    const prefix = bucket && roots.size > 1 ? "Root " + bucket.num + "/" : "";
    let path = prefix + parts.slice(bucket?.common.length || 0).join("/");
    if (!projectPath(path) || used.has(path))
      throw Error(
        "LCOV paths overlap. Export the report with consistent project-relative paths.",
      );
    used.add(path);
    if (!redact) return path;
    const group = path.includes("/") ? path.split("/", 1)[0] : "";
    if (group && !groups.has(group))
      groups.set(
        group,
        "District " + String(groups.size + 1).padStart(2, "0") + "/",
      );
    return (groups.get(group) || "") + "File " + String(i + 1).padStart(4, "0");
  });
}

function ranges(values) {
  const gaps = [];
  for (const [line, count] of [...values].sort((a, b) => a[0] - b[0])) {
    if (count) continue;
    const end = gaps.length - 1;
    if (end >= 0 && gaps[end] + 1 === line) gaps[end] = line;
    else gaps.push(line, line);
  }
  return gaps;
}

export function parseCoverage(input, { redact = false, bind } = {}) {
  if (
    input.length > MAX_COVERAGE ||
    new TextEncoder().encode(input).length > MAX_COVERAGE
  )
    throw Error("LCOV reports must be at most 16 MiB.");
  if (input.includes("\0")) throw Error("Choose a text LCOV report.");
  const sources = new Map();
  let source,
    entries = 0,
    lineEntries = 0,
    merged = 0,
    names = 0;
  const invalid = () =>
    Error(
      "Invalid or incomplete LCOV record. Check SF, DA, BRDA and end_of_record.",
    );
  // Iterating lines avoids splitting a large file into millions of strings.
  for (const [line] of input.replace(/^\uFEFF/, "").matchAll(/[^\r\n]+/g)) {
    if (line.startsWith("SF:") || line.startsWith("KF:")) {
      if (source) throw invalid();
      const ref = sourceName(line.slice(3));
      source = sources.get(ref.id);
      if (source) merged++;
      else {
        if (sources.size >= MAX_FILES)
          throw Error("More than 3,500 LCOV files. Choose a smaller report.");
        if ((names += ref.id.length) > 2 * 1024 * 1024)
          throw Error("LCOV paths are too long.");
        source = { ...ref, lines: new Map(), checks: new Map() };
        sources.set(ref.id, source);
      }
    } else if (line.startsWith("DA:") || line.startsWith("BRDA:")) {
      if (!source) throw invalid();
      if (++entries > MAX_RECORDS)
        throw Error("LCOV is limited to 500,000 line and branch records.");
      if (line.startsWith("BRDA:")) {
        // The branch ID can be an expression containing commas. The final
        // field alone gives the hit count. Do not serialize the expression.
        const head = /^BRDA:(\d{1,10}),(e?\d{1,10}),/.exec(line);
        const split = line.lastIndexOf(",");
        const taken = line.slice(split + 1);
        if (
          !head ||
          !+head[1] ||
          +head[1] > 2147483647 ||
          split <= head[0].length ||
          !/^(?:-|\d{1,20})$/.test(taken)
        )
          throw invalid();
        const n = Number(head[1]);
        const key = n + "," + head[2] + "," + line.slice(head[0].length, split);
        source.branches ??= new Map();
        const prior = source.branches.get(key);
        if (!prior)
          source.branches.set(key, { line: n, hit: Number(taken) > 0 });
        else if (Number(taken) > 0) prior.hit = true;
        continue;
      }
      lineEntries++;
      const match = /^DA:(\d{1,10}),(\d{1,20})(?:,([^,]{1,256}))?$/.exec(line);
      if (!match || !+match[1] || +match[1] > 2147483647) throw invalid();
      const n = +match[1];
      if (match[3]) {
        const prior = source.checks.get(n);
        if (prior && prior !== match[3])
          throw Error(
            "Conflicting LCOV checksums. Use one revision of each source file.",
          );
        source.checks.set(n, match[3]);
      }
      // A repeated record can add hits but cannot erase an earlier hit.
      source.lines.set(n, source.lines.get(n) || Number(match[2]) > 0);
    } else if (line.trimEnd() === "end_of_record") {
      if (!source) throw invalid();
      source = null;
    }
  }
  if (source) throw invalid();
  if (!lineEntries)
    throw Error("No line data. Choose an LCOV report with SF and DA records.");
  const raw = [...sources.values()];
  const paths = labels(raw, redact);
  const coverage = { hit: 0, lines: 0, merged, empty: 0 };
  const all = { total: 0, hit: 0, empty: 0 };
  const files = raw
    .map(({ lines: map, id, branches }, i) => {
      const lines = map.size;
      let hit = 0;
      for (const seen of map.values()) if (seen) hit++;
      coverage.hit += hit;
      coverage.lines += lines;
      if (!lines) coverage.empty++;
      const f = { path: paths[i], lines, hit, gaps: ranges(map) };
      if (branches?.size) {
        const lost = new Map();
        let taken = 0;
        for (const row of branches.values()) {
          if (row.hit) taken++;
          else lost.set(row.line, (lost.get(row.line) || 0) + 1);
        }
        f.branches = {
          total: branches.size,
          hit: taken,
          gaps: [...lost].sort(([a], [b]) => a - b).flat(),
        };
        all.total += branches.size;
        all.hit += taken;
      } else all.empty++;
      if (!redact && bind?.(id, f.path)) f.inWorkspace = true;
      return f;
    })
    .sort(byPath);
  if (all.total) coverage.branches = all;
  return {
    name: redact ? "Private coverage" : "Test coverage",
    local: true,
    redacted: !!redact,
    coverage,
    files,
  };
}

// A branch gap is a (line, number missed) pair. A line gap is a
// (first line, last line) pair. Both use the same per-file list and sort.
export function branchView(file) {
  const b = file.branches;
  return {
    original: file,
    path: file.path,
    lines: b?.total || 0,
    hit: b?.hit || 0,
    gaps: b?.gaps || [],
    empty: b?.empty || 0,
    inWorkspace: file.inWorkspace,
    merged: file.merged,
  };
}
export const missed = ({ lines, hit }) => lines - hit;
export function percent({ hit, lines }) {
  if (!lines) return "No data";
  if (hit === lines) return "100%";
  if (!hit) return "0%";
  const n = Math.round((hit * 1000) / lines);
  return n === 1000 ? ">99.9%" : n === 0 ? "<0.1%" : n / 10 + "%";
}
export function band({ hit, lines }) {
  return !lines
    ? "empty"
    : !hit
      ? "none"
      : hit === lines
        ? "full"
        : hit * 10 < lines * 9
          ? "low"
          : "high";
}
export const coverageBands = {
  none: ["0%", "#ff758b"],
  low: ["Below 90%", "#ffbc64"],
  high: ["90–<100%", "#74baff"],
  full: ["100%", "#60efcc"],
  empty: ["No data", "#8594b3"],
};
export const byMissed = (a, b) => missed(b) - missed(a) || byPath(a, b);
export const lineRange = (gaps, i) =>
  gaps[i] === gaps[i + 1] ? String(gaps[i]) : gaps[i] + "–" + gaps[i + 1];
export function gapPreview(file, count = 4) {
  if (!file.lines) return file.original ? "No branch data" : "No line data";
  if (!file.gaps.length)
    return file.original
      ? "All measured branches hit"
      : "All measured lines hit";
  const spans = [];
  for (let i = 0; i < Math.min(file.gaps.length, count * 2); i += 2)
    spans.push(
      file.original
        ? String(file.gaps[i]) +
            (file.gaps[i + 1] > 1 ? " (×" + file.gaps[i + 1] + ")" : "")
        : lineRange(file.gaps, i),
    );
  if (file.gaps.length > count * 2) spans.push("…");
  return spans.join(", ");
}
