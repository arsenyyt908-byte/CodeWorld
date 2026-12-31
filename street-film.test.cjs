const { chromium } = require("playwright-core");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const {
  Input,
  BufferSource,
  ALL_FORMATS,
  EncodedPacketSink,
} = require("mediabunny");
const assert = require("node:assert/strict");
const zip = require("./scripts/zip-fixture.cjs");
const demo = pathToFileURL(path.resolve("dist/index.html")).href;
const live = process.argv.includes("--live");
const url = live
  ? "https://arsenyyt908-byte.github.io/CodeWorld/?film=" + Date.now()
  : demo;
async function inspect(buffer, width, height, fps, duration) {
  const input = new Input({
    source: new BufferSource(buffer),
    formats: ALL_FORMATS,
  });
  try {
    const track = await input.getPrimaryVideoTrack();
    assert.equal((await input.getTracks()).length, 1);
    assert.equal(track.codec, "avc");
    assert.equal(track.displayWidth, width);
    assert.equal(track.displayHeight, height);
    assert.ok(Math.abs((await input.computeDuration()) - duration) < 0.001);
    const times = [];
    for await (const p of new EncodedPacketSink(track).packets())
      times.push(p.timestamp);
    assert.equal(times.length, fps * duration);
    times.sort((a, b) => a - b);
    times.forEach((t, i) => assert.ok(Math.abs(t - i / fps) < 0.0001));
    console.log(
      "PASS silent H.264",
      width,
      height,
      fps,
      duration,
      "seconds,",
      times.length,
      "timestamps",
    );
  } finally {
    input.dispose();
  }
}
async function checkExportLayout(p) {
  for (const [width, height] of [
    [320, 568],
    [480, 320],
    [568, 320],
    [667, 375],
    [812, 375],
    [1024, 600],
    [390, 844],
  ]) {
    await p.setViewportSize({ width, height });
    const issues = await p.evaluate(() => {
      const dialog = document.querySelector("#streetFilm");
      const errors = [];
      const bounds = dialog.getBoundingClientRect();
      if (
        dialog.scrollWidth > dialog.clientWidth + 1 ||
        dialog.scrollHeight > dialog.clientHeight + 1
      )
        errors.push(
          "dialog scroll " +
            dialog.scrollWidth +
            "×" +
            dialog.scrollHeight +
            " vs " +
            dialog.clientWidth +
            "×" +
            dialog.clientHeight,
        );
      for (const el of dialog.querySelectorAll(
        "a,button,select,input,#filmPrivacy,#filmStatus",
      )) {
        if (el.hidden) continue;
        const box = el.getBoundingClientRect();
        if (
          !box.width ||
          !box.height ||
          box.left < bounds.left ||
          box.right > bounds.right ||
          box.top < bounds.top ||
          box.bottom > bounds.bottom ||
          !el.contains(
            document.elementFromPoint(
              box.x + box.width / 2,
              box.y + box.height / 2,
            ),
          )
        )
          errors.push(el.id);
      }
      return errors;
    });
    assert.deepEqual(
      issues,
      [],
      width + " × " + height + " " + JSON.stringify(issues),
    );
  }
}
async function run() {
  const channel = process.env.BROWSER_CHANNEL || "chrome";
  const browser = await chromium.launch({ channel });
  try {
    const p = await browser.newPage({
      viewport: { width: 390, height: 844 },
      acceptDownloads: false,
      reducedMotion: "reduce",
    });
    p.setDefaultTimeout(live ? 20000 : 8000);
    const errors = [];
    p.on("request", (r) => {
      if (/^https?:/.test(r.url()) && r.resourceType() !== "document")
        errors.push(r.url());
    });
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text().slice(0, 200));
    });
    await p.addInitScript(() => {
      const draw = CanvasRenderingContext2D.prototype.fillText;
      window.labels = new Set();
      CanvasRenderingContext2D.prototype.fillText = function (msg, ...args) {
        if (document.querySelector("#streetFilm[open]"))
          window.labels.add(String(msg));
        return draw.call(this, msg, ...args);
      };
    });
    await p.goto(url);
    await p.setInputFiles("#zipFiles", {
      name: "personal-archive.zip",
      mimeType: "application/zip",
      buffer: zip([
        [
          "proj/internal-private/secret-dept.js",
          "export const text='DO_NOT_RENDER'",
        ],
        [
          "proj/internal-private/secret-app.js",
          'import {text} from "./secret-dept";\nconsole.log(text)',
        ],
        ["proj/info/data.json", "{}"],
      ]),
    });
    await p.waitForSelector("#tag:has-text('LOCAL ZIP')");
    await p.click("#walkQuick");
    await p.click("#streetFind");
    await p.fill("#streetQuery", "secret-app");
    await p.keyboard.press("Enter");
    await p.waitForSelector("#streetName:has-text('secret-app')");
    const supported = await p.evaluate(
      () => !!window.VideoEncoder && !!window.VideoFrame,
    );
    if (!supported) {
      assert.ok(await p.isHidden("#streetExport"));
      console.log("PASS encoder unavailable, MP4 button hidden");
      return;
    }
    await p.click("#streetExport");
    await p.waitForSelector("#streetFilm[open]");
    assert.equal(await p.inputValue("#filmShape"), "tall");
    assert.equal(await p.isChecked("#filmNames"), false);
    assert.match(await p.textContent("#filmPlan"), /^Tower \d+  →  Tower \d+$/);
    await checkExportLayout(p);
    await p.selectOption("#filmShape", "wide");
    await checkExportLayout(p);
    assert.match(await p.textContent("#filmStatus"), /1920 × 1080/);
    await p.click("#filmRender");
    await p.waitForFunction(
      () => document.querySelector("#filmProgress").value > 0,
    );
    await p.click("#filmRender");
    await p.waitForSelector("#filmStatus:has-text('cancelled')");
    assert.ok(await p.isHidden("#filmDownload"));
    await p.selectOption("#filmShape", "tall");
    await p.selectOption("#filmQuality", "30");
    await p.click("#filmRender");
    await p.waitForFunction(
      () =>
        !document.querySelector("#filmDownload").hidden ||
        /could not|unavailable/.test(
          document.querySelector("#filmStatus").innerText.toLowerCase(),
        ),
      null,
      { timeout: 120000 },
    );
    if (await p.isHidden("#filmDownload")) {
      const status = await p.textContent("#filmStatus");
      assert.match(status, /unavailable|could not/i);
      console.log("Local AVC encoder declined this configuration:", status);
      return;
    }
    await checkExportLayout(p);
    const labels = await p.evaluate(() => [...window.labels].join(" "));
    assert.doesNotMatch(labels, /personal|secret|private|DO_NOT_RENDER/i);
    assert.match(labels, /Tower \d+/);
    const movie = await p.evaluate(async () => {
      const blob = await (
        await fetch(document.querySelector("#filmDownload").href)
      ).blob();
      return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(",")[1]);
        reader.readAsDataURL(blob);
      });
    });
    const buffer = Buffer.from(movie, "base64");
    await inspect(buffer, 720, 1280, 30, 7);
    assert.ok(
      !buffer.includes("secret-dept.js") && !buffer.includes("DO_NOT_RENDER"),
    );
    await p.check("#filmNames");
    assert.match(await p.textContent("#filmPlan"), /secret-app.js/);
    await checkExportLayout(p);
    assert.ok(await p.isHidden("#filmDownload"));
    assert.equal(await p.getAttribute("#filmDownload", "href"), null);
    await p.click("#filmClose");
    await p.waitForFunction(
      () => !document.querySelector("#filmNames").checked,
    );
    await p.click("#streetExport");
    assert.equal(await p.isChecked("#filmNames"), false);
    await p.click("#filmRender");
    await p.keyboard.press("Escape");
    await p.waitForSelector("#streetFilm", { state: "hidden" });
    await p.click("#streetExit");
    assert.ok(await p.isHidden("#filmDownload"));
    assert.deepEqual(errors, []);
    console.log(
      "PASS " +
        channel +
        " in-memory MP4, local names, private captions, cancellation and cleanup",
    );
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
