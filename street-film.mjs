import * as T from "three";
import { streetScene } from "./street-scene.mjs";
import { clamp, distance, yawTo, shortAngle, EYE } from "./street-model.mjs";
import { openMp4 } from "./mp4.mjs";

const $ = (id) => document.getElementById("film" + id);
const two = (n) => String(n).padStart(2, "0");
const mix = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);

// Use only a real path or a forward chain of resolved imports. For a file
// without dependencies the export is a single moving establishing shot.
export function tourFiles(files, current, graph, order, sequence) {
  if (sequence >= 0 && order.length > 1)
    return order.slice(sequence, sequence + 4);
  const route = [current];
  const visible = new Map(files.map((f) => [f.path, f]));
  while (route.length < 4) {
    const following = graph?.nodes
      .get(route.at(-1).path)
      ?.imports.map((f) => visible.get(f.path))
      .find((f) => f && !route.includes(f));
    if (!following) break;
    route.push(following);
  }
  return route;
}
export function tourLabels(files, tour, names) {
  return tour.map((f) =>
    names ? f.path : "Tower " + two(files.indexOf(f) + 1),
  );
}
export function tourSettings(segments, portrait, high) {
  const fps = high ? 60 : 30,
    w = high ? 1920 : 1280,
    h = high ? 1080 : 720;
  const duration = segments === 1 ? 5 : segments * 3.5;
  return {
    fps,
    duration,
    count: duration * fps,
    width: portrait ? h : w,
    height: portrait ? w : h,
  };
}

function shot(map, f, i) {
  const pose = map.entrance(f);
  const s = i % 2 ? -1 : 1;
  const right = { x: Math.cos(pose.yaw), z: -Math.sin(pose.yaw) };
  function offset(side, push) {
    for (let n = 10; n > 0; n--) {
      const t = n / 10;
      const p = {
        x: pose.x + right.x * side * t + (pose.x - f.x) * push * t,
        z: pose.z + right.z * side * t + (pose.z - f.z) * push * t,
      };
      if (map.clear(p.x, p.z) && map.line(p, pose) && map.line(p, f, f))
        return p;
    }
    return pose;
  }
  const from = offset(-s * (i % 3 === 1 ? 1.62 : 1.18), 0.18),
    to = offset(s * (i % 3 === 1 ? 1.32 : 0.64), -0.065);
  const height = clamp(f.h * 0.76 + 0.55, 1.02, 4.2);
  return (t) => {
    const phase = 0.26 * t + 0.74 * ease(t);
    const fromFirst = t <= 0.55;
    const a = fromFirst ? from : pose,
      b = fromFirst ? pose : to;
    const m = fromFirst ? ease(t / 0.55) : ease((t - 0.55) / 0.45);
    const p = { x: mix(a.x, b.x, m), z: mix(a.z, b.z, m) };
    // Start above street level, track past the second entrance, then
    // rise alongside the next tower. Every shot ends on its own file.
    const level =
      i % 3 === 1
        ? 0.09 + 0.115 * Math.sin(phase * Math.PI)
        : i % 3 === 2
          ? 0.03 + 0.88 * phase
          : 1 - phase;
    const y = EYE + height * level;
    const aim = mix(
      Math.min(f.h * 0.48, 0.71),
      Math.min(f.h * 0.68, height * 0.89),
      level,
    );
    p.yaw = pose.yaw + shortAngle(pose.yaw, yawTo(p, f));
    p.pitch = Math.atan2(aim - y, distance(p, f));
    return { ...p, y };
  };
}

