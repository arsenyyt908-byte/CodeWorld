import {
  MAX_COVERAGE,
  decodeCoverage,
  parseCoverage,
  band,
  branchView,
  coverageBands,
  byMissed,
  missed,
  percent,
  lineRange,
  gapPreview,
} from "./coverage.mjs";
import { byPath } from "./scope.mjs";
import demo from "./coverage-demo.json" with { type: "json" };

const $ = (id) => document.getElementById(id);
const fmt = (n) => n.toLocaleString("en");
const label = (total, one) => fmt(total) + " " + one + (total === 1 ? "" : "s");
function element(name, text, className) {
  const el = document.createElement(name);
  el.textContent = text;
  if (className) el.className = className;
  return el;
}

export function setupCoverage({
  run,
  stop,
  load,
  select,
  editor,
  report,
  recolor,
}) {
  const dialog = $("coverageDialog"),
    query = $("coverageFilter"),
    view = $("coverageView"),
    order = $("coverageOrder"),
    rows = $("coverageRows");
  let current,
    measured = [],
    branches = false,
    withGaps = [],
    filtered = [],
    shown = 0,
    activeLine;
  function open(file) {
    if (!file) return;
    $("toolsDialog").close();
    run("Reading LCOV locally…", async (signal) => {
      if (file.size > MAX_COVERAGE)
        throw Error("LCOV reports must be at most 16 MiB.");
      const bytes = await file.arrayBuffer();
      signal.throwIfAborted();
      const city = parseCoverage(decodeCoverage(bytes));
      return () => load(city);
    });
  }
  function example(params) {
    if (!demo || editor || report) return;
    stop();
    load(structuredClone(demo));
    if (params?.get("metric") === "branches") chooseMetric(true);
    const file = current.files.find((f) => f.path === params?.get("file"));
    if (file) select(file, Number(params.get("line")));
    else if (params?.get("list") === "missed") showList();
  }
  if (!editor && !report) {
    $("coverageTools").hidden = false;
    $("tryCoverage").onclick = () => example();
    $("loadCoverage").onclick = () => $("coverageInput").click();
    $("coverageInput").onchange = ({ target }) => {
      const file = target.files[0];
      target.value = "";
      open(file);
    };
  }

  function update(city) {
    if (dialog.open) dialog.close();
    const enabled = !!city.coverage;
    document.body.classList.toggle("coverageMode", enabled);
    $("coverageOverview").hidden = !enabled;
    current = enabled ? city : undefined;
    branches = false;
    measured = [];
    withGaps = [];
    filtered = [];
    selected = undefined;
    rows.replaceChildren();
    query.value = "";
    activeLine = undefined;
    if (!enabled) return;
    renderMetric();
    if (report) setupTable(city);
  }
  const metric = (file) => (branches ? branchView(file) : file);
  function chooseMetric(next) {
    if (!current?.coverage.branches || branches === next) return;
    branches = next;
    renderMetric();
    recolor();
  }
  $("coverageLines").onclick = () => chooseMetric(false);
  $("coverageBranches").onclick = () => chooseMetric(true);
  function renderMetric() {
    const city = current,
      c = metric(city.coverage);
    const files = (measured = city.files.map(metric));
    withGaps = files.filter(missed).sort(byMissed);
    const units = branches ? "branches" : "lines";
    $("coverageSwitch").hidden = !city.coverage.branches;
    $("coverageLines").setAttribute("aria-pressed", String(!branches));
    $("coverageBranches").setAttribute("aria-pressed", String(branches));
    const stamp = $("coverageBranches");
    if (city.coverage.branches) {
      stamp.textContent = "Branches · " + percent(branchView(city.coverage));
      $("coverageLines").textContent = "Lines · " + percent(city.coverage);
    }
    $("tag").textContent =
      (city.coverageExample ? "EXAMPLE" : city.redacted ? "PRIVATE" : "LCOV") +
      (branches ? "  /  BRANCH COVERAGE" : "  /  LINE COVERAGE");
    $("stats").textContent =
      label(files.length, "file") + " · height by measured lines";
    $("limits").textContent = "";
    $("coveragePercent").textContent = percent(c);
    $("coverageRatio").textContent =
      fmt(c.hit) + " / " + fmt(c.lines) + (branches ? " taken" : " lines hit");
    $("coverageMeter").firstElementChild.style.width =
      (100 * c.hit) / c.lines + "%";
    $("showCoverage").textContent = missed(c)
      ? fmt(missed(c)) +
        " missed " +
        (missed(c) === 1 ? (branches ? "branch" : "line") : units) +
        " ↗"
      : "All files ↗";
    $("coverageNext").hidden = !withGaps.length;
    $("coverageNext").textContent =
      withGaps.length === 1 ? "Show file" : "Next file →";
    const seen = new Set(files.map(band));
    $("legend").replaceChildren(
      ...Object.entries(coverageBands)
        .filter(([key]) => seen.has(key))
        .map(([, [text, color]]) => {
          const el = element("span", text);
          el.style.setProperty("--c", color);
          return el;
        }),
    );
    view.value = withGaps.length ? "missed" : "all";
    order.value = "count";
    $("coverageTitle").textContent =
      fmt(missed(c)) +
      " missed " +
      (missed(c) === 1 ? (branches ? "branch" : "line") : units) +
      " in " +
      label(withGaps.length, "file");
    $("coverageHint").textContent =
      (branches
        ? "A line may run while a branch is never taken. Select a file to inspect these lines."
        : "Each line hit by any test counts once. The report covers only measured lines.") +
      (c.empty
        ? " " +
          label(c.empty, "file") +
          (branches ? " without branch data." : " without line data.")
        : "") +
      (c.merged ? " " + label(c.merged, "repeated record") + " merged." : "") +
      (editor ? " Only exact matches in this workspace can open." : "");
  }
  let selected;
  $("coverageNext").onclick = () => {
    const next =
      (withGaps.findIndex((f) => f.path === selected?.path) + 1) %
      withGaps.length;
    if (withGaps[next]) select(withGaps[next].original ?? withGaps[next]);
  };
  function addRows() {
    const fragment = document.createDocumentFragment();
    const limit = Math.min(filtered.length, shown + 60);
    for (; shown < limit; shown++) {
      const f = filtered[shown],
        btn = element("button", "", "coverageRow");
      btn.style.setProperty("--tone", coverageBands[band(f)][1]);
      btn.style.setProperty(
        "--rate",
        f.lines ? (f.hit * 100) / f.lines + "%" : "0%",
      );
      const name = element("span", f.path, "covName");
      name.title = f.path;
      const detail = f.gaps.length
        ? (branches ? "On lines " : "Missed lines ") + gapPreview(f)
        : gapPreview(f);
      btn.append(
        name,
        element("strong", percent(f)),
        element("span", detail, "covGaps"),
        element("span", f.lines ? fmt(missed(f)) + " missed" : "—", "covCount"),
      );
      btn.onclick = () => {
        dialog.close();
        select(f.original ?? f);
        $("detail")
          .querySelector("button:not([disabled]),a")
          ?.focus({ preventScroll: true });
      };
      fragment.append(btn);
    }
    rows.append(fragment);
    $("coverageMore").hidden = shown === filtered.length;
  }
  function search() {
    if (!current) return;
    const term = query.value.trim().toLowerCase();
    filtered = measured.filter(
      (f) =>
        f.path.toLowerCase().includes(term) &&
        (view.value === "all" ||
          (view.value === "missed" ? missed(f) > 0 : band(f) === view.value)),
    );
    filtered.sort(
      order.value === "name"
        ? byPath
        : order.value === "rate"
          ? (a, b) =>
              (a.lines ? a.hit / a.lines : 2) -
                (b.lines ? b.hit / b.lines : 2) || byMissed(a, b)
          : byMissed,
    );
    rows.replaceChildren();
    shown = 0;
    const gaps = filtered.reduce((sum, f) => sum + missed(f), 0);
    $("coverageCount").textContent = filtered.length
      ? label(filtered.length, "file") + " · " + fmt(gaps) + " missed"
      : "No matching files. Try another filter.";
    addRows();
    rows.scrollTop = 0;
  }
  function showList() {
    if (!current) return;
    search();
    dialog.showModal();
    query.focus({ preventScroll: true });
  }
  $("coverageMore").onclick = addRows;
  $("showCoverage").onclick = showList;
  $("closeCoverage").onclick = () => dialog.close();
  query.oninput = view.onchange = order.onchange = search;

  function decorate(p, original, line) {
    const f = metric(original);
    selected = f;
    activeLine = undefined;
    const head = element("strong", f.path, "covFile");
    p.replaceChildren(
      head,
      element(
        "span",
        f.lines
          ? percent(f) +
              " · " +
              fmt(f.hit) +
              " / " +
              fmt(f.lines) +
              (branches ? " branches taken · " : " lines hit · ") +
              fmt(missed(f)) +
              " missed"
          : branches
            ? "No branch data for this file."
            : "No measured lines in this report.",
        "covFileStats",
      ),
    );
    const back = element("button", "← Coverage list", "covReturn");
    back.onclick = showList;
    if (f.gaps.length) {
      const prev = element("button", "‹"),
        next = element("button", "›"),
        range = element("span", "");
      prev.setAttribute("aria-label", "Previous missed range");
      next.setAttribute("aria-label", "Next missed range");
      range.setAttribute("aria-live", "polite");
      const nav = element("div", "", "covRange");
      nav.append(prev, range, next);
      p.append(nav);
      const source =
        f.inWorkspace && editor
          ? element("button", "Open missed line")
          : current.coverageExample
            ? element("a", "View on GitHub ↗")
            : null;
      if (source) {
        if (editor)
          source.onclick = () =>
            editor.postMessage({
              type: "coverageLine",
              ...(branches ? { branch: true } : {}),
              path: f.path,
              line: activeLine,
            });
        else {
          source.target = "_blank";
          source.rel = "noopener noreferrer";
        }
        source.className = "covSource";
        p.append(source);
      } else if (editor)
        p.append(element("span", "No exact workspace match.", "covFileStats"));
      let step = 0;
      if (line) {
        const j = f.gaps.findIndex((value, i) => !(i % 2) && value === line);
        if (j >= 0) step = j;
      }
      function jump(i) {
        step = i;
        activeLine = f.gaps[i];
        const end = branches ? activeLine : f.gaps[i + 1];
        range.textContent =
          (activeLine === end ? "Line " : "Lines ") +
          (branches
            ? activeLine + " · " + f.gaps[i + 1] + " missed"
            : lineRange(f.gaps, i)) +
          " · " +
          (i / 2 + 1) +
          "/" +
          f.gaps.length / 2;
        prev.disabled = i === 0;
        next.disabled = i + 2 >= f.gaps.length;
        if (source && !editor)
          source.href =
            "https://github.com/arsenyyt908-byte/CodeWorld/blob/v2.6.0/" +
            f.path.split("/").map(encodeURIComponent).join("/") +
            "#L" +
            activeLine +
            (end > activeLine ? "-L" + end : "");
      }
      prev.onclick = () => jump(step - 2);
      next.onclick = () => jump(step + 2);
      jump(step);
    }
    p.append(back);
  }

  function setupTable(city) {
    const table = $("reportText").querySelector("tbody"),
      files = city.files.slice().sort(byMissed);
    function backToCity() {
      document.body.classList.add("isCity");
      window.onresize();
      $("showTable").focus();
    }
    $("offlineHelp").hidden = false;
    $("offlineHelp").textContent = "Select a file to inspect it in the city.";
    $("showCity").hidden = false;
    $("showCity").onclick = backToCity;
    $("showTable").onclick = () => {
      document.body.classList.remove("isCity");
      $("showCity").focus();
    };
    for (const [i, row] of [...table.rows].entries()) {
      const f = files[i],
        button = element("button", f.path);
      button.onclick = () => {
        backToCity();
        select(f);
      };
      row.cells[0].replaceChildren(button);
    }
  }
  function serialize(params, path) {
    params.set("coverage", "codeworld");
    if (branches) params.set("metric", "branches");
    if (dialog.open) params.set("list", "missed");
    else if (path) {
      params.set("file", path);
      if (activeLine) params.set("line", activeLine);
    }
  }
  return { open, example, update, decorate, serialize, metric };
}
