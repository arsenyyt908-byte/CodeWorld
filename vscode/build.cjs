const fs = require("node:fs"),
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
    "Find errors and warnings on a live 3D map. Walk your code, follow imports into the editor and replay Git history.",
  categories: ["Visualization", "Other"],
  keywords: [
    "code city",
    "git diff",
    "diagnostics",
    "visualization",
    "luau",
    "lcov",
    "coverage",
  ],
  homepage: "https://arsenyyt908-byte.github.io/CodeWorld/",
  bugs: { url: "https://github.com/arsenyyt908-byte/CodeWorld/issues" },
  galleryBanner: { color: "#0d1730", theme: "dark" },
  engines: { vscode: "^1.85.0" },
  license: "MIT",
  repository: {
    type: "git",
    url: "https://github.com/arsenyyt908-byte/CodeWorld.git",
  },
  main: "./extension.js",
  files: ["extension.js", "city.html", "icon.png", "README.md", "LICENSE"],
  icon: "icon.png",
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
      {
        command: "codeworld.problems",
        title: "CodeWorld: Open Problem Map",
        icon: "$(warning)",
      },
      {
        command: "codeworld.exportCity",
        title: "CodeWorld: Save Offline City",
      },
      {
        command: "codeworld.openFolder",
        title: "CodeWorld: Explore Folder in 3D",
      },
      {
        command: "codeworld.traceImports",
        title: "CodeWorld: Trace Imports",
      },
      {
        command: "codeworld.coverage",
        title: "CodeWorld: Open Test Coverage",
      },
      {
        command: "codeworld.timeMachine",
        title: "CodeWorld: Git Time Machine",
      },
    ],
    menus: {
      "explorer/context": [
        {
          command: "codeworld.exportCity",
          when: "explorerResourceIsFolder && resourceScheme == file && isWorkspaceTrusted",
          group: "navigation@92",
        },
        {
          command: "codeworld.traceImports",
          when: "!explorerResourceIsFolder && resourceScheme == file && isWorkspaceTrusted",
          group: "navigation@91",
        },
        {
          command: "codeworld.openFolder",
          when: "explorerResourceIsFolder && resourceScheme == file && isWorkspaceTrusted",
          group: "navigation@90",
        },
      ],
      commandPalette: [{ command: "codeworld.openFolder", when: "false" }],
      "editor/context": [
        {
          command: "codeworld.problems",
          when: "resourceScheme == file && isWorkspaceTrusted",
          group: "navigation@92",
        },
        {
          command: "codeworld.traceImports",
          when: "resourceScheme == file && isWorkspaceTrusted",
          group: "navigation@91",
        },
      ],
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
fs.copyFileSync("vscode/icon.png", dir + "/icon.png");
async function buildHost() {
  const packed = await require("../cli/template.cjs")(require("../build.cjs"));
  esbuild.buildSync({
    entryPoints: ["vscode/extension.js"],
    bundle: true,
    define: { __CODEWORLD_TEMPLATE__: JSON.stringify(packed) },
    external: ["vscode"],
    platform: "node",
    target: "node18",
    outfile: dir + "/extension.js",
  });
}
esbuild.buildSync({
  entryPoints: ["vscode/scan.js"],
  bundle: true,
  platform: "node",
  outfile: "dist/scan.cjs",
});
esbuild.buildSync({
  entryPoints: ["vscode/git.js"],
  bundle: true,
  platform: "node",
  outfile: "dist/git.cjs",
});
async function buildWebview() {
  const html = (await require("../build.cjs")(true, true))
    .replace(
      '<meta charset="utf-8" />',
      `<meta charset="utf-8" /><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-__CW_NONCE__'; style-src 'unsafe-inline'; img-src data:;">`,
    )
    .replace("<script>", '<script nonce="__CW_NONCE__">')
    .replace(
      "</style>",
      `header form,#project,#install,#actions,#fly,#tools h3,#tools h3~*,#history,#watch,#share,#card,#diffProject,#tryDiff{display:none!important}
body{padding:0!important} body:not(.loaded) canvas,body:not(.loaded) aside,body:not(.loaded) footer{visibility:hidden}
header{flex-wrap:wrap} #editorBar button{padding:7px 10px}#rail{max-width:90vw}
@media(max-width:540px){body.loaded aside{top:92px} #editorBar{order:2;width:100%} header b{order:0}}
</style>`,
    )
    .replace(
      "<header>",
      `<header><div id="editorBar"><button id="refresh">Refresh</button><button id="heat" title="Changes in the last 50 local Git commits" aria-pressed="false">Git heat</button><button id="imports" aria-pressed="true">Imports</button></div>`,
    );
  if (!html.includes("<script nonce=")) throw Error("Missing nonce");
  fs.writeFileSync(dir + "/city.html", html);
}
Promise.all([buildHost(), buildWebview()]).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
