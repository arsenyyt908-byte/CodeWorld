// Keep a single static, in-memory atlas. Only the marker, trail and
// viewport are redrawn while moving. The same transform picks destinations.
export function streetAtlas(button, files, blocks, span) {
  const atlas = document.createElement("canvas"),
    view = document.createElement("canvas");
  const world = Math.max(6.4, span * 1.16);
  const size =
    (atlas.width =
    atlas.height =
      Math.min(1600, Math.max(640, Math.ceil(world * 13))));
  const g = atlas.getContext("2d", { alpha: false });
  const s = size / world;
  g.fillStyle = "#07162a";
  g.fillRect(0, 0, size, size);
  g.translate(size / 2, size / 2);
  g.scale(s, s);
  for (const b of blocks) {
    g.fillStyle = "#192e44";
    g.fillRect(b.x + 0.36, b.z + 0.36, b.w - 0.72, b.d - 0.72);
    g.strokeStyle = "#39536a";
    g.lineWidth = 0.048;
    g.strokeRect(b.x, b.z, b.w, b.d);
  }
  g.globalAlpha = 0.78;
  for (const f of files) {
    g.fillStyle = "#" + f.color.getHexString();
    g.fillRect(f.x - 0.565, f.z - 0.565, 1.13, 1.13);
  }
  view.width = view.height = 400;
  view.setAttribute("aria-hidden", "true");
  button.replaceChildren(view);
  const ctx = view.getContext("2d", { alpha: false });
  let cx = 0,
    cz = 0,
    scale = 400 / world;
  function draw(p, selected, links, trip, zoom) {
    const radius = zoom ? Math.min(world * 0.28, 6.5) : world / 2;
    scale = 200 / radius;
    cx = zoom ? p.x : 0;
    cz = zoom ? p.z : 0;
    const x = (v) => 200 + (v.x - cx) * scale,
      z = (v) => 200 + (v.z - cz) * scale;
    ctx.fillStyle = "#081427";
    ctx.fillRect(0, 0, 400, 400);
    ctx.globalAlpha = 0.87;
    ctx.drawImage(
      atlas,
      200 - (world / 2 + cx) * scale,
      200 - (world / 2 + cz) * scale,
      world * scale,
      world * scale,
    );
    ctx.globalAlpha = 1;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const path = (arr, color, w) => {
      if (!arr?.length) return;
      ctx.beginPath();
      arr.forEach((f, i) =>
        i ? ctx.lineTo(x(f), z(f)) : ctx.moveTo(x(f), z(f)),
      );
      ctx.lineWidth = w;
      ctx.strokeStyle = color;
      ctx.stroke();
    };
    if (!trip)
      for (const f of links.slice(0, 24)) path([selected, f], "#ffdfa499", 2.5);
    if (trip) {
      path(trip.points, "#071321", 11);
      path(trip.points, "#8ffff0", 6);
    }
    const mark = trip?.file || selected;
    const half = Math.max(8, scale * 0.65);
    ctx.lineWidth = 7;
    ctx.strokeStyle = "#122139";
    ctx.strokeRect(x(mark) - half, z(mark) - half, half * 2, half * 2);
    ctx.strokeStyle = "#ffdb79";
    ctx.lineWidth = 4;
    ctx.strokeRect(x(mark) - half, z(mark) - half, half * 2, half * 2);
    ctx.save();
    ctx.translate(x(p), z(p));
    ctx.rotate(-p.yaw);
    const cone = ctx.createLinearGradient(0, 0, 0, -92);
    cone.addColorStop(0, "#ffffff8a");
    cone.addColorStop(1, "#b2faee03");
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-74, -92);
    ctx.lineTo(74, -92);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, -17);
    ctx.lineTo(11, 13);
    ctx.lineTo(0, 9);
    ctx.lineTo(-11, 13);
    ctx.closePath();
    ctx.strokeStyle = "#07202a";
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.restore();
  }
  function pick(x, y) {
    const rect = view.getBoundingClientRect();
    const point = {
      x: cx + (((x - rect.left) * 400) / rect.width - 200) / scale,
      z: cz + (((y - rect.top) * 400) / rect.height - 200) / scale,
    };
    let nearest,
      d = Math.max(0.88, 30 / scale);
    for (const f of files) {
      const v = Math.hypot(point.x - f.x, point.z - f.z);
      if (v < d) {
        nearest = f;
        d = v;
      }
    }
    return nearest;
  }
  return {
    draw,
    pick,
    dispose() {
      button.replaceChildren();
      atlas.width = atlas.height = view.width = view.height = 0;
    },
  };
}
