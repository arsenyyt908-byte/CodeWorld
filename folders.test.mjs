import test from "node:test";
import assert from "node:assert/strict";
import {
  projectPath,
  folderRows,
  folderPage,
  publicPage,
  currentDistrict,
  districtBase,
  MAX_FILES,
} from "./scope.mjs";
import { indexFolder, localPage } from "./data.mjs";
import {
  codeSample,
  folderSpec,
  fetchCity,
  publicScope,
  folderURLCity,
} from "./folders.mjs";

test("paths are project-relative and scoped by a complete directory segment", () => {
  for (const bad of [
    "/abs",
    "../src",
    "src/..",
    "./a",
    "a//b",
    "a\\b",
    "a\0b",
    "a/",
    "",
    null,
  ])
    assert(!projectPath(bad));
  assert(projectPath("test/hello é #1/file.ts"));
  const index = {
    entries: [
      "src/a.js",
      "src/sub/a.ts",
      "src/sub/abc/b.cpp",
      "src2/f.lua",
      "x.md",
    ].map((path) => ({ path })),
  };
  assert.deepEqual(folderRows(index, ""), [
    { path: "src", count: 3 },
    { path: "src2", count: 1 },
  ]);
  assert.deepEqual(folderRows(index, "src", true), [
    { path: "src/sub", count: 2 },
    { path: "src/sub/abc", count: 1 },
  ]);
  assert.equal(currentDistrict("src/sub/abc/b.cpp", "src/sub"), "abc");
  assert.equal(currentDistrict("src/sub/a.ts", "src/sub"), "");
  assert.equal(folderPage(index, "src").view.total, 3);
  assert.throws(() => folderPage(index, "../../"), /Invalid/);
  assert.throws(() => folderPage(index, "missing"), /No matching/);
  for (const page of [0, -1, 2, 1.3, NaN])
    assert.throws(() => folderPage(index, "src", page), /outside/);
});

test("pinned VS Code sample has distinct paths, stable page boundaries and exact folder counts", async () => {
  const city = await codeSample();
  assert.equal(city.total, 8299);
  assert.equal(city.pages, 3);
  assert.equal(districtBase(publicPage(city, "", 2).files), "src/vs");
  assert.equal(
    districtBase([{ path: "src/lib/a" }, { path: "src/lib2/b" }], "src"),
    "src",
  );
  const all = [
    ...city.files,
    ...publicPage(city, "", 2).files,
    ...publicPage(city, "", 3).files,
  ];
  assert.equal(new Set(all.map((f) => f.path)).size, 8299);
  assert(all.every((f) => projectPath(f.path) && Number.isSafeInteger(f.size)));
  const editor = await codeSample("src/vs/editor");
  assert.equal(editor.total, 1170);
  assert.equal(
    folderRows(editor.index, editor.scope).find((row) =>
      row.path.endsWith("/contrib"),
    ).count,
    337,
  );
  const name = "src/vs/editor/contrib/suggest/browser/suggestController.ts";
  const file = editor.files.find((f) => f.path === name);
  assert.equal(file.size, 41445);
  file.size = 9;
  assert.equal(
    (await codeSample("src/vs/editor")).files.find((f) => f.path === name).size,
    41445,
  );
});

test("local scan reads only the visible page and can return to any directory without uploading", async () => {
  let reads = 0;
  const make = (path) => ({
    webkitRelativePath: "local/" + path,
    size: 12,
    text: async () => {
      reads++;
      return "one\ntwo";
    },
  });
  const files = [
    make("other/c.ts"),
    ...Array.from({ length: MAX_FILES }, (_, i) => make("main/" + i + ".ts")),
    make(".git/skip.js"),
  ];
  const signal = new AbortController().signal;
  const city = await indexFolder(files, signal, () => {});
  assert.equal(reads, MAX_FILES);
  assert.equal(city.pages, 2);
  assert.equal(city.total, 3501);
  assert.equal(
    (await localPage(city.index, "", 2, signal, () => {})).files[0].path,
    "other/c.ts",
  );
  const sub = await localPage(city.index, "other", 1, signal, () => {});
  assert.equal(sub.files[0].path, "other/c.ts");
  assert.equal(sub.files[0].lines, 2);
  assert.equal(reads, MAX_FILES + 2);
});

