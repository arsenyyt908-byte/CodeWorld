import * as T from "three";
import { MAX_LINKS } from "./data.mjs";

const origin = new T.Color(0xffbc42),
  direct = new T.Color(0x36f4dc),
  indirect = new T.Color(0xad82ff),
  dim = new T.Color(0x244269);
const roof = (f) => new T.Vector3(f.x, f.h + 0.08, f.z);

function arc(a, b, lift) {
  const from = roof(a),
    to = roof(b),
    mid = from.clone().lerp(to, 0.5);
  mid.y = Math.max(from.y, to.y) + lift;
  return new T.QuadraticBezierCurve3(from, mid, to);
}

export function overviewArcs(graph) {
  if (!graph?.edges) return;
  const links = [];
  for (const { file, imports } of graph.nodes.values()) {
    for (const dest of imports) {
      const points = arc(file, dest, 3).getPoints(14);
      for (let i = 1; i < points.length; i++)
        links.push(points[i - 1], points[i]);
      if (links.length / 28 === MAX_LINKS) break;
    }
    if (links.length / 28 === MAX_LINKS) break;
  }
  return new T.LineSegments(
    new T.BufferGeometry().setFromPoints(links),
    new T.LineBasicMaterial({
      color: 0xffcf66,
      transparent: true,
      opacity: 0.62,
    }),
  );
}

