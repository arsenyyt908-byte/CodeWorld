const fs = require("node:fs"),
  path = require("node:path"),
  esbuild = require("esbuild");
const dir = "dist/vscode";
fs.mkdirSync(dir, { recursive: true });
const { version } = require("../package.json");
const manifest = {
  name: "codeworld-city",
  displayName: "CodeWorld — 3D Code City",
  version,
  publisher: "arsenyyt908-byte",
  description:
    "Explore your workspace as an interactive city, jump to files and visualize recent Git changes.",
  categories: ["Visualization", "Other"],
  keywords: ["code city", "webgl", "git", "visualization", "luau"],
  engines: { vscode: "^1.85.0" },
  license: "MIT",
  repository: {
    type: "git",
    url: "https://github.com/arsenyyt908-byte/CodeWorld.git",
  },
  main: "./extension.js",
  capabilities: {
    untrustedWorkspaces: { supported: false },
    virtualWorkspaces: { supported: false },
  },
  contributes: {
    commands: [
      {
        command: "codeworld.open",
        title: "CodeWorld: Open City",
        icon: "$(symbol-structure)",
      },
    ],
    menus: {
      "editor/title": [
        {
          command: "codeworld.open",
          when: "resourceScheme == file",
          group: "navigation@90",
        },
      ],
    },
  },
};
fs.writeFileSync(dir + "/package.json", JSON.stringify(manifest, null, 2));
fs.copyFileSync("LICENSE", dir + "/LICENSE");
fs.copyFileSync("vscode/README.md", dir + "/README.md");
esbuild.buildSync({
  entryPoints: ["vscode/extension.js"],
  bundle: true,
  external: ["vscode"],
  platform: "node",
  target: "node18",
  outfile: dir + "/extension.js",
});
esbuild.buildSync({
  entryPoints: ["vscode/scan.js"],
  bundle: true,
  platform: "node",
  outfile: "dist/scan.cjs",
});
const html = fs
  .readFileSync("dist/index.html", "utf8")
  .replace(
    '<meta charset="utf-8" />',
    `<meta charset="utf-8" /><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-__CW_NONCE__'; style-src 'unsafe-inline'; img-src data:;">`,
  )
  .replace("<script>", '<script nonce="__CW_NONCE__">')
  .replace(
    "</style>",
    `header form,#project,#install,#actions,#fly,#tools h3,#tools h3~*,#history,#machine,#watch,#share,#card{display:none!important}
body{padding:0!important} body:not(.loaded) canvas,body:not(.loaded) aside,body:not(.loaded) footer{visibility:hidden}
header{flex-wrap:wrap} #editorBar button{padding:7px 10px}#rail{max-width:90vw}
</style>`,
  )
  .replace(
    "<header>",
    `<header><div id="editorBar"><button id="refresh">Refresh</button><button id="heat" title="Changes in the last 50 local Git commits" aria-pressed="false">Git heat</button><button id="imports" aria-pressed="true">Imports</button></div>`,
  );
if (!html.includes("<script nonce=")) throw Error("Missing nonce");
fs.writeFileSync(dir + "/city.html", html);
