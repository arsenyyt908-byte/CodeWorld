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
          /[\\/]((zip|comparison|impact|review|vscode|coverage|imports|problems)-demo|timeline|demo|express-imports)\.json$/,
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
// VS Code does not provide downloads from this webview.
const noEncoder = {
  name: "omit-editor-encoder",
  setup(builder) {
    builder.onLoad({ filter: /[\\/]mp4\.mjs$/ }, () => ({
      contents: "export const openMp4 = null",
      loader: "js",
    }));
  },
};
async function build(embedded = false, editor = false) {
  const code = (
    await require("esbuild").build({
      entryPoints: [embedded && !editor ? "cli/start.cjs" : "app.js"],
      define: {
        __CW_BROWSER_EXPORT__: JSON.stringify(
          embedded ? "" : await require("./cli/template.cjs")(build),
        ),
      },
      bundle: true,
      plugins: [
        ...(embedded ? [omitSamples] : []),
        ...(editor ? [noEncoder] : []),
      ],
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
      .replace("/*history-ui*/", () => fs.readFileSync("history.css", "utf8"))
      .replace("/*portable-ui*/", () => fs.readFileSync("portable.css", "utf8"))
      .replace("/*coverage-ui*/", () => fs.readFileSync("coverage.css", "utf8"))
      .replace("/*problems-ui*/", () => fs.readFileSync("problems.css", "utf8"))
      .replace("/*street-css*/", () => fs.readFileSync("street.css", "utf8"))
      .replace("<!--street-ui-->", () => fs.readFileSync("street.html", "utf8"))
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
    (editor
      ? ""
      : "\nMediabunny · MPL 2.0 · Source https://www.npmjs.com/package/mediabunny/v/" +
        require("./package.json").dependencies.mediabunny +
        "\n" +
        fs.readFileSync("node_modules/mediabunny/LICENSE", "utf8")) +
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
