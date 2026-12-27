const assert = require("node:assert/strict");
const { scan, inside } = require("../dist/scan.cjs");
const { chromium } = require("playwright-core");
const fs = require("node:fs"),
  path = require("node:path");
(async () => {
  const root = path.resolve("fixture-lua");
  assert(!inside(root, path.join(root, "../app.js")));
  const city = await scan(root, new AbortController().signal);
  assert.equal(city.files.length, 4);
  assert(!JSON.stringify(city).includes("local util"));
  const project = await scan(
    path.resolve("vscode"),
    new AbortController().signal,
  );
  assert(project.files.length >= 2);
  const b = await chromium.launch({ channel: "chrome" });
  try {
    const p = await b.newPage({ viewport: { width: 800, height: 720 } });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("request", (r) => {
      if (/^https?:/.test(r.url())) errors.push(r.url());
    });
    await p.addInitScript(() => {
      window.out = [];
      window.acquireVsCodeApi = () => ({
        postMessage: (m) => window.out.push(m),
      });
    });
    const html = fs
      .readFileSync("dist/vscode/city.html", "utf8")
      .replaceAll("__CW_NONCE__", "AbcDE12345");
    fs.writeFileSync("dist/editor-test.html", html);
    await p.goto(
      require("node:url").pathToFileURL(path.resolve("dist/editor-test.html"))
        .href,
    );
    assert.equal(await p.evaluate(() => out[0].type), "ready");
    city.historyAvailable = true;
    city.files[0].changes = 3;
    await p.evaluate((city) => postMessage({ type: "city", city }, "*"), city);
    await p.waitForSelector("body.loaded");
    for (const selector of ["#install", "#folder", "#project"])
      assert.equal(await p.isVisible(selector), false, selector);
    await p.click("#heat");
    assert.match(await p.innerText("#legend"), /3 changes/);
    await p.click("#imports");
    await p.keyboard.press("/");
    await p.fill("#findTower", "main.lua");
    await p.keyboard.press("Enter");
    await p.click("#detail summary");
    await p.click("#detail details button");
    assert.match(await p.innerText("#detail"), /lib.lua/);
    await p.click("#detail > button");
    assert.deepEqual(await p.evaluate(() => out.at(-1)), {
      type: "open",
      path: "lib.lua",
    });
    await p.click("#refresh");
    assert.equal(await p.evaluate(() => out.at(-1).type), "refresh");
    assert.deepEqual(errors, []);
    console.log(
      "PASS workspace scan, offline webview, heatmap, Lua navigation, refresh and file open",
    );
  } finally {
    await b.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
