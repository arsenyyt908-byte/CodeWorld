import { cityStats } from "./portable.mjs";
const fmt = (n) => n.toLocaleString("en");
const escapeText = (s) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

export function renderPortable(city, template) {
  if (!template.includes("<!--cw-data-->"))
    throw Error("The city template is unavailable.");
  const { rows, count, lines, clusters, cyclic } = cityStats(city);
  const { portable, redacted } = city;
  const max = Math.max(1, rows[0].users);
  const entries = rows.map(({ file, imports, users, cycle, index }) => {
    const share = Number(((100 * users) / max).toFixed(2));
    const bar = users
      ? '<div class="cityMeter" aria-hidden="true"><i style="width:' +
        share +
        '%"></i></div>'
      : "";
    return (
      '<tr data-id="' +
      index +
      '"><th scope="row"><bdi dir="ltr">' +
      escapeText(file.path) +
      "</bdi>" +
      (cycle ? '<small class="inLoop">Cycle</small>' : "") +
      "</th><td>" +
      fmt(file.lines) +
      "</td><td>" +
      fmt(imports) +
      "</td><td>" +
      fmt(users) +
      bar +
      "</td></tr>"
    );
  });
  const top = rows[0];
  const lead = top.users
    ? '<p id="topFile">Most direct importers · <bdi>' +
      escapeText(top.file.path) +
      "</bdi> <strong>× " +
      fmt(top.users) +
      "</strong></p>"
    : "<p>No import links detected among these files.</p>";
  const caveats = [
    redacted ? "File and folder names hidden" : "Relative paths included",
    "Source code omitted",
    portable.subset ? "Selected files only" : "",
    portable.capped ? fmt(portable.capped) + " at scan limit" : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const stat = (n, label) =>
    "<div><strong>" + fmt(n) + "</strong><span>" + label + "</span></div>";
  const table =
    '<main id="reportText" class="cityReport">' +
    '<div class="reportHead"><strong>◈ CodeWorld</strong><button id="showCity" hidden>Back to city ↗</button></div>' +
    "<h2>Import map</h2><p>" +
    caveats +
    "</p>" +
    '<div class="mapMetrics">' +
    stat(rows.length, "Files") +
    stat(lines, "Lines") +
    stat(count, "Import links") +
    stat(cyclic, "Files in cycles") +
    "</div>" +
    lead +
    '<p class="mapHelp">The Imports column shows direct dependencies. Used by shows how many files import each file.' +
    (clusters
      ? " Cycle marks a file that can reach itself through other files."
      : "") +
    " Static analysis may miss runtime links.</p>" +
    '<p id="offlineHelp">Open this file with JavaScript and WebGL 2 to explore the 3D city. The table works offline.</p>' +
    '<div id="reportControls" hidden><input type="search" id="reportSearch" placeholder="Find a file or folder…" aria-label="Find a file or folder">' +
    '<select id="reportFilter" aria-label="Filter files"><option value="all">All files</option><option value="linked">With links</option><option value="cycle">In a cycle</option><option value="orphan">No links</option><option value="entry">No importers</option></select>' +
    '<select id="reportSort" aria-label="Sort files"><option value="users">Most used</option><option value="imports">Most imports</option><option value="lines">Most lines</option><option value="name">Path A–Z</option></select>' +
    '<span role="status" id="reportSummary"></span></div>' +
    '<table><caption>Local files and their direct links</caption><thead><tr><th scope="col">File</th><th scope="col">Lines</th><th scope="col">Imports</th><th scope="col">Used by</th></tr></thead><tbody>' +
    entries.join("") +
    "</tbody></table></main>";
  const data = JSON.stringify(city).replaceAll("<", "\\u003c");
  return template
    .replace(
      "<title>CodeWorld · Offline Git review</title>",
      "<title>CodeWorld · Offline city</title>",
    )
    .replace(
      "<!--cw-data-->",
      () =>
        table +
        '<script type="application/json" id="offline-report">' +
        data +
        "</script>",
    );
}
