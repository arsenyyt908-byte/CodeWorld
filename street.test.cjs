const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
const { chromium } = require("playwright-core");
const zip = require("./scripts/zip-fixture.cjs");
const examples = require("./imports-demo.json");
const { version } = require("./package.json");
const live = process.argv.includes("--live");
const site = "https://arsenyyt908-byte.github.io/CodeWorld/";
const channel = process.env.BROWSER_CHANNEL || "chrome";
const pageURL = (name = "index.html") =>
  live
    ? site + name + "?build=" + Date.now()
    : pathToFileURL(path.resolve(name === "index.html" ? "dist" : "docs", name))
        .href;
const room = "src/Hud/Score Counter.luau";

// Check that the mini-map, info panel and controls accept input at the
// center of their actual bounds. Merely being in the DOM isn't enough.
async function fit(p, width, height) {
  await p.setViewportSize({ width, height });
  const errors = await p.evaluate(() => {
    const elements = document.querySelectorAll(
      "#streetHud :is(a,button),#streetPad",
    );
    const errors = [];
    for (const el of elements) {
      const b = el.getBoundingClientRect();
      if (!b.width || !b.height) continue;
      const other = document.elementFromPoint(
        b.x + b.width / 2,
        b.y + b.height / 2,
      );
      if (
        b.left < -0.5 ||
        b.right > innerWidth + 0.5 ||
        b.top < -0.5 ||
        b.bottom > innerHeight + 0.5 ||
        !el.contains(other)
      )
        errors.push([el.id, other?.id, b.x, b.y, b.width, b.height]);
    }
    return errors;
  });
  assert.deepEqual(
    errors,
    [],
    width + " × " + height + " " + JSON.stringify(errors),
  );
}
async function run() {
  const browser = await chromium.launch({ channel });
  try {
    const errors = [];
    const p = await browser.newPage({
      viewport: { width: 1180, height: 740 },
      reducedMotion: "reduce",
      acceptDownloads: false,
      hasTouch: true,
    });
    p.setDefaultTimeout(live ? 22000 : 9000);
    p.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text().slice(0, 250));
    });
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("request", (r) => {
      if (/^https?:/.test(r.url()) && r.resourceType() !== "document")
        errors.push(r.url());
    });
    await p.addInitScript(() => {
      window.writes = [];
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: async (s) => window.writes.push(s) },
      });
    });
    const click = (sel) => p.locator(sel).click();
    const current = () => p.getAttribute("#streetCard", "data-file");
    const assertFile = async (name) => {
      await p.waitForFunction(
        (s) => document.querySelector("#streetCard").dataset.file === s,
        name,
      );
      assert.equal(await current(), name);
      assert.ok(await p.isVisible("#streetCard"));
    };
    const waitFrame = () =>
      p.evaluate(
        () =>
          new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(() => r())),
          ),
      );
    await p.goto(pageURL() + "#imports=luau&walk=1");
    await assertFile(examples[0].start);
    assert.ok((await p.textContent("#version")).includes(version));
    assert.equal(await p.locator("#streetMap canvas").count(), 1);
    assert.equal(await p.evaluate(() => !!document.pointerLockElement), false);
    assert.ok(await p.isHidden("#tracePanel"));
    await click("#streetSource");
    await p.waitForSelector("#sourceDialog[open]");
    assert.match(await p.innerText("#sourceSummary"), /Import on line 1/);
    assert.match(
      await p.innerText("#sourceRows .sourceLine[aria-current]"),
      /WaitForChild/,
    );
    await p.keyboard.press("Escape");
    await p.keyboard.press("n");
    await assertFile("src/Hud/init.luau");
    await click("#streetNext");
    await assertFile(room);
    await click("#streetTime");
    await click("#streetWeather");
    const time = await p.innerText("#streetTime"),
      weather = await p.innerText("#streetWeather");
    await click("#streetShare");
    await p.waitForFunction(() => window.writes.length === 1);
    const url = await p.evaluate(() => window.writes[0]);
    assert.ok(url.startsWith(site + "#imports=luau&walk="));
    assert.equal(
      new URLSearchParams(new URL(url).hash.slice(1)).get("walk"),
      room,
    );
    // Start with a fresh document so a stale camera or active card cannot
    // make this assertion pass without applying the shared link.
    await p.goto("about:blank");
    await p.goto(pageURL() + new URL(url).hash);
    await assertFile(room);
    assert.equal(await p.innerText("#streetTime"), time);
    assert.equal(await p.innerText("#streetWeather"), weather);
    await click("#streetLinks");
    await p.waitForSelector("#streetPicker[open]");
    await click('[data-walk-list="users"]');
    await click("#streetResults button");
    await assertFile("src/Hud/init.luau");
    await click("#streetBack");
    await assertFile(room);
    await click("#streetNext");
    await assertFile(examples[0].end);
    await click("#streetNext");
    await assertFile(examples[0].start);
    await click("#streetZoom");
    assert.equal(await p.getAttribute("#streetZoom", "aria-pressed"), "true");
    for (const [w, h] of [
      [1366, 768],
      [1024, 768],
      [800, 600],
      [768, 1024],
      [667, 375],
      [568, 320],
      [480, 320],
      [812, 375],
      [390, 844],
      [360, 640],
      [320, 568],
    ]) {
      await fit(p, w, h);
      for (const id of ["#streetWeather", "#streetTime", "#streetShare"])
        assert.ok(await p.isVisible(id), id + " at " + w + " × " + h);
    }
    const pad = await p.locator("#streetPad").boundingBox();
    assert.ok(pad);
    await p.mouse.move(pad.x + pad.width / 2, pad.y + pad.height / 2);
    await p.mouse.down();
    await p.mouse.move(pad.x + pad.width - 4, pad.y + pad.height / 2);
    await waitFrame();
    assert.ok(
      await p
        .locator("#streetPad")
        .evaluate((el) => el.classList.contains("pressed")),
    );
    await p.mouse.up();
    await p.waitForFunction(
      () => !document.querySelector("#streetPad").classList.contains("pressed"),
    );
    await p.tap("#streetFind");
    await p.fill("#streetQuery", "score cou");
    await p.keyboard.press("Enter");
    await assertFile(room);
    await p.tap("#streetExit");
    assert.ok(await p.isVisible("#tracePanel"));
    assert.equal(await p.locator(".traceRow").count(), 4);
    assert.equal(await p.locator("#streetMap canvas").count(), 0);
    await p.tap("#traceWalk");
    await assertFile(examples[0].start);
    await click("#streetInspect");
    await p.waitForSelector("#detail:visible");
    assert.match(await p.innerText("#detail"), /Launch.client.luau/);
    await p.locator("#detail .walkHere").click();
    await assertFile(examples[0].start);
    await p.keyboard.press("Escape");
    await p.waitForSelector("#streetHud", { state: "hidden" });
    console.log(
      "PASS street source lines, shared sample link, reverse imports, back, eleven layouts, touch, details and orbit restore",
    );

    await p.setViewportSize({ width: 1060, height: 710 });
    await p.goto(pageURL() + "#walk=lib%2Fexpress.js");
    await assertFile("lib/express.js");
    assert.match(
      await p.getAttribute("#streetPublic", "href"),
      /expressjs\/express\/blob\/[0-9a-f]{40}\/lib\/express.js/,
    );
    await p.emulateMedia({ reducedMotion: "no-preference" });
    await click("#streetNext");
    await p.waitForSelector("#streetTrip:visible");
    await p.waitForFunction(
      () => document.querySelector("#streetProgress").value > 0,
    );
    await click("#streetStop");
    await assertFile("lib/express.js");
    await click("#streetNext");
    await assertFile("lib/application.js");
    await p.keyboard.press("n");
    await p.waitForSelector("#streetTrip:visible");
    await p.keyboard.press("Space");
    await assertFile("lib/utils.js");
    await p.keyboard.press("/");
    await p.fill("#streetQuery", "hello-world/index");
    await p.keyboard.press("Enter");
    if (await p.isVisible("#streetSkip")) await click("#streetSkip");
    await assertFile("examples/hello-world/index.js");
    await p.emulateMedia({ reducedMotion: "reduce" });
    await p.keyboard.press("Escape");
    const entry = "secret-zone/src/main.ts",
      target = "secret-zone/src/util.ts";
    const archive = {
      name: "local-private.zip",
      mimeType: "application/zip",
      buffer: zip([
        ["project/" + entry, 'import { greet } from "./util";\ngreet();\n'],
        [
          "project/" + target,
          'export function greet(){return "KEEP_CONTENT_LOCAL"}\n',
        ],
        ["project/docs/readme.md", "Text\n"],
      ]),
    };
    await p.setInputFiles("#zipFiles", archive);
    await p.waitForSelector("#tag:has-text('LOCAL ZIP')");
    await click("#walkQuick");
    await p.waitForSelector("#streetName");
    await click("#streetFind");
    await p.fill("#streetQuery", "main.ts");
    await p.keyboard.press("Enter");
    await assertFile(entry);
    assert.ok(await p.isHidden("#streetShare"));
    assert.ok(await p.isHidden("#streetPublic"));
    assert.equal(await p.getAttribute("#streetPublic", "href"), null);
    const before = await p.evaluate(() => window.writes.length);
    await p.evaluate(() => document.querySelector("#streetShare").click());
    assert.equal(await p.evaluate(() => window.writes.length), before);
    assert.ok(!p.url().includes("secret-zone"));
    await click("#streetSource");
    await p.waitForSelector("#sourceDialog[open]");
    assert.match(await p.textContent("#sourceSummary"), /Import on line 1/);
    await p.keyboard.press("Escape");
    await click("#streetNext");
    await assertFile(target);
    await click("#streetSource");
    await p.waitForSelector("#sourceDialog[open]");
    assert.match(await p.innerText("#sourceRows"), /KEEP_CONTENT_LOCAL/);
    await p.keyboard.press("Escape");
    await p.keyboard.press("Escape");
    await p.waitForSelector("#streetHud", { state: "hidden" });
    await p.waitForFunction(
      () =>
        !document
          .querySelector("#streetHud")
          .textContent.includes("secret-zone"),
    );
    assert.ok(
      !(await p
        .locator("#streetHud")
        .evaluate((n) => n.outerHTML.includes("secret-zone"))),
    );
    assert.equal(await p.locator("#streetMap canvas").count(), 0);
    console.log(
      "PASS smooth route, stop, skip, keyboard search and private ZIP without link, network or stale path",
    );
    await p.goto(pageURL("city.html"));
    await p.waitForSelector("#tracePanel");
    const rows = await p
      .locator(".traceRow")
      .evaluateAll((rows) => rows.map((b) => b.title));
    await click("#traceWalk");
    for (let i = 0; i < rows.length; i++) {
      if (i) await click("#streetNext");
      await assertFile(rows[i]);
      for (const id of ["#streetShare", "#streetSource", "#streetPublic"])
        assert.ok(await p.isHidden(id), id);
    }
    await click("#streetExit");
    await click("#showTable");
    assert.equal(await p.locator("tbody tr").count(), 81);
    console.log(
      "PASS " +
        channel +
        " live=" +
        live +
        " offline route, 81-row table and no source access",
    );

    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
