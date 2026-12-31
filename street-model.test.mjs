import test from "node:test";
import assert from "node:assert/strict";
import {
  streetMap,
  journey,
  pedestrian,
  distance,
  shortAngle,
  EYE,
} from "./street-model.mjs";
const grid = (side, spacing = 1.6) =>
  Array.from({ length: side ** 2 }, (_, i) => ({
    path: "src/file" + i + ".js",
    x: ((i % side) - (side - 1) / 2) * spacing,
    z: (Math.floor(i / side) - (side - 1) / 2) * spacing,
    h: 0.42 + (i % 21) * 0.24,
  }));
const equal = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + " != " + b);
test("All entrances in a dense block aim at the intended tower", () => {
  for (const space of [1.6, 2.368]) {
    const files = grid(10, space);
    const map = streetMap(files, 10 * space + 1.5);
    for (const f of files) {
      const p = map.entrance(f);
      assert.ok(p && map.clear(p.x, p.z), f.path);
      const ray = {
        x: -Math.sin(p.yaw) * Math.cos(p.pitch),
        z: -Math.cos(p.yaw) * Math.cos(p.pitch),
        y: Math.sin(p.pitch),
      };
      assert.equal(map.pick({ ...p, y: EYE }, ray), f);
    }
  }
});
test("A hundred routes stay outside every building, including at corners", () => {
  const files = grid(10),
    map = streetMap(files, 17.5);
  const a = map.entrance(files[0]);
  for (const f of files) {
    const b = map.entrance(f, a),
      points = map.path(a, b);
    assert.ok(points, f.path);
    for (let j = 1; j < points.length; j++)
      assert.ok(map.line(points[j - 1], points[j]));
    const drive = journey(points);
    assert.deepEqual(drive.pose(0), a);
    assert.deepEqual(drive.pose(drive.duration), b);
    for (let i = 0; i < 65; i++) {
      const p = drive.pose((drive.duration * i) / 64);
      assert.ok(map.clear(p.x, p.z), f.path);
      assert.ok(Number.isFinite(p.yaw + p.pitch));
    }
  }
});
test("A dense row blocks a straight route and a wall cannot be crossed by a long frame", () => {
  const m = streetMap([{ x: 0, z: 0, h: 3 }], 8);
  const a = { x: -2, z: 0 },
    b = { x: 2, z: 0 };
  assert.equal(m.line(a, b), false);
  assert.ok(m.path(a, b).length > 2);
  assert.equal(m.path(a, { x: 0, z: 0 }), null);
  const p = { ...a };
  m.slide(p, 5, 0);
  assert.ok(p.x < -0.67 && m.clear(p.x, p.z));
  m.slide(p, 0, -10);
  assert.ok(p.z >= -m.bound);
});
test("Acceleration, damping and diagonal speed are independent of refresh rate", () => {
  const m = streetMap([], 40);
  const run = (fps, side = 0, fast = false) => {
    const p = { x: 0, z: 0, yaw: 0 },
      w = pedestrian(m, p);
    for (let i = 0; i < fps; i++) w.update(1, side, fast, 1 / fps);
    for (let i = 0; i < fps; i++) w.update(0, 0, false, 1 / fps);
    w.reset();
    const before = { ...p };
    w.update(0, 0, false, 0.1);
    assert.deepEqual(p, before);
    return distance(p, { x: 0, z: 0 });
  };
  const ref = run(60);
  for (const fps of [30, 60, 144]) {
    assert.ok(Math.abs(run(fps) - ref) < 0.00001);
    assert.ok(Math.abs(run(fps, 1) - ref) < 0.00001);
    assert.ok(Math.abs(run(fps, 0, true) - ref * 2) < 0.00001);
  }
});
test("Picking handles near walls, looking over small towers and clipping the ground", () => {
  const low = { x: 0, z: 0, h: 0.5 },
    high = { x: 0, z: -3, h: 7 };
  const m = streetMap([high, low], 9),
    p = { x: 0, y: EYE, z: 2 };
  assert.equal(m.pick(p, { x: 0, y: 0, z: -1 }), low);
  assert.equal(m.pick(p, { x: 0, y: 0.3, z: -1 }), high);
  assert.equal(m.pick(p, { x: 0, y: -0.7, z: -1 }), undefined);
  assert.equal(m.pick({ x: 0, y: 1, z: 0 }, { x: 0, y: -1, z: 0 }), low);
  assert.equal(m.pick(p, { x: 0, y: 0, z: -1 }, 0.4), undefined);
});
test("Angles cross the seam by the shortest turn and stationary visits remain finite", () => {
  equal(shortAngle(Math.PI - 0.1, -Math.PI + 0.1), 0.2);
  const p = { x: 1, z: 2, yaw: 0, pitch: 0 },
    q = { ...p, yaw: Math.PI * 0.5 };
  const j = journey([p, q]);
  assert.equal(j.total, 0);
  assert.ok(Number.isFinite(j.pose(j.duration / 2).yaw));
  assert.deepEqual(j.pose(j.duration), q);
});
test("A large street map can resolve nearby files at the far edge without moving the files", () => {
  const data = grid(92, 2.368),
    f = data.at(-1),
    copy = { ...f };
  const map = streetMap(data, 222);
  const a = map.entrance(f),
    b = map.entrance(data[data.length - 93], a);
  assert.ok(map.path(a, b));
  assert.deepEqual(f, copy);
});
