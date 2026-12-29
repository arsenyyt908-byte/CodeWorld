const { lineReview } = require("../review.mjs");
const { MAX_FILES } = require("../data.mjs");
const { gunzipSync } = require("node:zlib");

// Only serialize the approved report fields. Repo paths are untrusted text.
function reportData(name, { base, head, files }, redact) {
  if (files.length > MAX_FILES)
    throw Error(
      "More than 3,500 changed paths. Choose a smaller subdirectory.",
    );
  const city = lineReview(name, { base, head }, files, true);
  city.balance = true;
  if (!redact) return city;

  const folders = new Map();
  city.name = "Private comparison";
  city.redacted = true;
  city.comparison.base = { label: "Base" };
  city.comparison.head = { label: "Head" };
  delete city.review.base;
  delete city.review.head;
  // Preserve the city layout by grouping paths by top-level directory only.
  // Never copy an extension, original directory or rename across the boundary.
  city.files = city.files.map(
    ({ path, status, size, additions, deletions, binary }, i) => {
      const dir = path.includes("/") ? path.slice(0, path.indexOf("/")) : "";
      if (dir && !folders.has(dir))
        folders.set(
          dir,
          "District " + String(folders.size + 1).padStart(2, "0") + "/",
        );
      return {
        path:
          (folders.get(dir) || "") + "File " + String(i + 1).padStart(4, "0"),
        status,
        size,
        additions,
        deletions,
        ...(binary ? { binary: true } : {}),
      };
    },
  );
  return city;
}
const escapeText = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
const fmt = (n) => n.toLocaleString("en");
function impactSection(city, impact) {
  if (!impact) return "";
  const { direct, indirect, tests, capped, skipped } = impact;
  const count = direct + indirect;
  const coverage = [
    skipped ? fmt(skipped) + " skipped" : "",
    capped ? fmt(capped) + " at the import limit" : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const title =
    '<section id="reportImpact" tabindex="-1"><h3>Change impact · ' +
    fmt(count) +
    (count === 1 ? " unchanged file" : " unchanged files") +
    "</h3><p>" +
    fmt(direct) +
    " direct · " +
    fmt(indirect) +
    " indirect · " +
    fmt(tests) +
    " with test names</p>" +
    "<p>Static import paths suggest files to check. They cannot predict test failures." +
    (coverage ? " " + coverage + "." : "") +
    "</p>";
  if (city.redacted || !count)
    return (
      title +
      (city.redacted ? "<p>File names and routes hidden.</p>" : "") +
      "</section>"
    );
  const indices = new Map(city.files.map((f, i) => [f.path, i]));
  const rows = impact.rows.map(({ file, root, depth, side }) => {
    const index = indices.get(root.path);
    const label = "<bdi>" + escapeText(root.path) + "</bdi>";
    const target =
      index === undefined
        ? label
        : '<span data-change="' + index + '">' + label + "</span>";
    return (
      "<li><bdi>" +
      escapeText(file.path) +
      "</bdi> → " +
      target +
      "<small>" +
      (side === "base" ? "Base" : "Head") +
      " · " +
      (depth === 1 ? "Direct" : fmt(depth) + " hops") +
      "</small></li>"
    );
  });
  return title + "<ul>" + rows.join("") + "</ul></section>";
}
function table(city, impact) {
  const { files, review } = city;
  const max = Math.max(1, files[0].size);
  function meter(f) {
    if (!f.size) return "";
    const width = (n) => Number(((n / max) * 100).toFixed(3));
    return (
      '<div class="lineMeter" aria-hidden="true"><i style="width:' +
      width(f.additions) +
      '%"></i><i style="width:' +
      width(f.deletions) +
      '%"></i></div>'
    );
  }
  const rows = files.map(
    (f) =>
      '<tr><th scope="row"><bdi>' +
      escapeText(f.path) +
      "</bdi>" +
      meter(f) +
      '</th><td class="' +
      f.status +
      '">' +
      f.status +
      "</td>" +
      (f.binary
        ? '<td colspan="2">Binary</td>'
        : "<td>+" +
          fmt(f.additions) +
          "</td><td>−" +
          fmt(f.deletions) +
          "</td>") +
      "</tr>",
  );
  return (
    '<main id="reportText"><div class="reportHead"><strong>◈ CodeWorld</strong><button id="showCity" hidden>Explore in 3D ↗</button></div>' +
    "<h2>" +
    escapeText(city.name) +
    "</h2><p>" +
    (city.redacted
      ? "Names and commit IDs hidden"
      : review.base.slice(0, 7) + " → " + review.head.slice(0, 7)) +
    " · " +
    fmt(files.length) +
    (files.length === 1 ? " changed file" : " changed files") +
    " · <strong>+" +
    fmt(review.additions) +
    "</strong> <em>−" +
    fmt(review.deletions) +
    "</em></p>" +
    '<p id="offlineHelp">Table view · Use a browser with JavaScript and WebGL 2 for the interactive city.</p>' +
    impactSection(city, impact) +
    '<div id="reportControls" hidden><input type="search" id="reportSearch" placeholder="Find a path…" aria-label="Filter paths">' +
    '<select id="reportFilter" aria-label="File filter"><option value="all">All files</option><option value="pending">Not viewed</option><option value="viewed">Viewed</option><option value="added">Added</option><option value="modified">Modified</option><option value="removed">Removed</option><option value="binary">Binary</option></select>' +
    '<select id="reportSort" aria-label="Sort by"><option value="size">Most changes</option><option value="additions">Most added</option><option value="deletions">Most removed</option><option value="path">Path A–Z</option></select>' +
    '<span role="status" id="reportSummary"></span></div>' +
    '<table><caption>File changes</caption><thead><tr><th scope="col">File</th><th scope="col">Status</th><th scope="col">Added</th><th scope="col">Removed</th></tr></thead><tbody>' +
    rows.join("") +
    "</tbody></table></main>"
  );
}
function renderReport(
  city,
  html = gunzipSync(Buffer.from(__CODEWORLD_TEMPLATE__, "base64")).toString(
    "utf8",
  ),
  impact,
) {
  const data = JSON.stringify(city).replaceAll("<", "\\u003c");
  return html.replace(
    "<!--cw-data-->",
    () =>
      table(city, impact) +
      '<script type="application/json" id="offline-report">' +
      data +
      "</script>",
  );
}
module.exports = { reportData, renderReport };
