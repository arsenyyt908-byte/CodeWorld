const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright-core");
const { archiveIndex, openArchive } = require("../archive.mjs");
const { importGraph, traceFrom } = require("../trace.mjs");
const { importLine } = require("../imports.mjs");
const examples = require("../imports-demo.json");
const live = process.argv.includes("--live");
const site = "https://arsenyyt908-byte.github.io/CodeWorld/";
const root = live
  ? site
  : pathToFileURL(path.resolve(__dirname, "../docs")).href + "/";
const url = (name) => root + name + (live ? "?check=" + Date.now() : "");
const channel = process.env.BROWSER_CHANNEL || "chrome";
const shown = "article:not([hidden])",
  panel = shown + " .file:not([hidden])";
const current = (page) => page.locator(panel + " h3").textContent();

async function projectData(page, ex) {
  const download = page.locator("#" + ex.id + " [download]");
  const name = await download.getAttribute("download");
  assert.equal(name, "CodeWorld-" + ex.id + ".zip");
  const href = await download.getAttribute("href");
  assert.ok(href.startsWith("data:application/zip;base64,"));
  const zip = new File([Buffer.from(href.split(",")[1], "base64")], name);
  const signal = new AbortController().signal;
  const index = await archiveIndex(zip, signal);
  assert.equal(index.entries.length, Object.keys(ex.files).length);
  for (const { path, file } of index.entries)
    assert.equal(await file.text(signal), ex.files[path], path);
  const { files } = await openArchive(zip, signal);
  const graph = importGraph(files),
    paths = new Map(files.map((f) => [f.path, f]));
  const route = traceFrom(graph, ex.start, "imports").route(ex.end);
  assert.equal(route.at(-1), ex.end);
  assert.deepEqual(
    await page.locator(shown + " .route .filename").allTextContents(),
    route.map((p) => p.split("/").at(-1)),
  );
  const found = await page.locator(shown + " .file").evaluateAll((files) =>
    files.map((f) => ({
      path: f.querySelector("h3").textContent,
      text: f.querySelector("code").textContent,
      line: Number(f.querySelector(".current")?.dataset.line) || null,
      links: Array.from(
        f.querySelectorAll(".follow,.links a"),
        (a) => document.querySelector(a.hash + " h3").textContent,
      ).sort(),
    })),
  );
  assert.deepEqual(
    found.map((f) => f.path).sort(),
    Object.keys(ex.files).sort(),
  );
  for (const file of found) {
    const p = file.path,
      i = route.indexOf(p);
    assert.equal(file.text, ex.files[p], p);
    const line =
      i >= 0 && i + 1 < route.length
        ? importLine(paths, p, route[i + 1], ex.files[p])
        : null;
    assert.equal(file.line, line, p);
    const node = graph.nodes.get(p);
    assert.deepEqual(
      file.links,
      [...node.imports, ...node.users].map((f) => f.path).sort(),
      p,
    );
  }
  return route;
}
async function inspect(page, lang) {
  const name = lang === "en" ? "examples.html" : "examples.ru.html";
  // Locale switching may leave us in this same document with a denied
  // clipboard. Start a new document, even on file:// with no query string.
  await page.goto("about:blank");
  await page.goto(url(name) + "#luau-2");
  await page.waitForFunction(
    () =>
      scrollY === 0 &&
      document.documentElement.classList.contains("interactive"),
  );
  assert.equal(await page.locator("html").getAttribute("lang"), lang);
  assert.equal(await current(page), "src/Hud/init.luau");
  assert.equal(await page.locator("#languages a").count(), examples.length);
  const install = page.locator("#installEditor");
  assert.equal(
    await install.getAttribute("href"),
    "https://marketplace.visualstudio.com/items?itemName=arsenyyt908-byte.codeworld-city",
  );
  assert.equal(await install.getAttribute("rel"), "noopener noreferrer");
  assert.equal(await install.getAttribute("target"), "_blank");
  assert.match(
    await install.textContent(),
    lang === "ru" ? /Установить CodeWorld/ : /Install CodeWorld/,
  );
  const editorPath = page.locator("#editorPath");
  assert.equal(await editorPath.textContent(), await current(page));
  // Downloads are disabled in this context. Verify the click and suggested
  // filename without writing anything to the user's Downloads folder.
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator(shown + " a[download]").click(),
  ]);
  assert.equal(download.suggestedFilename(), "CodeWorld-luau.zip");
  assert.equal(
    await page.locator('link[rel="canonical"]').getAttribute("href"),
    site + name,
  );
  assert.deepEqual(
    await page.evaluate(() => {
      const ids = Array.from(document.querySelectorAll("[id]"), (n) => n.id);
      return [
        ...ids.filter((id, i) => ids.indexOf(id) !== i),
        ...Array.from(document.querySelectorAll('a[href^="#"]'))
          .filter((a) => !document.getElementById(a.hash.slice(1)))
          .map((a) => a.hash),
      ];
    }),
    [],
  );
  let checked = 0;
  for (const ex of examples) {
    await page.locator(`#languages [href="#${ex.id}"]`).click();
    assert.equal(await current(page), ex.start);
    assert.equal(
      await page.locator(shown + " .primary").getAttribute("href"),
      "./index.html#imports=" + ex.id,
    );
    assert.equal(
      await page.locator("#languages [aria-current]").textContent(),
      ex.label,
    );
    const route = await projectData(page, ex);
    for (let i = 0; i < route.length; i++) {
      if (i)
        await page
          .locator(panel + (i % 2 === 0 ? " .follow" : " .current"))
          .click();
      assert.equal(await current(page), route[i]);
      const street = await page
        .locator(shown + " [data-street]")
        .evaluate((a) => a.hash);
      const params = new URLSearchParams(street.slice(1));
      assert.equal(params.get("imports"), ex.id);
      assert.equal(params.get("walk"), route[i]);
      assert.equal(await editorPath.textContent(), route[i]);
      assert.equal(
        await page
          .locator(shown + " .route [aria-current]")
          .getAttribute("href"),
        "#" + ex.id + "-" + (i + 1),
      );
      checked++;
    }
    await page.locator(panel + " .end a").click();
    assert.equal(await current(page), ex.start);
    for (const a of await page.locator(shown + " .extra a").all()) {
      await a.click();
      assert.equal(await current(page), await a.textContent());
      assert.equal(await editorPath.textContent(), await current(page));
      checked++;
    }
  }
  console.log(
    lang,
    checked,
    "source files, import lines, graph links and",
    examples.length,
    "ZIP round trips",
  );
  const search = page.locator("input");
  await page.keyboard.press("/");
  await search.fill("zzqqxxy");
  assert.ok(await page.locator("#empty").isVisible());
  await search.press("Escape");
  assert.equal(await search.inputValue(), "");
  for (const [query, id] of [
    ["Lua", "lua"],
    ["роблокс", "luau"],
    ["c", "c"],
    ["C++", "cpp"],
    ["Go", "go"],
    ["GDScript", "godot"],
    ["js", "js"],
  ]) {
    await search.fill(query);
    await search.press("Enter");
    assert.equal(await page.locator(shown).getAttribute("id"), id);
  }
  await search.fill("Luau");
  await search.press("ArrowDown");
  await page.keyboard.press("Enter");
  const first = page.locator(shown + " .step").first();
  await first.focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  assert.equal(await current(page), "src/Hud/init.luau");
  await page.locator(shown + ' [data-copy="url"]').click();
  assert.equal(
    await page.evaluate(() => window.copied),
    site + name + "#luau-2",
  );
  await page.locator(panel + ' [data-copy="source"]').click();
  assert.equal(
    await page.evaluate(() => window.copied),
    examples[0].files["src/Hud/init.luau"],
  );
  await page.locator(panel + " .follow").click();
  await page.goBack();
  await page.waitForSelector("#luau-2:visible");
  await page.goForward();
  await page.waitForSelector("#luau-3:visible");
  await page.reload();
  await page.waitForSelector("#luau-3:visible");
  await page.waitForFunction(() => scrollY === 0);
  await page.locator("#locale").click();
  await page.waitForSelector("html.interactive #luau-3:visible");
  assert.notEqual(await page.locator("html").getAttribute("lang"), lang);
  assert.equal(await current(page), "src/Hud/Score Counter.luau");
  await page.evaluate(() => {
    navigator.clipboard.writeText = () =>
      Promise.reject(new Error("clipboard disabled"));
    document.execCommand = () => false;
  });
  await page.locator(panel + ' [data-copy="source"]').click();
  await page.waitForFunction(() =>
    window.getSelection().toString().includes("Palette.accent"),
  );
  await page.evaluate(() => {
    location.hash = "#not-an-example";
  });
  await page.waitForSelector("#luau-1:visible");
  assert.ok((await page.title()).includes(String(examples.length)));
}
async function responsive(page) {
  for (const width of [320, 360, 390, 520, 521, 760, 768, 1024, 1366]) {
    await page.setViewportSize({ width, height: width < 521 ? 640 : 790 });
    const issues = await page.evaluate(() => {
      const errors = [];
      for (const article of document.querySelectorAll("article")) {
        const links = article.querySelectorAll(".route a,.extra a");
        for (const a of links) {
          a.click();
          if (document.documentElement.scrollWidth > innerWidth)
            errors.push([a.hash, "page overflow"]);
          // The connector intentionally spans two adjacent steps. Check its
          // container and the actual label bounds independently.
          for (const el of article.querySelectorAll(
            ".heading,.route,.filename,.folder,.file:not([hidden]) h3,.bottom,.primary,.links,.action,.follow,.editorTip,#installEditor",
          )) {
            if (!el.clientWidth) continue;
            const { left, right } = el.getBoundingClientRect();
            if (
              left < -1 ||
              right > innerWidth + 1 ||
              el.scrollWidth > el.clientWidth + 2
            )
              errors.push([
                a.hash,
                el.className,
                el.scrollWidth,
                el.clientWidth,
              ]);
          }
          const code = article.querySelector(".file:not([hidden]) pre");
          if (innerWidth <= 520 && code.scrollWidth > code.clientWidth + 1)
            errors.push([a.hash, "code overflow"]);
        }
      }
      return errors.slice(0, 5);
    });
    assert.deepEqual(
      issues,
      [],
      "width " + width + " " + JSON.stringify(issues),
    );
  }
  await page.setViewportSize({ width: 360, height: 640 });
  await page.locator("summary").click();
  await page.locator("input").fill("roblox");
  await page.locator('#languages a[href="#luau"]').click();
  assert.ok(!(await page.locator("#languages").isVisible()));
  assert.equal(await current(page), examples[0].start);
  console.log("All routes at nine widths, mobile picker and wrapping");
}
async function deepLinks(browser) {
  const page = await browser.newPage();
  page.setDefaultTimeout(live ? 20000 : 6000);
  await page.addInitScript(() => {
    window.positions = [];
    function check() {
      if (document.documentElement?.classList.contains("interactive"))
        window.positions.push(scrollY);
      if (window.positions.length < 6) requestAnimationFrame(check);
    }
    requestAnimationFrame(check);
  });
  try {
    for (const [width, height, name, step] of [
      [320, 568, "examples.ru.html", "luau-2"],
      [390, 844, "examples.html", "go-6"],
      [1366, 768, "examples.ru.html", "cpp-2"],
    ]) {
      await page.setViewportSize({ width, height });
      await page.goto(url(name) + "#" + step);
      await page.waitForFunction(() => window.positions.length >= 6);
      assert.deepEqual(
        await page.evaluate(() => window.positions),
        Array(6).fill(0),
        step + " moved the main viewport",
      );
      assert.equal(await page.locator(panel).getAttribute("id"), step);
      if (width > 760) {
        const inList = await page.evaluate(() => {
          const box = document
            .querySelector("#languages")
            .getBoundingClientRect();
          const row = document
            .querySelector("#languages [aria-current]")
            .getBoundingClientRect();
          return row.top >= box.top - 1 && row.bottom <= box.bottom + 1;
        });
        assert.ok(
          inList,
          "The selected language should remain visible in the sidebar",
        );
      }
    }
  } finally {
    await page.close();
  }
  console.log("Luau, Go and C++ deep links open without viewport jumps");
}

