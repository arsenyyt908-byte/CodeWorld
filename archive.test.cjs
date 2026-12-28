const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright-core");
const zip = require("./scripts/zip-fixture.cjs");
const fixture = (name, rows) => ({
  name,
  mimeType: "application/zip",
  buffer: zip(rows),
});
const base = fixture("before.zip", [
  ["private-one/main.ts", "import './lib/hello.js';\n", { descriptor: true }],
  ["private-one/lib/hello.ts", "export const x='secret_one';"],
  ["private-one/lib/old.py", "", { method: 0 }],
]);
const head = fixture("after.zip", [
  ["private-two/main.ts", "import './lib/hello.js';\n", { method: 0 }],
  ["private-two/lib/hello.ts", "export const x='secret_two';"],
  ["private-two/lib/new.lua", "return true"],
]);

async function run() {
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "chrome",
    headless: true,
  });
  try {
    const p = await browser.newPage({
      viewport: { width: 1280, height: 760 },
      reducedMotion: "reduce",
      acceptDownloads: false,
    });
    p.setDefaultTimeout(8500);
    const errors = [],
      network = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("request", (r) => {
      if (/^https?:/.test(r.url())) network.push(r.url());
    });
    const wait = (s, t) =>
      p.locator(s).filter({ hasText: t }).waitFor({ state: "visible" });
    const click = (s) => p.click(s);
    const drop = async (...files) =>
      p.evaluate(
        (rows) => {
          const transfer = new DataTransfer();
          for (const { name, bytes } of rows)
            transfer.items.add(
              new File([new Uint8Array(bytes)], name, {
                type: "application/zip",
              }),
            );
          const event = (type) =>
            document.body.dispatchEvent(
              new DragEvent(type, {
                bubbles: true,
                cancelable: true,
                dataTransfer: transfer,
              }),
            );
          const entered =
            !event("dragenter") && !document.querySelector("#dropZone").hidden;
          event("dragover");
          return (
            entered &&
            !event("drop") &&
            document.querySelector("#dropZone").hidden
          );
        },
        files.map((f) => ({ name: f.name, bytes: Array.from(f.buffer) })),
      );
    const privateView = async () => {
      for (const s of ["#share", "#card", "#watch", "#history", "#machine"])
        assert(await p.isHidden(s), s);
      assert.equal(await p.inputValue("#url"), "");
      assert.doesNotMatch(p.url(), /private-|\.zip|secret/);
      assert.doesNotMatch(await p.innerText("body"), /secret_(one|two)/);
      assert.equal(await p.locator("#detail a").count(), 0);
      assert.deepEqual(network, []);
      assert.deepEqual(errors, []);
    };
    await p.goto(pathToFileURL(path.resolve("dist/index.html")).href);
    const chooser = Promise.all([
      p.waitForEvent("filechooser"),
      click("#archive"),
    ]);
    const [first] = await chooser;
    assert(first.isMultiple());
    await first.setFiles(base);
    await wait("h1", "private-one");
    await wait("#stats", /3 files.*1 import/);
    await wait("#tag", "LOCAL ZIP");
    assert.equal(await p.inputValue("#zipFiles"), "");
    await click("#openFolders");
    await click("#folderRows button[title='lib']");
    await wait("#stats", "2 files");
    await click("#scopePath button:text-is('Root')");
    await wait("#stats", "3 files");
    await click("#traceOpen");
    await wait("#tracePanel", "hello.ts");
    await click("#traceExit");
    await privateView();
    await p.setInputFiles("#zipFiles", {
      ...head,
      buffer: Buffer.from("wrong"),
    });
    await wait("#note", "damaged ZIP");
    await wait("h1", "private-one");
    await p.setInputFiles("#zipFiles", { ...head, name: "notzip.txt" });
    await wait("#note", "Choose one ZIP");
    await wait("h1", "private-one");
    console.log(
      "PASS ZIP picker, private import graph, folder focus and recovery from invalid files",
    );

    const [other] = await Promise.all([
      p.waitForEvent("filechooser"),
      click("#compareGit"),
    ]);
    assert(!other.isMultiple());
    await other.setFiles(head);
    await wait("#zipBase", "before.zip");
    await wait("#zipHead", "after.zip");
    await click("#swapZip");
    await wait("#zipBase", "after.zip");
    await click("#swapZip");
    await click("#compareZips");
    await wait("#tag", "ZIP COMPARE");
    await wait("#stats", "3 → 3 files · 3 changed paths");
    await wait("#refLabels", "before.zip → after.zip");
    assert.deepEqual(
      await p.locator("#changeCounts strong").allTextContents(),
      ["1", "1", "1", "1"],
    );
    await click("#snapshotMode [data-side=before]");
    await click("#snapshotMode [data-side=after]");
    await click("#changeCounts button:has-text('Modified')");
    await wait("#diffTotal", "1 path");
    await click("#diffRows button");
    await wait("#detail", "hello.ts");
    await privateView();
    await click("#detail button:text-is('View diff')");
    await wait("#sourcePath", "lib/hello.ts");
    await wait("#sourceSummary", /\+1\s+−1/);
    await wait("#sourceRows .deleted", "secret_one");
    await wait("#sourceRows .inserted", "secret_two");
    await click("#wrapLines");
    assert.equal(await p.getAttribute("#wrapLines", "aria-pressed"), "false");
    await click("#wrapLines");
    await p.keyboard.press("Escape");
    await p.waitForFunction(
      () => !document.querySelector("#sourceRows").childElementCount,
    );
    await privateView();
    await click("#detail button:text-is('Open head')");
    await wait("h1", "private-two");
    await wait("#detail", "lib/hello.ts");
    await privateView();
    await click("#detail button:text-is('View source')");
    await wait("#sourceRows", "secret_two");
    assert(await p.isHidden("#sourceChanges"));
    await click("#closeSource");
    await p.waitForFunction(
      () => !document.querySelector("#sourcePath").textContent,
    );
    await click("#openFolders");
    await click("#folderRows button[title='lib']");
    await wait("#stats", "2 files");
    await click("#backToZip");
    await wait("#stats", "3 changed paths");
    await wait("#detail", "lib/hello.ts");
    await click("#exitDiff");
    await wait("h1", "private-one");
    assert(await drop(head));
    await wait("h1", "private-two");
    assert(await drop(base, head));
    await p.uncheck("#trimZipRoot");
    await click("#compareZips");
    await wait("#stats", "6 changed paths");
    await click("#exitDiff");
    await wait("h1", "private-two");
    console.log(
      "PASS compare archives, swap, equal-length edit, open head, include roots and exit",
    );

    await p.setViewportSize({ width: 320, height: 640 });
    assert(await drop(base));
    await wait("h1", "private-one");
    assert(await drop(base, head));
    await wait("#zipDialog", "Compare two versions");
    assert(
      await p.evaluate(() => {
        const d = document.querySelector("#zipDialog");
        return (
          d.scrollWidth <= d.clientWidth &&
          d.getBoundingClientRect().right <= innerWidth
        );
      }),
    );
    await p.keyboard.press("Escape");
    await p.waitForSelector("#zipDialog", { state: "hidden" });
    assert(await drop(head, base, head));
    await wait("#note", "Choose one ZIP");
    await p.setInputFiles("#zipFiles", [base, head]);
    assert(await p.isChecked("#trimZipRoot"));
    await click("#compareZips");
    await wait("#stats", "3 changed paths");
    await click("#browseChanges");
    await wait("#diffTotal", "3 paths");
    await click("#closeDiffList");
    await click("#exitDiff");
    await wait("h1", "private-one");
    await privateView();
    const content = Array.from({ length: 401 }, (_, i) => "line " + i + "\n");
    const edited = content.slice();
    edited[5] = "<img src=x onerror=alert(1)>\n";
    edited[392] = "line " + "z".repeat(1000) + "\n";
    await p.setInputFiles("#zipFiles", [
      fixture("old.zip", [["script.html", content.join("")]]),
      fixture("new.zip", [["script.html", edited.join("")]]),
    ]);
    await click("#compareZips");
    await wait("#stats", "1 changed path");
    await click("#browseChanges");
    await click("#diffRows button");
    await click("#detail button:text-is('View diff')");
    await wait("#sourceRows .inserted", "<img src=x");
    assert.equal(await p.locator("#sourceRows img").count(), 0);
    await wait("#editPosition", "1 / 2");
    await click("#nextEdit");
    await wait("#editPosition", "2 / 2");
    await wait("#sourceRange", "321–403");
    assert(
      await p.evaluate(() => {
        const el = document.querySelector("#sourceRows");
        return el.scrollWidth <= el.clientWidth + 1;
      }),
    );
    await click("#sourcePrev");
    await wait("#sourceRange", "161–320");
    await click("#prevEdit");
    await wait("#editPosition", "1 / 2");
    await click("#closeSource");
    await click("#exitDiff");
    await wait("h1", "private-one");
    console.log(
      "PASS read-only source, safe diff rendering, paging and mobile change navigation",
    );
    await p.evaluate(() => {
      const read = Blob.prototype.arrayBuffer;
      Blob.prototype.arrayBuffer = async function () {
        await new Promise((resolve) => setTimeout(resolve, 200));
        return read.call(this);
      };
    });
    await p.setInputFiles("#zipFiles", head);
    await click("#cancel");
    await p.waitForTimeout(320);
    await wait("h1", "private-one");
    assert(await p.isHidden("#cancel"));
    assert.equal(await p.textContent("#note"), "");
    await privateView();
    console.log(
      "PASS mobile ZIP and drop, cancel without changing city, no network traffic",
    );
    await p.goto("about:blank");
    await p.goto(
      pathToFileURL(path.resolve("dist/index.html")).href + "#zip=codeworld",
    );
    await wait("#stats", "18 → 21 files · 8 changed paths");
    await wait("#detail", "build.cjs");
    for (const [width, height] of [
      [320, 568],
      [320, 640],
      [660, 700],
      [844, 390],
      [1280, 780],
    ]) {
      await p.setViewportSize({ width, height });
      assert(
        await p.evaluate(() => {
          const panel = document
              .querySelector("#comparison")
              .getBoundingClientRect(),
            detail = document.querySelector("#detail").getBoundingClientRect();
          const free = panel.right <= detail.left || panel.bottom <= detail.top;
          return (
            free &&
            Array.from(
              document.querySelectorAll(
                "#snapshotMode button,#changeCounts button,#browseChanges,#exitDiff,#detail button",
              ),
            ).every((el) => {
              const r = el.getBoundingClientRect();
              return el.contains(
                document.elementFromPoint(
                  r.left + r.width / 2,
                  r.top + r.height / 2,
                ),
              );
            })
          );
        }),
        "Selected file must leave all controls reachable at " +
          width +
          "x" +
          height,
      );
    }
    await click("#detail button:text-is('View diff')");
    await wait(".sourceLine.inserted", "trace.css");
    await click("#closeSource");
    await click("#exitDiff");
    await p.setViewportSize({ width: 1280, height: 760 });
    await click("#compareGit");
    await click("#tryZip");
    await wait("h1", "CodeWorld · ZIP sample");
    await privateView();
    console.log(
      "PASS offline ZIP demo link, example button and read-only source",
    );
  } finally {
    await browser.close();
  }
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
