// Run with Node 22 from the CodeWorld root. Pass a path to a local Express
// Git repository containing the commit pinned by demo.json. No checkout,
// installed dependencies, or execution of project code is required.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import demo from "../demo.json" with { type: "json" };
import { readSource } from "../data.mjs";
import { importGraph } from "../trace.mjs";

const repo = process.argv[2];
if (!repo) throw Error("Pass the path to an Express Git repository.");
const git = (...args) =>
  execFileSync("git", ["-C", repo, "--no-replace-objects", ...args], {
    windowsHide: true,
  });
const paths = new Map(demo.files.map(({ path, size }) => [path, size]));
const entries = git("ls-tree", "-r", "-z", demo.sha)
  .toString()
  .split("\0")
  .filter(Boolean);
assert.equal(entries.length, paths.size);
const scripts = [];
for (const entry of entries) {
  const [meta, path] = entry.split("\t");
  assert(paths.has(path), path);
  if (/^100\d{3} blob /.test(meta) && path.endsWith(".js")) scripts.push(path);
}
const blob = execFileSync(
  "git",
  ["-C", repo, "--no-replace-objects", "cat-file", "--batch"],
  {
    windowsHide: true,
    input: scripts.map((p) => demo.sha + ":" + p + "\n").join(""),
    maxBuffer: 4000000,
  },
);
let offset = 0;
const files = scripts.map((path) => {
  const end = blob.indexOf(10, offset);
  const size = Number(blob.toString("ascii", offset, end).split(" ")[2]);
  assert.equal(size, paths.get(path), path);
  offset = end + 1 + size + 1;
  return readSource(path, size, blob.toString("utf8", end + 1, offset - 1));
});
const graph = importGraph(files);
assert.equal(graph.capped, 0);
const links = [...graph.nodes]
  .filter(([, node]) => node.imports.length)
  .map(([path, node]) => [path, node.imports.map((f) => f.path)]);
writeFileSync(
  "express-imports.json",
  '{"commit":"' +
    demo.sha +
    '","links":[\n' +
    links.map((pair) => JSON.stringify(pair)).join(",\n") +
    "\n]}\n",
);
console.log(
  scripts.length + " scripts, " + graph.edges + " distinct local imports.",
);
