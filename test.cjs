const { chromium } = require("playwright-core"),
  assert = require("node:assert");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    let p = await browser.newPage({ viewport: { width: 1280, height: 760 } });
    p.on("pageerror", console.error);
    p.on("console", (m) => console.log(m.text().slice(0, 350)));
    await p.goto(
      require("url").pathToFileURL(require("path").resolve("dist/index.html"))
        .href,
    );
    await p.waitForSelector("canvas", { timeout: 5000 });
    await p.waitForTimeout(700);
    await p.screenshot({ path: "preview.png" });
    console.log(await p.innerText("#stats"));
    await Promise.all([p.waitForEvent("download"), p.click("#save")]);
    await p.selectOption("#theme", { index: 2 });
    await p.fill("#url", "expressjs/express");
    await p.click("form button");
    await p.waitForTimeout(2200);
    console.log("api", await p.innerText("#note"));
    await p.click("#history");
    await p.waitForTimeout(2000);
    console.log(
      "history",
      await p.locator("#versions option").count(),
      await p.innerText("#note"),
    );
    await p.setInputFiles("#files", require("path").resolve("fixture"));
    await p.waitForTimeout(400);
    console.log(await p.innerText("#stats"));
    assert.match(await p.innerText("#stats"), /1 imports?/);
  } finally {
    await browser.close();
  }
})();
