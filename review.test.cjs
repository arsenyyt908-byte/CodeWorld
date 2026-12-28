const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright-core");
const url = pathToFileURL(path.resolve("dist/index.html")).href;
const sha = (n) => n.repeat(40);
const live = process.argv.includes("--online");

async function layout(page) {
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [660, 410],
    [820, 580],
    [1100, 620],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(
      () => document.querySelector("body > canvas").clientWidth === innerWidth,
    );
    for (const selector of [
      "#exitDiff",
      "#reviewBalance",
      "#reviewNext",
      "#browseChanges",
      "#openTools",
    ]) {
      const visible = await page.locator(selector).evaluate((node) => {
        const b = node.getBoundingClientRect();
        return (
          b.left >= 0 &&
          b.right <= innerWidth &&
          b.bottom <= innerHeight &&
          node.contains(
            document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2),
          )
        );
      });
      assert(visible, selector + " at " + width + "×" + height);
    }
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "horizontal overflow at " + width,
    );
  }
}
async function run() {
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "chrome",
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1360, height: 800 },
    });
    page.setDefaultTimeout(live ? 45000 : 7000);
    const errors = [],
      requests = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => {
      if (/^https?:/.test(r.url())) requests.push(r.url());
    });
    const wait = (s, text) =>
      page.waitForFunction(
        ([selector, t]) =>
          document.querySelector(selector)?.textContent.includes(t),
        [s, text],
      );
    const click = (s) => page.click(s);
    const share = async () => {
      await page.evaluate(() => (window.lastLink = null));
      await click("#share");
      await page.waitForFunction(() => window.lastLink);
      return new URL(await page.evaluate(() => window.lastLink)).hash;
    };
    await page.addInitScript(() =>
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: async (text) => {
            window.lastLink = text;
          },
        },
      }),
    );
    await page.goto(url + "#pr=luau&color=balance");
    await wait("#stats", "126 changed files");
    await wait("#lineTotals", "+6,749");
    await wait("#lineTotals", "−1,349");
    assert(await page.isVisible("#balanceLegend"));
    await layout(page);
    await click("#reviewStatus");
    await click("#changeCounts button:has-text('Added')");
    assert.equal(await page.locator("#diffRows button").count(), 6);
    await click("#closeDiffList");
    await layout(page);
    await click("#reviewNext");
    await wait("#detail", "tests/IrLowering.test.cpp");
    await click(".toggleViewed");
    await wait("#reviewCount", "1 / 126");
    await click(".skipFile");
    assert.notEqual(
      await page.getAttribute("#detail", "data-review-file"),
      "tests/IrLowering.test.cpp",
    );
    await click("#browseChanges");
    await page.selectOption("#filterStatus", "viewed");
    assert.equal(await page.locator("#diffRows button").count(), 1);
    await page.selectOption("#filterStatus", "pending");
    await wait("#diffTotal", "125 paths");
    await click("#closeDiffList");
    const demoLink = await share();
    assert(demoLink.includes("pr=luau&file="));
    assert(!demoLink.includes("viewed"));
    await page.goto(url + demoLink);
    await page.reload();
    await wait("#reviewCount", "1 / 126");
    await page.waitForSelector("#detail");
    await click("#exitDiff");
    assert.equal(await page.inputValue("#url"), "");
    await wait("#stats", "216 files");
    assert.deepEqual(requests, []);
    console.log(
      "PASS offline Luau PR, touch layout, progress, shared focus and exit",
    );
    if (live) {
      await page.fill(
        "#url",
        "https://github.com/luau-lang/luau/pull/3207/files",
      );
      await page.keyboard.press("Enter");
      await wait("#tag", "GITHUB  /  PULL REQUEST");
      await wait("#stats", "126 changed files");
      await wait("#lineTotals", "+6,749");
      await wait("#lineTotals", "−1,349");
      assert.deepEqual(errors, []);
      console.log(
        "PASS real GitHub pull request, 126 files in two pages, verified revision",
      );
      return;
    }
    let head = "b";
    const files = [
      {
        filename: "lib/<i>.ts",
        status: "renamed",
        previous_filename: "old name.ts",
        additions: 4,
        deletions: 2,
        patch: "should not appear",
      },
      { filename: "lost.cpp", status: "removed", additions: 0, deletions: 3 },
      { filename: "new #1.lua", status: "added", additions: 2, deletions: 0 },
    ];
    await page.route("https://api.github.com/**", async (route) => {
      const u = new URL(route.request().url());
      if (u.pathname.endsWith("/pulls/7"))
        await new Promise((r) => setTimeout(r, 500));
      const json = u.pathname.endsWith("/files")
        ? files
        : {
            number: 4,
            changed_files: 3,
            state: "open",
            additions: 6,
            deletions: 5,
            base: { sha: sha("a"), repo: { full_name: "owner/project" } },
            head: { sha: sha(head) },
          };
      await route.fulfill({
        json,
        headers: { "Access-Control-Allow-Origin": "*" },
      });
    });
    await click("#compareGit");
    await page.fill("#diffRepo", "owner/project#7");
    assert(await page.isHidden("#diffBase"));
    await click("#runDiff");
    await click("#closeDiff");
    await page.waitForTimeout(600);
    await wait("#stats", "216 files");
    await page.fill("#url", "owner/project#4");
    await page.keyboard.press("Enter");
    await wait("h1", "owner/project#4");
    await click("#browseChanges");
    await page.fill("#filterPath", "old name");
    await wait("#diffTotal", "1 path ·");
    await page.keyboard.press("Enter");
    await wait("#detail", "Previously old name.ts");
    assert.equal(await page.locator("#detail i").count(), 0);
    assert(!(await page.innerText("#detail")).includes("should not appear"));
    await page.waitForSelector('#detail a[href*="#diff-"]');
    assert(
      (await page.getAttribute("#detail a:last-of-type", "href")).endsWith(
        "/" + sha("b") + "/lib/%3Ci%3E.ts",
      ),
    );
    await click(".toggleViewed");
    await click("#reviewBalance");
    const shared = await share();
    const args = new URLSearchParams(shared.slice(1));
    assert.equal(args.get("pr"), "owner/project#4");
    assert.equal(args.get("from"), sha("a"));
    assert.equal(args.get("to"), sha("b"));
    assert.equal(args.get("file"), "lib/<i>.ts");
    assert.equal(args.get("color"), "balance");
    await click(".skipFile");
    await wait("#detail", "lost.cpp");
    assert.equal(await page.locator("#detail a").count(), 1);
    await click(".toggleViewed");
    await click("#reviewNext");
    await wait("#detail", "new #1.lua");
    await click(".toggleViewed");
    assert(await page.isDisabled("#reviewNext"));
    assert(await page.isDisabled(".skipFile"));
    await click(".toggleViewed");
    assert(await page.isEnabled("#reviewNext"));
    head = "c";
    await page.goto(url + shared);
    await wait("#note", "has changed");
    assert(await page.isHidden("#detail"));
    await wait("#reviewCount", "0 / 3");
    await click("#exitDiff");
    await click("#compareGit");
    await page.fill(
      "#diffRepo",
      "https://github.com/owner/project/pull/4/changes",
    );
    await click("#runDiff");
    await wait("#stats", "3 changed files");
    assert(await page.isVisible("#reviewStatus"));
    await page.addInitScript(() =>
      Object.defineProperty(window, "sessionStorage", {
        get() {
          throw Error("blocked");
        },
      }),
    );
    await page.goto(url + "#pr=luau");
    await page.reload();
    await wait("#stats", "126 changed files");
    await click("#reviewNext");
    await click(".toggleViewed");
    await wait("#reviewCount", "1 / 126");
    assert(
      requests.every((r) =>
        r.startsWith("https://api.github.com/repos/owner/project/pulls/"),
      ),
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS cancellation, rename search, inert paths, PR links, stale revisions, blocked storage and completed reviews",
    );
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
