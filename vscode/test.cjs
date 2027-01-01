const assert = require("node:assert/strict");
const { scan, inside } = require("../dist/scan.cjs");
const { chromium } = require("playwright-core");
const fs = require("node:fs"),
  path = require("node:path");
(async () => {
  const root = path.resolve("fixture-lua");
  assert(!inside(root, path.join(root, "../app.js")));
  const city = await scan(root, new AbortController().signal);
  assert.equal(city.files.length, 4);
  assert(!JSON.stringify(city).includes("local util"));
  const project = await scan(
    path.resolve("vscode"),
    new AbortController().signal,
  );
  assert(project.files.length >= 2);
  const b = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "chrome",
  });
  try {
    const p = await b.newPage({ viewport: { width: 800, height: 720 } });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("request", (r) => {
      if (/^https?:/.test(r.url())) errors.push(r.url());
    });
    await p.addInitScript(() => {
      window.out = [];
      window.acquireVsCodeApi = () => ({
        postMessage: (m) => window.out.push(m),
      });
    });
    const html = fs
      .readFileSync("dist/vscode/city.html", "utf8")
      .replaceAll("__CW_NONCE__", "AbcDE12345");
    fs.writeFileSync("dist/editor-test.html", html);
    await p.goto(
      require("node:url").pathToFileURL(path.resolve("dist/editor-test.html"))
        .href,
    );
    assert.equal(await p.evaluate(() => out[0].type), "ready");
    city.historyAvailable = true;
    city.files[0].changes = 3;
    await p.evaluate((city) => postMessage({ type: "city", city }, "*"), city);
    await p.waitForSelector("body.loaded");
    for (const selector of ["#install", "#folder", "#project"])
      assert.equal(await p.isVisible(selector), false, selector);
    const send = (m) => p.evaluate((m) => postMessage(m, "*"), m);
    await p.click("#machine");
    const stale = await p.evaluate(() => out.at(-1));
    assert.equal(stale.type, "history");
    await p.click("#cancel");
    assert.equal(await p.evaluate(() => out.at(-1).type), "cancelHistory");
    const timeline = {
      paths: ["main.lua", "other.lua"],
      steps: [
        { ref: "1".repeat(40), date: "2026-01-10", delta: [0, 6, 1, 3] },
        { ref: "2".repeat(40), date: "2026-01-11", delta: [0, 6, 1, null] },
      ],
    };
    await p.click("#machine");
    const job = await p.evaluate(() => out.at(-1));
    await send({
      type: "historyResult",
      request: stale.request,
      data: timeline,
    });
    await send({
      type: "historyProgress",
      request: job.request,
      current: 1,
      total: 2,
    });
    await p.waitForSelector("#note:has-text('1 / 2')");
    assert(await p.isHidden("#timeline"));
    await send({ type: "historyResult", request: job.request, data: timeline });
    await p.waitForSelector("#timeline");
    assert.deepEqual(await p.evaluate(() => out.at(-1)), {
      type: "acceptHistory",
      request: job.request,
    });
    await p.locator("#scrub").fill("1");
    await p.click("#frameChanges");
    await p.selectOption("#stepFilter", "equal");
    await p.click(".stepRow");
    assert.doesNotMatch(
      await p.innerText("#detail"),
      /undefined|Open in VS Code/,
    );
    await p.click("#detail button:text-is('Open snapshot')");
    assert.deepEqual(await p.evaluate(() => out.at(-1)), {
      type: "historyFile",
      request: job.request,
      index: 1,
      path: "main.lua",
    });
    assert.equal(await p.getAttribute("#revision", "href"), null);
    assert(await p.isHidden("#record"));
    await p.click("#exitMovie");
    assert.equal(await p.evaluate(() => out.at(-1).type), "cancelHistory");
    assert(await p.isHidden("#timeline"));
    assert(await p.isVisible("#heat"));
    console.log(
      "PASS editor Time Machine, stale requests, equal-byte edit, read-only snapshot and workspace restore",
    );
    await p.click("#heat");
    assert.match(await p.innerText("#legend"), /3 changes/);
    await p.click("#imports");
    await p.keyboard.press("/");
    await p.fill("#findTower", "main.lua");
    await p.keyboard.press("Enter");
    await p.click("#detail summary");
    await p.click("#detail details button");
    assert.match(await p.innerText("#detail"), /lib.lua/);
    await p.click("#detail > button");
    assert.deepEqual(await p.evaluate(() => out.at(-1)), {
      type: "open",
      path: "lib.lua",
    });
    await p.click("#refresh");
    assert.equal(await p.evaluate(() => out.at(-1).type), "refresh");
    await p.click("#compareGit");
    assert(await p.isHidden("#diffProject"));
    assert(await p.isHidden("#tryDiff"));
    assert(await p.isHidden("#tryPull"));
    await p.click("#branches");
    assert.equal(await p.evaluate(() => out.at(-1).type), "refs");
    await p.evaluate(() =>
      postMessage({ type: "refs", names: ["main", "topic/one"] }, "*"),
    );
    await p.click("#refChoices button:text-is('main')");
    await p.click("#refChoices button:text-is('topic/one')");
    await p.click("#runDiff");
    assert.deepEqual(await p.evaluate(() => out.at(-1)), {
      type: "compare",
      base: "main",
      head: "topic/one",
      request: 1,
    });
    await p.evaluate(() =>
      postMessage(
        { type: "comparisonError", error: "No commits", request: 1 },
        "*",
      ),
    );
    await p.waitForSelector("#diffNote:has-text('No commits')");
    await p.click("#runDiff");
    await p.click("#closeDiff");
    assert.equal(await p.evaluate(() => out.at(-1).type), "cancelComparison");
    await p.click("#compareGit");
    await p.fill("#diffBase", "main");
    await p.fill("#diffHead", "topic/one");
    await p.click("#runDiff");
    await p.evaluate(() => {
      postMessage(
        { type: "city", city: { local: true, comparison: {} }, request: 2 },
        "*",
      );
      postMessage({ type: "comparisonError", error: "stale", request: 2 }, "*");
    });
    await p.evaluate(() =>
      postMessage(
        {
          type: "city",
          request: 3,
          city: {
            name: "Test",
            local: true,
            lineStats: true,
            comparison: {
              base: { label: "main", sha: "a".repeat(40) },
              head: { label: "topic/one", sha: "b".repeat(40) },
              counts: { added: 0, modified: 1, removed: 0, unchanged: 1 },
            },
            files: [
              {
                path: "index.ts",
                before: 33,
                after: 33,
                size: 33,
                status: "modified",
                additions: 1,
                deletions: 1,
              },
              {
                path: "tests/view.ts",
                before: 22,
                after: 22,
                size: 22,
                status: "unchanged",
              },
            ],
          },
        },
        "*",
      ),
    );
    await p.waitForSelector("body.comparing");
    assert.deepEqual(await p.evaluate(() => out.at(-1)), {
      type: "acceptComparison",
      request: 3,
    });
    assert(await p.isHidden("#heat"));
    await p.click("#impactOpen");
    assert.deepEqual(await p.evaluate(() => out.at(-1)), {
      type: "impact",
      request: 1,
    });
    await p.click("#cancel");
    assert.deepEqual(await p.evaluate(() => out.at(-1)), {
      type: "cancelImpact",
      request: 1,
    });
    await p.click("#impactOpen");
    await p.evaluate(() => {
      const side = { links: [[1, 0]], scanned: 2, capped: 0, skipped: 0 };
      postMessage(
        { type: "impactResult", request: 1, error: "Stale scan" },
        "*",
      );
      postMessage(
        { type: "impactResult", request: 2, data: { base: side, head: side } },
        "*",
      );
    });
    await p.waitForSelector("#impactTotal:has-text('1 unchanged file')");
    await p.click("#impactRows button");
    await p.waitForSelector("#traceHeadline:has-text('1 hop')");
    assert(await p.isHidden("#share"));
    await p.click("#traceEdit");
    assert.deepEqual(await p.evaluate(() => out.at(-1)), {
      type: "snapshot",
      path: "tests/view.ts",
    });
    await p.click("#backImpact");
    await p.click("#closeImpact");
    assert(await p.isVisible("#reviewLocal"));
    console.log(
      "PASS editor impact cancellation, stale response rejection, committed snapshot and return to review",
    );
    await p.click("#changeCounts button:has-text('Modified')");
    await p.click("#diffRows button");
    assert.equal(await p.locator("#detail a").count(), 0);
    await p.click("#detail button:has-text('Open diff')");
    assert.deepEqual(await p.evaluate(() => out.at(-1)), {
      type: "snapshot",
      path: "index.ts",
    });
    await p.click("#reviewLocal");
    await p.waitForSelector("body.reviewing");
    assert(await p.isHidden("#openPull"));
    assert(await p.isHidden("#share"));
    await p.click("#reviewBalance");
    await p.click("#reviewNext");
    assert.match(await p.innerText("#detail"), /index\.ts[\s\S]*\+1\s+−1/);
    assert.equal(await p.locator("#detail a").count(), 0);
    await p.click("#detail .toggleViewed");
    assert(await p.isDisabled("#reviewNext"));
    assert(await p.isDisabled("#detail .skipFile"));
    const count = await p.evaluate(() => out.length);
    await p.click("#detail button:has-text('Open diff')");
    assert.equal(await p.evaluate(() => out.length), count + 1);
    assert.deepEqual(await p.evaluate(() => out.at(-1)), {
      type: "snapshot",
      path: "index.ts",
    });
    await p.click("#exitDiff");
    await p.waitForSelector("#reviewLocal");
    assert(await p.isVisible("#snapshotMode"));
    assert(await p.isHidden("#reviewPanel"));
    await p.click("#exitDiff");
    assert.equal(await p.evaluate(() => out.at(-1).type), "refresh");
    await p.evaluate((city) => postMessage({ type: "city", city }, "*"), city);
    await p.waitForSelector("#heat");
    assert(await p.isHidden("#comparison"));
    const workspace = {
      ...city,
      index: {
        entries: [
          { path: "src/main.ts" },
          { path: "src/lib/math.ts" },
          { path: "root.js" },
        ],
      },
      total: 3,
      page: 1,
      pages: 1,
      scope: "",
    };
    await p.evaluate(
      (city) => postMessage({ type: "city", city }, "*"),
      workspace,
    );
    await p.click("#openFolders");
    assert(await p.isHidden("#demoFolders"));
    await p.click(".folderRow[title='src']");
    assert.deepEqual(
      await p.evaluate(() => JSON.parse(JSON.stringify(out.at(-1)))),
      { type: "scope", scope: "src", page: 1 },
    );
    const inside = {
      ...workspace,
      total: 2,
      scope: "src",
      files: [
        { path: "src/main.ts", lines: 1, size: 6, changes: 2 },
        { path: "src/lib/math.ts", lines: 2, size: 13, changes: 1 },
      ],
    };
    await p.evaluate(
      (city) => postMessage({ type: "city", city }, "*"),
      inside,
    );
    await p.waitForSelector("#scopePath button:text-is('src')");
    await p.click("#openFolders");
    await p.click("#fileMode");
    await p.fill("#folderFilter", "math.ts");
    await p.keyboard.press("Enter");
    await p.click("#detail button:text-is('Open in VS Code')");
    assert.deepEqual(await p.evaluate(() => out.at(-1)), {
      type: "open",
      path: "src/lib/math.ts",
    });
    await p.click("#detail .focusFolder");
    assert.deepEqual(
      await p.evaluate(() => JSON.parse(JSON.stringify(out.at(-1)))),
      { type: "scope", scope: "src/lib", page: 1 },
    );
    await p.evaluate(() =>
      postMessage({ type: "scopeError", message: "Folder unavailable." }, "*"),
    );
    await p.waitForSelector("#note:has-text('Folder unavailable.')");
    assert(await p.isVisible("#scopeNav"));
    const imports = structuredClone(inside);
    imports.files[0].deps = ["./lib/math.js"];
    await p.evaluate(
      (city) =>
        postMessage(
          { type: "city", city, path: "src/lib/math.ts", trace: true },
          "*",
        ),
      imports,
    );
    await p.waitForSelector("#traceRoot:has-text('math.ts')");
    await p.click(".traceRow[title='src/main.ts']");
    await p.waitForSelector("#traceHeadline:has-text('1 hop')");
    await p.click("#traceWalk");
    await p.waitForSelector("#streetHud");
    assert.equal(
      await p.getAttribute("#streetCard", "data-file"),
      "src/main.ts",
    );
    assert.ok(await p.isHidden("#streetShare"));
    assert.ok(await p.isHidden("#streetPublic"));
    await p.click("#streetSource");
    assert.deepEqual(await p.evaluate(() => out.at(-1)), {
      type: "open",
      path: "src/main.ts",
      importTarget: "src/lib/math.ts",
    });
    await p.emulateMedia({ reducedMotion: "reduce" });
    await p.click("#streetNext");
    assert.equal(
      await p.getAttribute("#streetCard", "data-file"),
      "src/lib/math.ts",
    );
    await p.click("#streetSource");
    assert.deepEqual(await p.evaluate(() => out.at(-1)), {
      type: "open",
      path: "src/lib/math.ts",
    });
    await p.click("#streetExit");
    assert.ok(await p.isVisible("#tracePanel"));
    console.log(
      "PASS street route into VS Code, import line target and editor isolation",
    );
    await p.click("#traceEdit");
    assert.deepEqual(await p.evaluate(() => out.at(-1)), {
      type: "open",
      path: "src/main.ts",
      importTarget: "src/lib/math.ts",
    });
    await p.click(".traceRow[title='src/lib/math.ts']");
    await p.click("#traceEdit");
    assert.deepEqual(await p.evaluate(() => out.at(-1)), {
      type: "open",
      path: "src/lib/math.ts",
    });
    await p.evaluate(
      (city) => postMessage({ type: "city", city }, "*"),
      imports,
    );
    await p.waitForSelector("#traceHeadline:has-text('1 hop')");
    assert(await p.isHidden("#share"));
    await p.evaluate(
      (city) => postMessage({ type: "city", city }, "*"),
      inside,
    );
    await p.waitForSelector("#note:has-text('path changed')");
    assert(await p.isHidden("#traceEdit"));
    await p.click("#traceExit");
    assert(await p.isVisible("#heat"));
    assert.equal(await p.getAttribute("#imports", "aria-pressed"), "false");
    console.log(
      "PASS editor trace command, open any hop, restore route on refresh and handle removed imports",
    );
    const coverage = {
      local: true,
      name: "Test coverage",
      coverage: {
        lines: 4,
        hit: 1,
        empty: 0,
        merged: 0,
        branches: { total: 2, hit: 1, empty: 1 },
      },
      files: [
        {
          path: "main.ts",
          hit: 1,
          lines: 3,
          gaps: [4, 4, 10, 10],
          branches: { total: 2, hit: 1, gaps: [1, 1] },
          inWorkspace: true,
        },
        { path: "other.js", hit: 0, lines: 1, gaps: [1, 1] },
      ],
    };
    await p.evaluate(
      (city) => postMessage({ type: "city", city }, "*"),
      coverage,
    );
    await p.waitForSelector("#coveragePercent:has-text('25%')");
    assert(await p.isHidden("#machine"));
    assert(await p.isHidden("#heat"));
    assert(await p.isHidden("#share"));
    await p.click("#coverageNext");
    await p.click(".covRange button:last-child");
    await p.click(".covSource");
    assert.deepEqual(await p.evaluate(() => out.at(-1)), {
      type: "coverageLine",
      path: "main.ts",
      line: 10,
    });
    await p.click("#coverageBranches");
    await p.click(".covSource");
    assert.deepEqual(await p.evaluate(() => out.at(-1)), {
      type: "coverageLine",
      path: "main.ts",
      line: 1,
      branch: true,
    });
    await p.click("#coverageLines");
    await p.click("#coverageNext");
    assert(await p.isHidden(".covSource"));
    assert.match(await p.innerText("#detail"), /No exact workspace match/);
    await p.click("#refresh");
    assert.equal(await p.evaluate(() => out.at(-1).type), "refresh");
    console.log("PASS editor coverage, selected range and unmatched source");
    const { problemCity } = await import("../problems.mjs");
    const reportProblems = (version, issues, focus) =>
      send({
        type: "city",
        city: problemCity(
          [
            { path: "src/plan.ts", issues },
            { path: "src/lib.ts", issues: [] },
          ],
          { live: true, version },
        ),
        focus,
      });
    const warning = { level: 1, line: 5, column: 7, rule: "ts · 100", slot: 1 };
    const error = { level: 2, line: 5, column: 20, rule: "ts · 200", slot: 0 };
    await reportProblems(1, [error, warning], 1);
    await p.waitForSelector("#detail .openProblem");
    assert.match(await p.innerText("#detail"), /L5 · Col 7/);
    assert(await p.isHidden("#heat"));
    await p.click("#detail .openProblem");
    assert.deepEqual(await p.evaluate(() => out.at(-1)), {
      type: "problem",
      version: 1,
      slot: 1,
    });
    await p.click("#problemWarnings");
    await p.fill("#problemQuery", "100");
    await reportProblems(2, [{ ...warning, slot: 0 }]);
    await p.waitForFunction(
      () => document.querySelector("#problemErrors b").textContent === "0",
    );
    assert.equal(await p.inputValue("#problemQuery"), "100");
    assert(await p.isVisible("#problemRows button"));
    await p.click("#closeProblems");
    await p.click("#detail .openProblem");
    assert.deepEqual(await p.evaluate(() => out.at(-1)), {
      type: "problem",
      version: 2,
      slot: 0,
    });
    await p.click("#detail .walkHere");
    await p.waitForSelector("#streetCard:visible");
    await reportProblems(3, []);
    assert(await p.isVisible("#streetCard"));
    await p.click("#streetInspect");
    await p.waitForFunction(
      () => document.querySelector("#problemWarnings b").textContent === "0",
    );
    assert.match(await p.innerText("#detail"), /No errors or warnings/);
    assert(await p.isHidden("#detail .openProblem"));
    assert(await p.isHidden("#share"));
    console.log(
      "PASS editor cursor focus, exact problem, filtered live update, walk and cleared diagnostic",
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS workspace scan, offline webview, heatmap, Lua navigation, refresh, line review, folder explorer, scoped paths and error recovery",
    );
  } finally {
    await b.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
