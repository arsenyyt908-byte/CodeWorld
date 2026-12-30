const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright-core");
const examples = require("./imports-demo.json");
const zip = require("./scripts/zip-fixture.cjs");
async function main() {
  const live = process.argv.includes("--live");
  const base = live
    ? "https://arsenyyt908-byte.github.io/CodeWorld/?check=imports-" +
      Date.now()
    : pathToFileURL(path.resolve("dist/index.html")).href;
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "chrome",
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1320, height: 800 },
      reducedMotion: "reduce",
      acceptDownloads: false,
    });
    const issues = [];
    page.on("pageerror", (e) => {
      issues.push(e.message);
      console.error(e.message);
    });
    page.on("request", (r) => {
      if (/^http/.test(r.url()) && r.resourceType() !== "document")
        issues.push(r.url());
    });
    page.on("console", (m) => {
      if (m.type() === "error") issues.push(m.text().slice(0, 120));
    });
    await page.addInitScript(() =>
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: async (s) => (window.testLink = s) },
      }),
    );
    const click = (s) => page.locator(s).click(),
      text = (s) => page.locator(s).innerText();
    const steps = () =>
      page
        .locator("#traceRows .traceRow")
        .evaluateAll((nodes) => nodes.map((n) => n.title));
    page.setDefaultTimeout(live ? 18000 : 5200);
    const url = "https://arsenyyt908-byte.github.io/CodeWorld/#imports=";
    await page.goto(base + "#imports=luau");
    await page.waitForSelector("#traceLanguage");
    assert.equal(
      await page.locator("#traceLanguage option").count(),
      examples.length,
    );
    assert.deepEqual(await steps(), [
      "src/Launch.client.luau",
      "src/Hud/init.luau",
      "src/Hud/Score Counter.luau",
      "src/Hud/Palette.luau",
    ]);
    await click("#traceEdit");
    await page.waitForSelector("#sourceDialog[open]");
    assert.equal(await text("#sourcePath"), examples[0].start);
    assert.match(
      await text("#sourceRows .sourceLine[aria-current]"),
      /WaitForChild/,
    );
    assert.match(await text("#sourceSummary"), /Import on line 1/);
    await click("#closeSource");
    await page.locator(".traceRow").nth(1).click();
    await click("#traceEdit");
    await page.waitForSelector("#sourceDialog[open]");
    assert.equal(await text("#sourcePath"), "src/Hud/init.luau");
    assert.match(await text("#sourceRows"), /Score Counter/);
    await page.keyboard.press("Escape");
    assert.equal((await steps()).length, 4);
    await click("#share");
    assert.equal(await page.evaluate(() => window.testLink), url + "luau");
    await click("#traceBack");
    await click("#share");
    assert.equal(
      await page.evaluate(() => window.testLink),
      url + "luau&trace=src%2FLaunch.client.luau",
    );
    await click("#traceExit");
    await click("#languages");
    await page.fill("#search", "Rust");
    await click('[aria-label="Try Rust imports"]');
    await page.waitForSelector('#traceRoot[title^="src/lib.rs"]');
    assert.equal(await page.locator("#traceLanguage").inputValue(), "rust");
    for (const ex of examples) {
      await page.selectOption("#traceLanguage", ex.id);
      await page.waitForFunction(
        (label) =>
          document.getElementById("traceProject").textContent ===
          label + " · Import example",
        ex.label,
      );
      const route = await steps();
      assert.equal(route[0], ex.start, ex.id);
      assert.equal(route.at(-1), ex.end, ex.id);
      await click("#traceEdit");
      await page.waitForSelector("#sourceDialog[open]");
      assert.equal(await text("#sourcePath"), ex.start, ex.id);
      assert.match(
        await text("#sourceSummary"),
        /Import on line [0-9]+/,
        ex.id,
      );
      assert.equal(
        await page.locator("#sourceRows .sourceLine[aria-current]").count(),
        1,
        ex.id,
      );
      await click("#closeSource");
      await click("#share");
      assert.equal(await page.evaluate(() => window.testLink), url + ex.id);
    }
    console.log(
      "PASS all " +
        examples.length +
        " examples, real code, reloadable links and navigation",
    );
    await click("#traceExit");
    await click("#languages");
    await page.selectOption("#importLanguage", "go");
    await page.waitForSelector('#traceRoot[title^="cmd/map/main.go"]');
    assert.equal((await steps()).length, 3);
    assert.match(await text("#traceScope"), /Go links represent packages/);
    await click("#traceEdit");
    await page.waitForSelector("#sourceDialog[open]");
    assert.match(await text("#sourceSummary"), /Import on line 5/);
    assert.match(
      await text("#sourceRows .sourceLine[aria-current]"),
      /atlas\/internal\/grid/,
    );
    await click("#closeSource");
    await page.locator(".traceRow").last().click();
    await click("#traceEdit");
    await page.waitForSelector("#sourceDialog[open]");
    assert.equal(
      await page.locator("#sourceRows .sourceLine[aria-current]").count(),
      0,
    );
    await click("#closeSource");
    for (const [w, h] of [
      [1024, 600],
      [390, 844],
      [360, 640],
      [320, 568],
      [780, 380],
      [667, 375],
      [568, 320],
      [1280, 720],
    ]) {
      await page.setViewportSize({ width: w, height: h });
      const bad = await page.evaluate(() => {
        const errors = [];
        for (const s of [
          "#tracePanel",
          "#traceSummaryRow",
          "#traceLanguage",
          "#traceFocus",
          "#traceRoot",
          "#traceEdit",
          "#traceExit",
        ]) {
          const x = document.querySelector(s),
            r = x.getBoundingClientRect();
          if (
            !r.width ||
            r.left < -0.1 ||
            r.right > innerWidth + 0.1 ||
            x.scrollWidth > x.clientWidth + 2
          )
            errors.push([s, r.x, r.width, x.scrollWidth, x.clientWidth]);
        }
        return errors;
      });
      assert.deepEqual(bad, [], w + "x" + h + " " + JSON.stringify(bad));
      await page.selectOption("#traceLanguage", w === 360 ? "ts" : "luau");
      await click("#traceEdit");
      await page.waitForSelector("#sourceDialog[open]");
      await click("#closeSource");
    }
    console.log(
      "PASS sample switching and source reader on narrow portrait and landscape screens",
    );
    if (!live) {
      await page.setInputFiles("#files", path.resolve("fixture-lua"));
      await page.waitForFunction(() =>
        document.querySelector("h1").textContent.includes("fixture-lua"),
      );
      assert.equal(await page.isVisible("#share"), false);
      await click("#traceOpen");
      assert.equal(await page.isVisible("#traceLanguage"), false);
      await page.locator(".traceRow").first().click();
      await click("#traceEdit");
      await page.waitForSelector("#sourceDialog[open]");
      assert.equal(await page.isVisible("#share"), false);
      await click("#closeSource");
      // A real, private ZIP with a source reference on the third page.
      await page.setInputFiles("#zipFiles", {
        name: "long-import.zip",
        mimeType: "application/zip",
        buffer: zip([
          [
            "long-import/main.ts",
            "// import './a.js'\r\n".repeat(390) +
              "import { color } from './a.js'\r\n" +
              "log(color)\r\n".repeat(80),
          ],
          ["long-import/a.ts", "export const color = 4"],
        ]),
      });
      await page.waitForSelector("h1:has-text('long-import')");
      await click("#traceOpen");
      await page.locator(".traceRow[title='main.ts']").click();
      await click("#traceEdit");
      await page.waitForSelector("#sourceDialog[open]");
      assert.match(await text("#sourceSummary"), /Import on line 391/);
      const marker = "#sourceRows .sourceLine[aria-current]";
      assert.match(await text(marker), /from '\.\/a\.js'/);
      assert(
        await page.locator(marker).evaluate((el) => {
          const parent = el.parentElement.getBoundingClientRect();
          const row = el.getBoundingClientRect();
          return row.top >= parent.top && row.bottom <= parent.bottom;
        }),
      );
      await click("#sourcePrev");
      assert.equal(await page.locator(marker).count(), 0);
      await click("#sourceNext");
      assert.equal(await page.locator(marker).count(), 1);
      assert.equal(await page.isVisible("#share"), false);
      await click("#closeSource");
      console.log(
        "PASS private ZIP jumps to line 391, no duplicate in comments or stale highlight",
      );
      await page.goto(base + "?clean=1#imports=__proto__");
      await page.waitForSelector("h1:has-text('expressjs')");
      assert.equal(await page.isVisible("#tracePanel"), false);
      await page.goto(
        base + "?clean=2#imports=go&trace=../../fake.go&via=missing.go",
      );
      await page.waitForSelector('#traceRoot[title^="cmd/map/main.go"]');
      assert.equal((await steps()).length, 3);
    }
    assert.deepEqual(issues, []);
    console.log(
      "PASS import example safety, zero additional requests, live=" + live,
    );
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
