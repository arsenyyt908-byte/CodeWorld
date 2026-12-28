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
    alerts = [];
  const sub = { dispose() {} };
  const api = {
    ViewColumn: { Active: 1, Beside: 2 },
    Uri: { file: (fsPath) => ({ scheme: "file", fsPath }) },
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
      registerTextDocumentContentProvider: () => sub,
      onDidCloseTextDocument: () => sub,
      onDidSaveTextDocument: () => sub,
      openTextDocument: async (uri) => uri,
    },
    window: {
      activeTextEditor: { document: { uri: file("main.ts") } },
      showTextDocument: async (doc) => opened.push(doc.fsPath),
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
    await panel.send({ type: "open", path: expected });
    assert.equal(opened.at(-1), file(expected).fsPath);
    await panel.send({ type: "refresh" });
    assert.equal(panel.messages.at(-1).trace, false);
    panel.dispose();
  }
  assert.equal(opened.length, 2);
  await trace(file("../outside.ts"));
  await trace({ scheme: "untitled", fsPath: "untitled" });
  assert.equal(alerts.length, 2);
  assert.equal(hosts.length, 2);
});
