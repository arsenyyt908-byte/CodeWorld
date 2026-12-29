const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawnSync, execFileSync } = require("node:child_process");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright-core");
const { version } = require("../package.json");

function fixture(t) {
  const temp = fs.realpathSync(os.tmpdir()),
    work = fs.mkdtempSync(path.join(temp, "codeworld-cli-"));
  t.after(() => {
    const root = fs.realpathSync(work);
    assert.equal(path.dirname(root), temp);
    assert.match(path.basename(root), /^codeworld-cli-/);
    fs.rmSync(root, { recursive: true, force: true });
  });
  const repo = path.join(work, "Private-Name-3399"),
    dir = path.join(repo, "secret-module-757");
  fs.mkdirSync(dir, { recursive: true });
  // Copy just the distributed file into a fresh directory without node_modules.
  const cli = path.join(work, "CodeWorld-CLI.cjs");
  fs.copyFileSync("dist/CodeWorld-CLI.cjs", cli);
  function run(...args) {
    const { stdout, stderr, status } = spawnSync(
      process.execPath,
      [cli, ...args],
      { cwd: work, encoding: "utf8", windowsHide: true, timeout: 30000 },
    );
    return { stdout, stderr, status };
  }
  const git = (...args) =>
    execFileSync(
      "git",
      [
        "-c",
        "user.name=CodeWorld CLI Test",
        "-c",
        "user.email=cw-private@localhost",
        "-c",
        "commit.gpgsign=false",
        "-c",
        "core.autocrlf=false",
        ...args,
      ],
      { cwd: repo, windowsHide: true, encoding: "utf8" },
    ).trim();
  git("init", "-q", "-b", "main");
  const nested = "secret-district-345",
    filename = "unique '& #файл.luau";
  fs.mkdirSync(path.join(dir, nested));
  const write = (file, value) => fs.writeFileSync(path.join(dir, file), value);
  fs.writeFileSync(path.join(repo, "ignored-outside-987.c"), "one\n");
  write("old-872.txt", "old\n");
  write("binary-633.dat", Buffer.from([1, 0, 9]));
  write("unchanged-454.ts", "import './old-872.txt';\n");
  write("test_consumers-11.ts", "import './unchanged-454';\n");
  write(path.join(nested, filename), "return 'unused-secret-source-459'\n");
  git("add", ".");
  git("commit", "-qm", "first-message-339");
  const base = git("rev-parse", "HEAD");
  git("checkout", "-qb", "new-branch-727");
  write(
    path.join(nested, filename),
    "return 'never-embedded-589'\n-- another line\n",
  );
  write("binary-633.dat", Buffer.from([1, 0, 7]));
  write("zero-324.txt", "");
  fs.unlinkSync(path.join(dir, "old-872.txt"));
  fs.writeFileSync(path.join(repo, "ignored-outside-987.c"), "two\n");
  git("add", ".");
  git("commit", "-qm", "second-message-338");
  const head = git("rev-parse", "HEAD");
  write(path.join(nested, filename), "unsaved-edit-293");
  return { repo, dir, work, git, run, base, head, nested, filename };
}
function unpack(file) {
  const html = fs.readFileSync(file, "utf8");
  const data = html.match(
    /<script type="application\/json" id="offline-report">([\s\S]*?)<\/script>/,
  );
  assert(data);
  return { html, city: JSON.parse(data[1]) };
}
test("standalone CLI handles subdirectories, binary changes, redaction and no overwrite", (t) => {
  const { work, dir, git, base, head, nested, filename, run } = fixture(t);
  const before = git("status", "--porcelain=v1");
  assert.equal(run("--version").stdout.trim(), version);
  assert.match(run("--help").stdout, /--redact/);
  const plain = run(
    dir,
    "--base",
    "main",
    "--head",
    "new-branch-727",
    "--out",
    "review.html",
  );
  assert.equal(plain.status, 0, plain.stderr);
  assert.match(plain.stdout, /4 files · \+2 \/ -2/);
  const file = path.join(work, "review.html"),
    { city, html } = unpack(file);
  assert.deepEqual(city.review, { base, head, additions: 2, deletions: 2 });
  assert.equal(city.files[0].path, nested + "/" + filename);
  assert(city.files.find((f) => f.path === "binary-633.dat").binary);
  assert.equal(
    city.files.find((f) => f.path === "zero-324.txt").status,
    "added",
  );
  assert.match(html, /connect-src 'none'/);
  assert(!html.includes(dir));
  for (const part of [
    "unused-secret-source-459",
    "never-embedded-589",
    "unsaved-edit-293",
    "ignored-outside-987.c",
    "unchanged-454.ts",
    "first-message-339",
    "second-message-338",
    "cw-private@localhost",
    "new-branch-727",
  ])
    assert(!html.includes(part), part);
  assert.match(run(dir, "-o", "review.html").stderr, /already exists/);
  assert.equal(fs.readFileSync(file, "utf8"), html);
  assert.match(run("--repo", dir, "--head=--all").stderr, /branch/);
  assert.match(run(dir, "-o", "review.js").stderr, /\.html/);
  assert.equal(run(dir, "--base", "HEAD").status, 0);
  assert(!fs.existsSync(path.join(work, "codeworld-review.html")));
  const redacted = run("--repo", dir, "--redact");
  assert.equal(redacted.status, 0, redacted.stderr);
  const masked = unpack(path.join(work, "codeworld-review.html"));
  assert.equal(masked.city.files.length, 4);
  assert.deepEqual(masked.city.comparison.counts, city.comparison.counts);
  for (const part of [
    base,
    head,
    filename,
    nested,
    "Private-Name-3399",
    "secret-module-757",
    "binary-633",
    "old-872",
    "zero-324",
  ])
    assert(!masked.html.includes(part), part);
  assert.equal(git("status", "--porcelain=v1"), before);
  assert.equal(
    fs.readFileSync(path.join(dir, nested, filename), "utf8"),
    "unsaved-edit-293",
  );
});
test("opt-in impact lists unchanged importers and redacted reports keep only totals", async (t) => {
  const { dir, run, work, base, head } = fixture(t);
  const normal = run(dir, "--impact", "-o", "impact.html");
  assert.equal(normal.status, 0, normal.stderr);
  assert.match(normal.stdout, /1 direct \/ 1 indirect \/ 1 with test names/);
  const file = path.join(work, "impact.html");
  const { html } = unpack(file);
  assert.match(html, /Change impact · 2 unchanged files/);
  assert(
    html.includes("unchanged-454.ts") && html.includes("test_consumers-11.ts"),
  );
  assert(!html.includes("never-embedded-589"));
  const hidden = run(dir, "--impact", "--redact", "-o", "private.html");
  assert.equal(hidden.status, 0, hidden.stderr);
  const masked = unpack(path.join(work, "private.html")).html;
  for (const s of [
    "test_consumers-11.ts",
    "old-872.txt",
    "unchanged-454.ts",
    base,
    head,
    "c6d6c3e82477cc0fe4daf08341278a3b06cfa8e5",
    "5e94dcc884e53290499073974eee111c9b47fe22",
  ])
    assert(!masked.includes(s), s);
  assert.match(masked, /Change impact · 2 unchanged files/);
  assert.match(masked, /File names and routes hidden/);
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "chrome",
  });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(7000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => {
      if (/^https?:/.test(r.url())) errors.push(r.url());
    });
    await page.goto(pathToFileURL(file).href);
    await page.click("#showImpactReport");
    assert.equal(await page.locator("#reportImpact li").count(), 2);
    await page.click("#reportImpact button");
    await page.waitForSelector("#detail:has-text('old-872.txt')");
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
test("HTML never executes a path and redaction removes all original labels", () => {
  const { reportData, renderReport } = require("./report.cjs");
  const base = "a".repeat(40),
    head = "b".repeat(40);
  const files = [
    {
      path: "private/names/demo.ext",
      status: "modified",
      additions: 2,
      deletions: 1,
      previous: "old.ext",
    },
  ];
  const city = reportData("PrivateRepo", { base, head, files }, true);
  assert.equal(city.files[0].path, "District 01/File 0001");
  assert(!JSON.stringify(city).includes(".ext"));
  const oddPath = "notes/a</script> & draft.txt";
  const report = reportData(
    "Local <folder>",
    { base, head, files: [{ ...files[0], path: oddPath }] },
    false,
  );
  const html = renderReport(report, "<!--cw-data-->");
  assert.equal(html.split("</script>").length, 2);
  assert(html.includes("Local &lt;folder&gt;"));
  assert(html.includes("notes/a&lt;/script&gt; &amp; draft.txt"));
  assert.equal(
    JSON.parse(html.split('id="offline-report">')[1].split("</script>")[0])
      .files[0].path,
    oddPath,
  );
  assert.throws(
    () => reportData("test", { base, head, files: Array(3501).fill(files[0]) }),
    /3,500/,
  );
});
test("offline report in a browser, text-only fallback, filters, linked city and no external requests", async (t) => {
  const { dir, work, filename, run } = fixture(t);
  const file = path.join(work, "codeworld-review.html"),
    r = run(dir);
  assert.equal(r.status, 0, r.stderr);
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "chrome",
  });
  try {
    const errors = [];
    const page = await browser.newPage({
      viewport: { width: 1080, height: 720 },
    });
    page.setDefaultTimeout(7500);
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => {
      if (/^https?:/.test(r.url())) errors.push(r.url());
    });
    page.on("console", (m) => {
      if (/Content Security Policy/i.test(m.text())) errors.push(m.text());
    });
    const url = pathToFileURL(file).href;
    await page.goto(url + "#pr=luau");
    await page.waitForSelector("body.isCity.reviewing");
    assert.match(await page.innerText("h1"), /secret-module-757/);
    for (const selector of [
      "#share",
      "#url",
      "#folder",
      "#compareGit",
      "#exitDiff",
      "#openPull",
    ])
      assert(await page.isHidden(selector), selector);
    await page.click("#showTable");
    await page.selectOption("#reportFilter", "binary");
    assert.equal(await page.locator("#reportText tbody tr:visible").count(), 1);
    assert.match(await page.innerText("#reportText tbody"), /Binary/);
    await page.selectOption("#reportFilter", "all");
    await page.selectOption("#reportSort", "path");
    await page.fill("#reportSearch", "файл");
    assert.match(await page.innerText("#reportSummary"), /1 of 4/);
    await page.click("#reportText tbody tr:visible button");
    assert((await page.innerText("#detail")).includes(filename));
    assert.equal(await page.locator("#detail a").count(), 0);
    await page.click("#detail .toggleViewed");
    await page.click("#showTable");
    await page.fill("#reportSearch", "");
    await page.selectOption("#reportFilter", "viewed");
    assert.equal(await page.locator("#reportText tbody tr:visible").count(), 1);
    await page.emulateMedia({ media: "print" });
    assert.equal(await page.locator("#reportText tbody tr:visible").count(), 4);
    await page.emulateMedia({ media: "screen" });
    await page.click("#showCity");
    await page.goto(url + "#repo=wrong%2Fname");
    assert.match(await page.innerText("#reviewCount"), /1 \/ 4/);
    await page.click("#openTools");
    assert(await page.isHidden("#compare"));
    const plain = await browser.newPage({
      javaScriptEnabled: false,
      viewport: { width: 320, height: 570 },
    });
    await plain.goto(url);
    assert(await plain.isVisible("#reportText"));
    assert(await plain.isHidden("#showCity"));
    assert.equal(
      await plain.locator("#reportText tbody tr:visible").count(),
      4,
    );
    assert(
      await plain.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
