# ◈ CodeWorld · 1.0.0 Stable

**Turn a repository into a skyline.** Open a folder, follow a public GitHub project or fly through the included Express demo. Runs in a browser with WebGL 2. No server or token required.

![CodeWorld rendering Express](preview.png)

## Start

Open **CodeWorld.html** from the portable archive in a recent desktop Chrome or Edge browser. The demo and folder viewer work offline. See [release notes](CHANGELOG.md) for supported configurations and limits.

To build from source, run `npm ci` and `npm run build` with Node 22. Open **dist/index.html** in Chrome or Edge. The entire app fits in this file. For static hosting, serve dist as the site root.

* **Open folder** reads supported text files on your computer. No local file contents are uploaded. Height represents line count. Gold arcs show relative JS/TS imports detected with a simple pattern. Aliases, computed imports and some syntax are missed.
* **Build city** accepts owner/repo or a public GitHub repository URL. GitHub mode uses the tree API and height represents byte size. Colors represent extensions. Each top-level directory gets a district.
* **History** loads up to 20 recent commits. Choose a revision to rebuild the city. **Live** checks the default branch every two minutes while the tab is visible. Public API rate limits apply.
* Drag to orbit, wheel to zoom, click to inspect. **Explore** captures the pointer. Fly with WASD, Q/E and mouse. Escape returns to orbit.
* **Export PNG** saves the current view. Add the image to your repository and reference it in Markdown with `![City](codeworld.png)`. Review visible names before sharing.

## Scope

The viewer caps scenes at 3,500 files and 430 import arcs. The local scanner examines at most 128 distinct relative specifiers per supported script. Use Cancel to stop indexing or a pending GitHub request. Local mode skips files of 500,000 bytes or more and common dependency and output directories. GitHub trees may be truncated. The demo contains only path and size metadata from [Express](https://github.com/expressjs/express), tree 43fca52d28a422c8be48fd489cbd4f2d6152bab6. Source links from the demo follow HEAD.

## Development

`npm test` builds the app, runs the Node data tests and exercises desktop Chrome using controlled network responses. The default suite needs no live API access. Use `npm run test:online` to check Express and its history against GitHub. Set the environment variable `BROWSER_CHANNEL=msedge` to run the same tests in Edge. Both browser suites require the selected browser to be installed. Run `node test.cjs --preview` after a build to refresh the screenshot.

The app is split into app.js (scene, controls and state), data.mjs (input validation and indexing), index.html (UI), and build.cjs (standalone packaging).

Contributions welcome, particularly language-aware dependency parsers, accessible navigation and file-level CI annotations. Include a test fixture or a screenshot for visual changes.

MIT. Uses Three.js under MIT, with its notice embedded in the build.