function caption(ctx, canvas, w, h, labels, i, t, progress) {
  const portrait = h > w;
  const unit = portrait ? w / 840 : h / 820;
  const width = w / unit,
    height = h / unit;
  ctx.drawImage(canvas, 0, 0, w, h);
  ctx.save();
  ctx.scale(unit, unit);
  const edge = portrait ? 48 : 50;
  const footer = portrait ? height * 0.765 : height - 149;
  const shade = ctx.createLinearGradient(0, 0, 0, height);
  shade.addColorStop(0, "#020916bb");
  shade.addColorStop(0.18, "#02091600");
  shade.addColorStop(portrait ? 0.56 : 0.57, "#02091600");
  shade.addColorStop(portrait ? 0.85 : 0.95, "#04122bf0");
  shade.addColorStop(1, "#030c1bf7");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#80ffda";
  for (const [j, y] of [20, 33, 13].entries()) {
    ctx.fillRect(edge + 10 * j, 64 - y, 7, y);
  }
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.font = "700 29px Segoe UI, sans-serif";
  ctx.fillStyle = "#f1faff";
  ctx.fillText("CodeWorld", edge + 40, 63);
  ctx.font = "600 20px Consolas, monospace";
  ctx.textAlign = "right";
  ctx.fillStyle = "#d6e5fa";
  ctx.fillText(
    "STREET VIEW   " + two(i + 1) + " / " + two(labels.length),
    width - edge,
    62,
  );
  ctx.textAlign = "left";
  ctx.globalAlpha = i === 0 ? 1 : clamp(t * 14, 0, 1);
  const label = labels[i],
    cut = label.lastIndexOf("/") + 1;
  const max = width - edge * 2;
  const shift = 10 * (1 - ease(clamp(t * 5, 0, 1)));
  ctx.fillStyle = "#94ffdb";
  ctx.font = "600 23px Consolas, monospace";
  ctx.fillText(
    label.slice(0, cut) || "CODE CITY",
    edge,
    footer - 22 + shift,
    max,
  );
  ctx.fillStyle = "#fff";
  ctx.font = "650 55px Segoe UI, sans-serif";
  ctx.fillText(label.slice(cut), edge, footer + 39 + shift, max);
  if (i + 1 < labels.length) {
    ctx.font = "500 24px Segoe UI, sans-serif";
    ctx.fillStyle = "#c5dbee";
    ctx.fillText(
      "Next    →    " + labels[i + 1].split("/").at(-1),
      edge,
      footer + 80 + shift,
      max,
    );
  }
  ctx.globalAlpha = 1;
  const bar = portrait ? height - 85 : height - 8;
  ctx.fillStyle = "#18314d";
  ctx.fillRect(0, bar, width, 6);
  ctx.fillStyle = "#79ffcf";
  ctx.fillRect(0, bar, width * progress, 6);
  const dip = Math.max(
    i > 0 ? 1 - t * 16 : 0,
    i < labels.length - 1 ? (t - 0.935) / 0.065 : 0,
  );
  if (dip > 0) {
    ctx.globalAlpha = clamp(dip, 0, 1) * 0.88;
    ctx.fillStyle = "#050d1d";
    ctx.fillRect(0, 0, width, height);
  }
  ctx.restore();
}

