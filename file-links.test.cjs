const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const { pathToFileURL } = require("node:url");
const { resolve } = require("node:path");

const live = process.argv.includes("--live");
const network = live || process.argv.includes("--online");
const site = "https://arsenyyt908-byte.github.io/CodeWorld/";
const home = live
  ? site + "?files=" + Date.now()
  : pathToFileURL(resolve("dist/index.html")).href;
const channel = process.env.BROWSER_CHANNEL || "chrome";
const repo = network ? "arsenyyt908-byte/CodeWorld" : "demo/alpha";
const commit = network
  ? "b10c56e9f2e767b204f11eef57952eb96844082c"
  : "a".repeat(40);
const api = "https://api.github.com/repos/" + repo + "/";
const target = network ? "street-model.mjs" : "src/Новый #1 + 2.md";
const lines = "L122-L132";
const encoded = target.split("/").map(encodeURIComponent).join("/");
const base = "https://github.com/" + repo + "/blob/";
const canonical =
  base + commit + "/" + encoded + (network ? "" : "?plain=1") + "#" + lines;
const input = network
  ? canonical
  : base +
    "feature%2Fimports/" +
    encoded +
    "?plain=1&ignored=omit-this#" +
    lines;

async function run() {
  const b = await chromium.launch({ channel });
  try {
    const p = await b.newPage({
      viewport: { width: 1260, height: 800 },
      reducedMotion: "reduce",
      acceptDownloads: false,
    });
    p.setDefaultTimeout(network ? 42000 : 8500);
    const errors = [],
      requests = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("request", (r) => {
      if (r.resourceType() !== "document" && /^https?:/.test(r.url()))
        requests.push(r.url());
    });
    await p.addInitScript(() =>
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: async (value) => {
            window.lastURL = value;
          },
        },
      }),
    );
    if (!network)
      await p.route("https://api.github.com/**", async (route) => {
        const key = route.request().url().slice(api.length);
        const common = { headers: { "Access-Control-Allow-Origin": "*" } };
        if (key === "commits?per_page=1&sha=feature%2Fimports")
          return route.fulfill({ ...common, json: [{ sha: commit }] });
        if (key === "git/trees/" + commit + "?recursive=1")
          return route.fulfill({
            ...common,
            json: {
              sha: "b".repeat(40),
              tree: [
                { type: "blob", path: target, size: 371 },
                { type: "blob", path: "src/other.js", size: 17 },
              ],
            },
          });
        return route.abort();
      });
    async function copy(id) {
      await p.evaluate(() => {
        window.lastURL = null;
      });
      await p.click(id);
      await p.waitForFunction(() => window.lastURL);
      const address = await p.evaluate(() => window.lastURL);
      assert.ok(address.startsWith(site + "#"));
      assert.doesNotMatch(address, /omit-this|feature|ignored/);
      return new URL(address);
    }
    const params = (url) => new URLSearchParams(url.hash.slice(1));
    async function submit(value) {
      await p.fill("#url", value);
      await p.press("#url", "Enter");
      await p.waitForFunction(() => document.querySelector("#cancel").hidden);
    }
    async function inspect() {
      const link = p.locator("#detail a");
      await link.waitFor();
      assert.equal(await link.getAttribute("href"), canonical);
      assert.match(await link.innerText(), /lines 122–132/);
      assert.ok((await p.innerText("#detail")).includes(target));
    }
    await p.goto(home);
    await submit(input);
    assert.equal(await p.innerText("h1"), repo, await p.innerText("#note"));
    await inspect();
    const share = await copy("#share");
    const saved = params(share);
    assert.equal(saved.get("file"), target);
    assert.equal(saved.get("ref"), commit);
    assert.equal(saved.get("lines"), lines);
    assert.equal(saved.get("plain"), network ? null : "1");
    await p.setViewportSize({ width: 360, height: 720 });
    await p.goto("about:blank");
    await p.goto(home + share.hash);
    await inspect();
    await p.click("#detail .walkHere");
    await p.waitForSelector("#streetPublic:visible");
    assert.equal(await p.getAttribute("#streetPublic", "href"), canonical);
    const walk = await copy("#streetShare");
    assert.equal(params(walk).get("file"), null);
    assert.equal(params(walk).get("walk"), target);
    assert.equal(params(walk).get("lines"), lines);
    await p.goto("about:blank");
    await p.goto(home + walk.hash);
    await p.waitForSelector("#streetPublic:visible");
    assert.equal(await p.getAttribute("#streetPublic", "href"), canonical);
    if (!network) {
      await p.click("#streetFind");
      await p.fill("#streetQuery", "other.js");
      await p.keyboard.press("Enter");
      await p.waitForSelector('#streetCard[data-file="src/other.js"]');
      assert.equal(
        await p.getAttribute("#streetPublic", "href"),
        base + commit + "/src/other.js",
      );
      const second = params(await copy("#streetShare"));
      assert.equal(second.get("lines"), null);
      assert.equal(second.get("plain"), null);
      await p.click("#streetInspect");
      const city = params(await copy("#share"));
      assert.equal(city.get("file"), "src/other.js");
      assert.equal(city.get("lines"), null);
      await submit(base + commit + "/missing.txt");
      assert.match(await p.innerText("#note"), /File not found/);
      assert.match(await p.innerText("#detail"), /other.js/);
      await submit(base + commit + "/src/%2e%2e/b.md");
      assert.match(await p.innerText("#note"), /Invalid GitHub file URL/);
    }
    assert.deepEqual(errors, []);
    const tree = api + "git/trees/" + commit + "?recursive=1";
    const expected = network
      ? [tree, tree, tree]
      : [
          api + "commits?per_page=1&sha=feature%2Fimports",
          tree,
          tree,
          tree,
          tree,
        ];
    assert.deepEqual(requests, expected);
    console.log(
      "PASS",
      channel,
      live ? "live" : network ? "GitHub" : "offline",
      "file link, range, pinned share, mobile street, no source downloads",
    );
  } finally {
    await b.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
