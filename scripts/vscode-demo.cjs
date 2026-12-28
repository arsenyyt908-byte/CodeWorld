// Rebuild the metadata-only sample from the pinned public tree.
// gh api "repos/microsoft/vscode/git/trees/02a3c533e169955a4c85f22471acf5f26242c3cf?recursive=1" > tree.json
// node scripts/vscode-demo.cjs tree.json
const fs = require("node:fs");
const { gzipSync } = require("node:zlib");
const tree = JSON.parse(
  fs.readFileSync(process.argv[2], "utf8").replace(/^\uFEFF/, ""),
);
if (tree.sha !== "02a3c533e169955a4c85f22471acf5f26242c3cf" || tree.truncated)
  throw Error("Expected the complete VS Code 1.100.0 tree.");
const entries = tree.tree
  .filter((e) => e.type === "blob")
  .map((e) => [e.path, e.size]);
if (
  entries.length !== 8299 ||
  entries.some(([name, size]) => !name || !Number.isSafeInteger(size))
)
  throw Error("Incomplete tree.");
const sample = {
  name: "microsoft/vscode",
  tag: "1.100.0",
  commit: "19e0f9e681ecb8e5c09d8784acaa601316ca4571",
  tree: tree.sha,
  count: entries.length,
  files: gzipSync(JSON.stringify(entries), { level: 9 }).toString("base64"),
};
fs.writeFileSync("vscode-demo.json", JSON.stringify(sample) + "\n");
