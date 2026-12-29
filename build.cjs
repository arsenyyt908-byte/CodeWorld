const fs = require("fs");
const { version } = require("./package.json");
// Bundles for reports and editor webviews never open the web-only demos.
// Keep their ZIPs and commit IDs out of locally generated reports.
const omitSamples = {
  name: "omit-browser-samples",
  setup(builder) {
    builder.onLoad(
      {
        filter:
          /[\\/]((zip|comparison|impact|review|vscode)-demo|timeline|demo|express-imports)\.json$/,
      },
      ({ path }) => {
        // A single placeholder keeps the renderer ready until the first
        // workspace arrives in the editor. Reports load their own data.
        const name = require("node:path").basename(path);
        const value =
          name === "demo.json"
            ? { sha: "", files: [{ path: "Loading", size: 0 }] }
            : name === "express-imports.json"
              ? { links: [] }
              : null;
        return { contents: JSON.stringify(value), loader: "json" };
      },
    );
  },
};
async function build(embedded = false) {
  const code = (
    await require("esbuild").build({
      entryPoints: ["app.js"],
      bundle: true,
      plugins: embedded ? [omitSamples] : [],
      minify: true,
      write: false,
    })
  ).outputFiles[0].text;
  const html =
    fs
      .readFileSync("index.html", "utf8")
      .replace("/*ui*/", () => fs.readFileSync("ui.css", "utf8"))
      .replace("/*review-ui*/", () => fs.readFileSync("review.css", "utf8"))
      .replace("/*folders-ui*/", () => fs.readFileSync("folders.css", "utf8"))
      .replace("/*trace-ui*/", () => fs.readFileSync("trace.css", "utf8"))
      .replace("/*archive-ui*/", () => fs.readFileSync("archive.css", "utf8"))
      .replace("/*source-ui*/", () => fs.readFileSync("source.css", "utf8"))
      .replace("/*impact-ui*/", () => fs.readFileSync("impact.css", "utf8"))
      .replaceAll("__VERSION__", version)
      .replace("/*bundle*/", () => code.replaceAll("</script", "<\\/script")) +
    "<!--" +
    fs.readFileSync("node_modules/three/LICENSE", "utf8") +
    "\n" +
    fs.readFileSync("node_modules/linguist-languages/LICENSE", "utf8") +
    "\n" +
    fs.readFileSync(
      "node_modules/linguist-languages/ThirdPartyNoticeText.txt",
      "utf8",
    ) +
    "-->";
  return html.replaceAll("\r\n", "\n");
}
module.exports = build;
if (require.main === module) {
  fs.mkdirSync("dist", { recursive: true });
  build().then((html) => {
    for (const path of ["dist/index.html", "CodeWorld.html"])
      fs.writeFileSync(path, html);
  });
}
