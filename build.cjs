const fs = require("fs");
const code = require("esbuild").buildSync({
  entryPoints: ["app.js"],
  bundle: true,
  minify: true,
  write: false,
}).outputFiles[0].text;
fs.mkdirSync("dist", { recursive: true });
fs.writeFileSync(
  "dist/index.html",
  fs
    .readFileSync("index.html", "utf8")
    .replace("/*bundle*/", () => code.replaceAll("</script", "<\\/script")) +
    "<!--" +
    fs.readFileSync("node_modules/three/LICENSE", "utf8") +
    "-->",
);
