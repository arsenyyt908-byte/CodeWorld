const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const { localGitEnv } = require("./git-env.cjs");

test("restore empty Git settings dropped by the editor without modifying the parent environment", () => {
  const parent = {
    GIT_CONFIG_COUNT: "2",
    GIT_CONFIG_KEY_0: "demo.empty",
    GIT_CONFIG_KEY_1: "demo.keep",
    GIT_CONFIG_VALUE_1: "yes",
    GIT_CONFIG_KEY_3: "demo.outside",
  };
  const env = localGitEnv(parent);
  assert.equal(env.GIT_CONFIG_VALUE_0, "");
  assert.equal(env.GIT_CONFIG_VALUE_1, "yes");
  assert.equal(env.GIT_CONFIG_VALUE_3, undefined);
  assert.equal(parent.GIT_CONFIG_VALUE_0, undefined);
  assert.equal(env.GIT_OPTIONAL_LOCKS, "0");
  assert.equal(env.GIT_ALLOW_PROTOCOL, "");
});
const {
  compareGit,
  refs,
  readBlob,
  parseChanges,
  gitHistory,
} = require("../dist/git.cjs");

test("Git names with newlines and tabs roundtrip and incomplete lines are rejected", () => {
  const file = "dir/a\n\tfile.txt";
  const prefix = ":100644 100644 aaaaaaa bbbbbbb M\0" + file + "\0";
  const records = Buffer.from(prefix + "7\t4\t" + file + "\0");
  assert.deepEqual(parseChanges(records), [
    { path: file, status: "modified", additions: 7, deletions: 4 },
  ]);
  assert.throws(() => parseChanges(Buffer.from(prefix)), /Missing/);
  assert.throws(
    () => parseChanges(Buffer.from(prefix + "2\t-\t" + file + "\0")),
    /Incomplete/,
  );
  assert.throws(() => parseChanges(records.subarray(0, -1)), /Incomplete/);
  assert.throws(
    () => parseChanges(Buffer.from(prefix + "7\t4\tother.txt\0")),
    /Unmatched/,
  );
});

test("two local branches, read-only UTF-8 snapshots, nested folder scope and an untouched working tree", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "codeworld-git-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const git = (...args) =>
    execFileSync(
      "git",
      [
        "-c",
        "user.name=CodeWorld Test",
        "-c",
        "user.email=test@localhost",
        "-c",
        "commit.gpgsign=false",
        "-c",
        "core.autocrlf=false",
        ...args,
      ],
      { cwd: root, windowsHide: true, encoding: "utf8" },
    );
  git("init", "-q", "-b", "main");
  const folder = path.join(root, "project");
  fs.mkdirSync(folder);
  const write = (file, value) =>
    fs.writeFileSync(path.join(folder, file), value);
  fs.writeFileSync(path.join(root, "outside.js"), "outside");
  write("файл #1.lua", "return 1\n");
  write("remove.txt", "previous");
  write("empty", "");
  write("data.bin", Buffer.from([1, 0, 2]));
  write("large.txt", Buffer.alloc(500000, 65));
  git("add", ".");
  git("commit", "-qm", "base");
  git("checkout", "-qb", "topic/city");
  write("файл #1.lua", "return 2\n");
  git("rm", "-q", "project/remove.txt");
  write("new.js", "added");
  git("add", ".");
  git("commit", "-qm", "head");
  write("файл #1.lua", "unsaved in Git");
  const state = git("status", "--porcelain=v1");
  const { signal } = new AbortController();
  assert((await refs(folder, signal)).includes("topic/city"));
  const { city, blobs } = await compareGit(
    folder,
    "main",
    "topic/city",
    signal,
  );
  assert.deepEqual(city.comparison.counts, {
    added: 1,
    removed: 1,
    modified: 1,
    unchanged: 3,
  });
  assert(!JSON.stringify(city).includes("return 1"));
  assert(!blobs.has("outside.js"));
  assert.equal(blobs.size, 6);
  assert.equal(city.lineStats, true);
  const counts = city.files
    .filter((f) => f.status !== "unchanged")
    .map((f) => [f.path, f.additions, f.deletions])
    .sort();
  assert.deepEqual(
    counts,
    [
      ["new.js", 1, 0],
      ["remove.txt", 0, 1],
      ["файл #1.lua", 1, 1],
    ].sort(),
  );
  const same = await compareGit(folder, "main", "main", signal);
  assert.equal(same.city.lineStats, false);
  assert.equal(
    (await compareGit(folder, "HEAD~1", "HEAD", signal)).city.comparison.counts
      .modified,
    1,
  );
  const pair = blobs.get("файл #1.lua");
  assert.equal(await readBlob(folder, pair.base, signal), "return 1\n");
  assert.equal(await readBlob(folder, pair.head, signal), "return 2\n");
  assert.equal(
    await readBlob(folder, blobs.get("remove.txt").base, signal),
    "previous",
  );
  assert.equal(await readBlob(folder, blobs.get("empty").head, signal), "");
  await assert.rejects(
    readBlob(folder, blobs.get("data.bin").head, signal),
    /Binary/,
  );
  await assert.rejects(
    readBlob(folder, blobs.get("large.txt").head, signal),
    /500 KB/,
  );
  await assert.rejects(
    readBlob(folder, { ...pair.head, mode: "120000" }, signal),
    /regular files/,
  );
  await assert.rejects(
    compareGit(folder, "main", "unknown", signal),
    /revisions/,
  );
  await assert.rejects(compareGit(folder, "main", "--all", signal), /branch/);
  await assert.rejects(compareGit(folder, "main", "HEAD", AbortSignal.abort()));
  const { unpackHistory } = await import("../history-data.mjs");
  const visited = [],
    pinned = [];
  const history = await gitHistory(root, {
    scope: "project",
    progress: (i, n) => visited.push([i, n]),
    remember: (m) => pinned.push(m),
  });
  assert.deepEqual(visited, [
    [1, 2],
    [2, 2],
  ]);
  assert.deepEqual(history, await gitHistory(folder, { steps: 2 }));
  assert.deepEqual(unpackHistory(history)[1].summary, {
    added: 1,
    modified: 1,
    removed: 1,
    sameSize: 1,
  });
  assert(!history.paths.includes("outside.js"));
  assert(!history.paths.some((p) => p.startsWith("project/")));
  assert.equal(
    await readBlob(root, pinned[0].get("файл #1.lua"), signal),
    "return 1\n",
  );
  assert.equal(
    await readBlob(root, pinned[1].get("файл #1.lua"), signal),
    "return 2\n",
  );
  await assert.rejects(gitHistory(root, { scope: "../escape" }), /folder/);
  await assert.rejects(gitHistory(folder, { head: "main" }), /two commits/);
  await assert.rejects(gitHistory(root, { steps: 33 }), /steps/);
  await assert.rejects(gitHistory(root, { signal: AbortSignal.abort() }));
  const controller = new AbortController();
  await assert.rejects(
    gitHistory(root, {
      signal: controller.signal,
      progress: () => controller.abort(),
    }),
    /abort/i,
  );
  assert.equal(git("status", "--porcelain=v1"), state);
  assert.equal(
    fs.readFileSync(path.join(folder, "файл #1.lua"), "utf8"),
    "unsaved in Git",
  );
});
