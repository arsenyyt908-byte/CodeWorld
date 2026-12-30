const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { createRequire } = require("node:module");
const { compileFunction } = require("node:vm");

// Test the built extension against a small host adapter. No VS Code window
// or user profile is required. The webview runs separately in test.cjs.
test("Trace Imports starts at the active or selected file and opens only indexed paths", async (t) => {
  const dist = path.resolve("dist/vscode");
  const root = fs.realpathSync.native(
    fs.mkdtempSync(path.join(os.tmpdir(), "cw-commands-")),
  );
  t.after(() =>
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 }),
  );
  const file = (name) => ({ scheme: "file", fsPath: path.join(root, name) });
  fs.writeFileSync(file("main.ts").fsPath, "import './lib.js'");
  fs.writeFileSync(file("lib.ts").fsPath, "export const internalText = 5;");
  const folder = { name: "test", uri: file("") };
  const hosts = [],
    command = new Map(),
    opened = [],
    destinations = [],
    alerts = [];
  const sub = { dispose() {} };
  let provider;
  const api = {
    ViewColumn: { Active: 1, Beside: 2 },
    Uri: {
      file: (fsPath) => ({ scheme: "file", fsPath }),
      from: (uri) => ({ ...uri, toString: () => uri.scheme + ":" + uri.path }),
    },
    commands: {
      registerCommand(name, fn) {
        command.set(name, fn);
        return sub;
      },
    },
    workspace: {
      workspaceFolders: [folder],
      getWorkspaceFolder: (uri) =>
        uri.fsPath.startsWith(root + path.sep) ? folder : undefined,
      registerTextDocumentContentProvider: (_scheme, p) => {
        provider = p;
        return sub;
      },
      onDidCloseTextDocument: () => sub,
      onDidSaveTextDocument: () => sub,
      openTextDocument: async (uri) => ({
        ...uri,
        lineCount: 3,
        getText: () => "// unsaved header\n\nimport './lib.js'",
        lineAt: (index) => ({ range: { index } }),
      }),
    },
    window: {
      activeTextEditor: { document: { uri: file("main.ts") } },
      showTextDocument: async (doc, options) => {
        destinations.push(options);
        opened.push(doc.fsPath ?? provider.provideTextDocumentContent(doc));
      },
      showInformationMessage: (s) => alerts.push(s),
      showWarningMessage: (s) => alerts.push(s),
      createWebviewPanel(_type, _title, _col, options) {
        assert.deepEqual(options.localResourceRoots, []);
        const host = {
          messages: [],
          webview: {
            onDidReceiveMessage(fn) {
              host.send = fn;
              return sub;
            },
            async postMessage(msg) {
              host.messages.push(msg);
              return true;
            },
          },
          onDidDispose(fn) {
            host.dispose = fn;
            return sub;
          },
        };
        hosts.push(host);
        return host;
      },
    },
  };
  const entry = path.join(dist, "extension.js"),
    load = createRequire(entry);
  const run = compileFunction(
    fs.readFileSync(entry, "utf8"),
    ["require", "exports", "module"],
    { filename: entry },
  );
  const mod = { exports: {} };
  run((name) => (name === "vscode" ? api : load(name)), mod.exports, mod);
  mod.exports.activate({
    subscriptions: [],
    asAbsolutePath: (p) => path.join(dist, p),
  });
  const manifest = JSON.parse(fs.readFileSync(path.join(dist, "package.json")));
  for (const { command: name } of manifest.contributes.commands)
    assert(command.has(name));
  const trace = command.get("codeworld.traceImports");
  for (const [uri, expected] of [
    [undefined, "main.ts"],
    [file("lib.ts"), "lib.ts"],
  ]) {
    const panel = await trace(uri);
    assert(!panel.webview.html.includes("__CW_NONCE__"));
    await panel.send({ type: "ready" });
    const msg = panel.messages.at(-1);
    assert.equal(msg.type, "city");
    assert.equal(msg.path, expected);
    assert.equal(msg.trace, true);
    assert.equal(msg.city.files.length, 2);
    assert(!JSON.stringify(msg).includes("internalText"));
    assert.equal(msg.city.name, path.basename(root));
    assert(!JSON.stringify(msg).includes(JSON.stringify(root).slice(1, -1)));
    await panel.send({ type: "open", path: "../no.ts" });
    await panel.send({
      type: "open",
      path: expected,
      importTarget: expected === "main.ts" ? "lib.ts" : "../no.ts",
    });
    assert.deepEqual(
      destinations.at(-1),
      expected === "main.ts"
        ? { viewColumn: api.ViewColumn.Beside, selection: { index: 2 } }
        : api.ViewColumn.Beside,
    );
    assert.equal(opened.at(-1), file(expected).fsPath);
    await panel.send({ type: "refresh" });
    assert.equal(panel.messages.at(-1).trace, false);
    panel.dispose();
  }
  assert.equal(opened.length, 2);
  const git = (...args) =>
    require("node:child_process")
      .execFileSync(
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
      )
      .trim();
  git("init", "-q", "-b", "main");
  git("add", "--", "main.ts", "lib.ts");
  git("commit", "-qm", "before");
  fs.writeFileSync(file("lib.ts").fsPath, "export const privateChange = 6;");
  git("add", "--", "lib.ts");
  git("commit", "-qm", "after");
  fs.writeFileSync(file("main.ts").fsPath, "uncommitted");
  const prior = git("status", "--porcelain=v1");
  const history = await command.get("codeworld.timeMachine")();
  await history.send({ type: "ready" });
  assert.equal(history.messages.at(-1).history, true);
  await history.send({ type: "history", request: 707 });
  const timeline = history.messages.at(-1);
  assert.equal(timeline.type, "historyResult");
  assert.equal(timeline.data.steps.length, 2);
  assert.doesNotMatch(
    JSON.stringify(timeline),
    /internalText|privateChange|uncommitted/,
  );
  const pick = { type: "historyFile", request: 707, path: "lib.ts", index: 0 };
  await history.send(pick);
  assert.equal(opened.length, 2);
  await history.send({ type: "acceptHistory", request: 707 });
  await history.send({ ...pick, index: 50 });
  await history.send({ ...pick, path: "../lib.ts" });
  await history.send({ ...pick, request: 1 });
  await history.send({ type: "open", path: "main.ts" });
  assert.equal(opened.length, 2);
  await history.send(pick);
  await history.send({ ...pick, index: 1 });
  await history.send({ ...pick, path: "main.ts", index: 1 });
  assert.deepEqual(opened.slice(-3), [
    "export const internalText = 5;",
    "export const privateChange = 6;",
    "import './lib.js'",
  ]);
  await history.send({ type: "cancelHistory", request: 707 });
  await history.send(pick);
  assert.equal(opened.length, 5);
  const pendingHistory = history.send({ type: "history", request: 708 });
  await history.send({ type: "cancelHistory", request: 708 });
  await pendingHistory;
  assert(
    !history.messages.some(
      (m) => m.type === "historyResult" && m.request === 708,
    ),
  );
  history.dispose();
  const host = await trace(file("main.ts"));
  await host.send({ type: "ready" });
  await host.send({ type: "impact", request: 1 });
  assert.match(host.messages.at(-1).error, /Reopen/);
  await host.send({
    type: "compare",
    request: 2,
    base: "HEAD~1",
    head: "HEAD",
  });
  const diff = host.messages.at(-1);
  assert.equal(diff.city.comparison.counts.modified, 1);
  await host.send({ type: "acceptComparison", request: 2 });
  await host.send({ type: "impact", request: 3 });
  const result = host.messages.at(-1);
  assert.equal(result.type, "impactResult");
  assert.equal(result.request, 3);
  assert.deepEqual(result.data.head.links, [[1, 0]]);
  assert.deepEqual(result.data.base.links, [[1, 0]]);
  assert.doesNotMatch(
    JSON.stringify(result),
    /privateChange|uncommitted|internalText|main\.ts|lib\.ts/,
  );
  assert.equal(git("status", "--porcelain=v1"), prior);
  assert.equal(fs.readFileSync(file("main.ts").fsPath, "utf8"), "uncommitted");
  host.dispose();
  const coverage = command.get("codeworld.coverage");
  api.window.showOpenDialog = async () => undefined;
  assert.equal(await coverage(), undefined);
  const traceFile = file("lcov.info");
  api.window.showOpenDialog = async () => [traceFile];
  const lineOpens = [];
  api.Range = class {
    constructor(line) {
      this.line = line;
    }
  };
  api.workspace.openTextDocument = async (uri) => ({ ...uri, lineCount: 8 });
  api.window.showTextDocument = async (doc, op) =>
    lineOpens.push([doc.fsPath, op.selection.line]);
  fs.writeFileSync(
    traceFile.fsPath,
    [
      "SF:main.ts",
      "DA:1,1",
      "DA:3,0",
      "DA:4,0",
      "DA:12,0",
      "BRDA:1,0,1,-",
      "end_of_record",
      "SF:" + file("lib.ts").fsPath,
      "DA:2,0",
      "end_of_record",
      "SF:/outside/example.ts",
      "DA:2,0",
      "end_of_record",
    ].join("\n"),
  );
  const panel = await coverage();
  await panel.send({ type: "ready" });
  const msg = panel.messages.at(-1);
  assert.equal(msg.type, "city");
  assert.equal(msg.city.coverage.hit, 1);
  assert.equal(msg.city.files.filter((f) => f.inWorkspace).length, 2);
  assert(!JSON.stringify(msg).includes("uncommitted"));
  assert(!JSON.stringify(msg).includes(path.basename(root)));
  const jump = (path, line) => panel.send({ type: "coverageLine", path, line });
  await panel.send({ type: "open", path: "main.ts" });
  await jump("main.ts", 1);
  await jump("main.ts", 4);
  await jump("main.ts", "3");
  await jump("../outside.ts", 2);
  await jump(msg.city.files.find((f) => !f.inWorkspace).path, 2);
  assert.deepEqual(lineOpens, []);
  await jump("main.ts", 3);
  await jump(msg.city.files.find((f) => f.path.endsWith("lib.ts")).path, 2);
  assert.deepEqual(lineOpens, [
    [file("main.ts").fsPath, 2],
    [file("lib.ts").fsPath, 1],
  ]);
  await panel.send({
    type: "coverageLine",
    path: "main.ts",
    line: 3,
    branch: true,
  });
  assert.equal(lineOpens.length, 2);
  await panel.send({
    type: "coverageLine",
    path: "main.ts",
    line: 1,
    branch: true,
  });
  assert.deepEqual(lineOpens.pop(), [file("main.ts").fsPath, 0]);
  await jump("main.ts", 12);
  assert.match(alerts.pop(), /no longer exists/);
  fs.writeFileSync(traceFile.fsPath, "SF:file.js\nDA:1,0\n");
  await panel.send({ type: "refresh" });
  assert.equal(panel.messages.at(-1).type, "error");
  await jump("main.ts", 3);
  assert.equal(lineOpens.length, 2);
  panel.dispose();
  const beforeInvalidOpen = hosts.length;
  await trace(file("../outside.ts"));
  await trace({ scheme: "untitled", fsPath: "untitled" });
  assert.equal(alerts.length, 2);
  assert.equal(hosts.length, beforeInvalidOpen);
});
