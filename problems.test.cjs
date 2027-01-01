const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
const live = process.argv.includes("--live");
const root = "https://arsenyyt908-byte.github.io/CodeWorld/";
const src = live
  ? root + "?problems=" + Date.now()
  : pathToFileURL(path.resolve("dist/index.html")).href;
const first =
  "#problems=eslint&file=routes%2Fplan.js&line=3&column=31&rule=no-undef";
const channel = process.env.BROWSER_CHANNEL || "chrome";

(async () => {
  const browser = await chromium.launch({ channel });
  try {
    const p = await browser.newPage({
      viewport: { width: 1260, height: 810 },
      hasTouch: true,
      acceptDownloads: false,
      offline: !live,
      reducedMotion: "reduce",
    });
    p.setDefaultTimeout(live ? 42000 : 11000);
    const errors = [],
      requests = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("request", (req) => {
      if (/^https?:/.test(req.url()) && req.url().split("#")[0] !== src)
        requests.push(req.url());
    });
    await p.addInitScript(() =>
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: async (url) => {
            window.shared = url;
          },
        },
      }),
    );
    const click = (id) => p.click(id),
      text = (id) => p.innerText(id);
    async function wait(id, value) {
      await p
        .locator(id)
        .filter({ hasText: value })
        .waitFor({ state: "visible" });
    }
    await p.goto(src + first);
    await wait("#problemStatus", "16 problems in 9 files");
    assert.equal(await text("#problemErrors b"), "8");
    assert.equal(await text("#problemWarnings b"), "8");
    assert.match(await text("#problemSummary"), /Next issue/);
    await wait("#detail", "routes/plan.js");
    assert.match(await text("#detail"), /L3 · Col 31/);
    assert.equal(await text("#detail mark"), "nightRoute");
    assert(await p.isHidden("#compareGit"));
    await click("#problemWarnings");
    await wait("#problemCount", "8 problems");
    await p.fill("#problemQuery", "PLAN.js");
    await wait("#problemCount", "2 problems in 1 file");
    await click("#problemRows button:last-child");
    assert.equal(await text("#detail mark"), "==");
    await click("#share");
    await p.waitForFunction(() => window.shared);
    const saved = new URL(await p.evaluate(() => window.shared));
    const params = new URLSearchParams(saved.hash.slice(1));
    assert.equal(saved.origin + saved.pathname, root);
    assert.equal(params.get("line"), "3");
    assert.equal(params.get("column"), "12");
    assert.equal(params.get("rule"), "eqeqeq");
    await p.goto("about:blank");
    await p.goto(src + saved.hash);
    await wait("#detail", "eqeqeq");
    assert.equal(await text("#detail mark"), "==");
    await click('[aria-label="Next problem in this file"]');
    assert.equal(await text("#detail mark"), "nightRoute");
    await click("#nextProblem");
    assert.equal(await text("#detail mark"), "routes");
    await click("#detail .walkHere");
    await wait("#streetMeta", "2 errors");
    assert.match(await text("#streetMeta"), /2 warnings/);
    assert(await p.isHidden("#streetPublic"));
    await click("#streetInspect");
    await wait("#detail", "routes/plan.js");
    await click("#detail .dismiss");
    await click("#problemErrors");
    await p.fill("#problemQuery", "absent-rule");
    await wait("#problemCount", "No matching");
    await p.fill("#problemQuery", "nightRoute");
    await p.press("#problemQuery", "Enter");
    await wait("#detail", "no-undef");
    console.log(
      "PASS example, same-line columns, share round trip, map controls and street details",
    );
    for (const [width, height] of [
      [1440, 900],
      [1024, 640],
      [920, 670],
      [800, 780],
      [390, 844],
      [360, 640],
      [320, 568],
      [568, 320],
      [812, 375],
      [844, 390],
      [375, 812],
    ]) {
      await p.setViewportSize({ width, height });
      await p.evaluate(
        () =>
          new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(() => r())),
          ),
      );
      const state = await p.evaluate(() => {
        const area = document
          .querySelector("#problemSummary")
          .getBoundingClientRect();
        const detail = document
          .querySelector("#detail")
          .getBoundingClientRect();
        const bad = [
          ...document.querySelectorAll(
            "#problemSummary button,footer button,header button",
          ),
        ]
          .filter((btn) => {
            const r = btn.getBoundingClientRect();
            if (!r.width) return false;
            const center = document.elementFromPoint(
              r.left + r.width / 2,
              r.top + r.height / 2,
            );
            return (
              r.left < -0.5 ||
              r.right > innerWidth + 0.5 ||
              !btn.contains(center)
            );
          })
          .map((b) => b.id);
        if (innerHeight > innerWidth && detail.top - area.bottom < 70)
          bad.push("skyline");
        return bad;
      });
      assert.deepEqual(
        state,
        [],
        "Unreachable controls at " +
          width +
          "x" +
          height +
          " " +
          state.join(","),
      );
      await p.tap("#problemWarnings");
      await wait("#problemCount", "8 problems");
      assert(
        await p.evaluate(() => {
          const dialog = document.querySelector("#problemDialog");
          return (
            dialog.scrollWidth <= dialog.clientWidth + 1 &&
            dialog.scrollHeight <= dialog.clientHeight + 1 &&
            document.querySelector("#problemRows").clientHeight > 50
          );
        }),
        "List at " + width + "x" + height,
      );
      await p.tap("#closeProblems");
    }
    console.log(
      "PASS problem cards and dialogs in 11 portrait, landscape and desktop layouts",
    );
    await p.setViewportSize({ width: 1280, height: 770 });
    const privateReport = [
      {
        filePath: "C:\\private-user\\repo\\lib\\a.js",
        messages: [
          {
            message: "<b>text only</b>",
            severity: 2,
            column: 8,
            line: 9,
            ruleId: "no-alert",
            fix: { text: "hidden#fix" },
          },
        ],
        source: "hidden#source",
      },
      { filePath: "C:\\private-user\\repo\\client\\a.js", messages: [] },
    ];
    const input = (data) => ({
      name: "report.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(data)),
    });
    await p.setInputFiles(
      "#zipFiles",
      input({ results: privateReport, metadata: {} }),
    );
    await wait("#problemStatus", "1 problem in 1 file");
    for (const id of [
      "#share",
      "#card",
      "#saveCity",
      "#machine",
      "#compareGit",
    ])
      assert(await p.isHidden(id), id);
    await click("#nextProblem");
    await wait("#detail", "lib/a.js");
    assert.equal(await text("#detail .problemMessage"), "<b>text only</b>");
    assert.equal(await p.locator("#detail .problemMessage b").count(), 0);
    assert.doesNotMatch(await text("body"), /private-user|hidden#|nightRoute/);
    await p.setInputFiles("#problemInput", input({ unrelated: 1 }));
    await wait("#note", "No ESLint results");
    assert.match(await text("#detail"), /lib\/a.js/);
    await p.evaluate(
      (records) => {
        const transfer = new DataTransfer();
        transfer.items.add(
          new File([JSON.stringify(records)], "clean.json", {
            type: "application/json",
          }),
        );
        for (const type of ["dragenter", "drop"])
          window.dispatchEvent(
            new DragEvent(type, {
              dataTransfer: transfer,
              bubbles: true,
              cancelable: true,
            }),
          );
      },
      [privateReport[1]],
    );
    await wait("#problemStatus", "No errors or warnings reported");
    assert(await p.isHidden("#nextProblem"));
    await click("#openProblems");
    await wait("#problemCount", "No errors");
    await click("#closeProblems");
    await click("#openTools");
    const [chooser] = await Promise.all([
      p.waitForEvent("filechooser"),
      click("#loadProblems"),
    ]);
    const many = Array.from({ length: 63 }, (_, i) => ({
      filePath: "dir/" + i + ".js",
      messages: [{ severity: 1, line: i + 1 }],
    }));
    await chooser.setFiles(input(many));
    await wait("#problemStatus", "63 problems");
    await click("#openProblems");
    assert.equal(await p.locator("#problemRows button").count(), 60);
    await click("#problemMore");
    assert.equal(await p.locator("#problemRows button").count(), 63);
    await click("#closeProblems");
    await click("#openTools");
    await click("#tryProblems");
    await wait("#problemStatus", "16 problems");
    await p.goto(src + "#coverage=codeworld");
    await wait("#coveragePercent", "94.3%");
    assert(await p.isHidden("#problemSummary"));
    assert.equal(await p.locator("#problemRows button").count(), 0);
    assert.deepEqual(requests, []);
    assert.deepEqual(errors, []);
    console.log(
      "PASS",
      channel,
      live ? "live" : "local",
      "private ESLint JSON, text-only messages, invalid input recovery, drop, clean reports, paging, LCOV, no uploads",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
