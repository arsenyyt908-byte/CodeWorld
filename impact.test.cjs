const { chromium } = require("playwright-core");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
const assert = require("node:assert/strict");
const zip = require("./scripts/zip-fixture.cjs");
const example = pathToFileURL(path.resolve("dist/index.html")).href;
const archive = (name, entries) => ({
  name,
  mimeType: "application/zip",
  buffer: zip(entries),
});

(async () => {
  const b = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "chrome",
    headless: true,
  });
  try {
    const p = await b.newPage({
      viewport: { width: 1280, height: 780 },
      reducedMotion: "reduce",
      acceptDownloads: false,
    });
    const network = [],
      errors = [];
    p.setDefaultTimeout(8500);
    p.on("pageerror", (error) => errors.push(error.message));
    p.on("request", (r) => {
      if (/^https?:/.test(r.url())) network.push(r.url());
    });
    p.on("console", (m) => {
      if (/Shader Error|WebGL: INVALID/.test(m.text())) errors.push(m.text());
    });
    await p.addInitScript(() =>
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: async (text) => {
            if (window.denyCopy) throw Error("denied");
            window.copied = text;
          },
        },
      }),
    );
    const click = (s) => p.click(s),
      wait = (s, t) =>
        p.locator(s).filter({ hasText: t }).waitFor({ state: "visible" });
    const count = (n) =>
      p.waitForFunction(
        (n) => document.querySelectorAll("#impactRows button").length === n,
        n,
      );
    const route = () =>
      p
        .locator("#traceRows button.traceRow")
        .evaluateAll((rows) => rows.map((r) => r.title));
    await p.goto(example + "#impact=codeworld");
    await wait("#impactTotal", "20 unchanged files");
    await wait(
      "#impactBreakdown",
      "15 direct · 5 indirect · 6 with test names",
    );
    await count(20);
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [701, 560],
      [860, 390],
      [1280, 800],
    ]) {
      await p.setViewportSize({ width, height });
      assert(
        await p.evaluate(() =>
          ["#impactDialog", "#impactOptions", "#impactRows"].every((q) => {
            const el = document.querySelector(q);
            return (
              el.scrollWidth <= el.clientWidth + 1 &&
              el.getBoundingClientRect().right <= innerWidth
            );
          }),
        ),
        "Impact panel at " + width + "x" + height,
      );
    }
    await p.selectOption("#impactFilter", "tests");
    await count(6);
    await click("#copyImpact");
    await wait("#impactCopyState", "Copied 6");
    const copied = await p.evaluate(() => window.copied);
    assert.equal(copied.split("- [ ] ").length - 1, 6);
    assert(copied.includes("review.test.mjs"));
    await p.fill("#impactFind", "review.test");
    await count(1);
    await p.press("#impactFind", "Enter");
    const expected = ["review.test.mjs", "review.mjs", "data.mjs"];
    await wait("#traceHeadline", "2 hops");
    assert.deepEqual(await route(), expected);
    await wait("#traceProject", "IMPACT · HEAD");
    await click("#share");
    const url = new URL(await p.evaluate(() => window.copied));
    assert.equal(
      new URLSearchParams(url.hash.slice(1)).get("impact"),
      "codeworld",
    );
    await click("#backImpact");
    await count(1);
    assert.equal(await p.inputValue("#impactFilter"), "tests");
    await click("#clearImpact");
    await count(20);
    await p.selectOption("#impactOrigin", "package.json");
    await count(3);
    await p.selectOption("#impactRevision", "base");
    await p.selectOption("#impactFilter", "indirect");
    await count(0);
    assert(await p.isDisabled("#copyImpact"));
    await click("#closeImpact");
    await click("#exitDiff");
    await wait("h1", "expressjs/express");
    await p.goto(example + url.hash);
    await wait("#traceHeadline", "2 hops");
    assert.deepEqual(await route(), expected);
    await click("#traceInspect");
    await wait("#detail", "review.test.mjs");
    assert(
      (await p.getAttribute("#detail a", "href")).endsWith("review.test.mjs"),
    );
    assert(await p.isHidden("#traceOpen"));
    await click("#exitDiff");
    await click("#compareGit");
    await click("#tryImpact");
    await count(20);
    await click("#closeImpact");
    await click("#impactOpen");
    await count(20);
    await click("#closeImpact");
    await click("#exitDiff");
    console.log(
      "PASS 20 unchanged paths, six test files, filters, copy, linked 3D trace and mobile layouts",
    );
    const shared = [
      ["src/index.ts", "import './core';"],
      ["tests/index.test.ts", "import '../src/index';"],
      ["src/other.ts", "import './gone';"],
    ];
    const archives = [
      archive("old.zip", [
        ...shared,
        ["src/gone.ts", "export const X=32;"],
        ["src/core.ts", "export const privateContent=1;"],
      ]),
      archive("new.zip", [
        ...shared,
        ["src/core.ts", "export const privateContent=2;"],
      ]),
    ];
    await p.setInputFiles("#zipFiles", archives);
    await click("#compareZips");
    await wait("#stats", "2 changed paths");
    assert(await p.isHidden("#share"));
    await click("#impactOpen");
    await wait("#impactTotal", "3 unchanged files");
    await p.selectOption("#impactRevision", "head");
    await count(2);
    await p.selectOption("#impactRevision", "base");
    await count(3);
    await p.selectOption("#impactOrigin", "src/gone.ts");
    await count(1);
    await click("#impactRows button");
    await wait("#traceProject", "IMPACT · BASE");
    assert.deepEqual(await route(), ["src/other.ts", "src/gone.ts"]);
    await click("#backImpact");
    await click("#clearImpact");
    await p.selectOption("#impactFilter", "tests");
    await count(1);
    await p.evaluate(() => (window.denyCopy = true));
    await click("#copyImpact");
    await wait("#impactCopyState", "manual copy");
    assert.match(
      await p.inputValue("#impactText"),
      /index.test.ts.*core.ts.*2 hops/,
    );
    await click("#impactRows button");
    await wait("#traceHeadline", "2 hops");
    assert(await p.isHidden("#share"));
    assert.deepEqual(await route(), [
      "tests/index.test.ts",
      "src/index.ts",
      "src/core.ts",
    ]);
    await click("#traceRows .traceRow:last-child");
    await click("#traceInspect");
    await wait("#detail", "src/core.ts");
    await click("#detail button:text-is('View diff')");
    await wait("#sourceRows", "privateContent=2");
    await click("#closeSource");
    await click("#impactOpen");
    await count(1);
    assert.equal(await p.inputValue("#impactText"), "");
    await click("#closeImpact");
    await click("#exitDiff");
    assert(!p.url().includes("src/core"));
    assert(await p.isHidden("#impactOpen"));
    assert.equal(await p.locator("#impactRows button").count(), 0);
    console.log(
      "PASS ZIP impact, old and new snapshots, evidence, local diff, private links and cleanup",
    );
    const clients = Array.from({ length: 102 }, (_, i) => [
      "src/u" + i + ".ts",
      "import './target'",
    ]);
    await p.setInputFiles("#zipFiles", [
      archive("x.zip", [...clients, ["src/target.ts", "x"]]),
      archive("y.zip", [...clients, ["src/target.ts", "y"]]),
    ]);
    await click("#compareZips");
    await wait("#stats", "1 changed path");
    await click("#impactOpen");
    await wait("#impactTotal", "102 unchanged files");
    await count(50);
    await click("#moreImpact");
    await count(100);
    await click("#moreImpact");
    await count(102);
    assert(await p.isHidden("#moreImpact"));
    await click("#closeImpact");
    await click("#exitDiff");
    assert.deepEqual(errors, []);
    assert.deepEqual(network, []);
    console.log("PASS paged dependents and no network during scans");
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
