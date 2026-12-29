import { impactModel, testPath, checklist } from "./impact.mjs";
import { archiveImpact } from "./archive.mjs";
import sample from "./impact-demo.json" with { type: "json" };
const $ = (s) => document.querySelector(s);
const num = (n) => n.toLocaleString("en");
function el(tag, text) {
  const entry = document.createElement(tag);
  entry.textContent = text;
  return entry;
}

export function setupImpact({
  editor,
  report,
  run,
  stop,
  load,
  showTrace,
  leaveTrace,
}) {
  const trigger = $("#impactOpen"),
    dialog = $("#impactDialog"),
    rows = $("#impactRows");
  const origin = $("#impactOrigin"),
    revision = $("#impactRevision"),
    filter = $("#impactFilter"),
    search = $("#impactFind");
  const copy = $("#copyImpact"),
    manual = $("#impactText"),
    copyState = $("#impactCopyState");
  function clearCopy() {
    manual.hidden = true;
    manual.value = "";
    copyState.textContent = "";
  }
  dialog.addEventListener("close", () => {
    if (!dialog.open) clearCopy();
  });
  copy.onclick = async () => {
    if (!results?.length) return;
    const matches = results,
      { text, count } = checklist(matches);
    clearCopy();
    try {
      await navigator.clipboard.writeText(text);
      if (matches !== results || !dialog.open) return;
      copyState.textContent =
        "Copied " +
        count +
        (count === matches.length ? "" : " of " + matches.length) +
        " to Markdown.";
    } catch {
      if (matches !== results || !dialog.open) return;
      manual.hidden = false;
      manual.value = text;
      manual.select();
      copyState.textContent = "Selected for manual copy.";
    }
  };
  let city,
    model,
    results,
    selection,
    shown,
    request = 0,
    checking,
    side;
  function editorScan(signal) {
    return new Promise((resolve, reject) => {
      const id = ++request;
      function cleanup() {
        window.removeEventListener("message", received);
        signal.removeEventListener("abort", abort);
      }
      function abort() {
        cleanup();
        editor.postMessage({ type: "cancelImpact", request: id });
        reject(signal.reason);
      }
      function received({ data }) {
        if (data?.type !== "impactResult" || data.request !== id) return;
        cleanup();
        if (data.error) reject(Error(data.error));
        else resolve(data.data);
      }
      signal.addEventListener("abort", abort, { once: true });
      window.addEventListener("message", received);
      editor.postMessage({ type: "impact", request: id });
    });
  }
  function update(project) {
    if (checking && !checking.aborted) stop();
    checking = null;
    if (dialog.open) dialog.close();
    rows.replaceChildren();
    origin.replaceChildren();
    search.value = "";
    clearCopy();
    model = selection = results = null;
    city = project;
    const canScan =
      city.comparison &&
      !city.review &&
      !report &&
      (city.archiveDiff || city.sampleImpact || (editor && city.local));
    trigger.hidden = !canScan;
    trigger.textContent = "Check impact";
    trigger.disabled = false;
    if (canScan && city.impact) index();
  }
  function index() {
    model = impactModel(city.files, city.impact);
    selection = model.search();
    trigger.textContent = "Impact · " + num(selection.rows.length);
    origin.replaceChildren(new Option("All changed files", ""));
    for (const f of model.changed) origin.append(new Option(f.path, f.path));
    filter.value = "all";
    revision.value = "both";
    const { base, head } = city.impact;
    const skipped = base.skipped + head.skipped,
      capped = base.capped + head.capped;
    $("#impactCoverage").textContent = [
      "Scripts scanned " + num(base.scanned) + " → " + num(head.scanned),
      skipped ? num(skipped) + " skipped" : "",
      capped ? num(capped) + " at import limit" : "",
    ]
      .filter(Boolean)
      .join(" · ");
  }
  function open() {
    if (!model) return;
    if (!dialog.open) dialog.showModal();
    render();
    search.focus({ preventScroll: true });
  }
  function check() {
    if (model) return open();
    const active = city;
    run("Checking local imports…", async (signal) => {
      checking = signal;
      trigger.disabled = true;
      try {
        const data = editor
          ? await editorScan(signal)
          : await archiveImpact(active, signal, (i, n) => {
              if (!signal.aborted)
                trigger.textContent = num(i) + " / " + num(n);
            });
        return () => {
          if (city !== active) return;
          city.impact = data;
          index();
          open();
        };
      } finally {
        if (checking === signal) {
          checking = null;
          trigger.disabled = false;
          trigger.textContent = "Check impact";
        }
      }
    });
  }
  function trace(which, start, direction, end, cycle) {
    if (dialog.open) dialog.close();
    side = which;
    return showTrace(model.graphs[side], side, start, direction, end, cycle);
  }
  function follow(item) {
    trace(item.side, item.root.path, "users", item.file.path, false);
  }
  function append() {
    const fragment = document.createDocumentFragment();
    const limit = Math.min(shown + 50, results.length);
    for (; shown < limit; shown++) {
      const match = results[shown];
      const { file, root, depth, side } = match;
      const btn = el("button", "");
      btn.title = file.path + " → " + root.path;
      const text = el("span", ""),
        label = el("strong", file.path);
      if (testPath(file.path)) label.prepend(el("i", "TEST"));
      text.append(label, el("small", "→ " + root.path));
      const hops = el("span", depth === 1 ? "Direct" : num(depth) + " hops");
      hops.className = depth === 1 ? "direct" : "indirect";
      hops.append(el("small", side === "head" ? "Head" : "Base"));
      btn.append(text, hops);
      btn.onclick = () => follow(match);
      fragment.append(btn);
    }
    rows.append(fragment);
    $("#moreImpact").hidden = shown >= results.length;
  }
  function render(recalculate = false) {
    if (!model) return;
    if (recalculate) selection = model.search(origin.value, revision.value);
    const term = search.value.trim().toLowerCase();
    results = selection.rows.filter(
      ({ file, root, depth }) =>
        (filter.value === "all" ||
          (filter.value === "direct" && depth === 1) ||
          (filter.value === "indirect" && depth > 1) ||
          (filter.value === "tests" && testPath(file.path))) &&
        (file.path.toLowerCase().includes(term) ||
          root.path.toLowerCase().includes(term)),
    );
    $("#impactTotal").textContent =
      num(selection.rows.length) +
      " unchanged " +
      (selection.rows.length === 1 ? "file" : "files");
    $("#impactBreakdown").textContent =
      num(selection.direct) +
      " direct · " +
      num(selection.indirect) +
      " indirect · " +
      num(selection.tests) +
      " with test names";
    $("#impactSummary").textContent = results.length
      ? "Showing " + num(results.length) + " · Choose a file to trace the path"
      : selection.rows.length
        ? "No matches. Clear the search or filters."
        : "No paths found. Static scans can miss aliases and dynamic imports.";
    clearCopy();
    copy.disabled = !results.length;
    rows.replaceChildren();
    rows.scrollTop = 0;
    shown = 0;
    append();
  }
  trigger.onclick = check;
  $("#closeImpact").onclick = () => dialog.close();
  $("#backImpact").onclick = () => {
    leaveTrace();
    open();
  };
  origin.onchange = revision.onchange = () => render(true);
  filter.onchange = search.oninput = () => render();
  search.onkeydown = (e) => {
    if (e.key === "Enter" && results.length) {
      e.preventDefault();
      follow(results[0]);
    }
  };
  $("#clearImpact").onclick = () => {
    origin.value = search.value = "";
    filter.value = "all";
    revision.value = "both";
    render(true);
    search.focus();
  };
  $("#moreImpact").onclick = () => {
    const i = shown;
    append();
    rows.children[i]?.focus();
  };
  function example(params = new URLSearchParams()) {
    if (!sample) return;
    stop();
    const project = { ...sample, files: sample.files.map((f) => ({ ...f })) };
    $("#url").value = project.name;
    load(project);
    const start = params.get("trace"),
      which = params.get("side") === "base" ? "base" : "head";
    if (start && model.graphs[which].nodes.has(start)) {
      trace(
        which,
        start,
        params.get("direction") === "imports" ? "imports" : "users",
        params.get("via"),
        params.get("cycle") === "1",
      );
      return;
    }
    if (params.get("tests") === "1") filter.value = "tests";
    if (params.get("file")) {
      const item = selection.rows.find(
        (m) => m.file.path === params.get("file"),
      );
      if (item) return follow(item);
    }
    open();
  }
  $("#tryImpact").hidden = !!(editor || report);
  $("#tryImpact").onclick = () => {
    if (editor || report) return;
    $("#closeDiff").click();
    example();
  };
  function serialize(params, state) {
    params.set("impact", "codeworld");
    if (!state) return;
    params.set("side", side);
    params.set("trace", state.start);
    if (state.end) params.set("via", state.end);
    if (state.direction === "imports") params.set("direction", "imports");
    if (state.cycle) params.set("cycle", "1");
  }
  return { update, example, serialize };
}
