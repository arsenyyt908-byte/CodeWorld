const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright-core");
const zip = require("./scripts/zip-fixture.cjs");
const { version } = require("./package.json");
const url = (f) => pathToFileURL(path.resolve(f)).href;
const root = "https://arsenyyt908-byte.github.io/CodeWorld/";
const live = process.argv.includes("--live");
const project = {
  name: "secret-archive-449.zip",
  mimeType: "application/zip",
  buffer: zip([
    [
      "private-root-766/alpha-587/app.ts",
      "import './folder-863/ui.js';\nimport 'third-party-0192';",
    ],
    [
      "private-root-766/alpha-587/folder-863/ui.ts",
      "import '../color-153.js';\nconst neverInclude551=123;",
    ],
    [
      "private-root-766/alpha-587/color-153.ts",
      "import './folder-863/ui.js'; // no-secret-text-343",
    ],
    ["private-root-766/beta-946/helper-039.lua", "return 'local-private-033'"],
  ]),
};
function unpack(file) {
  const html = fs.readFileSync(file, "utf8");
  // Search the actual file, not just what the renderer happens to display.
  for (const s of [
    "third-party-0192",
    "neverInclude551",
    "no-secret-text-343",
    "local-private-033",
    "private-root-766",
    "secret-archive-449",
    "stale-view-372",
    "Score Counter.luau",
    "Launch.client.luau",
  ])
    assert(!html.includes(s), s);
  assert.equal(html.match(/<script>/g)?.length, 1);
  assert(html.includes("connect-src 'none'"));
  const city = JSON.parse(
    html.split('id="offline-report">')[1].split("</script>")[0],
  );
  if (city.redacted)
    assert(!/alpha-587|folder-863|beta-946|color-153|helper-039/.test(html));
  return city;
}
async function fits(p, targets, label) {
  const bad = await p.evaluate((selectors) => {
    const issues = [];
    for (const s of selectors) {
      const e = document.querySelector(s);
      const r = e.getBoundingClientRect();
      if (
        !r.width ||
        !e.contains(document.elementFromPoint(r.x + r.width/2, r.y + r.height/2)) ||
        r.left < -1 ||
        r.right > innerWidth + 1 ||
        r.top < -1 ||
        r.bottom > innerHeight + 1 ||
        e.scrollWidth > e.clientWidth + 2
      )
        issues.push([
          s,
          r.left,
          r.top,
          r.right,
          r.bottom,
          e.scrollWidth,
          e.clientWidth,
        ]);
    }
    return issues;
  }, targets);
  assert.deepEqual(bad, [], label + " " + JSON.stringify(bad));
}
async function main() {
  const temp = fs.realpathSync(os.tmpdir()),
    work = fs.mkdtempSync(path.join(temp, "cw-portable-"));
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "chrome",
  });
  try {
    const issues = [];
    const page = async (settings = {}) => {
      const p = await browser.newPage({
        viewport: { width: 1300, height: 790 },
        reducedMotion: "reduce",
        offline: !live,
        ...settings,
      });
      p.setDefaultTimeout(live ? 22000 : 6500);
      p.on("pageerror", (e) => issues.push(e.message));
      p.on("request", (r) => {
        if (
          /^https?:/.test(r.url()) &&
          (!live ||
            r.resourceType() !== "document" ||
            !r.url().startsWith(root))
        )
          issues.push(r.url());
      });
      p.on("console", (m) => {
        if (m.type() === "error") issues.push(m.text().slice(0, 160));
      });
      return p;
    };
    const p = await page();
    const click = (s) => p.click(s),
      visible = (s) => p.isVisible(s),
      txt = (s) => p.innerText(s);
    const file = (name) => path.join(work, name);
    const download = async (dest) => {
      const [item] = await Promise.all([
        p.waitForEvent("download"),
        click("#downloadCity"),
      ]);
      await item.saveAs(file(dest));
      const city = unpack(file(dest));
      assert.equal(
        item.suggestedFilename(),
        city.redacted ? "CodeWorld-Private.html" : "CodeWorld-City.html",
      );
      return city;
    };
    await p.goto(
      live
        ? root + "?portable=" + Date.now() + "#imports=luau"
        : url("dist/index.html") + "#imports=luau",
    );
    await p.waitForSelector("#traceLanguage");
    assert((await p.textContent("#version")).includes(version));
    await click("#saveCity");
    assert(await p.isChecked("#privateNames"));
    assert(!/Launch|luau/.test(await txt("#cityExportDialog")));
    assert.match(await txt("#cityExportStats"), /5 files · 4 import links/);
    const demo = await download("demo.html");
    for (const [width, height] of [
      [320, 568],
      [360, 640],
      [568, 320],
      [667, 375],
      [920, 550],
    ]) {
      await p.setViewportSize({ width, height });
      await fits(
        p,
        ["#saveCity", "#share", "#traceExit"],
        "trace actions " + width,
      );
    }
    await p.setViewportSize({ width: 1300, height: 790 });
    assert(demo.redacted && demo.portable.route);
    const report = await page({ offline: true });
    await report.goto(url(file("demo.html")));
    await report.waitForSelector("#tracePanel");
    assert.equal(await report.locator(".traceRow").count(), 4);
    for (const s of [
      "#traceEdit",
      "#traceLanguage",
      "#saveCity",
      "#share",
      "#project",
      "#install",
      "#folder",
      "#archive",
      "#compareGit",
    ])
      assert(!(await report.isVisible(s)), s);
    await report.click("#showTable");
    assert.match(await report.innerText("#reportText"), /5 of 5 files/);
    await report.click("#showCity");
    assert.equal(await report.locator(".traceRow").count(), 4);
    await report.close();
    console.log(
      "PASS saved Luau route opens offline with four anonymous towers and no source access",
    );
    if (!live) {
      await click("#traceExit");
      await p.fill("#url", "stale-view-372");
      await p.setInputFiles("#zipFiles", project);
      await p.waitForSelector("h1:has-text('private-root-766')");
      await p.selectOption("#theme", { index: 2 });
      await click("#colorBy");
      for (const [width, height] of [
        [1536, 960],
        [1190, 800],
        [1024, 700],
        [910, 700],
        [770, 530],
        [700, 570],
        [390, 844],
        [360, 640],
        [320, 568],
        [667, 375],
      ]) {
        await p.setViewportSize({ width, height });
        await fits(
          p,
          ["#saveCity", "#folder", "#archive", "#save", "#project"],
          "export actions " + width,
        );
        await click("#saveCity");
        assert(await p.isChecked("#privateNames"));
        await fits(
          p,
          ["#cityExportDialog", "#privateNames", "#realNames"],
          "export " + width,
        );
        await click("#realNames");
        assert.match(await txt("#pathSample"), /alpha-587/);
        await p.keyboard.press("Escape");
        assert(!(await visible("#cityExportDialog")));
      }
      await p.setViewportSize({ width: 1280, height: 780 });
      await click("#saveCity");
      await click("#realNames");
      const named = await download("names.html");
      assert(!named.redacted);
      assert.equal(named.portable.theme, 2);
      assert(named.portable.folders);
      assert.deepEqual(
        named.files.map((f) => f.path),
        [
          "alpha-587/app.ts",
          "alpha-587/color-153.ts",
          "alpha-587/folder-863/ui.ts",
          "beta-946/helper-039.lua",
        ],
      );
      assert.deepEqual(named.portable.links, [[2], [2], [1], []]);
      await click("#openFolders");
      await click(".folderRow[title='alpha-587']");
      await p.waitForSelector("#scopePath button:has-text('alpha-587')");
      await click("#openFolders");
      await click("#fileMode");
      await click(".fileRow[title='alpha-587/color-153.ts']");
      await p.waitForSelector("#detail:has-text('color-153.ts')");
      await click("#saveCity");
      assert(await p.isChecked("#privateNames"));
      assert.match(await txt("#cityExportStats"), /Current view only/);
      assert.match(await txt("#exportContext"), /selected file/);
      const scoped = await download("scope.html");
      assert.equal(scoped.files.length, 3);
      assert.equal(scoped.portable.focus, 1);
      assert(scoped.portable.subset);
      await p.goto(url(file("scope.html")));
      assert.match(await txt("#detail"), /File 0002/);
      assert.match(await txt("#limits"), /Selected files only/);
      await p.goto(url(file("names.html")));
      assert.equal(
        await p.locator("#theme").evaluate((s) => s.selectedIndex),
        2,
      );
      assert.match(await txt("#colorBy"), /Folder/);
      await click("#openFolders");
      await click(".folderRow[title='alpha-587']");
      await click("#showTable");
      await p.fill("#reportSearch", "helper-039");
      await click("#reportText tr:visible th button");
      assert.match(await txt("#detail"), /helper-039.lua/);
      assert(!(await visible("#detail button:has-text('View source')")));
      assert.match(await txt("#stats"), /4 files/);
      await click("#showTable");
      await p.fill("#reportSearch", "");
      await p.selectOption("#reportFilter", "cycle");
      await click(".mapTrace:visible");
      assert.match(await txt("#traceHeadline"), /Import cycle/);
      console.log(
        "PASS separate names mode, saved theme, scoped ZIP, selection, cycles, sidebar, table and stale-input isolation",
      );
    }
    const target = live
      ? root + "city.html?check=" + Date.now()
      : url("docs/city.html");
    await p.goto(target);
    await p.waitForSelector("#tracePanel");
    assert((await p.textContent("#version")).includes(version));
    const steps = await p
      .locator(".traceRow")
      .evaluateAll((nodes) => nodes.map((n) => n.title));
    assert.equal(steps[0], "app.js");
    assert.equal(steps.at(-1), "module-imports.mjs");
    await click("#showTable");
    assert.equal(await p.locator("tbody tr").count(), 81);
    for (const [width, height] of [
      [1366, 768],
      [768, 425],
      [435, 820],
      [375, 740],
      [320, 568],
    ]) {
      await p.setViewportSize({ width, height });
      await fits(
        p,
        ["#showCity", "#reportSearch", "#reportFilter", "#reportSort"],
        "table " + width,
      );
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
    }
    const basic = await page();
    await basic.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        if (type.startsWith("webgl")) return null;
        return get.call(this, type, ...args);
      };
    });
    await basic.goto(target);
    assert(await basic.isVisible("#reportControls"));
    assert(!(await basic.isVisible("#showCity")));
    await basic.fill("#reportSearch", "trace.mjs");
    assert.match(await basic.innerText("#reportSummary"), /1 of 81/);
    assert.match(await basic.innerText("#offlineHelp"), /WebGL 2/);
    await basic.close();
    const print = await page({ javaScriptEnabled: false });
    await print.goto(target);
    assert.equal(await print.locator("tbody tr").count(), 81);
    assert(await print.isVisible("#reportText"));
    assert.deepEqual(issues, []);
    console.log(
      "PASS public CodeWorld snapshot, 81 rows, mobile, no-WebGL search and no-script fallback, live=" +
        live,
    );
  } finally {
    await browser.close();
    assert.equal(path.dirname(fs.realpathSync(work)), temp);
    assert(path.basename(work).startsWith("cw-portable-"));
    fs.rmSync(work, { recursive: true, force: true, maxRetries: 3 });
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