// Only the focused route gets solid curves. Overview geometry is one
// batched line buffer. The search itself is independent of the draw cap.
export function highlight(scene, mesh, files, graph, tree, path, chosen) {
  const group = new T.Group(),
    attr = mesh.geometry.getAttribute("hue");
  const saved = attr.array.slice();
  const file = (key) => graph.nodes.get(key).file;
  const route = path.length > 0;
  const original = route && mesh.instanceMatrix.array.slice();
  const visible = route ? new Set(path) : new Set(tree.depth.keys());
  const bounds = [...visible].map(file);
  const pins = [],
    host = document.querySelector("#tracePins");
  const curves = [],
    points = [],
    colors = [];
  const solid = route && path.length <= 40;
  const sources = route ? path.slice(1) : tree.results;
  const focus = route ? path.at(-1) : tree.start;
  const highlightColor = (p) =>
    p === focus
      ? origin
      : (route ? p === path[0] : tree.depth.get(p) === 1)
        ? direct
        : indirect;
  files.forEach((f, i) => {
    attr.setXYZ(i, ...(visible.has(f.path) ? highlightColor(f.path) : dim));
    // Keep the city footprint and the picking geometry in sync. Only
    // buildings outside a selected path recede to street level.
    if (route && !visible.has(f.path)) {
      const h = Math.min(0.65, f.h * 0.3);
      mesh.instanceMatrix.array[i * 16 + 5] = h;
      mesh.instanceMatrix.array[i * 16 + 13] = h * 0.5;
    }
  });
  if (route) mesh.instanceMatrix.needsUpdate = true;
  attr.needsUpdate = true;
  for (let i = 0; i < Math.min(sources.length, MAX_LINKS); i++) {
    const key = sources[i],
      parent = route ? path[i] : tree.parents.get(key);
    const from = file(parent),
      to = file(key);
    const distance = Math.hypot(to.x - from.x, to.z - from.z);
    const lift = (solid ? 3.5 : 1.8) + Math.min(distance * 0.45, 18);
    const curve = arc(from, to, lift);
    if (solid) {
      const radius = Math.max(0.042, Math.min(0.115, distance * 0.006));
      const tube = new T.Mesh(
        new T.TubeGeometry(curve, 40, radius, 6, false),
        new T.MeshBasicMaterial({
          color: 0x65f2ff,
          transparent: true,
          opacity: 0.95,
        }),
      );
      tube.renderOrder = 2;
      group.add(tube);
      curves.push(curve);
    } else {
      const color = route ? direct : highlightColor(key);
      const samples = curve.getPoints(16);
      for (let j = 1; j < samples.length; j++) {
        points.push(samples[j - 1], samples[j]);
        colors.push(...color, ...color);
      }
    }
    // Include the arc apex in the camera fit, even for flat projects.
    const top = curve.getPoint(0.5);
    bounds.push({ x: top.x, z: top.z, h: Math.max(top.y, from.h, to.h) + 0.6 });
  }
  if (points.length) {
    const geometry = new T.BufferGeometry().setFromPoints(points);
    geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    group.add(
      new T.LineSegments(
        geometry,
        new T.LineBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity: route ? 0.9 : 0.53,
          depthWrite: false,
        }),
      ),
    );
  }
  const pulses = [];
  for (const curve of curves) {
    const pulse = new T.Mesh(
      new T.SphereGeometry(0.142, 9, 7),
      new T.MeshBasicMaterial({ color: 0xfcffda }),
    );
    pulse.renderOrder = 3;
    pulse.position.copy(curve.v0);
    pulses.push(pulse);
    group.add(pulse);
  }
  scene.add(group);
  host.replaceChildren();
  {
    const marked = !route
      ? [tree.start]
      : path.length <= 24
        ? visible
        : new Set([path[0], path.at(-1)]);
    for (const key of marked) {
      const f = file(key);
      const label = document.createElement("span");
      label.textContent = route
        ? path.length <= 24
          ? path.indexOf(key) + 1
          : key === path[0]
            ? "A"
            : "B"
        : "★";
      label.className =
        key === focus
          ? "traceOrigin"
          : key === path[0]
            ? "traceDirect"
            : "traceIndirect";
      host.append(label);
      pins.push({ node: label, file: f, pos: roof(f) });
    }
  }
  const projected = new T.Vector3();
  function labels(camera, width, height, size = 24) {
    const placed = [];
    return pins.map(({ node, pos }) => {
      projected.copy(pos).project(camera);
      const ax = (projected.x + 1) * width * 0.5;
      const ay = (1 - projected.y) * height * 0.5;
      let x = ax,
        y = ay - size * 0.89;
      const hidden =
        Math.abs(projected.z) > 1 ||
        ax < 0 ||
        ax > width ||
        ay < 0 ||
        ay > height;
      if (!hidden) {
        for (
          let i = 0;
          i < 90 &&
          placed.some(
            (p) => Math.abs(p.x - x) < size + 1 && Math.abs(p.y - y) < size + 1,
          );
          i++
        ) {
          const step = i % 3;
          x = ax + (step === 0 ? -size - 3 : step === 1 ? size + 3 : 0);
          if (step === 2) y -= size + 2;
          x = Math.max(size / 2, Math.min(width - size / 2, x));
        }
        placed.push({ x, y });
      }
      return { node, hidden, x, y, ax, ay };
    });
  }
  function mark(key) {
    for (const pin of pins)
      pin.node.classList.toggle("on", pin.file.path === key);
  }
  mark(chosen);
  return {
    bounds,
    mark,
    labels,
    animate(time, enabled) {
      for (let i = 0; i < pulses.length; i++) {
        pulses[i].visible = enabled;
        if (enabled)
          curves[i].getPoint((time * 0.55 + i * 0.2) % 1, pulses[i].position);
      }
    },
    project(camera) {
      for (const { node, x, y, ax, ay, hidden } of labels(
        camera,
        innerWidth,
        innerHeight,
      )) {
        node.hidden = hidden;
        if (hidden) continue;
        node.style.setProperty(
          "--reach",
          Math.round(Math.hypot(ay - y, ax - x) - 12) + "px",
        );
        node.style.setProperty("--angle", Math.atan2(x - ax, ay - y) + "rad");
        node.style.transform =
          "translate(" +
          Math.round(x - 12) +
          "px," +
          Math.round(y - 12) +
          "px)";
      }
    },
    dispose() {
      if (original) {
        mesh.instanceMatrix.array.set(original);
        mesh.instanceMatrix.needsUpdate = true;
      }
      attr.array.set(saved);
      attr.needsUpdate = true;
      scene.remove(group);
      group.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose();
      });
      host.replaceChildren();
    },
  };
}
