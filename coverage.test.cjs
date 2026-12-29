const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const { pathToFileURL } = require("node:url");
const { resolve } = require("node:path");
const mk = (path, ...lines) =>
  "SF:" +
  path +
  "\n" +
  lines.map((s) => "DA:" + s + "\n").join("") +
  "end_of_record\n";
async function main() {
  const b = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "chrome",
  });
  try {
    const p = await b.newPage({ viewport: { width: 1360, height: 760 } });
    p.setDefaultTimeout(4400);
    const errors = [];
    p.on("request", (req) => {
      if (/^https?:/.test(req.url())) errors.push(req.url());
    });
    p.on("pageerror", (e) => errors.push(e.message));
    await p.addInitScript(() =>
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: async (t) => (window.testLink = t) },
      }),
    );
    const url = pathToFileURL(resolve("dist/index.html")).href;
    await p.goto(url + "#coverage=codeworld&file=data.mjs&line=79");
    const txt = (s) => p.locator(s).innerText(),
      click = (s) => p.locator(s).click();
    await p.waitForSelector(".covRange");
    assert.match(await txt(".covRange"), /79–87/);
    assert.equal(await txt("#coveragePercent"), "94.3%");
    assert.match(await txt("#coverageRatio"), /2,289 \/ 2,427/);
    assert.match(
      await p.getAttribute(".covSource", "href"),
      /v2\.6\.0\/data\.mjs#L79-L87$/,
    );
    await click(".covRange button:first-child");
    await click("#share");
    assert.equal(
      await p.evaluate(() => window.testLink),
      "https://arsenyyt908-byte.github.io/CodeWorld/#coverage=codeworld&file=data.mjs&line=34",
    );
    await click("#coverageNext");
    assert.equal(await txt(".covFile"), "recording.mjs");
    await click("#coverageBranches");
    assert.equal(await txt("#coveragePercent"), "92.5%");
    assert.equal(await txt(".covFile"), "recording.mjs");
    await p.goto(
      url + "#coverage=codeworld&metric=branches&file=folders.mjs&line=113",
    );
    await p.waitForSelector(".covRange:has-text('Line 113')");
    assert.match(await txt(".covRange"), /2 missed/);
    assert.match(
      await p.getAttribute(".covSource", "href"),
      /folders\.mjs#L113$/,
    );
    await click("#share");
    assert(
      (await p.evaluate(() => window.testLink)).endsWith(
        "metric=branches&file=folders.mjs&line=113",
      ),
    );
    await click(".covReturn");
    assert.equal(await txt(".coverageRow:first-child .covName"), "folders.mjs");
    await click(".coverageRow:first-child");
    await click("#coverageLines");
    await click(".covReturn");
    assert.equal(await p.locator(".coverageRow").count(), 9);
    await p.selectOption("#coverageOrder", "rate");
    assert.equal(
      await txt(".coverageRow:first-child .covName"),
      "recording.mjs",
    );
    await p.fill("#coverageFilter", "DATA.");
    assert.equal(await p.locator(".coverageRow").count(), 1);
    await click(".coverageRow");
    assert.equal(await txt(".covFile"), "data.mjs");
    await click("#showCoverage");
    assert.equal(await p.inputValue("#coverageFilter"), "DATA.");
    await p.keyboard.press("Escape");
    const input = async (name, text) =>
      p.setInputFiles("#zipFiles", {
        name,
        mimeType: "text/plain",
        buffer: Buffer.from(text),
      });
    await input(
      "example.info",
      mk("screen/<img onerror=evil>.js", "1,1", "2,0", "4,0") +
        mk("untracked.ts") +
        mk("ok.py", "4,1"),
    );
    await p.waitForSelector("#coveragePercent:has-text('50%')");
    assert(await p.isHidden("#share"));
    assert(await p.isHidden("#card"));
    assert(await p.isHidden("#coverageSwitch"));
    assert(await p.isHidden("#machine"));
    assert(await p.isHidden("#compareGit"));
    await p.evaluate(() => document.querySelector("#share").click());
    assert(!(await p.evaluate(() => window.testLink)).includes("screen"));
    await click("#coverageNext");
    assert.equal(await txt(".covFile"), "screen/<img onerror=evil>.js");
    assert.equal(await p.locator("#detail img").count(), 0);
    assert(await p.isHidden(".covSource"));
    await click(".covRange button:last-child");
    assert.match(await txt(".covRange"), /Line 4/);
    await click("#showCoverage");
    await p.selectOption("#coverageView", "empty");
    assert.equal(await txt(".coverageRow .covName"), "untracked.ts");
    await click(".coverageRow");
    assert.match(await txt("#detail"), /No measured/);
    await input("broken.lcov", "SF:bad\nDA:9,2");
    await p.waitForSelector("#note:has-text('incomplete LCOV')");
    assert.equal(await txt("#coveragePercent"), "50%");
    const longReport = Array.from({ length: 77 }, (_, i) =>
      mk("test/" + "xxx".repeat(48) + i + ".js", "2,0", "3,2"),
    ).join("");
    await p.evaluate((content) => {
      const t = new DataTransfer();
      t.items.add(new File([content], "lcov.info"));
      window.dispatchEvent(
        new DragEvent("drop", { dataTransfer: t, cancelable: true }),
      );
    }, longReport);
    await p.waitForSelector("#stats:has-text('77 files')");
    await p.setViewportSize({ width: 360, height: 640 });
    await click("#showCoverage");
    assert.equal(await p.locator(".coverageRow").count(), 60);
    await click("#coverageMore");
    assert.equal(await p.locator(".coverageRow").count(), 77);
    for (const [width, height] of [
      [320, 568],
      [390, 840],
      [667, 375],
      [840, 390],
      [1080, 760],
    ]) {
      await p.setViewportSize({ width, height });
      assert.equal(
        await p.evaluate(() =>
          ["coverageRows", "coverageFilters", "coverageDialog"].every((id) => {
            const x = document.getElementById(id);
            return x.scrollWidth <= x.clientWidth + 1;
          }),
        ),
        true,
        width + " coverage list overflows",
      );
    }
    await click("#closeCoverage");
    await click("#openTools");
    await click("#tryCoverage");
    await p.waitForSelector("#coveragePercent:has-text('94.3%')");
    await p.goto(url + "#trace=lib/utils.js&via=examples/hello-world/index.js");
    await p.waitForSelector("body.tracing");
    assert(await p.isHidden("#coverageOverview"));
    await click("#traceExit");
    assert(await p.isVisible("#theme"));
    assert.deepEqual(errors, []);
    console.log(
      "PASS coverage demo, ranges, sharing, LCOV pick/drop, filtering, paging, small screens, mode switch and zero network requests",
    );
  } finally {
    await b.close();
  }
}
main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