export function setupStreetFilm({ files, blocks, span, map, getShot }) {
  const dialog = document.getElementById("streetFilm");
  let renderer, world, route, poses, labels, theme, url, controller, loading;
  const preview = $("Preview"),
    ctx = preview.getContext("2d", { alpha: false });
  const controls = [$("Names"), $("Shape"), $("Quality")];
  const format = () =>
    tourSettings(
      route.length,
      $("Shape").value === "tall",
      $("Quality").value === "60",
    );
  const ready =
    typeof openMp4 === "function" &&
    typeof VideoEncoder === "function" &&
    typeof VideoFrame === "function";
  function clearLink() {
    if (url) URL.revokeObjectURL(url);
    url = null;
    $("Download").hidden = true;
    $("Download").removeAttribute("href");
  }
  function cleanup() {
    controller?.abort();
    controller = null;
    clearLink();
    world?.dispose();
    world = null;
    renderer?.dispose();
    renderer?.forceContextLoss();
    renderer = null;
    route = poses = labels = theme = null;
    $("Names").checked = false;
    $("Plan").textContent = $("Status").textContent = "";
    preview.width = preview.height = 1;
    busy(false);
  }
  function busy(value) {
    loading = value;
    for (const c of controls) c.disabled = value;
    $("Progress").hidden = !value;
    $("Render").textContent = value ? "Cancel" : "Render MP4";
  }
  function paint(target, w, h, progress) {
    const exact = progress * route.length;
    const i = Math.min(route.length - 1, Math.floor(exact)),
      t = exact - i;
    const current = poses[i](t);
    if (world.last !== i) {
      world.select(world.tour[i]);
      world.last = i;
    }
    const day =
      theme.light === "Cycle"
        ? 0.5 - 0.5 * Math.cos(progress * Math.PI * 2)
        : Number(theme.light === "Day");
    world.look(current, current.y - EYE, w / h);
    world.render(
      current,
      progress * format().duration,
      day,
      theme.weather,
      theme.traffic,
      null,
    );
    caption(target, renderer.domElement, w, h, labels, i, t, progress);
  }
  function describe() {
    if (loading || !dialog.open) return;
    clearLink();
    const names = $("Names").checked;
    labels = tourLabels(files, route, names);
    $("Privacy").textContent = names
      ? "File paths appear in this video. Source text and other windows stay out of the recording."
      : "Names are replaced by numbers. Building sizes and layout can still identify a project.";
    const config = format();
    $("Plan").textContent = labels
      .map((s) => s.split("/").at(-1))
      .join("  →  ");
    $("Status").textContent =
      config.width +
      " × " +
      config.height +
      "  ·  " +
      config.fps +
      " fps  ·  " +
      config.duration +
      " s  ·  Silent";
    $("Progress").value = 0;
    preview.width = config.width > config.height ? 640 : 360;
    preview.height = config.width > config.height ? 360 : 640;
    if (!renderer) return;
    const ids = new Map(route.map((f, i) => [f, i]));
    // Retain only geometry, colors and explicitly selected labels. Neither
    // source nor the project name is passed to the offscreen renderer.
    const safe = files.map((f) => ({
      x: f.x,
      z: f.z,
      h: f.h,
      color: f.color,
      path: ids.has(f) ? labels[ids.get(f)] : "",
    }));
    world?.dispose();
    renderer.setSize(preview.width, preview.height, false);
    world = streetScene({
      files: safe,
      blocks,
      span,
      start: poses[0](0),
      renderer,
    });
    world.tour = route.map((f) => safe[files.indexOf(f)]);
    paint(ctx, preview.width, preview.height, 0.79 / route.length);
  }
  function open() {
    if (!ready || dialog.open) return;
    const shotInfo = getShot();
    route = shotInfo.route;
    theme = shotInfo;
    poses = route.map((f, i) => shot(map, f, i));
    $("Names").checked = !!theme.showNames;
    $("Shape").value = innerHeight > innerWidth ? "tall" : "wide";
    $("Quality").value = "60";
    dialog.showModal();
    try {
      renderer = new T.WebGLRenderer({
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true,
      });
      describe();
      $("Render").disabled = false;
    } catch {
      $("Render").disabled = true;
      $("Status").textContent =
        "Could not prepare the preview. Close other WebGL tabs and try again.";
    }
  }
  async function render() {
    if (loading) {
      controller?.abort();
      return;
    }
    clearLink();
    const job = new AbortController(),
      { signal } = job;
    controller = job;
    const { count, width, height, fps } = format();
    const surface = document.createElement("canvas");
    surface.width = width;
    surface.height = height;
    const context = surface.getContext("2d", { alpha: false });
    busy(true);
    $("Status").textContent = "Preparing encoder…";
    $("Progress").value = 0;
    try {
      const encoder = await openMp4(surface, fps, signal);
      signal.throwIfAborted();
      renderer.setSize(width, height, false);
      for (let i = 0; i < count; i++) {
        signal.throwIfAborted();
        if (renderer.getContext().isContextLost())
          throw Error("Rendering stopped");
        paint(context, width, height, i / (count - 1));
        await encoder.add(i);
        signal.throwIfAborted();
        if (i % 4 === 0 || i === count - 1) {
          ctx.drawImage(surface, 0, 0, preview.width, preview.height);
          $("Progress").value = (i + 1) / count;
          $("Status").textContent =
            "Rendering  ·  " + (i + 1) + " / " + count + " frames";
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
      }
      signal.throwIfAborted();
      const blob = await encoder.finish();
      signal.throwIfAborted();
      url = URL.createObjectURL(blob);
      $("Download").href = url;
      $("Download").hidden = false;
      $("Status").textContent =
        "Ready  ·  " +
        width +
        " × " +
        height +
        "  ·  " +
        fps +
        " fps  ·  " +
        (blob.size / 1e6).toFixed(1) +
        " MB";
      $("Download").focus();
    } catch {
      if (controller !== job) return;
      const cancelled = signal.aborted;
      if (!cancelled) job.abort();
      $("Status").textContent = cancelled
        ? "Export cancelled."
        : fps === 60
          ? "Could not encode 1080p. Try 720p or another browser."
          : "MP4 export is unavailable on this device.";
    } finally {
      surface.width = surface.height = 1;
      if (controller === job) {
        controller = null;
        busy(false);
        renderer?.setSize(preview.width, preview.height, false);
      }
    }
  }
  const lifetime = new AbortController();
  const listen = (el, type, fn) =>
    el.addEventListener(type, fn, { signal: lifetime.signal });
  for (const c of controls) listen(c, "change", describe);
  listen($("Close"), "click", () => dialog.close());
  listen(dialog, "close", () => {
    if (!dialog.open) cleanup();
  });
  listen($("Render"), "click", render);
  return {
    ready,
    open,
    get active() {
      return dialog.open;
    },
    dispose() {
      lifetime.abort();
      if (dialog.open) dialog.close();
      cleanup();
    },
  };
}
