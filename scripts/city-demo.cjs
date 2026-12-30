// Reproduce the public city from a pinned, published tree. Never read local
// working files into the sample or export the contents of the source files.
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const { gunzipSync } = require("node:zlib");
const { readSource } = require("../data.mjs");
const { portableCity, cityStats } = require("../portable.mjs");
const { renderPortable } = require("../portable-html.mjs");
const template = require("../cli/template.cjs");
const build = require("../build.cjs");

const revision = "02a8646ff00e3ba99add4ff15f408185d0715ab2"; // v2.8.0
const git = (...args) =>
  execFileSync("git", ["--no-replace-objects", ...args], { windowsHide: true });
async function generate() {
  const paths = git("ls-tree", "-r", "--name-only", "-z", revision)
    .toString("utf8")
    .split("\0")
    .filter((name) => /\.[cm]?js$/.test(name))
    .sort();
  const sources = paths.map((name) => {
    const data = git("cat-file", "blob", revision + ":" + name);
    return readSource(name, data.length, data.toString("utf8"));
  });
  const city = portableCity(sources, {
    names: true,
    folders: true,
    subset: true,
    route: { start: "app.js", direction: "imports", end: "module-imports.mjs" },
  });
  city.name = "CodeWorld · v2.8.0";
  const html = renderPortable(
    city,
    gunzipSync(Buffer.from(await template(build), "base64")).toString("utf8"),
  );
  fs.mkdirSync("docs", { recursive: true });
  fs.writeFileSync("docs/city.html", html);
  const { count, rows, cyclic } = cityStats(city);
  console.log(
    "v2.8.0 · " +
      paths.length +
      " JavaScript files · " +
      count +
      " links · " +
      cyclic +
      " files in cycles",
  );
  console.log(
    "Most direct importers · " + rows[0].file.path + " × " + rows[0].users,
  );
}
generate().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
