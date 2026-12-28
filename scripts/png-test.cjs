// Exercise the real export and inspect the blob before the browser starts
// a file download. This hook runs only inside the isolated test page.
module.exports = async function capturedPng(page, selector) {
  await page.evaluate(() => {
    const original = HTMLAnchorElement.prototype.click;
    window.capturedPng = null;
    HTMLAnchorElement.prototype.click = function () {
      if (!this.download.endsWith(".png") || !this.href.startsWith("blob:"))
        return original.call(this);
      HTMLAnchorElement.prototype.click = original;
      const name = this.download;
      window.capturedPng = fetch(this.href)
        .then((response) => response.arrayBuffer())
        .then((bytes) => {
          const data = new DataView(bytes);
          return {
            name,
            magic: data.getUint32(0),
            width: data.getUint32(16),
            height: data.getUint32(20),
            size: data.byteLength,
          };
        });
    };
  });
  await page.click(selector);
  await page.waitForFunction(() => !!window.capturedPng);
  return page.evaluate(() => window.capturedPng);
};
