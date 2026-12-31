import examples from "./imports-demo.json" with { type: "json" };
import { byPath } from "./scope.mjs";
import { localPage } from "./data.mjs";

// These are small, original sources. The gallery goes through the same
// reader and resolver as a local folder. No precomputed dependency lists.
export async function exampleProject(example, signal) {
  const index = {
    name: example.label + " · Import example",
    entries: Object.entries(example.files)
      .map(([path, text]) => ({ path, file: new Blob([text]) }))
      .sort(byPath),
    skipped: 0,
  };
  const project = await localPage(index, "", 1, signal, () => {});
  project.importExample = example.id;
  return project;
}

// Forward only a known public example. Never copy paths or repository
// parameters from the current view into the guide URL.
export function showExampleGuide(anchor, id) {
  const name = /^ru(-|$)/i.test(navigator.language)
    ? "examples.ru.html"
    : "examples.html";
  const url = new URL(name, "https://arsenyyt908-byte.github.io/CodeWorld/");
  if (examples?.some((ex) => ex.id === id)) url.hash = id;
  anchor.href = url.href;
  anchor.hidden = false;
}

const $ = (id) => document.getElementById(id);
export function setupImportExamples({ run, load, openRoute, walk }) {
  const catalog = $("importLanguage"),
    picker = $("traceLanguage");
  const sorted = examples
    .slice()
    .sort((a, b) => a.label.localeCompare(b.label, "en"));
  for (const select of [catalog, picker]) {
    for (const example of sorted)
      select.add(new Option(example.label, example.id));
    select.onchange = () => open(select.value);
  }
  $("importChoices").hidden = false;
  function open(id, params) {
    const sample = examples.find((x) => x.id === id);
    if (!sample) return false;
    catalog.value = "";
    run("Opening " + sample.label + " import example…", async (signal) => {
      const city = await exampleProject(sample, signal);
      return () => {
        load(city);
        const start = params?.get("trace");
        if (
          !start ||
          !openRoute(
            start,
            params.get("direction") === "users" ? "users" : "imports",
            params.get("via"),
            params.get("cycle") === "1",
          )
        ) {
          openRoute(sample.start, "imports", sample.end);
        }
        if (params?.has("walk")) walk?.(params);
      };
    });
    return true;
  }
  function link(params, id, state) {
    const sample = examples.find((x) => x.id === id);
    if (!sample) return;
    params.set("imports", id);
    if (
      !state ||
      (state.start === sample.start &&
        state.direction === "imports" &&
        state.end === sample.end &&
        !state.cycle)
    )
      return;
    params.set("trace", state.start);
    if (state.direction === "users") params.set("direction", "users");
    if (state.end) params.set("via", state.end);
    if (state.cycle) params.set("cycle", "1");
  }
  return { open, link, lookup: new Map(examples.map((e) => [e.label, e.id])) };
}
