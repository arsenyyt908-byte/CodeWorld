const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright-core");
const online = process.argv.includes("--online");
const url = pathToFileURL(path.resolve("dist/index.html")).href;
const sha = (n) => n.repeat(40);
async function run() {
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "chrome",
  });
  try {
    const p = await browser.newPage({ viewport: { width: 1280, height: 760 } });
    p.setDefaultTimeout(online ? 45000 : 6500);
    const errors = [],
      requests = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("request", (r) => {
      if (/^https?:/.test(r.url())) requests.push(r.url());
    });
    const wait = async (selector, s) =>
      p.waitForFunction(
        ([selector, s]) =>
          document.querySelector(selector)?.textContent.includes(s),
        [selector, s],
      );
    const click = (s) => p.click(s);
    if (!online)
      await p.route("https://api.github.com/**", async (route) => {
        const u = new URL(route.request().url()),
          send = (json, status = 200) =>
            route.fulfill({
              status,
              json,
              headers: { "Access-Control-Allow-Origin": "*" },
            });
        if (u.pathname.endsWith("/branches"))
          return send([{ name: "main" }, { name: "feature/city" }]);
        if (u.pathname.endsWith("/commits")) {
          const name = u.searchParams.get("sha");
          if (name === "unknown") return send({}, 404);
          if (name === "delayed") {
            await new Promise((r) => setTimeout(r, 640));
            return send({}, 404);
          }
          const n = ["main", sha("a")].includes(name)
            ? "a"
            : name === "partial"
              ? "c"
              : "b";
          return send([{ sha: sha(n), commit: { tree: { sha: sha(n) } } }]);
        }
        if (u.pathname.includes("/git/trees/")) {
          const base = u.pathname.endsWith(sha("a"));
          const entry = (path, id, size = 30) => ({
            path,
            sha: sha(id),
            type: "blob",
            size,
            mode: "100644",
          });
          return send({
            sha: u.pathname.split("/").pop(),
            truncated: u.pathname.endsWith(sha("c")),
            tree: [
              entry("lib/a #1.ts", base ? "d" : "e"),
              entry("README.md", "f"),
              base ? entry("old.lua", "1", 0) : entry("new.lua", "2"),
            ],
          });
        }
        return send({}, 404);
      });
    await p.addInitScript(() =>
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: async (t) => (window.lastLink = t) },
      }),
    );
    await p.goto(url);
    await wait("#stats", "216 files");
    await click("#compareGit");
    await click("#tryDiff");
    await wait("#stats", "209 → 209");
    assert.equal(requests.length, 0);
    for (const side of ["before", "after", "both"]) {
      await click(`#snapshotMode button[data-side="${side}"]`);
      await click("#share");
      const link = await p.evaluate(() => window.lastLink);
      assert.equal(
        new URLSearchParams(new URL(link).hash.slice(1)).get("view"),
        side === "both" ? null : side,
      );
    }
    assert(
      (await p.isHidden("#machine")) &&
        (await p.isHidden("#history")) &&
        (await p.isHidden("#card")),
    );
    await click("#changeCounts button:has-text('Removed')");
    assert.equal(await p.inputValue("#filterStatus"), "removed");
    await click("#diffRows .moreRows");
    assert.equal(await p.locator("#diffRows button").count(), 108);
    await click("#diffRows button:first-child");
    assert.equal(await p.locator("#detail a").count(), 1);
    assert.match(await p.getAttribute("#detail a", "href"), /\/blob\/9f2b344/);
    await click("#browseChanges");
    await p.fill("#filterPath", "examples/auth/app.js");
    await p.keyboard.press("Enter");
    await wait("#detail", "Modified");
    assert.equal(await p.locator("#detail a").count(), 2);
    await click("#share");
    await p.waitForFunction(() =>
      window.lastLink?.includes("#compare=express"),
    );
    await click("#reset");
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [660, 410],
      [820, 580],
      [1100, 620],
      [1440, 900],
    ]) {
      await p.setViewportSize({ width, height });
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      for (const selector of [
        "#exitDiff",
        "#browseChanges",
        "#compareGit",
        "#openTools",
      ]) {
        const visible = await p.locator(selector).evaluate((el) => {
          const b = el.getBoundingClientRect();
          return (
            b.left >= 0 &&
            b.right <= innerWidth &&
            b.bottom <= innerHeight &&
            el.contains(
              document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2),
            )
          );
        });
        assert(visible, selector + " at " + width);
      }
    }
    await click("#exitDiff");
    await wait("#stats", "216 files");
    await click("#openTools");
    await click("#route");
    await p.waitForSelector("#routeStop");
    assert(await p.isHidden("footer"));
    await p.keyboard.press("Escape");
    await p.waitForSelector("footer");
    assert.equal(requests.length, 0);
    console.log(
      "PASS offline Express comparison, file list, mobile layout and guided flight",
    );
    await click("#compareGit");
    await p.fill(
      "#diffRepo",
      online ? "arsenyyt908-byte/CodeWorld" : "owner/project",
    );
    await click("#branches");
    await p.waitForSelector("#refChoices button:text-is('main')");
    await click("#refChoices button:text-is('main')");
    if (online) {
      await p.fill("#diffBase", "v1.6.0");
      await p.fill("#diffHead", "v1.7.0");
    } else {
      await click("#refChoices button:text-is('feature/city')");
      assert.equal(await p.inputValue("#diffHead"), "feature/city");
      await click("#swapRefs");
      assert.equal(await p.inputValue("#diffHead"), "main");
      await click("#swapRefs");
    }
    await click("#runDiff");
    await p.waitForSelector("body.comparing");
    console.log(await p.innerText("#stats"), await p.innerText("#refLabels"));
    if (!online) {
      await wait("#stats", "3 changed paths");
      await click("#changeCounts button:has-text('Modified')");
      await click("#diffRows button");
      assert.match(await p.innerText("#detail"), /30 B → 30 B/);
      assert(
        (await p.getAttribute("#detail a", "href")).endsWith("lib/a%20%231.ts"),
      );
      assert(requests.some((r) => r.includes("sha=feature%2Fcity")));
    }
    await click("#share");
    await p.waitForFunction(() => window.lastLink?.includes("&head="));
    const shared = new URL(await p.evaluate(() => window.lastLink));
    const params = new URLSearchParams(shared.hash.slice(1));
    for (const field of ["base", "head"])
      assert.match(params.get(field), /^[a-f0-9]{40}$/);
    const summary = await p.innerText("#stats");
    await p.goto(url + shared.hash);
    await p.waitForFunction(() =>
      document
        .querySelector("#refLabels")
        .textContent.match(/[a-f0-9]{7} → [a-f0-9]{7}/),
    );
    assert.equal(await p.innerText("#stats"), summary);
    if (!online) {
      for (const [value, text] of [
        ["invalid..name", "branch"],
        ["unknown", "not found"],
        ["partial", "Incomplete tree"],
      ]) {
        await click("#compareGit");
        await p.fill("#diffBase", value);
        await click("#runDiff");
        await wait("#diffNote", text);
        await p.keyboard.press("Escape");
        assert.equal(await p.innerText("#stats"), summary);
      }
      await click("#compareGit");
      await p.fill("#diffBase", "delayed");
      await click("#runDiff");
      await click("#closeDiff");
      await click("#exitDiff");
      await wait("#stats", "216 files");
      await p.waitForTimeout(740);
      assert.equal(await p.innerText("#note"), "");
      await p.setInputFiles("#files", path.resolve("fixture-lua"));
      await wait("#tag", "LOCAL");
      assert((await p.isHidden("#share")) && (await p.isHidden("#compareGit")));
    }
    assert.deepEqual(errors, []);
    console.log(
      "PASS Git branch comparison, identity changes, links pinned to commits and isolation",
    );
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
