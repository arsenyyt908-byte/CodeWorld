// The printable HTML is usable without any graphics driver. Probe on the
// actual canvas that Three.js will use, so we create only one context.
const { setupCityTable } = require("../portable-view.mjs");
const canvas = document.createElement("canvas");
let graphics;
try {
  graphics = canvas.getContext("webgl2", {
    alpha: true,
    antialias: true,
    preserveDrawingBuffer: true,
  });
} catch {
  /* browser disallows accelerated graphics */
}
if (graphics) {
  canvas.id = "reportCanvas";
  document.body.append(canvas);
  require("../app.js");
} else {
  const report = JSON.parse(
    document.getElementById("offline-report").textContent,
  );
  if (report.portable) setupCityTable(report);
  const hint = document.getElementById("offlineHelp");
  if (hint)
    hint.textContent =
      "Table view · This browser does not have WebGL 2. You can still read and print the report.";
}
