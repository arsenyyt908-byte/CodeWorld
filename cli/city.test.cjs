const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright-core");

function scene(t) {
  const temp = fs.realpathSync(os.tmpdir());
  const top = fs.mkdtempSync(path.join(temp, "cw-city-cli-"));
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync(top)), temp);
    assert(path.basename(top).startsWith("cw-city-cli-"));
    fs.rmSync(top, { recursive: true, force: true, maxRetries: 3 });
  });
  const root = path.join(top, "nonrepo-private-995");
  const cli = path.join(top, "CodeWorld-CLI.cjs");
  fs.copyFileSync("dist/CodeWorld-CLI.cjs", cli);
  const write = (p, body) => {
    const dest = path.join(root, p);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, body);
  };
  write(
    "init-374.js",
    "import './ui-953/panel-383.js'\nimport 'secret-unresolved-523'\n// private-text-220",
  );
  write(
    "ui-953/panel-383.js",
    "import './score-439.js'; export const doNotEmbed472 = 2",
  );
  write("ui-953/score-439.js", "import './panel-383.js'");
  write("logs-981/no-imports-819.lua", "return 0");
  write("node_modules/dep/ignore-1322.ts", "export const ignore = true");
  write("dist/compiled-761.js", "doNotEmbed472");
  write("blob-566.ts", "a\0b");
  write("big-783.ts", Buffer.alloc(500000));
  const outside = path.join(top, "never-558.js");
  fs.writeFileSync(outside, "never include external");
  try {
    fs.symlinkSync(outside, path.join(root, "linked-443.js"));
  } catch (e) {
    if (!["EPERM", "EACCES"].includes(e.code)) throw e;
  }
  const run = (...args) =>
    spawnSync(process.execPath, [cli, ...args], {
      cwd: top,
      env: { ...process.env, PATH: "", Path: "" },
      encoding: "utf8",
      timeout: 30000,
      windowsHide: true,
    });
  const out = (name = "codeworld-city.html") => path.join(top, name);
  const read = (name) => {
    const html = fs.readFileSync(out(name), "utf8");
    const city = JSON.parse(
      html.split('id="offline-report">')[1].split("</script>")[0],
    );
    assert(html.includes("connect-src 'none'"));
    assert.equal(html.split("</script>").length, 3);
    assert(
      !/nonrepo-private-995|secret-unresolved-523|private-text-220|doNotEmbed472|ignore-1322|compiled-761|blob-566|big-783|never-558|linked-443|Score Counter\.luau/.test(
        html,
      ),
    );
    return { html, city };
  };
  return { out, root, run, read };
}

test("portable CLI works without Git, excludes source and unresolved imports, keeps a route, and never overwrites", (t) => {
  const { out, root, run, read } = scene(t);
  const route = ["--focus", "./init-374.js", "--to", "ui-953\\score-439.js"];
  const result = run("--city", root, ...route);
  assert.equal(result.status, 0, result.stderr);
  assert.match(
    result.stdout,
    /4 files · 3 import links · 2 files in cycles · 2 skipped/,
  );
  const { html, city } = read();
  assert(
    !/init-374|ui-953|panel-383|score-439|no-imports-819|logs-981/.test(html),
  );
  assert(city.redacted);
  assert(city.portable.subset);
  assert.deepEqual(city.portable.route, {
    start: 0,
    direction: "imports",
    end: 3,
  });
  assert.deepEqual(city.portable.links, [[2], [], [3], [2]]);
  const repeat = run(root, "--city", "--names");
  assert(repeat.status !== 0 && /already exists/.test(repeat.stderr));
  assert.equal(fs.readFileSync(out(), "utf8"), html);
  const named = run(
    "--city",
    "--repo",
    root,
    "--names",
    "--focus",
    "init-374.js",
    "-o",
    "project.html",
  );
  assert.equal(named.status, 0, named.stderr);
  const saved = read("project.html").city;
  assert(!saved.redacted);
  assert.equal(saved.portable.focus, 0);
  assert.equal(saved.files[2].path, "ui-953/panel-383.js");
  assert.equal(
    run("--city", "--redact", root, "-o", "another.html", ...route).status,
    0,
  );
  assert.equal(read("another.html").html, html);
});

