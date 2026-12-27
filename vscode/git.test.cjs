const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const { compareGit, refs, readBlob } = require("../dist/git.cjs");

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
  assert.equal(git("status", "--porcelain=v1"), state);
  assert.equal(
    fs.readFileSync(path.join(folder, "файл #1.lua"), "utf8"),
    "unsaved in Git",
  );
});
