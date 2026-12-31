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
  fileSpec,
  fileURLCity,
  sourceFocus,
  sourceLink,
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

test("GitHub file links preserve Unicode paths, escaped branches, plain view and line anchors only", () => {
  const spec = fileSpec(
    " https://github.com/a/b/blob/release%2Fnext/тест/Score%20%231.luau?token=discard&plain=1#L7-L12 ",
  );
  assert.deepEqual(spec, {
    name: "a/b",
    ref: "release/next",
    focus: { path: "тест/Score #1.luau", lines: "L7-L12", plain: true },
  });
  const commit = "f".repeat(40);
  assert.equal(
    sourceLink(spec.name, commit, spec.focus.path, spec.focus),
    "https://github.com/a/b/blob/" +
      commit +
      "/%D1%82%D0%B5%D1%81%D1%82/Score%20%231.luau?plain=1#L7-L12",
  );
  assert.equal(
    sourceLink(spec.name, commit, "other.md", spec.focus),
    "https://github.com/a/b/blob/" + commit + "/other.md",
  );
  assert.equal(fileSpec("a/b/blob/main/foo.ts#L3-L3").focus.lines, "L3");
  assert.equal(fileSpec("a/b/blob/main/a+b.ts#L2").focus.path, "a+b.ts");
  for (const fragment of [
    "section",
    "L12-L2",
    "L0",
    "L-1",
    "L3.8",
    "L3?plain=1",
    "L1000000000",
    "L9-L20#L7",
  ])
    assert.equal(sourceFocus("x.rb", fragment, "0").lines, "", fragment);
  assert.equal(sourceFocus(null, "L3", "1"), null);
  assert.equal(sourceFocus("x", "L23", "yes").plain, false);
});

test("file parsing keeps other input modes separate and rejects ambiguous paths", () => {
  for (const input of [
    "https://example.org/a/b/blob/main/a",
    "a/b",
    "a/b/tree/main/a",
    "a/b/pull/1",
    "@developer",
    "https://github.com.example.org/a/b/blob/main/a",
  ])
    assert.equal(fileSpec(input), null, input);
  for (const input of [
    "a/b/blob/main/",
    "a/b/blob/main",
    "a/b/blob/main/%2e%2e/a",
    "a/b/blob/main/a%2Fb",
    "a/b/blob/main/%5C",
    "a/b/blob/%00/foo",
    "a/b/blob/main/a//b",
    "a/b/blob/main/%ff",
    "a/b/blob/main/f.js/",
  ])
    assert.throws(() => fileSpec(input), /Invalid GitHub file URL/, input);
});

test("opening a file resolves once, selects the right page and never fetches source bodies", async (t) => {
  const head = "d".repeat(40),
    treeId = "b".repeat(40),
    requests = [];
  const listing = Array.from({ length: MAX_FILES }, (_, i) => ({
    type: "blob",
    path: "src/" + i + ".js",
    size: i,
  }));
  listing.unshift({ type: "blob", path: "z/late.js", size: 3 });
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(options.credentials, "omit");
    const target = url.replace("https://api.github.com/repos/demo/app/", "");
    requests.push(target);
    if (target === "commits?per_page=1&sha=feature%2Fone")
      return Response.json([{ sha: head }]);
    assert.equal(target, "git/trees/" + head + "?recursive=1");
    return Response.json({ sha: treeId, tree: listing });
  });
  const signal = new AbortController().signal;
  const result = await fileURLCity(
    fileSpec(
      "https://github.com/demo/app/blob/feature%2Fone/z/late.js?x=drop#L42",
    ),
    signal,
  );
  assert.equal(result.page, 2);
  assert.equal(result.total, MAX_FILES + 1);
  assert.equal(result.ref, head);
  assert.equal(result.sourceFocus.lines, "L42");
  assert.deepEqual(result.files, [{ path: "z/late.js", size: 3 }]);
  assert.equal(requests.length, 2);
  const prefix = "demo/app/blob/" + head + "/";
  await assert.rejects(
    fileURLCity(fileSpec(prefix + "gone.js"), signal),
    /File not found/,
  );
  assert.equal(requests.length, 3);
});