test("GitHub tree URLs reject unrelated hosts, escaping segments and ambiguous encoded paths", () => {
  assert.deepEqual(
    folderSpec(
      " https://github.com/x/y/tree/topic%2Fone/src/a%20b/?plain=1#heading ",
    ),
    { name: "x/y", ref: "topic/one", scope: "src/a b" },
  );
  assert.equal(folderSpec("https://example.org/x/y/tree/main/a"), null);
  assert.equal(folderSpec("x/y"), null);
  for (const input of [
    "x/y/tree/main/%2e%2e",
    "x/y/tree/main/a%2Fb",
    "x/y/tree/main/%5Ca",
    "x/y/tree/%00/foo",
    "x/y/tree/b/%",
  ])
    assert.throws(() => folderSpec(input));
});

test("truncated public trees recover missing folders via pinned non-recursive tree listings", async (t) => {
  const head = "a".repeat(40),
    root = "b".repeat(40),
    child = "c".repeat(40);
  const endpoint = "https://api.github.com/repos/a/b/",
    requests = [];
  const data = new Map([
    ["commits?per_page=1", [{ sha: head, commit: { tree: { sha: root } } }]],
    [
      "commits?per_page=1&sha=release%2Fx",
      [{ sha: head, commit: { tree: { sha: root } } }],
    ],
    [
      "git/trees/HEAD?recursive=1",
      {
        sha: root,
        truncated: true,
        tree: [{ type: "blob", path: "a.js", size: 9 }],
      },
    ],
    [
      "git/trees/" + head,
      { sha: root, tree: [{ type: "tree", path: "nested", sha: child }] },
    ],
    [
      "git/trees/" + root,
      { sha: root, tree: [{ type: "tree", path: "nested", sha: child }] },
    ],
    [
      "git/trees/" + child + "?recursive=1",
      { sha: child, tree: [{ type: "blob", path: "file.js", size: 90 }] },
    ],
  ]);
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert(url.startsWith(endpoint));
    assert.equal(options.credentials, "omit");
    const path = url.slice(endpoint.length);
    assert(data.has(path), path);
    requests.push(path);
    return Response.json(data.get(path));
  });
  const signal = new AbortController().signal,
    city = await fetchCity("a/b", "HEAD", signal);
  assert.equal(city.index.truncated, true);
  assert.deepEqual(folderRows(city.index), [{ path: "nested", count: 0 }]);
  const sub = await publicScope(city, "nested", 1, signal);
  assert.equal(sub.ref, head);
  assert.equal(sub.files[0].path, "nested/file.js");
  assert.equal(requests.length, 4);
  const deep = await folderURLCity(
    folderSpec("https://github.com/a/b/tree/release%2Fx/nested"),
    1,
    signal,
  );
  assert.deepEqual(deep.files, sub.files);
  assert.equal(requests.length, 7);
  await assert.rejects(publicScope(city, "missing", 1, signal), /missing/);
  data.set("commits?per_page=1", [
    { sha: head, commit: { tree: { sha: child } } },
  ]);
  await assert.rejects(publicScope(city, "nested", 1, signal), /moved/);
});
test("a truncated parent listing cannot silently remove child districts", async (t) => {
  const sha = "a".repeat(40);
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      sha,
      truncated: true,
      tree: [{ type: "blob", path: "one.md" }],
    }),
  );
  await assert.rejects(
    fetchCity("demo/repo", "HEAD", new AbortController().signal),
    /Incomplete GitHub folder listing/,
  );
});

test("a pinned city rejects a malformed commit before fetching and keeps a valid ref", async (t) => {
  const ref = "a".repeat(40);
  const fetch = t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(
      url,
      "https://api.github.com/repos/demo/repo/git/trees/" +
        ref +
        "?recursive=1",
    );
    return Response.json({
      sha: "b".repeat(40),
      tree: [{ type: "blob", path: "app.js", size: 20 }],
    });
  });
  const signal = new AbortController().signal;
  await assert.rejects(
    fetchCity("demo/repo", "oops", signal),
    /Invalid commit ID/,
  );
  assert.equal(fetch.mock.callCount(), 0);
  const city = await fetchCity("demo/repo", ref, signal);
  assert.equal(city.ref, ref);
  assert.equal(city.files[0].path, "app.js");
  assert.equal(fetch.mock.callCount(), 1);
});
