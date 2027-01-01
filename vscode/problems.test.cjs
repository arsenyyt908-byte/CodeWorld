const test = require("node:test");
const assert = require("node:assert/strict");
const { compileFunction } = require("node:vm");
const { createRequire } = require("node:module");
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const { setTimeout: delay } = require("node:timers/promises");

async function fixture(t, cursor) {
  const root = fs.realpathSync.native(
    fs.mkdtempSync(path.join(os.tmpdir(), "cw-diagnostics-")),
  );
  t.after(() =>
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 4 }),
  );
  const file = (name) => ({ scheme: "file", fsPath: path.resolve(root, name) });
  function write(name) {
    const uri = file(name);
    fs.mkdirSync(path.dirname(uri.fsPath), { recursive: true });
    fs.writeFileSync(uri.fsPath, "const privateVariable = 25;\n");
    return uri;
  }
  const a = write("a/main.ts"),
    b = write("b/main.ts"),
    ignored = write("node_modules/pkg/index.js");
  const reports = new Map(),
    commands = new Map(),
    messages = [],
    opened = [],
    alerts = [],
    docs = [];
  let change,
    dispose,
    send,
    providerDisposed = false;
  const sub = { dispose() {} };
  const api = {
    ViewColumn: { Active: 1, Beside: 2 },
    Uri: { file: (fsPath) => ({ scheme: "file", fsPath }) },
    workspace: {
      workspaceFolders: [{ uri: file("."), name: "Example" }],
      getWorkspaceFolder(uri) {
        return uri.fsPath === b.fsPath ? this.workspaceFolders[0] : undefined;
      },
      registerTextDocumentContentProvider: () => sub,
      onDidCloseTextDocument: () => sub,
      openTextDocument: async (uri) => {
        docs.push(uri.fsPath);
        return {
          uri,
          validateRange: (r) => ({
            isEqual: (value) => value === r && r.end.line < 20,
          }),
        };
      },
    },
    languages: {
      getDiagnostics: (uri) =>
        uri ? reports.get(uri.fsPath)?.[1] || [] : [...reports.values()],
      onDidChangeDiagnostics: (fn) => {
        change = fn;
        return {
          dispose() {
            providerDisposed = true;
          },
        };
      },
    },
    commands: {
      registerCommand: (id, fn) => {
        commands.set(id, fn);
        return sub;
      },
    },
    window: {
      activeTextEditor: cursor
        ? { document: { uri: b }, selection: { active: cursor } }
        : undefined,
      showWarningMessage: (s) => alerts.push(s),
      showInformationMessage: (s) => alerts.push(s),
      showTextDocument: (doc, opts) => opened.push({ uri: doc.uri, ...opts }),
      createWebviewPanel: (_name, title, _col, options) => {
        assert.match(title, /Problems/);
        assert.deepEqual(options.localResourceRoots, []);
        return {
          webview: {
            postMessage: async (msg) => {
              messages.push(msg);
              return true;
            },
            onDidReceiveMessage: (fn) => {
              send = fn;
              return sub;
            },
          },
          onDidDispose: (fn) => {
            dispose = fn;
            return sub;
          },
        };
      },
    },
  };
  const dist = path.resolve("dist/vscode"),
    entry = path.join(dist, "extension.js");
  const run = compileFunction(
    fs.readFileSync(entry, "utf8"),
    ["require", "exports", "module"],
    { filename: entry },
  );
  const mod = { exports: {} },
    load = createRequire(entry);
  run((name) => (name === "vscode" ? api : load(name)), mod.exports, mod);
  mod.exports.activate({
    subscriptions: [],
    asAbsolutePath: (name) => path.join(dist, name),
  });
  const command = "codeworld.problems";
  const manifest = JSON.parse(
    fs.readFileSync(path.join(dist, "package.json"), "utf8"),
  );
  assert(
    manifest.contributes.commands.some(
      (c) => c.command === command && c.title === "CodeWorld: Open Problem Map",
    ),
  );
  assert(
    manifest.contributes.menus["editor/context"].some(
      (c) => c.command === command,
    ),
  );
  const panel = await commands.get(command)();
  assert(!panel.webview.html.includes("__CW_NONCE__"));
  assert(!panel.webview.html.includes("Night Transit"));
  t.after(() => {
    if (!providerDisposed) dispose();
  });
  const set = (uri, ds) => reports.set(uri.fsPath, [uri, ds]);
  return {
    write,
    file,
    a,
    b,
    ignored,
    send,
    set,
    messages,
    opened,
    docs,
    alerts,
    dispose,
    disposed: () => providerDisposed,
    change: (...uris) => change({ uris }),
  };
}
function problem(severity = 0, line = 1, column = 3) {
  return {
    severity,
    code: { value: 2350, target: "https://private.example" },
    source: "ts",
    message: "privateVariable",
    range: {
      start: { line, character: column },
      end: { line, character: column + 5 },
      contains(pos) {
        return (
          pos.line === line &&
          pos.character >= column &&
          pos.character <= column + 5
        );
      },
    },
  };
}
const open = (version, slot = 0) => ({ type: "problem", version, slot });
test("the editor opens the precise issue under the cursor once, including a warning beside an error", async (t) => {
  const h = await fixture(t, { line: 2, character: 11 });
  h.set(h.a, [problem(0, 2, 10)]);
  h.set(h.b, [problem(0, 2, 1), problem(1, 2, 10)]);
  await h.send({ type: "ready" });
  const first = h.messages.at(-1);
  assert.equal(first.focus, 2);
  await h.send(open(first.city.problems.version, first.focus));
  assert.equal(h.opened[0].uri.fsPath, h.b.fsPath);
  assert.equal(h.opened[0].selection.start.character, 10);
  await h.send({ type: "refresh" });
  assert.equal(h.messages.at(-1).focus, undefined);
});
test("the extension opens only a live matched diagnostic range beside the problem map", async (t) => {
  const h = await fixture(t);
  const error = problem(),
    warning = problem(1, 8, 0);
  h.set(h.b, [error, warning, problem(2), problem(3)]);
  h.set(h.file("../outside.js"), [error]);
  h.set(h.ignored, [error]);
  h.set({ scheme: "untitled", fsPath: h.a.fsPath }, [error]);
  await h.send({ type: "ready" });
  const { city } = h.messages[0];
  assert.deepEqual(
    city.files.map((f) => f.path),
    ["a/main.ts", "b/main.ts"],
  );
  assert.deepEqual(
    [city.problems.errors, city.problems.warnings, city.problems.affected],
    [1, 1, 1],
  );
  assert.equal(city.files[1].issues[0].rule, "ts · 2350");
  assert(!JSON.stringify(city).includes("private"));
  assert(!JSON.stringify(city).includes("cw-diagnostics-"));
  assert(!JSON.stringify(city).includes("outside"));
  assert.deepEqual(h.docs, []);
  const id = city.problems.version;
  for (const msg of [
    open(id - 1),
    open(id, -1),
    open(id, 2),
    open(id, "0"),
    { type: "open", path: "a/main.ts" },
    { type: "coverageLine", path: "../outside.js", line: 1 },
  ])
    await h.send(msg);
  assert.deepEqual(h.docs, []);
  await h.send({ ...open(id, 1), path: "a/main.ts", line: 51 });
  assert.deepEqual(h.opened, [
    { uri: h.b, selection: warning.range, preview: true, viewColumn: 2 },
  ]);
  h.set(h.b, [problem(0, 4, 4)]);
  await h.send(open(id));
  assert.equal(h.opened.length, 1);
  assert.match(h.alerts.at(-1), /diagnostic changed/);
  assert.notEqual(h.messages.at(-1).city.problems.version, id);
  await h.send(open(id));
  assert.equal(h.opened.length, 1);
  await h.send(open(h.messages.at(-1).city.problems.version));
  assert.equal(h.opened.at(-1).selection.start.line, 4);
});
test("problem updates coalesce bursts, include newly saved files and stop on disposal", async (t) => {
  const h = await fixture(t);
  await h.send({ type: "ready" });
  assert.equal(h.messages[0].city.problems.affected, 0);
  const added = h.write("new/file.luau");
  h.set(added, [problem()]);
  for (let i = 0; i < 4; i++) h.change(added);
  for (let i = 0; i < 50 && h.messages.length < 2; i++) await delay(40);
  assert.equal(h.messages.length, 2);
  assert.equal(h.messages[1].city.files.at(-1).path, "new/file.luau");
  assert.equal(h.messages[1].city.problems.affected, 1);
  h.set(added, []);
  h.change(added);
  for (let i = 0; i < 50 && h.messages.length < 3; i++) await delay(40);
  assert.equal(h.messages[2].city.problems.errors, 0);
  h.set(h.b, [problem()]);
  h.change(h.b);
  h.dispose();
  assert(h.disposed());
  await delay(350);
  await h.send({ type: "refresh" });
  assert.equal(h.messages.length, 3);
});
test("invalid editor ranges and oversized replacements cannot open an unrelated line", async (t) => {
  const h = await fixture(t);
  h.set(h.a, [problem(0, 90)]);
  await h.send({ type: "ready" });
  await h.send(open(h.messages.at(-1).city.problems.version));
  assert.equal(h.opened.length, 0);
  fs.writeFileSync(h.a.fsPath, Buffer.alloc(500000, 32));
  await h.send(open(h.messages.at(-1).city.problems.version));
  assert.equal(h.docs.length, 1);
  assert.equal(h.opened.length, 0);
  assert.match(h.alerts.at(-1), /500 KB/);
});
