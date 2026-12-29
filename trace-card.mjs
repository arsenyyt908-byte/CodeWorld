import { Vector2 } from "three";

// Render once at a known pixel size. DOM panels, the user's viewport and
// their pixel ratio should not affect the exported route.
export function traceCard(renderer, scene, camera, target, fit, overlay, data) {
  const { walk, path, city, cyclic, snapshot } = data;
  const output = document.createElement("canvas");
  output.width = 1920;
  output.height = 1080;
  const ctx = output.getContext("2d");
  const width = 1260,
    height = 810;
  const card = camera.clone();
  card.clearViewOffset();
  card.aspect = width / height;
  const distance = fit(card, target, { x: 0.9, y: 0.82 }, overlay.bounds);
  card.position
    .copy(target)
    .addScaledVector(camera.getWorldDirection(target.clone()), -distance);
  card.far = Math.max(3000, distance * 3);
  card.updateProjectionMatrix();
  const bg = ctx.createLinearGradient(0, 0, 1100, 1080);
  bg.addColorStop(0, "#152848");
  bg.addColorStop(1, "#060f22");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1920, 1080);
  const old = renderer.getSize(new Vector2());
  const ratio = renderer.getPixelRatio();
  try {
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    renderer.render(scene, card);
    ctx.drawImage(renderer.domElement, 0, 170);
  } finally {
    renderer.setPixelRatio(ratio);
    renderer.setSize(old.x, old.y, false);
    renderer.render(scene, camera);
  }

  const mint = "#68f5df",
    purple = "#bf9bff",
    amber = "#ffcd68",
    dim = "#a9bfdc";
  function text(
    value,
    x,
    y,
    size,
    color,
    maxWidth,
    weight = 600,
    mono = false,
  ) {
    ctx.font =
      weight +
      " " +
      size +
      "px " +
      (mono ? "Consolas,monospace" : '"Segoe UI", sans-serif');
    if (maxWidth && ctx.measureText(value).width > maxWidth) {
      const chars = Array.from(value);
      let lo = 0,
        hi = chars.length;
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        if (ctx.measureText("…" + chars.slice(mid).join("")).width > maxWidth)
          lo = mid + 1;
        else hi = mid;
      }
      value = "…" + chars.slice(lo).join("");
    }
    ctx.fillStyle = color;
    ctx.fillText(value, x, y);
  }
  const dot = (x, y, color, label) => {
    ctx.beginPath();
    ctx.arc(x, y, 18, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.textAlign = "center";
    text(
      label,
      x,
      y + (label.length > 2 ? 5 : 7),
      label.length > 3 ? 12 : label.length > 2 ? 15 : 20,
      "#071023",
      null,
      700,
    );
    ctx.textAlign = "left";
  };
  for (const { node, hidden, x, y, ax, ay } of overlay.labels(
    card,
    width,
    height,
    36,
  )) {
    if (hidden) continue;
    const color = node.classList.contains("traceDirect")
      ? mint
      : node.classList.contains("traceOrigin")
        ? amber
        : purple;
    ctx.beginPath();
    ctx.moveTo(ax, ay + 170);
    ctx.lineTo(x, y + 170);
    ctx.lineWidth = 2;
    ctx.strokeStyle = color;
    ctx.stroke();
    dot(x, y + 170, color, node.textContent);
  }
  // Feather both edges of the 3D render into the title and footer.
  for (const [y, dy, color] of [
    [170, 65, "#122442"],
    [980, -72, "#09142a"],
  ]) {
    const fade = ctx.createLinearGradient(0, y, 0, y + dy);
    fade.addColorStop(0, color);
    fade.addColorStop(1, color + "00");
    ctx.fillStyle = fade;
    ctx.fillRect(0, y, width, dy);
  }
  const route = path.length > 0;
  const caption = route
    ? cyclic
      ? "Import cycle"
      : "Shortest import path"
    : walk.direction === "users"
      ? "Files that depend on"
      : "Files imported by";
  text("CodeWorld", 55, 63, 34, mint);
  text(city.name, 258, 63, 28, dim, 930, 500, true);
  text(
    caption + "  /  " + walk.start.split("/").at(-1),
    55,
    135,
    47,
    "#f0f6ff",
    1150,
    700,
  );
  text(
    snapshot
      ? "Change impact  ·  " + snapshot
      : city.demo
        ? "Express  ·  " + city.treeId.slice(0, 7)
        : "Local project",
    55,
    1032,
    25,
    dim,
  );
  text(
    "Static imports  /  visible files only",
    660,
    1032,
    23,
    dim,
    570,
    400,
    true,
  );
  ctx.fillStyle = "#081328";
  ctx.fillRect(width, 0, 660, 1080);
  ctx.fillStyle = "#2a4160";
  ctx.fillRect(width, 0, 2, 1080);
  const x = 1310;
  text(
    route ? "IMPORT ORDER" : walk.direction === "users" ? "USED BY" : "IMPORTS",
    x,
    78,
    25,
    mint,
    560,
    600,
    true,
  );
  const total = route ? path.length - 1 : walk.results.length;
  text(
    total.toLocaleString("en") +
      " " +
      (route ? "hop" : "file") +
      (total === 1 ? "" : "s"),
    x,
    156,
    58,
    "#f6faff",
    565,
    700,
  );
  text(
    route
      ? cyclic
        ? "Returns to the starting file"
        : "Each file imports the next"
      : walk.direct + " direct  ·  " + walk.indirect + " indirect",
    x,
    211,
    27,
    dim,
    555,
    500,
  );
  let rows = route ? path : walk.results;
  const clipped = rows.length > 8;
  if (clipped)
    rows = route
      ? [...rows.slice(0, 4), null, ...rows.slice(-3)]
      : [...rows.slice(0, 7), null];
  rows.forEach((entry, i) => {
    const y = 298 + i * 98;
    if (entry === null) {
      text(
        "+ " + (total + (route ? 1 : 0) - 7).toLocaleString("en") + " more",
        x + 64,
        y + 5,
        25,
        dim,
      );
      return;
    }
    const n = !route
      ? walk.depth.get(entry)
      : clipped && i > 4
        ? path.length - 7 + i
        : i + 1;
    const color = route
      ? n === 1
        ? mint
        : n === path.length
          ? amber
          : purple
      : n === 1
        ? mint
        : purple;
    dot(x + 16, y, color, cyclic && n === path.length ? "1" : String(n));
    const slash = entry.lastIndexOf("/") + 1;
    text(entry.slice(slash), x + 59, y - 1, 27, "#f1f6ff", 483, 600);
    text(
      entry.slice(0, slash) || "Project root",
      x + 59,
      y + 30,
      21,
      dim,
      483,
      400,
      true,
    );
  });
  return output;
}
