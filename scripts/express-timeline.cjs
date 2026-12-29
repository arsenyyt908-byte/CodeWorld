// Rebuild the equal-size markers for the 12 pinned Express snapshots.
// Requires GitHub CLI. Fetches tree metadata only and checks every path
// against the existing fixture before replacing anything.
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const source = path.resolve(__dirname, "../timeline.json");
const history = require(source);
const gh = process.argv[2] || "gh";
async function metadata(frame) {
  assert.match(frame.ref, /^[0-9a-f]{40}$/);
  const { stdout } = await promisify(execFile)(
    gh,
    ["api", "repos/expressjs/express/git/trees/" + frame.ref + "?recursive=1"],
    { windowsHide: true, timeout: 30000, maxBuffer: 2 * 1024 * 1024 },
  );
  const response = JSON.parse(stdout);
  assert.equal(response.truncated, false);
  const tree = new Map(
    response.tree.filter((e) => e.type === "blob").map((e) => [e.path, e]),
  );
  assert.equal(tree.size, frame.files.length);
  for (const [name, size] of frame.files) {
    assert.equal(tree.get(name)?.size, size, name);
    assert.match(tree.get(name).sha, /^[0-9a-f]{40}$/);
  }
  return tree;
}
(async () => {
  const { sameSizeEdits } = await import("../history-data.mjs");
  const result = [];
  let previous;
  for (let i = 0; i < history.length; i += 3) {
    const batch = history.slice(i, i + 3);
    const trees = await Promise.all(batch.map(metadata));
    for (const [j, frame] of batch.entries()) {
      const tree = trees[j];
      const equal = sameSizeEdits(previous, tree, frame.files);
      result.push({ ...frame, equal });
      previous = tree;
      console.log(
        frame.ref.slice(0, 7),
        tree.size,
        "paths",
        equal.length,
        "equal-size edits",
      );
    }
  }
  fs.writeFileSync(source, JSON.stringify(result) + "\n");
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
