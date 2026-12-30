const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const test = require("node:test");
const assert = require("node:assert/strict");
const { createRequire } = require("node:module");
const { compileFunction } = require("node:vm");

function fakeEditor(t) {
  const parent = fs.realpathSync.native(os.tmpdir());
  const temp = fs.mkdtempSync(path.join(parent, "cw-export-host-"));
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync(temp)), parent);
    assert(path.basename(temp).startsWith("cw-export-host-"));
    fs.rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
  });
  const file = (fsPath) => ({ fsPath, scheme: "file" });
  const root = path.join(temp, "workspace-confidential-4421");
  const project = path.join(root, "sub-fx-305");
  fs.mkdirSync(project, { recursive: true });
  fs.writeFileSync(
    path.join(project, "red-345.ts"),
    "import './blue-789.js'; // private-text-2891",
  );
  fs.writeFileSync(
    path.join(project, "blue-789.ts"),
    "const neverExpose1234 = 3;",
  );
  fs.writeFileSync(path.join(root, "not-selected-555.ts"), "export {}");
  let options = {
    choice: 0,
    target: file(path.join(temp, "city.html")),
    cancel: false,
    trusted: true,
  };
  const messages = [],
    commands = new Map();
  const folder = { uri: file(root) };
  const api = {
    ProgressLocation: { Notification: 1 },
    Uri: { file },
    workspace: {
      get isTrusted() {
        return options.trusted;
      },
      workspaceFolders: [folder],
      getWorkspaceFolder: () => folder,
      registerTextDocumentContentProvider: () => ({}),
      onDidCloseTextDocument: () => ({}),
    },
    commands: {
      registerCommand: (key, fn) => {
        commands.set(key, fn);
        return {};
      },
    },
    window: {
      showQuickPick: async (list) => {
        assert.deepEqual(
          list.map((x) => x.names),
          [false, true],
        );
        return list[options.choice];
      },
      showSaveDialog: async () => options.target,
      showInformationMessage: (m) => messages.push(m),
      showWarningMessage: (m) => messages.push(m),
      withProgress: async (details, fn) => {
        assert(details.cancellable);
        return fn(
          {},
          {
            isCancellationRequested: options.cancel,
            onCancellationRequested: () => ({ dispose() {} }),
          },
        );
      },
    },
  };
  const entry = path.resolve("dist/vscode/extension.js"),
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
    asAbsolutePath: (p) => path.join(path.dirname(entry), p),
  });
  const save = commands.get("codeworld.exportCity");
  assert.equal(typeof save, "function");
  return { save, options, messages, file, root, temp, project };
}

test("editor exports selected folders or a workspace without source and never overwrites", async (t) => {
  const { save, options, messages, project, file, temp } = fakeEditor(t);
  await save(file(project));
  const html = fs.readFileSync(options.target.fsPath, "utf8");
  assert.deepEqual(messages, ["Saved 2 files and 1 link. Names hidden."]);
  assert(
    !/red-345|blue-789|private-text-2891|neverExpose1234|workspace-confidential-4421|sub-fx-305|not-selected-555/.test(
      html,
    ),
  );
  assert(html.includes("File 0001"));
  assert(html.includes("Content-Security-Policy"));
  options.choice = 1;
  await save();
  assert.match(messages.at(-1), /already exists/);
  assert.equal(fs.readFileSync(options.target.fsPath, "utf8"), html);
  options.target = file(path.join(temp, "with-names.html"));
  await save();
  const named = fs.readFileSync(options.target.fsPath, "utf8");
  assert(
    named.includes("sub-fx-305/blue-789.ts") &&
      named.includes("not-selected-555.ts"),
  );
  assert(
    !/workspace-confidential-4421|neverExpose1234|private-text-2891/.test(
      named,
    ),
  );
});

test("editor export rejects outside paths, untrusted workspaces and non-HTML output, and honors cancellation", async (t) => {
  const { save, options, messages, project, file, temp } = fakeEditor(t);
  const dest = options.target;
  await save(file(temp));
  assert.match(messages.pop(), /inside/);
  await save(file(path.join(project, "red-345.ts")));
  assert.match(messages.pop(), /inside/);
  options.trusted = false;
  await save();
  assert.match(messages.pop(), /trusted/);
  options.trusted = true;
  options.choice = -1;
  await save();
  options.choice = 1;
  options.target = undefined;
  await save();
  options.target = { ...dest, scheme: "remote" };
  await save();
  assert.match(messages.pop(), /local/);
  options.target = file(path.join(temp, "output.js"));
  await save();
  assert.match(messages.pop(), /html/);
  assert(!fs.existsSync(options.target.fsPath));
  options.target = dest;
  options.cancel = true;
  await save();
  assert(!fs.existsSync(dest.fsPath));
  assert.deepEqual(messages, []);
});