test("truncated repository file links fall back to the target folder at the same commit", async (t) => {
  const head = "3".repeat(40),
    root = "1".repeat(40),
    sub = "2".repeat(40);
  const data = new Map([
    [
      head + "?recursive=1",
      {
        sha: root,
        truncated: true,
        tree: [{ type: "blob", path: "README.md", size: 42 }],
      },
    ],
    [root, { sha: root, tree: [{ type: "tree", path: "src", sha: sub }] }],
    [
      sub + "?recursive=1",
      {
        sha: sub,
        tree: [{ type: "blob", path: "missing-from-root.py", size: 173 }],
      },
    ],
  ]);
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    const key = url.replace(
      "https://api.github.com/repos/demo/repo/git/trees/",
      "",
    );
    assert.ok(data.has(key), url);
    requests.push(key);
    return Response.json(data.get(key));
  });
  const result = await fileURLCity(
    fileSpec("demo/repo/blob/" + head + "/src/missing-from-root.py#L12"),
    new AbortController().signal,
  );
  assert.equal(result.scope, "src");
  assert.equal(result.ref, head);
  assert.equal(result.files[0].path, result.sourceFocus.path);
  assert.deepEqual(requests, [...data.keys()]);
});

test("raw slashes in branch names resolve on component boundaries without treating a tag as a branch", async (t) => {
  const sha = "a".repeat(40),
    other = "b".repeat(40);
  const requests = [];
  const heads = [
    { ref: "refs/heads/feature/u", object: { type: "commit", sha: other } },
    { ref: "refs/heads/feature/ui", object: { type: "commit", sha } },
    { ref: "refs/tags/feature/ui/src", object: { type: "commit", sha: other } },
  ];
  t.mock.method(globalThis, "fetch", async (url) => {
    const key = url.replace("https://api.github.com/repos/demo/files/", "");
    requests.push(key);
    if (key === "git/matching-refs/heads/feature") return Response.json(heads);
    if (key === "git/matching-refs/heads/v3.0.0") return Response.json([]);
    if (key === "commits?per_page=1&sha=v3.0.0")
      return Response.json([{ sha }]);
    assert.equal(key, "git/trees/" + sha + "?recursive=1");
    return Response.json({
      sha: other,
      tree: [{ type: "blob", path: "src/app.js", size: 100 }],
    });
  });
  const open = (route) =>
    fileURLCity(
      fileSpec("demo/files/blob/" + route + "/src/app.js#L38"),
      new AbortController().signal,
    );
  const branch = await open("feature/ui");
  assert.equal(branch.ref, sha);
  assert.deepEqual(branch.sourceFocus, {
    path: "src/app.js",
    lines: "L38",
    plain: false,
  });
  assert.equal(requests.length, 2);
  assert.equal((await open("v3.0.0")).sourceFocus.path, "src/app.js");
  assert.equal(requests.length, 5);
  heads.push({
    ref: "refs/heads/feature",
    object: { type: "commit", sha: other },
  });
  await assert.rejects(open("feature/ui"), /Ambiguous branch/);
  assert.equal(requests.length, 6);
});

test("folder URLs identify slash branches at the root and in subdirectories, then reuse the pinned commit", async (t) => {
  const head = "a".repeat(40),
    tree = "b".repeat(40),
    child = "c".repeat(40),
    signal = new AbortController().signal;
  const requests = [];
  const data = new Map([
    [
      "git/matching-refs/heads/release",
      [
        {
          ref: "refs/heads/release/1.1",
          object: { type: "commit", sha: child },
        },
        {
          ref: "refs/heads/release/1.100",
          object: { type: "commit", sha: head },
        },
        {
          ref: "refs/tags/release/1.100/src",
          object: { type: "commit", sha: child },
        },
      ],
    ],
    [
      "git/trees/" + head + "?recursive=1",
      { sha: tree, tree: [{ type: "blob", path: "src/editor.ts", size: 38 }] },
    ],
    [
      "git/trees/" + head,
      { sha: tree, tree: [{ type: "tree", path: "src", sha: child }] },
    ],
    [
      "git/trees/" + child + "?recursive=1",
      { sha: child, tree: [{ type: "blob", path: "editor.ts", size: 38 }] },
    ],
  ]);
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(options.credentials, "omit");
    const key = url.replace("https://api.github.com/repos/demo/files/", "");
    assert(data.has(key), key);
    requests.push(key);
    return Response.json(data.get(key));
  });
  const url = "https://github.com/demo/files/tree/release/1.100";
  const root = await folderURLCity(folderSpec(url), 1, signal);
  assert.equal(root.scope, "");
  assert.equal(root.ref, head);
  assert.equal(requests.length, 2);
  const nested = await folderURLCity(folderSpec(url + "/src/"), 1, signal);
  assert.equal(nested.scope, "src");
  assert.equal(nested.ref, head);
  assert.deepEqual(nested.files, root.files);
  assert.equal(requests.length, 5);
  data.delete("git/matching-refs/heads/release");
  const shared = await folderURLCity(
    { name: nested.name, ref: nested.ref, scope: nested.scope },
    1,
    signal,
  );
  assert.deepEqual(shared.files, nested.files);
  assert.equal(requests.length, 7);
});