test("portable CLI rejects conflicting modes and unreachable routes before saving anything", (t) => {
  const { out, root, run } = scene(t);
  for (const args of [
    ["--city", "--base", "HEAD"],
    ["--coverage", "x", "--city"],
    ["--city", "--timeline"],
    ["--city", "--impact"],
    ["--city", "--names", "--redact"],
    ["--names"],
    ["--focus", "init-374.js"],
    ["--city", "--to", "index.ts"],
    ["--city", "--focus", "../not-present"],
    ["--city", "--focus", "init-374.js", "--to", "logs-981/no-imports-819.lua"],
    ["--city", "-o", "map.png"],
    ["--city", "--repo", root],
  ]) {
    const r = run(root, ...args);
    assert(r.status !== 0, args.join(" "));
    assert.match(r.stderr, /CodeWorld:/);
    assert(!fs.existsSync(out()));
  }
  assert(!fs.existsSync(out("map.png")));
});

test("real CLI report supports offline tracing, cycles, table search and print with no scripts", async (t) => {
  const { out, root, run } = scene(t);
  const r = run(
    "--city",
    root,
    "--focus",
    "init-374.js",
    "--to",
    "ui-953/score-439.js",
  );
  assert.equal(r.status, 0, r.stderr);
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "chrome",
  });
  const issues = [];
  try {
    const url = pathToFileURL(out()).href;
    for (const javaScriptEnabled of [true, false]) {
      const p = await browser.newPage({
        javaScriptEnabled,
        viewport: { width: 375, height: 720 },
        reducedMotion: "reduce",
        offline: true,
      });
      p.setDefaultTimeout(7000);
      p.on("pageerror", (e) => issues.push(e.message));
      p.on("request", (r) => {
        if (/^https?:/.test(r.url())) issues.push(r.url());
      });
      p.on("console", (m) => {
        if (m.type() === "error") issues.push(m.text().slice(0, 180));
      });
      await p.goto(url);
      if (javaScriptEnabled) {
        await p.waitForSelector("#traceRows .traceRow");
        assert.equal(await p.locator("#traceRows .traceRow").count(), 3);
        assert(!(await p.isVisible("#traceEdit")));
        await p.click("#showTable");
      }
      assert(await p.isVisible("#reportText"));
      assert.equal(await p.locator("#reportText tbody tr").count(), 4);
      assert.match(await p.innerText("#reportText"), /Files in cycles/);
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      if (javaScriptEnabled) {
        await p.selectOption("#reportFilter", "cycle");
        assert.equal(
          await p.locator("#reportText tbody tr:visible").count(),
          2,
        );
        await p.locator(".mapTrace:visible").first().click();
        assert.match(await p.innerText("#traceHeadline"), /Import cycle/);
        await p.click("#showTable");
        await p.selectOption("#reportFilter", "orphan");
        assert.equal(
          await p.locator("#reportText tbody tr:visible").count(),
          1,
        );
        await p.selectOption("#reportFilter", "all");
        await p.selectOption("#reportSort", "name");
        await p.fill("#reportSearch", "0002");
        const cell = p
          .locator("#reportText tbody tr:visible th button")
          .first();
        assert.match(await cell.innerText(), /0002/);
        await cell.click();
        assert.match(await p.innerText("#detail"), /0002/);
        assert(
          !(await p.isVisible("#share")) && !(await p.isVisible("#saveCity")),
        );
      } else {
        assert.equal(await p.locator(".inLoop").count(), 2);
        assert(!(await p.isVisible("#reportControls")));
      }
      await p.emulateMedia({ media: "print" });
      assert(await p.isVisible("#reportText"));
      await p.close();
    }
    assert.deepEqual(issues, []);
  } finally {
    await browser.close();
  }
});
