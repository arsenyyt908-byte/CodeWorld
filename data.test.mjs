import test from "node:test";
import assert from "node:assert/strict";
import {
  repository,
  profile,
  groupBy,
  parseTree,
  indexFolder,
  api,
  readSource,
  resolveImport,
  MAX_FILES,
} from "./data.mjs";
test("GitHub rate limits show a retry estimate when the reset time is available", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response("", {
        status: 403,
        headers: {
          "X-RateLimit-Remaining": "0",
          "X-RateLimit-Reset": String(Math.round(Date.now() / 1000) + 90),
        },
      }),
  );
  await assert.rejects(
    api("owner/repo", "git/trees/HEAD", new AbortController().signal),
    /about 2 min/,
  );
});
test("accept GitHub URLs and reject invalid addresses", () => {
  assert.equal(
    repository(" https://github.com/threejs/test.git/?a=b "),
    "threejs/test",
  );
  assert.equal(repository("a/b"), "a/b");
  for (let s of [
    "../test",
    "bad",
    "org/repo/pull/10",
    "https://githubXcom/org/repo",
  ])
    assert.throws(() => repository(s));
});
test("filter trees, bound scene size, preserve partial flag", () => {
  let sha = "a".repeat(40),
    tree = Array.from({ length: MAX_FILES + 1 }, (_, i) => ({
      path: "src/" + i,
      type: "blob",
      size: 123,
    }));
  assert.equal(parseTree({ tree, sha }).files.length, MAX_FILES);
  assert(parseTree({ tree, sha }).partial);
  assert(parseTree({ tree: tree.slice(0, 2), sha, truncated: true }).partial);
  assert.throws(() => parseTree({ tree: [], sha }));
  assert.throws(() => parseTree({ tree: [{ type: "tree", path: "a" }], sha }));
});
test("count lines with or without trailing newline", () => {
  for (const [s, n] of [
    ["", 0],
    ["a", 1],
    ["\r\n", 1],
    ["a\r\nb\r\n", 2],
    ["a\n\n", 2],
  ]) {
    assert.equal(readSource("a.js", s.length, s).lines, n);
  }
});
test("deduplicate imports and resolve relative modules without URL conversion", () => {
  const info = readSource(
    "a.ts",
    30,
    "import './b';import('./b');require('../c')",
  );
  assert.deepEqual(info.deps, ["./b", "../c"]);
  const paths = new Map([
    ["src/#1/b/index.tsx", 1],
    ["c.js", 2],
  ]);
  assert.equal(resolveImport(paths, "src/#1/a.ts", "./b"), 1);
  assert.equal(resolveImport(paths, "src/a.ts", "../c"), 2);
  assert.equal(resolveImport(paths, "src/a.ts", "../../c"), undefined);
});
test("skip heavy, unreadable and generated files, handle repeat cancellation", async () => {
  const make = (path, size = 1, text = async () => "x") => ({
    webkitRelativePath: "demo/" + path,
    size,
    text,
  });
  let signal = new AbortController().signal;
  const data = await indexFolder(
    [
      make("a.ts"),
      make("a.mjs", 500000),
      make("dist/out.js"),
      make("err.js", 3, async () => {
        throw Error();
      }),
    ],
    signal,
    () => {},
  );
  assert.equal(data.files.length, 1);
  assert.equal(data.skipped, 2);
  await assert.rejects(indexFolder([make("a.png")], signal, () => {}));
  const c = new AbortController();
  await assert.rejects(
    indexFolder(
      [
        make("a.ts", 1, async () => {
          c.abort();
          return "a";
        }),
      ],
      c.signal,
      () => {},
    ),
    { name: "AbortError" },
  );
});

