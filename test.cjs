const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const path = require("node:path");
const capturedPng = require("./scripts/png-test.cjs");
const url = require("node:url").pathToFileURL(
  path.resolve("dist/index.html"),
).href;
const channel = process.env.BROWSER_CHANNEL || "chrome";
const online = process.argv.includes("--online");
async function test() {
  const browser = await chromium.launch({ channel, headless: true });
  console.log(channel, browser.version());
  try {
    const p = await browser.newPage({
      viewport: { width: 1280, height: 760 },
      acceptDownloads: false,
    });
    p.setDefaultTimeout(12000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (/Shader Error|GL_INVALID|WebGL: INVALID/.test(m.text()))
        errors.push(m.text());
    });
    const wait = (selector, part) =>
      p.waitForFunction(
        ([s, t]) => document.querySelector(s).textContent.includes(t),
        [selector, part],
      );
    async function submit(s) {
      await p.fill("#url", s);
      await p.click("form button");
    }
    if (online) {
      await p.goto(url);
      await submit("octocat");
      await wait("h1", "@octocat");
      console.log(await p.innerText("#stats"));
      await submit("expressjs/express");
      await wait("#tag", "GITHUB");
      await p.click("#history");
      await p.waitForSelector("#versions");
      assert((await p.locator("#versions option").count()) > 1);
      await p.selectOption("#versions", { index: 1 });
      await wait("#tag", "COMMIT");
      await p.click("#machine");
      await p.waitForSelector("#timeline", { timeout: 60000 });
      await p.click("#next");
      console.log(
        "GitHub snapshots",
        await p.locator("#scrub").getAttribute("max"),
        await p.innerText("#stats"),
      );
      await p.click("#exitMovie");
      console.log(
        "PASS GitHub live tree, history, revision",
        await p.innerText("#tag"),
      );
      assert.deepEqual(errors, []);
      return;
    }
    // Capture actual rendered camera distances without exposing a test API in the app.
    await p.addInitScript(() => {
      const proto = WebGL2RenderingContext.prototype;
      const get = proto.getUniformLocation,
        send = proto.uniformMatrix4fv,
        view = new WeakSet();
      window.samples = [];
      proto.getUniformLocation = function (program, name) {
        const loc = get.apply(this, arguments);
        if (
          loc &&
          name === "modelViewMatrix" &&
          this.getAttribLocation(program, "hue") >= 0
        )
          view.add(loc);
        return loc;
      };
      proto.uniformMatrix4fv = function (loc, transpose, m) {
        if (view.has(loc)) window.samples.push(Math.hypot(m[12], m[13], m[14]));
        return send.apply(this, arguments);
      };
    });
    let requests = 0;
    const sha = "a".repeat(40),
      old = "b".repeat(40);
    await p.route("https://api.github.com/**", async (route) => {
      const u = route.request().url();
      requests++;
      const send = (json) =>
        route.fulfill({
          json,
          headers: { "Access-Control-Allow-Origin": "*" },
        });
      if (u.includes("/users/second/") || u.includes("/users/example/"))
        return send([
          {
            name: "Hello",
            language: "Lua",
            size: 80,
            stargazers_count: 3,
            forks_count: 1,
          },
          {
            name: "World",
            language: "Luau",
            size: 20,
            stargazers_count: 0,
            forks_count: 0,
          },
        ]);
      if (u.includes("/bad/"))
        return route.fulfill({
          status: 404,
          headers: { "Access-Control-Allow-Origin": "*" },
        });
      if (u.includes("/slow/")) await new Promise((r) => setTimeout(r, 900));
      if (u.includes("/commits?"))
        return send([{ sha: old, commit: { message: "prior snapshot" } }]);
      const count = u.includes("/large/") ? 3501 : u.includes(old) ? 1 : 5;
      await send({
        sha: u.includes(old) ? old : sha,
        tree: Array.from({ length: count }, (_, i) => ({
          path: "dir" + i + "/test.js",
          size: 10000 + i,
          type: "blob",
        })),
      }).catch(() => {});
    });
    await p.goto(url);
    await wait("#stats", "216 files");
    const install = p.getByRole("link", {
      name: /Install CodeWorld for VS Code/,
    });
    assert.equal(
      await install.getAttribute("href"),
      "https://marketplace.visualstudio.com/items?itemName=arsenyyt908-byte.codeworld-city",
    );
    assert.match(await install.getAttribute("rel"), /noreferrer/);
    for (const width of [320, 390, 561, 701, 901, 1141, 1451, 1280]) {
      await p.setViewportSize({ width, height: 760 });
      assert(await install.isVisible());
      assert(
        await p.isHidden("#saveCity"),
        "Offline export requires a local city",
      );
      assert(
        await p.evaluate(() => {
          const controls = document.querySelectorAll(
            "header a,header button:not(#saveCity),#url",
          );
          const top = document
            .querySelector("#tag")
            .getBoundingClientRect().top;
          return Array.from(controls).every((el) => {
            const r = el.getBoundingClientRect();
            return (
              r.width > 0 &&
              r.left >= 0 &&
              r.right <= innerWidth &&
              r.bottom < top &&
              el.contains(
                document.elementFromPoint(
                  r.left + r.width / 2,
                  r.top + r.height / 2,
                ),
              )
            );
          });
        }),
        `Header controls must stay reachable at ${width}px`,
      );
    }
    console.log("PASS Marketplace link and responsive controls");
    await p.waitForFunction(() => window.samples.length);
    if (process.argv.includes("--preview"))
      await p.screenshot({ path: "preview.png" });
    assert.equal(requests, 0);
    await p.evaluate(() => {
      window.samples = [window.samples.at(-1)];
      document
        .querySelector("body > canvas")
        .dispatchEvent(
          new WheelEvent("wheel", { deltaY: -150, cancelable: true }),
        );
    });
    await p.waitForFunction(
      () => window.samples.at(-1) < window.samples[0] * 0.83,
    );
    await p.waitForTimeout(750);
    const steps = await p.evaluate(() => [...new Set(window.samples)]);
    assert(steps.length > 4 && steps[0] > steps[1] && steps[1] > steps.at(-1));
    await p.mouse.move(600, 400);
    await p.mouse.wheel(0, 150);
    await p.waitForFunction(
      () => Math.abs(window.samples.at(-1) - window.samples[0]) < 0.01,
    );
    console.log("PASS offline demo and smooth wheel reversal");
    await p.click("#reset");
    await p.mouse.click(550, 370);
    await p.waitForSelector("#detail");
    const title = await p.innerText("#detail");
    for (let index of [1, 2, 3, 0]) await p.selectOption("#theme", { index });
    assert.equal(await p.innerText("#detail"), title);
    const png = await capturedPng(p, "#save");
    assert.equal(png.name, "codeworld.png");
    assert.equal(png.magic, 0x89504e47);
    assert.equal(png.width, 1280);
    assert(png.size > 20000);
    console.log("PASS picking, four themes and PNG in memory", png.size);
    await p.click("#fly");
    await p.waitForFunction(() => !!document.pointerLockElement);
    await p.waitForSelector("#flightHud");
    const before = await p.evaluate(() => window.samples.at(-1));
    await p.keyboard.down("w");
    await wait("#flightStatus", "u/s");
    await p.waitForFunction(
      (start) => Math.abs(window.samples.at(-1) - start) > 0.05,
      before,
    );
    await p.keyboard.up("w");
    await p.evaluate(() => document.exitPointerLock());
    await p.waitForFunction(() => !document.pointerLockElement);
    await p.click("#openTools");
    await p.click("#score");
    await wait("#scoreboard", "Tallest");
    await p.click("#walk");
    await p.waitForSelector("#streetHud");
    assert.equal(await p.evaluate(() => document.pointerLockElement), null);
    assert.ok(await p.locator("#streetName").textContent());
    await p.keyboard.down("w");
    await p.waitForTimeout(100);
    await p.keyboard.up("w");
    await p.keyboard.press("Escape");
    await p.waitForSelector("#streetHud", { state: "hidden" });
    console.log(
      "PASS free flight, pointer release, city score and street walking",
    );

    await p.click("#machine");
    await p.waitForSelector("#timeline");
    await p.click("#activity");
    await wait("#legend", "changes in this timeline");
    await p.click("#activity");
    await wait("#legend", "JavaScript");
    await p.waitForFunction(
      () => +document.querySelector("#scrub").value > 0.05,
    );
    await p.click("#play");
    await p.locator("#scrub").fill("0");
    await wait("#stats", "7 files");
    await p.click("#frameChanges");
    assert.equal(await p.locator(".stepRow").count(), 7);
    await p.fill("#stepSearch", "express.core.js");
    await p.press("#stepSearch", "Enter");
    await wait("#detail", "lib/express.core.js");
    const originalCommit = (await p.getAttribute("#revision", "href"))
      .split("/")
      .pop();
    assert(
      (await p.getAttribute("#detail a", "href")).includes(
        "/blob/" + originalCommit + "/",
      ),
    );
    assert.equal(await p.locator(".fileBars button").count(), 12);
    await p.locator(".fileBars button").nth(1).click();
    assert.equal(await p.inputValue("#scrub"), "1");
    assert.notEqual(await p.getAttribute("#detail a", "href"), null);
    await p.locator("#scrub").fill("0");
    await p.click("#next");
    await wait("#stats", "13 files");
    await p.locator("#scrub").fill("6");
    await p.locator("#scrub").fill("11");
    await wait("#stats", "216 files");
    await p.click("#play");
    await wait("#stats", "7 files");
    await p.click("#exitMovie");
    await wait("#stats", "216 files");
    console.log("PASS offline timeline, seek, next, replay and restore");
    await p.goto(url + "#replay=express&step=12&changes=same");
    await wait("#stepRows", "test/app.head.js");
    assert.equal(await p.locator(".stepRow").count(), 1);
    await p.click(".stepRow");
    await wait("#detail", "test/app.head.js");
    await p.click("#exitMovie");
    await p.goto(url);
    await wait("#stats", "216 files");
    console.log(
      "PASS equal-size edit in the Express timeline and linked historical source",
    );
    await submit("invalid input");
    await wait("#note", "Enter owner");
    assert.equal(requests, 0);
    await submit("bad/repo");
    await wait("#note", "not found");
    assert.equal(await p.innerText("h1"), "expressjs/express");
    await submit("@example");
    await wait("#stats", "2 repos");
    await p.click("#card");
    assert((await p.inputValue("#markdown")).includes("#profile=example"));
    const card = await capturedPng(p, "#cardSave");
    assert.equal(card.name, "codeworld-city.png");
    assert.equal(card.magic, 0x89504e47);
    assert.equal(card.width, 1280);
    assert.equal(card.height, 640);
    await p.click("#cardClose");
    assert(await p.isHidden("#machine"));
    await wait("#legend", "Luau");
    await p.click("#spin");
    await p.waitForTimeout(450);
    await p.mouse.move(550, 370);
    await p.mouse.wheel(0, 100);
    await p.waitForFunction(
      () =>
        document.querySelector("#spin").getAttribute("aria-pressed") ===
        "false",
    );
    console.log("PASS public profile and cinematic interruption");
    await p.keyboard.press("/");
    await p.selectOption("#light", "Day");
    await p.selectOption("#weather", "Rain");
    await p.uncheck("#traffic");
    await p.fill("#leftUser", "example");
    await p.fill("#rightUser", "second");
    await p.click("#compare");
    await wait("#battleStats", "@second");
    await wait("#stats", "4 repos");
    await p.click("#openTools");
    await p.selectOption("#weather", "Fog");
    await p.selectOption("#light", "Cycle");
    await p.fill("#findTower", "second/hello");
    await p.keyboard.press("Enter");
    await wait("#detail", "second/Hello");
    assert(await p.isHidden("#toolsDialog"));
    assert.equal(
      await p.getAttribute("#detail a", "href"),
      "https://github.com/second/Hello",
    );
    await p.click("#card");
    assert(
      (await p.inputValue("#markdown")).includes("battle=example%2Csecond"),
    );
    await p.click("#cardClose");
    await p.click("#openTools");
    await p.selectOption("#weather", "Clear");
    await p.selectOption("#light", "Night");
    await p.click("#closeTools");
    console.log(
      "PASS weather, lighting, profile comparison, search and battle link",
    );
    await submit("slow/repo");
    await p.click("#cancel");
    await submit("new/repo");
    await wait("h1", "new/repo");
    await p.click("#history");
    await p.waitForSelector("#versions");
    await p.selectOption("#versions", { index: 1 });
    await wait("#tag", "COMMIT");
    await wait("#stats", "1 file ");
    await p.click("#watch");
    await wait("#stats", "5 files");
    await p.click("#watch");
    await p.waitForTimeout(1000);
    assert.equal(await p.innerText("h1"), "new/repo");
    console.log("PASS errors, cancellation, revision change and Live refresh");
    await submit("large/repo");
    await wait("#limits", "3,500");
    await wait("#stats", "3,500 districts");
    await p.click("#spin");
    await p.waitForTimeout(300);
    await p.click("#spin");
    console.log("PASS 3500 separate districts and orbit");
    await submit("slow/repo");
    for (let i = 0; i < 2; i++) {
      await p.setInputFiles("#files", path.resolve("fixture"));
      await wait("#stats", "1 import");
    }
    await p.waitForTimeout(1100);
    assert.equal(await p.innerText("h1"), "fixture");
    assert((await p.isHidden("#watch")) && (await p.isHidden("#history")));
    await p.setInputFiles("#files", path.resolve("fixture-lua"));
    await wait("#stats", "2 imports");
    await p.click("#languages");
    await p.fill("#search", "luau");
    await wait("#list", "Luau");
    await p.click('#projectTypes button:has-text("Luau")');
    await wait("#stats", "2 files");
    await wait("#legend", "Luau");
    await p.click("#languages");
    await p.click('#projectTypes button:has-text("All")');
    await wait("#stats", "4 files");
    console.log("PASS Lua, Luau, import links, search and language filter");
    assert(await p.isHidden("#share"));
    assert(await p.isHidden("#card"));
    await p.evaluate(() => {
      location.hash =
        "repo=test/app&ref=" + "b".repeat(40) + "&theme=2&language=JavaScript";
    });
    await wait("#tag", "COMMIT");
    await wait("#languages", "JavaScript");
    assert.equal(await p.innerText("h1"), "test/app");
    assert.equal(await p.inputValue("#theme"), "Orbital");
    await p.evaluate(() =>
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: async (value) => {
            window.copied = value;
          },
        },
      }),
    );
    await p.click("#share");
    const shared = await p.evaluate(() => window.copied);
    await p.click("#card");
    await p.click("#cardCopy");
    await p.waitForFunction(() => window.copied.startsWith("[!["));
    assert.equal(
      await p.evaluate(() => window.copied),
      "[![CodeWorld city for test/app](./codeworld-city.png)](" + shared + ")",
    );
    await p.keyboard.press("Escape");
    console.log("PASS City Card PNG, Markdown and privacy");
    const q = new URLSearchParams(new URL(shared).hash.slice(1));
    assert.equal(q.get("ref"), "b".repeat(40));
    assert.equal(q.get("repo"), "test/app");
    assert.equal(q.get("theme"), "2");
    assert.equal(q.get("language"), "JavaScript");
    console.log("PASS shareable public links, private folder exclusion");
    await p.setViewportSize({ width: 390, height: 844 });
    await p.click("#reset");
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS local reload, request race, compact viewport and no JS errors",
    );
  } finally {
    await browser.close();
  }
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
