const fs = require("fs");
const { version } = require("./package.json");
const code = require("esbuild").buildSync({
  entryPoints: ["app.js"],
  bundle: true,
  minify: true,
  write: false,
}).outputFiles[0].text;
fs.mkdirSync("dist", { recursive: true });
const html =
  fs
    .readFileSync("index.html", "utf8")
    .replace("/*ui*/", () => fs.readFileSync("ui.css", "utf8"))
    .replace("/*review-ui*/", () => fs.readFileSync("review.css", "utf8"))
    .replace("/*folders-ui*/", () => fs.readFileSync("folders.css", "utf8"))
    .replace("/*trace-ui*/", () => fs.readFileSync("trace.css", "utf8"))
    .replace("/*archive-ui*/", () => fs.readFileSync("archive.css", "utf8"))
    .replace("/*source-ui*/", () => fs.readFileSync("source.css", "utf8"))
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
for (const path of ["dist/index.html", "CodeWorld.html"])
  fs.writeFileSync(path, html.replaceAll("\r\n", "\n"));