import { language, catalog } from "./language.mjs";
test("recognize common and specialist languages by path", () => {
  assert(catalog.length >= 860);
  for (const [name, expected] of Object.entries({
    "main.server.luau": "Luau",
    "a.LUA": "Lua",
    "a.cpp": "C++",
    "a.hpp": "C++",
    "a.cs": "C#",
    "a.rs": "Rust",
    "a.gd": "GDScript",
    "s/a.java": "Java",
    Dockerfile: "Dockerfile",
    "CMakeLists.txt": "CMake",
    "src/user.ts": "TypeScript",
    "a.kt": "Kotlin",
    "a.py": "Python",
    "a.png": null,
  })) {
    assert.equal(language(name), expected, name);
  }
});
test("Lua and Luau module links with comments and init files", () => {
  const paths = new Map([
    ["foo/bar/init.lua", 1],
    ["src/lib.luau", 2],
    ["src/Tools/init.luau", 3],
  ]);
  assert.deepEqual(
    readSource(
      "main.lua",
      123,
      '-- require("notreal")\nlocal x = require "foo.bar"',
    ).deps,
    ["foo.bar"],
  );
  assert.equal(resolveImport(paths, "main.lua", "foo.bar"), 1);
  const deps = readSource(
    "src/main.server.luau",
    123,
    'local x = require(script.Parent.Tools)\nlocal y = require("./lib")',
  ).deps;
  assert.deepEqual(
    deps.map((spec) => resolveImport(paths, "src/main.server.luau", spec)),
    [3, 2],
  );
  assert.equal(
    resolveImport(paths, "src/Tools/init.luau", "@script:script.Parent.lib"),
    2,
  );
});
import { sequence, snapshots } from "./evolution.mjs";
test("Time Machine preserves paths, sizes and zero-byte files across snapshots", async () => {
  const clip = sequence([
    {
      files: [
        ["a", 0],
        ["b", 50],
      ],
    },
    {
      files: [
        ["a", 500],
        ["c", 42],
      ],
    },
  ]);
  assert.equal(clip.files.length, 3);
  assert.equal(clip.frames[0].sizes.get("a"), 0);
  assert.equal(clip.frames[1].sizes.has("b"), false);
  assert.throws(() => sequence([{ files: [] }]));
  const demo = await snapshots({ demo: true });
  assert.equal(demo.frames.length, 12);
  assert.equal(demo.frames[0].sizes.size, 7);
  assert.equal(demo.frames.at(-1).sizes.size, 216);
});
test("profiles follow pagination without duplicates, private or malformed repositories", async (t) => {
  const signal = new AbortController().signal;
  const batch = Array.from({ length: 100 }, (_, i) => ({
    name: "lib" + i,
    language: "Luau",
    size: 4,
    stargazers_count: 3,
    forks_count: 1,
  }));
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    requests.push(url);
    assert.equal(options.credentials, "omit");
    return Response.json(
      requests.length === 1
        ? batch
        : [
            batch[4],
            null,
            {},
            { private: true, name: "internal" },
            { name: "bad/repo" },
            { name: ".." },
            { name: "other", size: -2, language: null },
          ],
    );
  });
  assert.equal(await profile("owner/name", signal), null);
  assert.equal(requests.length, 0);
  const city = await profile(
    " https://github.com/alex-3/?tab=repositories ",
    signal,
  );
  assert.equal(city.name, "@alex-3");
  assert.equal(city.files.length, 101);
  assert(!city.partial);
  assert.equal(requests.length, 2);
  assert(requests[1].endsWith("page=2"));
  assert.equal(city.files[0].size, 4096);
  assert.equal(city.files[0].stars, 3);
  assert.deepEqual(city.files.at(-1), {
    path: "other",
    size: 0,
    language: "Unclassified",
    stars: 0,
    forks: 0,
  });
  const grouped = groupBy(city.files, (f) => f.language);
  assert.equal(grouped.size, 2);
  assert.equal(grouped.get("Luau").length, 100);
  assert.equal(grouped.get("Unclassified")[0].path, "other");
});
test("profile cap, empty results, HTTP errors and unavailable network keep actionable messages", async (t) => {
  const signal = new AbortController().signal;
  let requests = 0,
    reply = () =>
      Response.json(
        Array.from({ length: 100 }, (_, i) => ({
          name: "x" + (i + 100 * requests),
        })),
      );
  t.mock.method(globalThis, "fetch", async () => {
    requests++;
    return reply();
  });
  const large = await profile("@big", signal);
  assert(large.partial);
  assert.equal(large.files.length, 3500);
  assert.equal(requests, 35);
  for (const [status, re] of [
    [404, /profile not found/],
    [403, /denied/],
    [429, /rate limit/],
    [409, /no commits/],
    [500, /HTTP 500/],
  ]) {
    reply = () => new Response("", { status });
    await assert.rejects(profile("john", signal), re);
  }
  reply = () => new Response("", { status: 404 });
  await assert.rejects(api("x/y", "commits", signal), /revision not found/);
  reply = () => Response.json([]);
  await assert.rejects(profile("john", signal), /No public/);
  reply = () => Response.json({ bad: true });
  await assert.rejects(profile("john", signal), /Unexpected/);
  reply = () => {
    throw new TypeError("offline");
  };
  await assert.rejects(profile("john", signal), /open a local folder/);
});
test("ignore invalid or oversized tree paths even when descending through a folder", () => {
  const file = (path) => ({ type: "blob", path, size: 0 });
  const tree = {
    sha: "a".repeat(40),
    tree: [file("../x"), file("z".repeat(4094)), file("ok.py")],
  };
  const city = parseTree(tree, "src");
  assert.deepEqual(
    city.files.map((f) => f.path),
    ["src/ok.py"],
  );
  assert.equal(city.skipped, 2);
  assert.throws(
    () => parseTree({ ...tree, sha: "a".repeat(45) }),
    /Unexpected/,
  );
});
test("Lua names can refer to a sibling or parent but cannot escape the loaded project", () => {
  const paths = new Map([
    ["src/b/init.lua", 1],
    ["src/other.lua", 2],
  ]);
  assert.equal(resolveImport(paths, "src/b/start.lua", "../other"), 2);
  assert.equal(resolveImport(paths, "src/start.lua", "b"), 1);
  assert.equal(resolveImport(paths, "src/start.lua", "../../other"), undefined);
});
