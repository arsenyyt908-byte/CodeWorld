const { chromium } = require("playwright-core");
const assert = require("node:assert/strict"),
  path = require("node:path"),
  fs = require("node:fs"),
  os = require("node:os"),
  { pathToFileURL } = require("node:url");

(async () => {
  const live = process.argv.includes("--live"),
    online = live || process.argv.includes("--online"),
    src = live
      ? "https://arsenyyt908-byte.github.io/CodeWorld/?folders=" + Date.now()
      : pathToFileURL(path.resolve("dist/index.html")).href;
  const b = await chromium.launch({
      channel: process.env.BROWSER_CHANNEL || "chrome",
    }),
    temp = fs.mkdtempSync(path.join(os.tmpdir(), "codeworld-scope-"));
  try {
    const p = await b.newPage({ viewport: { width: 1360, height: 800 } });
    const errors = [],
      network = [];
    p.setDefaultTimeout(online ? 60000 : 6500);
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("request", (r) => {
      if (/^https?:/.test(r.url()) && r.url().split("#")[0] !== src)
        network.push(r.url());
    });
    await p.addInitScript(() =>
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: async (url) => (window.copied = url) },
      }),
    );
    const click = (loc) => p.click(loc),
      wait = (loc, txt) =>
        p.locator(loc).filter({ hasText: txt }).waitFor({ state: "visible" });
    const share = async () => {
      await p.evaluate(() => {
        window.copied = null;
      });
      await click("#share");
      await p.waitForFunction(() => window.copied);
      return new URL(await p.evaluate(() => window.copied));
    };
    if (online) {
      await p.goto(src);
      await p.fill(
        "#url",
        "https://github.com/microsoft/vscode/tree/1.100.0/src/vs/editor",
      );
      await p.keyboard.press("Enter");
      await p.waitForFunction(() => document.querySelector("#cancel").hidden);
      assert.match(
        await p.innerText("#stats"),
        /1,170 files/,
        await p.innerText("#note"),
      );
      const link = await share();
      assert.match(link.hash, /ref=19e0f9e681ecb8e5c09d8784acaa601316ca4571/);
      await click("#openFolders");
      await click("button[title='src/vs/editor/contrib']");
      await wait("#stats", "337 files");
      await p.fill(
        "#url",
        "https://github.com/microsoft/vscode/tree/release/1.100/src/vs/editor",
      );
      await p.press("#url", "Enter");
      await p.waitForFunction(() => document.querySelector("#cancel").hidden);
      assert.match(
        await p.innerText("#stats"),
        /1,170 files/,
        await p.innerText("#note"),
      );
      const branch = await share();
      const params = new URLSearchParams(branch.hash.slice(1));
      assert.equal(params.get("repo"), "microsoft/vscode");
      assert.equal(params.get("folder"), "src/vs/editor");
      assert.match(params.get("ref"), /^[a-f0-9]{40}$/);
      const before = network.length;
      await p.goto("about:blank");
      await p.goto(src + branch.hash);
      await wait("#stats", "1,170 files");
      assert.equal((await share()).hash, branch.hash);
      assert(network.length > before);
      assert(network.slice(before).every((url) => url.includes("/git/trees/")));
      assert(
        network.every((url) =>
          /^https:\/\/api\.github\.com\/repos\/microsoft\/vscode\/(commits\?|git\/(trees|matching-refs)\/)/.test(
            url,
          ),
        ),
      );
      assert.deepEqual(errors, []);
      console.log(
        "PASS VS Code tag and release/1.100 folder, exact totals and pinned share reopened via live GitHub",
      );
      return;
    }
    await p.goto(src);
    await click("#sampleCode");
    await wait("#stats", "1,170 files");
    await wait("#legend", "contrib/");
    await click("#colorBy");
    await wait("#legend", "TypeScript");
    await click("#openFolders");
    await wait("#folderSummary", "5 folders");
    await p.fill("#folderFilter", "contrib/suggest");
    await p.keyboard.press("Enter");
    await wait("#stats", "23 files");
    await click("#scopePath button:text-is('Root')");
    await wait("#limits", "8,299");
    assert(await p.isDisabled("#pageBack"));
    await click("#pageForward");
    await wait("#limits", "3,501");
    await click("#pageForward");
    await wait("#stats", "1,299 files");
    assert(await p.isDisabled("#pageForward"));
    await click("#pageBack");
    await wait("#pageCount", "2 / 3");
    await click("#openFolders");
    await click("#fileMode");
    await p.fill("#folderFilter", "suggestcontroller");
    await p.keyboard.press("Enter");
    const file = "src/vs/editor/contrib/suggest/browser/suggestController.ts";
    await wait("#detail", file);
    assert.equal(
      await p.getAttribute("#detail a", "href"),
      "https://github.com/microsoft/vscode/blob/19e0f9e681ecb8e5c09d8784acaa601316ca4571/" +
        file,
    );
    const link = await share(),
      params = new URLSearchParams(link.hash.slice(1));
    assert.equal(params.get("example"), "vscode");
    assert.equal(params.get("file"), file);
    assert.equal(params.get("color"), "type");
    assert.equal(params.get("page"), "2");
    await p.goto(src + "#pr=luau");
    await p.waitForSelector("body.reviewing");
    assert(await p.isHidden("#scopeNav"));
    await p.goto(src + link.hash);
    await wait("#detail", file);
    await wait("#pageCount", "2 / 3");
    await click("#detail .focusFolder");
    await wait("#stats", "16 files");
    await wait("#scopePath", "browser");
    await click("#card");
    assert.match(await p.inputValue("#markdown"), /folder=src%2Fvs%2Feditor/);
    await click("#cardClose");
    for (const [width, height] of [
      [320, 640],
      [390, 844],
      [844, 390],
      [900, 700],
    ]) {
      await p.setViewportSize({ width, height });
      await click("#reset");
      assert(
        await p.evaluate(() =>
          [...document.querySelectorAll("#scopeNav button")].every((e) => {
            const r = e.getBoundingClientRect();
            return (
              e.hidden ||
              (r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight)
            );
          }),
        ),
      );
      await click("#openFolders");
      assert(
        await p.evaluate(() => {
          const d = document.querySelector("#folderDialog");
          return d.scrollWidth <= d.clientWidth + 1;
        }),
      );
      await click("#closeFolders");
    }
    await p.setViewportSize({ width: 1250, height: 790 });
    assert.equal(network.length, 0);
    console.log(
      "PASS 8,299-path offline sample, pages, search, shared focus, folder colors, cards and mobile layouts",
    );
    const root = path.join(temp, "demo"),
      dir = path.join(root, "client");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(root, "outside.ts"), "export const outside=3");
    fs.writeFileSync(path.join(dir, "main.ts"), "import './ui'");
    fs.writeFileSync(path.join(dir, "ui.ts"), "export const UI=true");
    await p.setInputFiles("#files", root);
    await wait("h1", "demo");
    await wait("#stats", "3 files");
    await click("#openFolders");
    await click(".folderRow[title='client']");
    await wait("#stats", "2 files");
    await wait("#stats", "1 import");
    assert(
      (await p.isHidden("#share")) &&
        (await p.isHidden("#card")) &&
        (await p.isHidden("#history")),
    );
    await click("#scopePath button:text-is('Root')");
    await wait("#stats", "3 files");
    await click("#openFolders");
    await click("#fileMode");
    await p.fill("#folderFilter", "outside.ts");
    await p.keyboard.press("Enter");
    await wait("#detail", "outside.ts");
    await click("#detail button:text-is('View source')");
    await wait("#sourceRows", "export const outside=3");
    await click("#closeSource");
    await p.waitForFunction(
      () => !document.querySelector("#sourceRows").childElementCount,
    );
    assert.equal(network.length, 0);
    console.log(
      "PASS local folder reload, scoped imports and no network traffic",
    );
    const head = "a".repeat(40),
      tree = "b".repeat(40),
      sub = "c".repeat(40);
    await p.route("https://api.github.com/**", async (route) => {
      const url = route.request().url();
      let json;
      if (url.endsWith("commits?per_page=1"))
        json = [{ sha: head, commit: { tree: { sha: tree } } }];
      else if (url.endsWith("git/trees/HEAD?recursive=1"))
        json = {
          sha: tree,
          tree: [
            { type: "blob", path: "other.js", size: 9 },
            { type: "blob", path: "a b/index.js", size: 10 },
          ],
        };
      else if (url.endsWith("git/trees/" + head))
        json = { sha: tree, tree: [{ type: "tree", path: "a b", sha: sub }] };
      else if (url.endsWith("git/trees/" + sub + "?recursive=1"))
        json = {
          sha: sub,
          tree: [{ type: "blob", path: "index.js", size: 10 }],
        };
      else return route.abort();
      await route.fulfill({
        json,
        headers: { "Access-Control-Allow-Origin": "*" },
      });
    });
    await p.fill("#url", "user/repo");
    await p.keyboard.press("Enter");
    await wait("h1", "user/repo");
    await click("#openFolders");
    await click(".folderRow[title='a b']");
    await wait("#stats", "1 file ");
    const publicLink = await share();
    assert(publicLink.hash.includes("folder=a+b"));
    assert(publicLink.hash.includes("ref=" + head));
    await p.goto(src + "#compare=express");
    await p.waitForSelector("body.comparing");
    await p.goto(src + publicLink.hash);
    await wait("#scopePath", "a b");
    await wait("#stats", "1 file ");
    await p.goto(src + "#example=vscode&folder=../bad");
    await wait("#note", "Invalid folder");
    assert.equal(await p.innerText("h1"), "user/repo");
    assert.deepEqual(errors, []);
    console.log(
      "PASS pinned public folder links, escaped paths, error recovery and editor isolation",
    );
  } finally {
    await b.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
})();
