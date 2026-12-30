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
test("offline timeline excludes working files, replays equal-byte edits and masks names and dates", async (t) => {
  const { dir, run, work, base, head, git, filename, nested } = fixture(t);
  const state = git("status", "--porcelain=v1");
  for (const args of [
    ["--timeline", "--steps", "33"],
    ["--timeline", "--steps", "1"],
    ["--timeline", "--steps", "2.5"],
    ["--timeline", "--base", "main"],
    ["--timeline", "--impact"],
    ["--steps", "2"],
    ["--timeline", "--head", "main"],
    ["--timeline", "--head=--all"],
  ]) {
    const result = run(dir, ...args);
    assert.notEqual(result.status, 0, args.join(" "));
    assert.match(result.stderr, /steps|timeline|two commits|branch/i);
  }
  const normal = run(dir, "--timeline", "--steps", "2", "--head", head);
  assert.equal(normal.status, 0, normal.stderr);
  const file = path.join(work, "codeworld-history.html");
  const { html, city } = unpack(file);
  assert.equal(city.timeline.steps.length, 2);
  assert.deepEqual(
    city.timeline.steps.map((s) => s.ref),
    [base, head],
  );
  assert.match(html, /1 equal-size edit/);
  assert.match(html, /connect-src 'none'/);
  assert.match(run(dir, "--timeline").stderr, /already exists/);
  assert.equal(fs.readFileSync(file, "utf8"), html);
  for (const hidden of [
    "unused-secret-source-459",
    "never-embedded-589",
    "unsaved-edit-293",
    "ignored-outside-987.c",
    "first-message-339",
    "second-message-338",
    "cw-private@localhost",
    "new-branch-727",
    dir,
  ])
    assert(!html.includes(hidden), hidden);
  const hidden = run(
    dir,
    "--timeline",
    "--redact",
    "-o",
    "history-masked.html",
  );
  assert.equal(hidden.status, 0, hidden.stderr);
  const maskedFile = path.join(work, "history-masked.html");
  const masked = unpack(maskedFile);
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
    "unchanged-454.ts",
    city.timeline.steps[0].date,
  ])
    assert(!masked.html.includes(part), part);
  assert.deepEqual(
    masked.city.timeline.steps,
    city.timeline.steps.map(({ delta }) => ({ delta })),
  );
  assert.equal(git("status", "--porcelain=v1"), state);
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "chrome",
  });
  try {
    const errors = [];
    const page = await browser.newPage({
      reducedMotion: "reduce",
      acceptDownloads: false,
    });
    page.setDefaultTimeout(8000);
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => {
      if (/^https?:/.test(r.url())) errors.push(r.url());
    });
    await page.goto(pathToFileURL(file).href + "#step=2&changes=same");
    await page.waitForSelector("#stepCount:has-text('1 of 4')");
    assert.equal(await page.innerText(".stepPath"), "binary-633.dat");
    await page.selectOption("#stepFilter", "removed");
    await page.click(".stepRow");
    await page.waitForSelector("#detail:has-text('old-872.txt')");
    assert.equal(await page.inputValue("#scrub"), "0");
    assert.equal(await page.locator(".fileBars button").count(), 2);
    assert(await page.locator(".fileBars button").last().isDisabled());
    assert.equal(await page.locator("#detail a").count(), 0);
    assert.equal(await page.getAttribute("#revision", "href"), null);
    assert.doesNotMatch(await page.innerText("#detail"), /undefined/);
    await page.click("#next");
    await page.click("#frameChanges");
    await page.fill("#stepSearch", "файл");
    await page.press("#stepSearch", "Enter");
    assert((await page.innerText("#detail")).includes(filename));
    await page.locator(".fileBars button").first().click();
    assert.equal(await page.inputValue("#scrub"), "0");
    assert((await page.innerText("#detail")).includes(filename));
    await page.locator(".fileBars button").last().click();
    assert.equal(await page.inputValue("#scrub"), "1");
    await page.click("#showTable");
    assert.equal(await page.locator("#reportText tbody tr").count(), 2);
    await page.click("#reportText tbody button");
    assert.equal(await page.inputValue("#scrub"), "0");
    await page.click("#activity");
    assert.match(await page.textContent("#legend"), /changes in this timeline/);
    await page.goto(pathToFileURL(maskedFile).href);
    await page.waitForSelector("#revision:has-text('Snapshot 1')");
    assert(await page.isHidden("#exitMovie"));
    await page.click("#frameChanges");
    assert.match(await page.innerText("#stepRows"), /File 0001/);
    await page.selectOption("#stepSelect", "1");
    await page.selectOption("#stepFilter", "equal");
    await page.click(".stepRow");
    assert.match(await page.innerText("#detail"), /File /);
    if (
      await page.evaluate(
        () =>
          typeof VideoEncoder === "function" &&
          typeof VideoFrame === "function",
      )
    ) {
      // Catch the download inside this disposable page and decode its packet
      // table in memory, independent of browser playback speed.
      await page.evaluate(() => {
        const original = HTMLAnchorElement.prototype.click;
        const create = URL.createObjectURL;
        let video;
        URL.createObjectURL = function (blob) {
          if (blob?.type?.startsWith("video/")) video = blob;
          return create.call(this, blob);
        };
        HTMLAnchorElement.prototype.click = function () {
          if (!this.download.startsWith("CodeWorld-Timeline."))
            return original.call(this);
          window.exportedVideo = new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result.split(",")[1]);
            reader.onerror = reject;
            reader.readAsDataURL(video);
          });
        };
      });
      await page.setViewportSize({ width: 360, height: 640 });
      await page.selectOption("#speed", "4");
      await page.click("#record");
      await page.waitForFunction(() => !!window.exportedVideo, null, {
        timeout: 20000,
      });
      const buffer = Buffer.from(
        await page.evaluate(() => window.exportedVideo),
        "base64",
      );
      const { Input, BufferSource, MP4 } = await import("mediabunny");
      const input = new Input({
        formats: [MP4],
        source: new BufferSource(buffer),
      });
      try {
        const track = await input.getPrimaryVideoTrack();
        assert.equal(await track.getDisplayWidth(), 1080);
        assert.equal(await track.getDisplayHeight(), 1920);
        assert.equal((await input.getAudioTracks()).length, 0);
        const stats = await track.computePacketStats();
        assert.equal(stats.packetCount, 22);
        assert(Math.abs(stats.averagePacketRate - 60) < 0.01);
      } finally {
        input.dispose();
      }
      await page.selectOption("#speed", ".5");
      await page.click("#record");
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForSelector("#note:has-text('cancelled')");
      assert(!(await page.isDisabled("#play")));
      assert.deepEqual(
        await page.evaluate(() => [
          document.querySelector("body>canvas").width,
          document.querySelector("body>canvas").height,
        ]),
        [390, 844],
      );
    }
    assert.deepEqual(errors, []);
    const fallback = await browser.newPage({ javaScriptEnabled: false });
    await fallback.goto(pathToFileURL(file).href);
    assert.equal(
      await fallback.locator("#reportText tbody tr:visible").count(),
      2,
    );
    assert.match(await fallback.innerText("#reportText"), /1 equal-size edit/);
  } finally {
    await browser.close();
  }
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
test("LCOV works outside a repository, renders an offline table and never embeds the input or source prefix", async (t) => {
  const { work, run } = fixture(t);
  const name = "secret-lcov-x420";
  fs.writeFileSync(
    path.join(work, "run.info"),
    "TN:secret-test-tag-99\nSF:C:\\Users\\machine-7474\\src\\" +
      name +
      "<&>.ts\nDA:1,1\nDA:2,0,secret-checksum-67\nDA:4,0\nBRDA:1,0,secret-branch-67,-\nBRDA:1,0,2,1\nend_of_record\nSF:C:\\Users\\machine-7474\\tests\\run.js\nDA:1,1\nend_of_record\n",
  );
  const cmd = ["--coverage", "run.info"];
  assert.match(run("--help").stdout, /--coverage/);
  const result = run(...cmd);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /50% line coverage/);
  assert.match(result.stdout, /50% branch coverage/);
  const file = path.join(work, "codeworld-coverage.html");
  const { html, city } = unpack(file);
  assert.ok(html.includes("CodeWorld · Test coverage"));
  assert.doesNotMatch(
    html,
    /secret-test-tag-99|machine-7474|secret-branch-67|secret-checksum-67|CodeWorld 2\.6 · Module tests/,
  );
  assert(html.includes(name + "&lt;&amp;&gt;.ts"));
  assert.deepEqual(city.files[0].gaps, [2, 2, 4, 4]);
  assert.notEqual(run(...cmd).status, 0);
  assert.equal(fs.readFileSync(file, "utf8"), html);
  assert.equal(run(...cmd, "--redact", "-o", "hidden.html").status, 0);
  const hidden = unpack(path.join(work, "hidden.html"));
  assert(!hidden.html.includes(name));
  assert(hidden.city.redacted);
  assert.equal(hidden.city.files[0].path, "District 01/File 0001");
  assert.deepEqual(hidden.city.coverage, city.coverage);
  for (const options of [
    ["--base", "a"],
    ["--head", "HEAD"],
    ["--timeline"],
    ["--impact"],
    ["--steps", "2"],
    ["--repo", "."],
    ["."],
    ["-o", "invalid.txt"],
  ]) {
    const problem = run(...cmd, ...options);
    assert.notEqual(problem.status, 0);
    assert.match(problem.stderr, /--coverage|--out/);
  }
  for (const [i, text] of [
    "bad",
    "SF:a\nDA:1,0\n",
    "SF:/x\nDA:2,-1\nend_of_record",
  ].entries()) {
    fs.writeFileSync(path.join(work, "invalid.info"), text);
    assert.notEqual(
      run("--coverage", "invalid.info", "-o", i + ".html").status,
      0,
    );
    assert(!fs.existsSync(path.join(work, i + ".html")));
  }
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "chrome",
  });
  try {
    for (const javaScriptEnabled of [true, false]) {
      const p = await browser.newPage({
        javaScriptEnabled,
        viewport: { width: 360, height: 695 },
      });
      p.setDefaultTimeout(4500);
      const errors = [];
      p.on("request", (r) => {
        if (/^https?:/.test(r.url())) errors.push(r.url());
      });
      p.on("pageerror", (e) => errors.push(e.message));
      await p.goto(pathToFileURL(file).href);
      if (javaScriptEnabled) {
        assert.equal(await p.innerText("#coveragePercent"), "50%");
        assert(await p.isHidden("#coverageTools"));
        await p.click("#showTable");
      }
      assert.equal(await p.locator("#reportText tbody tr").count(), 2);
      assert.match(await p.innerText("#reportText"), /50% line coverage/);
      assert.match(await p.innerText("#reportText"), /50% branch coverage/);
      assert.match(await p.innerText("#reportText"), /2, 4/);
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      if (javaScriptEnabled) {
        await p.click("#reportText tbody tr:first-child button");
        assert.equal(await p.innerText(".covFile"), city.files[0].path);
        assert(await p.isHidden(".covSource"));
        await p.click(".covRange button:last-child");
        assert.match(await p.innerText(".covRange"), /Line 4/);
        await p.emulateMedia({ media: "print" });
        assert(await p.isVisible("#reportText"));
      }
      assert.deepEqual(errors, []);
    }
  } finally {
    await browser.close();
  }
});

test("Git impact traverses Go packages with no module name or source in the report", (t) => {
  const { dir, run, work, git } = fixture(t);
  const example = require("../imports-demo.json").find((e) => e.id === "go");
  for (const [name, source] of Object.entries(example.files)) {
    const file = path.join(dir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, source);
  }
  git("add", ".");
  git("commit", "-qm", "local Go project");
  fs.appendFileSync(path.join(dir, example.end), "const Dark = 207315\n");
  git("add", ".");
  git("commit", "-qm", "update palette");
  const check = run(dir, "--impact", "-o", "go-review.html");
  assert.equal(check.status, 0, check.stderr);
  assert.match(check.stdout, /1 direct \/ 1 indirect/);
  const { html } = unpack(path.join(work, "go-review.html"));
  assert(html.includes(example.start));
  assert(html.includes("internal/grid/grid.go"));
  for (const secret of [
    "example.org/atlas",
    "const Dark = 207315",
    "#ffc364",
    "example.org/atlas/internal/grid",
    "Score Counter.luau",
  ]) {
    assert(!html.includes(secret), secret);
  }
});
