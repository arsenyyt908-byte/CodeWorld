import test from "node:test";
import assert from "node:assert/strict";
import {
  balanceRatio,
  fetchPull,
  pullSpec,
  pullUrl,
  lineReview,
  reviewProgress,
  serializeReview,
  localReview,
} from "./review.mjs";

const a = "a".repeat(40),
  b = "b".repeat(40),
  spec = pullSpec("demo/repo#27");
const header = (count = 1) => ({
  number: 27,
  changed_files: count,
  additions: count,
  deletions: 0,
  state: "open",
  base: { sha: a, repo: { full_name: "demo/repo" } },
  head: { sha: b },
});
const row = (i) => ({
  filename: "src/" + i + ".ts",
  status: "modified",
  additions: 1,
  deletions: 0,
  patch: "do not retain",
  raw_url: "https://invalid/",
});
const signal = new AbortController().signal;
test("PR input is restricted to public GitHub coordinates", () => {
  for (const s of [
    "demo/repo#27",
    "https://github.com/demo/repo/pull/27",
    "github.com/demo/repo/pull/27/files?foo=bar#diff-x",
    "https://github.com/demo/repo/pull/27/changes/",
    "demo/repo/pull/27/commits",
  ])
    assert.deepEqual(pullSpec(s), { name: "demo/repo", id: 27 });
  for (const s of ["demo/repo", "@username", "https://github.com/demo/repo"])
    assert.equal(pullSpec(s), null);
  for (const s of [
    "https://bad.example/demo/repo/pull/27",
    "demo/repo/pull/0",
    "demo/repo/pull/27/private",
    "../repo#23",
    "demo/repo#999999999999999999999999",
    "demo/repo#notanumber",
  ])
    assert.throws(() => pullSpec(s));
});
test("read 3 pages with revision checks, retaining no patches or identities", async () => {
  const calls = [];
  const city = await fetchPull(spec, signal, async (name, url, s) => {
    assert.equal(name, "demo/repo");
    assert.equal(s, signal);
    calls.push(url);
    if (url === "pulls/27")
      return {
        ...header(201),
        title: "unnecessary",
        user: { login: "private" },
      };
    const page = Number(url.split("page=").at(-1));
    return Array.from({ length: page === 3 ? 1 : 100 }, (_, i) =>
      row(100 * (page - 1) + i),
    );
  });
  assert.deepEqual(calls, [
    "pulls/27",
    "pulls/27/files?per_page=100&page=1",
    "pulls/27/files?per_page=100&page=2",
    "pulls/27/files?per_page=100&page=3",
    "pulls/27",
  ]);
  assert.equal(city.files.length, 201);
  assert.equal(city.comparison.counts.modified, 201);
  assert.equal(city.review.additions, 201);
  assert.doesNotMatch(
    JSON.stringify(city),
    /private|unnecessary|patch|do not retain|raw_url|invalid/,
  );
});
test("renames retain old path and identical line counts are neutral", async () => {
  const city = await fetchPull(spec, signal, async (_, url) =>
    url.includes("files")
      ? [
          {
            ...row(0),
            filename: "src/файл #.tsx",
            previous_filename: "src/old.tsx",
            status: "renamed",
            additions: 0,
          },
          { ...row(1), deletions: 1, additions: 2 },
        ]
      : { ...header(2), merged: true, deletions: 1 },
  );
  assert.equal(city.review.state, "Merged");
  assert.equal(city.files[0].size, 3);
  assert.equal(city.files[1].previous, "src/old.tsx");
  assert.equal(city.comparison.counts.renamed, 1);
  assert.equal(balanceRatio(city.files[1]), 0.5);
  assert.equal(balanceRatio(city.files[0]), 2 / 3);
});
test("unavailable, partial, duplicated, stale and cancelled updates are rejected", async () => {
  const run = (meta, rows) =>
    fetchPull(spec, signal, async (_, u) =>
      u.includes("files") ? rows : meta,
    );
  await assert.rejects(run(header(0), []), /no file changes/);
  await assert.rejects(run(header(3001), []), /3,000/);
  await assert.rejects(run(header(2), [row(1)]), /incomplete/);
  await assert.rejects(run(header(2), [row(1), row(1)]), /duplicate/);
  await assert.rejects(
    run(header(), [{ ...row(1), additions: 2 }]),
    /incomplete/,
  );
  await assert.rejects(
    run(header(), [{ ...row(1), deletions: -1 }]),
    /Invalid/,
  );
  await assert.rejects(
    run(header(), [{ ...row(1), filename: "../out" }]),
    /Invalid/,
  );
  await assert.rejects(
    run(header(), [{ ...row(1), status: "__proto__" }]),
    /Invalid/,
  );
  await assert.rejects(
    run({ ...header(), number: 53 }, [row(0)]),
    /Unexpected/,
  );
  let n = 0;
  await assert.rejects(
    fetchPull(spec, signal, async (_, u) =>
      u.includes("files")
        ? [row(0)]
        : ++n === 1
          ? header()
          : { ...header(), head: { sha: a } },
    ),
    /changed/,
  );
  const op = new AbortController();
  await assert.rejects(
    fetchPull(spec, op.signal, async () => {
      op.abort();
      return header();
    }),
    { name: "AbortError" },
  );
});
test("review progress is private, scoped to revisions, survives blocked storage and skips viewed files", () => {
  const data = new Map(),
    session = {
      getItem: (k) => data.get(k),
      setItem: (k, v) => data.set(k, v),
    };
  const city = lineReview(
    "demo/repo",
    { number: 27, base: a, head: b, count: 2, additions: 20, deletions: 5 },
    [
      { path: "b", status: "removed", additions: 0, deletions: 5 },
      { path: "a", status: "added", additions: 20, deletions: 0 },
    ],
  );
  const progress = reviewProgress(city, session);
  assert.equal(progress.next().path, "a");
  progress.toggle("a");
  progress.toggle("bad");
  assert.equal(progress.next().path, "b");
  assert.equal(reviewProgress(city, session).seen.size, 1);
  const nextVersion = { ...city, review: { ...city.review, head: a } };
  assert.equal(reviewProgress(nextVersion, session).seen.size, 0);
  progress.toggle("b");
  assert.equal(progress.next(), undefined);
  progress.toggle("a");
  assert.equal(progress.next("b").path, "a");
  const params = new URLSearchParams();
  serializeReview(city, "a", params);
  assert.deepEqual(Object.fromEntries(params), {
    pr: "demo/repo#27",
    from: a,
    to: b,
    file: "a",
  });
  const offline = reviewProgress(city, {
    getItem() {
      throw Error();
    },
    setItem() {
      throw Error();
    },
  });
  offline.toggle("a");
  assert.equal(offline.seen.size, 1);
});
test("local line review ignores unchanged files, shares no private URLs and keeps binary changes", () => {
  const city = localReview({
    name: "private",
    comparison: { base: { sha: a }, head: { sha: b } },
    files: [
      { path: "out", status: "unchanged" },
      {
        path: "logo.png",
        status: "modified",
        binary: true,
        additions: 0,
        deletions: 0,
      },
    ],
  });
  assert.equal(city.files.length, 1);
  assert.equal(city.files[0].binary, true);
  const calls = [];
  const p = reviewProgress(city, {
    getItem() {
      calls.push(1);
    },
    setItem() {
      calls.push(2);
    },
  });
  p.toggle("logo.png");
  assert.deepEqual(calls, []);
  const params = new URLSearchParams();
  serializeReview(city, "logo.png", params);
  assert.equal(params.toString(), "");
});
test("review source opens the exact GitHub pull request", () => {
  assert.equal(
    pullUrl({ name: "demo/repo", review: { number: 27 } }),
    "https://github.com/demo/repo/pull/27",
  );
});
