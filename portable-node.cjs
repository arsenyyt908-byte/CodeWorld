// Shared by the CLI and VS Code. Neither export needs Git or a network.
const { scan } = require("./vscode/scan.js");
const { portableCity, cityStats } = require("./portable.mjs");
const { renderReport } = require("./cli/report.cjs");
const fs = require("node:fs/promises");

async function scanCity(
  root,
  options = {},
  signal = new AbortController().signal,
) {
  const { files, skipped } = await scan(root, signal, "", 1, undefined, {
    cityOnly: true,
  });
  signal.throwIfAborted();
  const { focus, to, names } = options;
  const city = portableCity(files, {
    names,
    focus,
    subset: !!skipped,
    route:
      to !== undefined
        ? { start: focus, end: to, direction: "imports" }
        : undefined,
  });
  const { count, cyclic } = cityStats(city);
  return { city, count, cyclic, skipped };
}

async function writeCity(target, city) {
  if (!target.toLowerCase().endsWith(".html"))
    throw Error("Choose a new .html file.");
  const html = renderReport(city);
  try {
    await fs.writeFile(target, html, {
      encoding: "utf8",
      flag: "wx",
      mode: 0o600,
    });
  } catch (e) {
    if (e.code === "EEXIST")
      throw Error("Output already exists. Choose a new file.");
    throw Error("Cannot write this city. Choose a writable folder.");
  }
}

module.exports = { scanCity, writeCity };
