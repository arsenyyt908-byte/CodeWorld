const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { gzipSync } = require("node:zlib");
const esbuild = require("esbuild");
async function buildCLI() {
  const source = await require("../build.cjs")(true);
  const policyScript = source.match(/<script>([\s\S]+?)<\/script>/);
  if (!policyScript || source.match(/<script>/g).length !== 1)
    throw Error("Unexpected HTML template");
  const hash = createHash("sha256")
    .update(policyScript[1].replace(/\r\n/g, "\n"))
    .digest("base64");
  const policy =
    "default-src 'none'; script-src 'sha256-" +
    hash +
    "'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'";
  const offline = source
    .replace(
      /<title>[\s\S]*?<link\s+rel="icon"/,
      '<title>CodeWorld · Offline Git review</title><link rel="icon"',
    )
    .replace(
      '<meta charset="utf-8" />',
      () =>
        '<meta charset="utf-8" /><meta http-equiv="Content-Security-Policy" content="' +
        policy +
        '">',
    )
    .replace(
      "</style>",
      () =>
        fs.readFileSync(path.join(__dirname, "report.css"), "utf8") +
        "\n</style>",
    )
    .replace("<header>", "<!--cw-data--><header>")
    .replace(
      '<div id="actions">',
      '<div id="actions"><button id="showTable">Table view</button>',
    )
    .replace(/<a\s+id="install"[\s\S]*?<\/header>/, "</header>");
  if (
    !offline.includes("<!--cw-data-->") ||
    !offline.includes('id="showTable"') ||
    !offline.includes(policy) ||
    offline.includes('id="install"')
  )
    throw Error("Incomplete report template");
  esbuild.buildSync({
    entryPoints: ["cli/main.cjs"],
    platform: "node",
    target: "node20",
    bundle: true,
    format: "cjs",
    banner: {
      js: "#!/usr/bin/env node\n/* CodeWorld CLI | MIT | https://github.com/arsenyyt908-byte/CodeWorld */",
    },
    outfile: "dist/CodeWorld-CLI.cjs",
    define: {
      __CODEWORLD_TEMPLATE__: JSON.stringify(
        gzipSync(offline, { level: 9 }).toString("base64"),
      ),
    },
  });
}
buildCLI();