// Pause a real language switch as soon as the first project has arrived.
// A buffered page.route() fixture would hide the partial-document state.
async function streamingSwitch(browser) {
  const ru = fs.readFileSync(
    path.resolve(__dirname, "../docs/examples.ru.html"),
    "utf8",
  );
  const en = fs.readFileSync(
    path.resolve(__dirname, "../docs/examples.html"),
    "utf8",
  );
  const cut = en.indexOf("</article>") + "</article>".length;
  let release;
  const resume = new Promise((resolve) => {
    release = resolve;
  });
  const server = http.createServer(async (req, res) => {
    if (req.url !== "/examples.html" && req.url !== "/examples.ru.html") {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
    });
    if (req.url === "/examples.ru.html") {
      res.end(ru);
      return;
    }
    res.write(en.slice(0, cut));
    await resume;
    res.end(en.slice(cut));
  });
  const page = await browser.newPage({ viewport: { width: 390, height: 760 } });
  page.setDefaultTimeout(7000);
  try {
    await new Promise((resolve, reject) => {
      server.on("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    await page.goto(
      "http://127.0.0.1:" + server.address().port + "/examples.ru.html#luau-2",
    );
    assert.equal(await current(page), "src/Hud/init.luau");
    const committed = page.waitForURL("**/examples.html#luau-2", {
      waitUntil: "commit",
    });
    await page.locator("#locale").click({ noWaitAfter: true });
    await committed;
    await page.waitForSelector("#luau-5", { state: "attached" });
    const visible = await page
      .locator(".file:visible")
      .evaluateAll((files) => files.map((f) => f.id));
    assert.deepEqual(
      visible.filter((id) => id !== "luau-2"),
      [],
      "Unexpected files visible before the full document arrived: " + visible,
    );
    release();
    await page.waitForLoadState("load");
    await page.waitForSelector("html.interactive #luau-2:visible");
    assert.equal(await current(page), "src/Hud/init.luau");
    assert.equal(await page.locator(".file:visible").count(), 1);
    await page.waitForFunction(() => scrollY === 0);
    console.log(
      "Partial page held mid-transfer, no unrelated files visible, selected step restored",
    );
  } finally {
    release();
    await page.close();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

async function noWebGL(browser) {
  const page = await browser.newPage({
    locale: "ru-RU",
    viewport: { width: 360, height: 740 },
  });
  page.setDefaultTimeout(live ? 20000 : 6000);
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type.startsWith("webgl") ? null : get.call(this, type, ...args);
    };
  });
  for (const [fragment, target] of [
    ["imports=cpp&trace=personal%2Ftest.cpp", "#cpp"],
    ["imports=local%2Ffile.txt&via=secret.txt", ""],
  ]) {
    await page.goto(url("index.html") + "#" + fragment);
    const guide = page.locator("#fallbackGuide");
    await guide.waitFor({ state: "visible" });
    assert.equal(
      await guide.getAttribute("href"),
      site + "examples.ru.html" + target,
    );
    assert.equal(await guide.getAttribute("rel"), "noopener noreferrer");
    const box = await guide.boundingBox();
    assert.ok(
      box.x >= 0 && box.x + box.width <= 360 && box.y + box.height <= 740,
    );
    if (!live) await page.goto("about:blank");
  }
  await page.close();
  console.log("WebGL disabled, RU fallback, allowlisted example links");
}
async function run() {
  const browser = await chromium.launch({ channel });
  try {
    const errors = [];
    const page = await browser.newPage({
      viewport: { width: 1366, height: 860 },
      reducedMotion: "reduce",
      acceptDownloads: false,
    });
    page.setDefaultTimeout(live ? 20000 : 6000);
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text().slice(0, 200));
    });
    page.on("request", (r) => {
      if (r.resourceType() !== "document" && /^https?:/.test(r.url()))
        errors.push(r.url());
    });
    await page.addInitScript(() =>
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: async (text) => {
            window.copied = text;
          },
        },
      }),
    );
    if (!live) await streamingSwitch(browser);
    await deepLinks(browser);
    await inspect(page, "ru");
    await responsive(page);
    await page.setViewportSize({ width: 1366, height: 860 });
    await inspect(page, "en");
    await responsive(page);
    assert.deepEqual(errors, []);
    const staticPage = await browser.newPage({ javaScriptEnabled: false });
    await staticPage.goto(url("examples.ru.html") + "#cpp-2");
    assert.equal(
      await staticPage.locator("article:visible").count(),
      examples.length,
    );
    assert.equal(
      await staticPage.locator(".file:visible").count(),
      examples.reduce((n, e) => n + Object.keys(e.files).length, 0),
    );
    assert.equal(await staticPage.locator("button:visible").count(), 0);
    assert.ok(await staticPage.locator("#installEditor").isVisible());
    assert.equal(
      await staticPage.locator("#editorPath").innerText(),
      "файл с кодом",
    );
    assert.match(
      await staticPage.locator("#cpp-2 code").textContent(),
      /config.hpp/,
    );
    await staticPage.close();
    await page.setViewportSize({ width: 1366, height: 860 });
    await page.locator(shown + " .primary").click();
    await page.waitForSelector("#traceRows .traceRow");
    assert.equal(await page.locator("#traceLanguage").inputValue(), "luau");
    assert.equal(await page.locator("#traceRows .traceRow").count(), 4);
    await page.locator("#traceExit").click();
    await page.locator("#languages").click();
    const link = page.locator("#sourceGuide");
    assert.ok(await link.isVisible());
    const lang = await page.evaluate(() => navigator.language);
    assert.equal(
      await link.getAttribute("href"),
      site +
        (/^ru(-|$)/i.test(lang) ? "examples.ru.html" : "examples.html") +
        "#luau",
    );
    await page.goto(url("examples.ru.html") + "#luau-2");
    const walk = page.locator("#luau [data-street]");
    assert.match(await walk.textContent(), /Начать прогулку/);
    await walk.click();
    await page.locator('#streetCard[data-file="src/Hud/init.luau"]').waitFor();
    await page.locator("#streetSource").click();
    assert.match(
      await page.locator("#sourceRows .sourceLine[aria-current]").innerText(),
      /Score Counter/,
    );
    await page.keyboard.press("Escape");
    await page.keyboard.press("n");
    await page
      .locator('#streetCard[data-file="src/Hud/Score Counter.luau"]')
      .waitFor();
    await page.keyboard.press("Escape");
    await page.locator("#traceRows .traceRow").first().waitFor();
    await noWebGL(browser);
    assert.deepEqual(errors, []);
    console.log(
      channel,
      live ? "live" : "local",
      "sharing, history, JS disabled, 3D handoff and no unexpected requests OK",
    );
  } finally {
    await browser.close();
  }
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
