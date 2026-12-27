import test from "node:test";
import assert from "node:assert/strict";
import { PerspectiveCamera, Vector3 } from "three";
import { revision, diffTrees } from "./comparison.mjs";
import { flightModel, guidedFlight } from "./flight.mjs";
import sample from "./comparison-demo.json" with { type: "json" };
import history from "./timeline.json" with { type: "json" };

const id = (c) => c.repeat(40);
const file = (path, sha = "a", size = 5, mode = "100644") => ({
  path,
  type: "blob",
  sha: id(sha),
  size,
  mode,
});
const snapshot = (...tree) => ({ label: "HEAD", sha: id("d"), tree });
test("compare Git identity, modes and zero-byte files at the two tips", () => {
  const base = snapshot(
    file("readme"),
    file("src/util.lua", "a", 0),
    file("lib"),
    file("mode"),
    file("same"),
  );
  const head = snapshot(
    file("README"),
    file("lib", "b"),
    file("mode", "a", 5, "100755"),
    file("same"),
  );
  const diff = diffTrees(base, head);
  assert.deepEqual(diff.comparison.counts, {
    added: 1,
    modified: 2,
    removed: 2,
    unchanged: 1,
  });
  assert.deepEqual(
    diff.files.find((f) => f.path === "src/util.lua"),
    {
      path: "src/util.lua",
      status: "removed",
      before: 0,
      after: null,
      size: 0,
    },
  );
  assert.equal(diff.files.find((f) => f.path === "lib").status, "modified");
  assert.equal(diff.files.find((f) => f.path === "mode").status, "modified");
  assert.equal(diffTrees(head, base).comparison.counts.added, 2);
  assert.equal(diffTrees(snapshot(), head).comparison.counts.added, 4);
  assert(!JSON.stringify(diff.files).includes(id("a")));
});
test("reject truncated, unidentifiable, duplicate or oversize trees", () => {
  const b = snapshot(file("b"));
  for (const a of [
    { ...b, truncated: true },
    snapshot(file("a"), file("a")),
    snapshot(file("a", "")),
    snapshot(file("a", "a", -1)),
    snapshot({ ...file("a"), sha: "1" }),
    snapshot(...Array.from({ length: 3500 }, (_, i) => file("x" + i))),
  ])
    assert.throws(() => diffTrees(a, b));
  assert.throws(() => diffTrees(snapshot(), snapshot()));
  assert.equal(diffTrees(b, b).comparison.counts.unchanged, 1);
});
test("allow tags, Unicode, nested refs and the local parent shortcut", () => {
  for (const value of [
    "trunk",
    "experimental/v2",
    "проба/ветка",
    "v1.7.0",
    id("b"),
    "HEAD~1",
  ])
    assert.equal(revision(value), value);
  for (const value of [
    undefined,
    42,
    "",
    " ",
    "--option",
    "a/b..c",
    "a[",
    "a:b",
    "A^",
    "a\\b",
    "bad name",
    "HEAD~2:demo.json",
    "@{upstream}",
    "/ref",
    "ab//cd",
    "a*b",
  ])
    assert.throws(() => revision(value));
});
test("the offline example accounts for every path in both Express snapshots", () => {
  const { base, head, counts } = sample.comparison;
  const trees = [base, head].map(
    (s) => new Map(history.find((h) => h.ref === s.sha).files),
  );
  assert.deepEqual(
    trees.map((t) => t.size),
    [209, 209],
  );
  assert.deepEqual(counts, {
    added: 108,
    modified: 49,
    removed: 108,
    unchanged: 52,
  });
  const names = new Set([...trees[0].keys(), ...trees[1].keys()]);
  assert.equal(sample.files.length, names.size);
  for (const f of sample.files) {
    assert(names.delete(f.path));
    assert.equal(f.before, trees[0].get(f.path) ?? null);
    assert.equal(f.after, trees[1].get(f.path) ?? null);
    if (f.status === "unchanged") assert.equal(f.before, f.after);
  }
  for (const name in counts)
    assert.equal(
      counts[name],
      sample.files.filter((f) => f.status === name).length,
    );
});
test("manual flight acceleration, braking and boost are frame-rate independent", () => {
  function exercise(hz, boost = false) {
    const model = flightModel([]),
      c = new PerspectiveCamera();
    c.position.y = 3;
    const keys = new Set(["KeyW"]);
    if (boost) keys.add("ShiftLeft");
    let last = 0;
    for (let i = 0; i < hz; i++) {
      const speed = model.update(c, keys, 22, 1 / hz);
      assert(speed > last);
      last = speed;
    }
    const moved = -c.position.z;
    keys.add("Space");
    for (let i = 0; i < hz / 2; i++) last = model.update(c, keys, 22, 1 / hz);
    assert(last < 0.002);
    return moved;
  }
  const speed = exercise(30);
  for (const hz of [60, 120, 144])
    assert(Math.abs(exercise(hz) - speed) < 1e-8);
  assert(exercise(60, true) > speed * 2);
});
test("boost cannot tunnel through a tower, climbing clears it", () => {
  const model = flightModel([{ x: 0, z: -2, h: 4 }]),
    camera = new PerspectiveCamera();
  camera.position.y = 0.6;
  for (let i = 0; i < 20; i++)
    model.update(camera, new Set(["ShiftLeft", "KeyW"]), 180, 0.05);
  assert(camera.position.z >= -1.31);
  for (let i = 0; i < 30; i++)
    model.update(camera, new Set(["KeyE"]), 180, 0.05);
  for (let i = 0; i < 20; i++)
    model.update(camera, new Set(["KeyW"]), 180, 0.05);
  assert(camera.position.z < -3);
});
test("guided camera clears the aisle and banks only above the skyline", () => {
  const city = Array.from({ length: 25 }, (_, i) => ({
    x: 1.55 + (i % 5) * 1.6,
    z: 1.55 + Math.floor(i / 5) * 1.6,
    h: 1 + (i % 6),
  }));
  const pose = guidedFlight(city, [{ x: 0, z: 0, w: 9.5, d: 9.5 }], 10, 22),
    camera = new PerspectiveCamera();
  const old = new Vector3();
  for (let i = 0; i <= 840; i++) {
    const done = pose(camera, i / 60),
      p = camera.position;
    assert.equal(done, i === 840);
    assert(p.y > 0);
    assert(
      !city.some(
        (f) =>
          p.y < f.h && Math.abs(f.x - p.x) < 0.61 && Math.abs(f.z - p.z) < 0.61,
      ),
    );
    if (i) assert(p.distanceTo(old) < 0.4);
    old.copy(p);
  }
});
