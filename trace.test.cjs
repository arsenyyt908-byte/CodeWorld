const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const capturedPng = require("./scripts/png-test.cjs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

(async () => {
  const src = pathToFileURL(path.resolve("dist/index.html")).href;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cw-trace-"));
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "chrome",
    headless: true,
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1350, height: 800 },
      reducedMotion: "reduce",
      acceptDownloads: false,
    });
    page.setDefaultTimeout(7000);
    const errors = [],
      requests = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (/Shader Error|GL_INVALID|WebGL: INVALID/.test(m.text()))
        errors.push(m.text());
    });
    page.on("request", (r) => {
      if (/^https?:/.test(r.url())) requests.push(r.url());
    });
    await page.addInitScript(() =>
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: async (value) => {
            if (window.deny) throw Error("Clipboard unavailable");
            window.copied = value;
          },
        },
      }),
    );
    const click = (s) => page.click(s);
    const wait = (s, t) =>
      page.locator(s).filter({ hasText: t }).waitFor({ state: "visible" });
    const input = async (text) => {
      await page.fill("#traceFind", text);
      await page.press("#traceFind", "Enter");
    };
    const route = [
      "examples/hello-world/index.js",
      "index.js",
      "lib/express.js",
      "lib/application.js",
      "lib/utils.js",
    ];
    const steps = () =>
      page
        .locator("#traceRows .traceRow")
        .evaluateAll((rows) => rows.map((row) => row.title));
    await page.goto(src);
    await click("#traceOpen");
    await wait("#traceHeadline", "121 files");
    await wait("#traceSummary", /7 direct\s*·\s*114 indirect/);
    await click(".traceMore");
    assert.equal(await page.locator(".traceRow").count(), 100);
    await click("#traceExample");
    assert.deepEqual(await steps(), route);
    await wait("#traceHeadline", "4 hops");
    await click("#traceCopy");
    assert.equal(
      await page.evaluate(() => window.copied),
      route.join("\n  → "),
    );
    await click("#share");
    const share = new URL(await page.evaluate(() => window.copied));
    const params = new URLSearchParams(share.hash.slice(1));
    assert.equal(params.get("trace"), "lib/utils.js");
    assert.equal(params.get("via"), route[0]);
    assert.equal(params.has("file"), false);
    await page.goto(src + share.hash);
    await wait("#traceHeadline", "4 hops");
    await page.reload();
    await wait("#traceHeadline", "4 hops");
    assert.deepEqual(await steps(), route);
    const before = await page.locator("body > canvas").boundingBox();
    const png = await capturedPng(page, "#save");
    assert.equal(png.name, "codeworld-imports.png");
    assert.equal(png.magic, 0x89504e47);
    assert.equal(png.width, 1920);
    assert.equal(png.height, 1080);
    assert(png.size > 60000);
    assert.deepEqual(await page.locator("body > canvas").boundingBox(), before);
    for (const [width, height] of [
      [390, 844],
      [320, 640],
      [824, 415],
      [950, 670],
      [1360, 800],
    ]) {
      await page.setViewportSize({ width, height });
      await click("#reset");
      await page.waitForFunction(
        () =>
          document.querySelectorAll("#tracePins span:not([hidden])").length ===
          5,
      );
      const layout = await page.evaluate(() => {
        const panel = document
          .querySelector("#tracePanel")
          .getBoundingClientRect();
        const exit = document
          .querySelector("#traceExit")
          .getBoundingClientRect();
        const rows = document
          .querySelector("#traceRows")
          .getBoundingClientRect();
        const pins = [...document.querySelectorAll("#tracePins span")].map(
          (el) => el.getBoundingClientRect(),
        );
        const inside = (r) =>
          r.x >= -1 &&
          r.right <= innerWidth + 1 &&
          r.y >= -1 &&
          r.bottom <= innerHeight + 1;
        return {
          panel: inside(panel),
          close: inside(exit),
          rows: rows.height >= 72,
          pins: pins.every(
            (r) =>
              inside(r) &&
              (r.right <= panel.left + 1 || r.bottom <= panel.top + 1),
          ),
          scroll: document.body.scrollWidth <= innerWidth,
        };
      });
      assert(
        Object.values(layout).every(Boolean),
        width + " " + JSON.stringify(layout),
      );
    }
    await click('.traceRow[title="lib/application.js"]');
    await click("#traceInspect");
    await wait("#detail", "lib/application.js");
    assert.match(
      await page.getAttribute("#detail a", "href"),
      /expressjs\/express\/blob\/43fca52[a-f0-9]{33}\/lib\/application\.js$/,
    );
    await click(".traceButton");
    await click("#traceDeps");
    await input("utils");
    assert.deepEqual(await steps(), ["lib/application.js", "lib/utils.js"]);
    await page.keyboard.press("Escape");
    assert(await page.isVisible("#traceFind"));
    await page.keyboard.press("Escape");
    assert(await page.isHidden("#tracePanel"));
    console.log(
      "PASS Express route, shortest path, copy, shared reload, export and small screens",
    );
    await page.goto(src + "#trace=missing");
    await wait("#note", "unavailable");
    await click("#traceOpen");
    await click("#traceRoot");
    await input("examples/hello-world");
    await wait("#traceRoot", "hello-world");
    await click("#traceDeps");
    await input("lib/utils");
    assert.deepEqual(await steps(), route);
    await click("#share");
    assert.match(await page.evaluate(() => window.copied), /direction=imports/);
    await page.evaluate(() => {
      window.deny = true;
    });
    await click("#traceCopy");
    assert.equal(await page.inputValue("#traceText"), route.join("\n  → "));
    await click("#traceExit");
    await click("#machine");
    await page.waitForSelector("#timeline");
    assert(await page.isHidden("#traceOpen"));
    await click("#exitMovie");
    await click("#traceOpen");
    await page.goto(src + "#compare=express");
    await page.waitForSelector("#comparison");
    assert(await page.isHidden("#tracePanel"));
    assert(await page.isHidden("#traceOpen"));
    await page.goto(src);
    const folder = path.join(tmp, "private_fixture");
    fs.mkdirSync(folder);
    const write = (file, text) =>
      fs.writeFileSync(path.join(folder, file), text);
    write("a.ts", "import './b.js'");
    write("b.ts", "import './c.js'");
    write("c.ts", "import './a.js'");
    write("one.py", "import two");
    write("two.py", "print('private code')");
    write("plain.hpp", "#pragma once");
    write("main.cpp", '#include "plain.hpp"');
    await page.setInputFiles("#files", folder);
    await wait("h1", "private_fixture");
    await wait("#stats", "5 imports");
    await click("#traceOpen");
    await click("#traceCycle");
    await wait("#traceHeadline", "Import cycle");
    assert.deepEqual(await steps(), ["a.ts", "b.ts", "c.ts", "a.ts"]);
    assert(await page.isHidden("#share"));
    assert(await page.isHidden("#card"));
    assert(!page.url().includes("private_fixture"));
    assert.equal(await page.inputValue("#traceText"), "");
    assert(
      !(await page.evaluate(() =>
        document.body.innerText.includes("private code"),
      )),
    );
    await click("#traceRoot");
    await input("one.py");
    await input("two.py");
    assert.deepEqual(await steps(), ["one.py", "two.py"]);
    await click("#traceRoot");
    await input("plain.hpp");
    await input("main.cpp");
    assert.deepEqual(await steps(), ["main.cpp", "plain.hpp"]);
    await click("#traceExit");
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
    console.log(
      "PASS private cycles, C++ and Python, clipboard fallback, no network and cleanup between views",
    );
  } finally {
    await browser.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})();
