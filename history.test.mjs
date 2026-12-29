import test from "node:test";
import assert from "node:assert/strict";
import {
  historyWriter,
  unpackHistory,
  stepChanges,
  changedAt,
  MAX_STEPS,
} from "./history-data.mjs";
import { sequence, snapshots } from "./evolution.mjs";
import { videoSize } from "./recording.mjs";
const file = (path, sha, size = 12, mode = "100644") => ({
  path,
  sha,
  size,
  mode,
});

test("recording fits HD in both orientations and rounds to even frame dimensions", () => {
  assert.deepEqual(videoSize(1280, 720), {
    width: 1920,
    height: 1080,
    ratio: 1.5,
  });
  assert.deepEqual(videoSize(360, 640), {
    width: 1080,
    height: 1920,
    ratio: 3,
  });
  for (const [w, h] of [
    [412, 915],
    [1536, 864],
    [817, 380],
    [320, 568],
    [900, 900],
  ]) {
    const { width, height } = videoSize(w, h);
    assert(Math.min(width, height) <= 1080);
    assert(Math.max(width, height) <= 1920);
    assert.equal((width % 2) + (height % 2), 0);
    assert(Math.abs(width / height - w / h) < 0.01);
  }
});

test("timeline preserves zero-byte additions, removals, equal-size edits and modes", () => {
  const writer = historyWriter();
  writer.append("a", "2026-12-01", [file("a.txt", "one"), file("b", "two", 0)]);
  writer.append("b", "2026-12-02", [
    file("a.txt", "three"),
    file("c", "four", 0),
  ]);
  writer.append("c", "2026-12-03", [
    file("c", "four", 0, "100755"),
    file("b", "two", 0),
  ]);
  writer.append("d", "2026-12-04", []);
  const raw = writer.finish();
  assert.deepEqual(raw.paths, ["a.txt", "b", "c"]);
  const { frames, files } = sequence(unpackHistory(raw));
  assert.equal(files.length, 3);
  assert.equal(frames[1].sizes.get("a.txt"), 12);
  assert.equal(frames[1].sizes.get("c"), 0);
  assert.deepEqual(frames[1].summary, {
    added: 1,
    modified: 1,
    removed: 1,
    sameSize: 1,
  });
  assert.deepEqual(frames[2].summary, frames[1].summary);
  assert.equal(frames[3].summary.removed, 2);
  assert.equal(frames[3].sizes.size, 0);
  assert.equal(frames[0].sizes.get("b"), 0);
  assert.equal(changedAt(frames, 0, "a.txt"), false);
  assert.equal(changedAt(frames, 1, "a.txt"), true);
  assert.equal(changedAt(frames, 2, "c"), true);
  assert.equal(changedAt(frames, 3, "a.txt"), false);
  assert.deepEqual(
    stepChanges(frames, 1).map((r) => [r.path, r.status, r.equal]),
    [
      ["a.txt", "modified", true],
      ["b", "removed", false],
      ["c", "added", false],
    ],
  );
  assert.deepEqual(
    stepChanges(frames, 0).map((r) => r.status),
    ["initial", "initial"],
  );
  assert(!JSON.stringify(raw).includes("three"));
});

test("size-only timelines reject invented edits and keep old snapshot paths", () => {
  const { frames } = sequence([
    {
      files: [
        ["first", 0],
        ["untouched", 15],
      ],
    },
    {
      files: [
        ["last", 0],
        ["untouched", 15],
      ],
    },
  ]);
  assert.deepEqual(
    stepChanges(frames, 1).map((r) => r.path),
    ["first", "last"],
  );
  assert(!changedAt(frames, 1, "untouched"));
});
test("pinned Express trees mark equal-length edits without requesting source", async () => {
  const { frames, exact } = await snapshots({ demo: true });
  assert.equal(exact, true);
  const changes = frames.map((_, i) =>
    stepChanges(frames, i).filter((row) => row.equal),
  );
  assert.equal(changes.flat().length, 7);
  assert.equal(changes.at(-1)[0].path, "test/app.head.js");
  assert.equal(changes.at(-1)[0].after, 1412);
});
test("public snapshots pin tree IDs, handle mode-only edits and reject incomplete results", async (t) => {
  const id = (c) => c.repeat(40);
  const urls = [];
  const commits = ["a", "b"].map((c, i) => ({
    sha: id(c),
    commit: {
      tree: { sha: id(String(i)) },
      committer: { date: "2025-11-0" + (2 - i) + "T00:00:00Z" },
    },
  }));
  const trees = commits.map((c, i) => ({
    sha: c.commit.tree.sha,
    truncated: false,
    tree: [
      {
        ...file("same.js", id("f"), 12, i ? "100644" : "100755"),
        type: "blob",
      },
      { ...file("changed.py", id(i ? "d" : "e")), type: "blob" },
      { ...file("old.c", id("c"), 0), type: "blob" },
    ],
  }));
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    urls.push(url);
    assert.equal(opts.credentials, "omit");
    const response = url.includes("commits?")
      ? commits
      : trees.find((q) => url.endsWith(q.sha + "?recursive=1"));
    assert(response);
    return { ok: true, json: async () => response };
  });
  const get = () =>
    snapshots({ name: "demo/project" }, new AbortController().signal, () => {});
  const clip = await get();
  assert.equal(clip.exact, true);
  assert.deepEqual(
    stepChanges(clip.frames, 1).map((f) => f.path),
    ["changed.py", "same.js"],
  );
  assert.equal(urls.length, 3);
  trees[1].truncated = true;
  await assert.rejects(get(), /incomplete/);
  trees[1].truncated = false;
  delete trees[1].tree[0].sha;
  await assert.rejects(get(), /object ID/);
});

test("redaction never carries dates, names, commit IDs, blob IDs or extensions into replay data", () => {
  const writer = historyWriter(true);
  const entries = [
    file("top/inner/secret.mjs", "blob-x"),
    file("top/more.py", "blob-y"),
    file("private.lua", "blob-z"),
  ];
  writer.append("commit-x", "2030-01-15", entries);
  writer.append("commit-y", "2030-01-16", entries);
  const raw = writer.finish();
  assert.doesNotMatch(
    JSON.stringify(raw),
    /2030|commit|blob|private|\.mjs|\.py|\.lua|top|secret/,
  );
  assert.deepEqual(raw.paths, [
    "District 01/File 0001",
    "District 01/File 0002",
    "File 0003",
  ]);
  assert.deepEqual(raw.steps[1], { delta: [] });
  assert.equal(unpackHistory(raw)[0].date, "Snapshot 1");
});
test("timeline rejects incomplete or oversized sets instead of silently truncating them", () => {
  const w = historyWriter();
  assert.throws(() => w.finish(), /two commits/);
  w.append(
    "a",
    "",
    Array.from({ length: 3500 }, (_, i) => file("a" + i, "same")),
  );
  assert.throws(() => w.append("b", "", [file("too many", "x")]), /3,500/);
  const limited = historyWriter();
  for (let i = 0; i < MAX_STEPS; i++) limited.append(String(i), "", []);
  assert.throws(() => limited.append("", "", []), /Too many/);
  assert.throws(
    () =>
      unpackHistory({
        paths: ["test"],
        steps: [{ delta: [0, 5] }, { delta: [3, 4] }],
      }),
    /Invalid/,
  );
  assert.throws(
    () =>
      unpackHistory({
        paths: ["test"],
        steps: [{ delta: [] }, { delta: [0, null] }],
      }),
    /Unknown removed/,
  );
});
