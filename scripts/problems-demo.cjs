// Run only when regenerating the built-in example. ESLint is not required
// at runtime. Use eslint@10.17.0 on NODE_PATH and pass --check to verify.
const { Linter } = require("eslint");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { parseProblems } = require("../problems.mjs");
const sources = {
  "routes/plan.js": [
    "export function plan(stops, mode) {",
    "  const cache = new Map();",
    "  if (mode == 'night') return nightRoute(stops);",
    "  return routes.map(stop => stop.name);",
    "}",
  ],
  "routes/merge.js": [
    "export function merge(a, b) {",
    "  let merged = [...a, ...b];",
    "  return merged;",
    "  report(merged.length);",
    "}",
  ],
  "routes/window.js": [
    "export const inside = (n, lo, hi) => n >= lo && n <= hi;",
  ],
  "routes/fare.js": ["export const fare = stops => stops == 1 ? 2 : 4;"],
  "routes/night.js": ["export const onDuty = hour => hour >= 21 || hour < 5;"],
  "map/labels.js": [
    "export function label(station) {",
    "  const text = station.name;",
    "  return name.toUpperCase();",
    "}",
  ],
  "map/grid.js": ["export const grid = { rows: 9, columns: 6, rows: 4 };"],
  "map/tiles.js": ["export const key = (x, y) => [x,y].join('/');"],
  "map/scale.js": ["export const scale = meters => meters / 100;"],
  "map/colors.js": ["export const colors = ['mint', 'rose', 'amber'];"],
  "board/delay.js": [
    "export function delay(minutes) {",
    "  let wait = minutes;",
    "  return wait == 0 ? 'On time' : wait + ' min';",
    "}",
  ],
  "board/platform.js": ["export const platform = id => 'Platform ' + id;"],
  "board/clock.js": ["export const format = n => String(n).padStart(2,'0');"],
  "board/status.js": ["export const status = n => n > 0 ? 'Late' : 'On time';"],
  "tickets/pass.js": ["export const isValid = pass => pass.expires > now;"],
  "tickets/price.js": ["export const price = (count, unit) => count * unit;"],
  "tickets/print.js": ["export const print = pass => pass.prettyName;"],
  "signals/phase.js": ["export const phase = value => value % 3;"],
  "signals/switch.js": [
    "export function choose(a, b, active) {",
    "  const debug = false;",
    "  return active ? a : b;",
    "}",
  ],
  "signals/timer.js": ["export const advance = tick => tick + 1;"],
  "signals/stop.js": ["export const isStop = signal => signal === 'red';"],
  "vehicles/cars.js": ["export const join = cars => cars.join(' + ');"],
  "vehicles/speed.js": ["export const toKph = speed => speed * 3.6;"],
  "vehicles/capacity.js": ["export const space = car => maxSeats - car.used;"],
  "vehicles/doors.js": ["export const open = car => car.speed === 0;"],
};
const linter = new Linter();
const records = Object.entries(sources).map(([filePath, lines]) => ({
  filePath,
  messages: linter.verify(
    lines.join("\n"),
    {
      languageOptions: { ecmaVersion: 2022, sourceType: "module" },
      rules: {
        "no-undef": "error",
        "no-dupe-keys": "error",
        "no-unreachable": "error",
        "no-unused-vars": "warn",
        "prefer-const": "warn",
        eqeqeq: "warn",
      },
    },
    { filename: filePath },
  ),
}));
const city = parseProblems(JSON.stringify(records));
city.problemExample = true;
city.name = "Night Transit";
for (const file of city.files) {
  for (const issue of file.issues)
    issue.excerpt = sources[file.path][issue.line - 1];
}
const out = path.join(__dirname, "../problems-demo.json");
const result = JSON.stringify(city, null, 2) + "\n";
if (process.argv.includes("--check"))
  assert.equal(fs.readFileSync(out, "utf8").replaceAll("\r\n", "\n"), result);
else fs.writeFileSync(out, result);
console.log(
  "ESLint " + Linter.version,
  city.files.length,
  "files",
  city.problems,
);
