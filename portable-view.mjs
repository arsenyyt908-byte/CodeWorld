import { cityStats } from "./portable.mjs";
const $ = (s) => document.querySelector(s);

// Filtering and sorting can work without WebGL. Bind 3D navigation only
// after the renderer is ready. Static HTML still works with scripts disabled.
export function setupCityTable(city) {
  const data = cityStats(city);
  const body = $("#reportText tbody"),
    filter = $("#reportFilter"),
    search = $("#reportSearch"),
    sort = $("#reportSort"),
    summary = $("#reportSummary"),
    back = $("#showCity");
  const rows = data.rows.map((entry, i) => ({ ...entry, row: body.rows[i] }));
  const match = {
    all: () => true,
    linked: (r) => r.users || r.imports,
    orphan: (r) => !r.users && !r.imports,
    entry: (r) => !r.users,
    cycle: (r) => r.cycle,
  };
  function refresh() {
    const term = search.value.toLowerCase().trim();
    let shown = 0;
    for (const r of rows) {
      r.row.hidden =
        !match[filter.value](r) || !r.file.path.toLowerCase().includes(term);
      if (!r.row.hidden) shown++;
    }
    summary.textContent = shown
      ? shown.toLocaleString("en") +
        " of " +
        rows.length.toLocaleString("en") +
        " files"
      : "No matching files";
  }
  filter.onchange = search.oninput = refresh;
  sort.onchange = () => {
    const key = sort.value;
    rows.sort((a, b) =>
      key === "name"
        ? a.file.path.localeCompare(b.file.path)
        : key === "lines"
          ? b.file.lines - a.file.lines || a.index - b.index
          : b[key] - a[key] || b.imports - a.imports || a.index - b.index,
    );
    body.replaceChildren(...rows.map((r) => r.row));
  };
  refresh();
  $("#reportControls").hidden = false;
  return ({ select, stop, trace }) => {
    function resume() {
      document.body.classList.add("isCity");
      window.onresize();
      $("#showTable").focus({ preventScroll: true });
    }
    back.hidden = false;
    back.onclick = resume;
    $("#offlineHelp").hidden = true;
    $("#showTable").onclick = () => {
      stop();
      if (document.pointerLockElement) document.exitPointerLock();
      document.body.classList.remove("isCity");
      search.focus({ preventScroll: true });
    };
    for (const r of rows) {
      const cell = r.row.cells[0];
      const button = document.createElement("button");
      button.title = "Find this tower in 3D";
      button.append(cell.firstElementChild);
      button.onclick = () => {
        resume();
        select(r.file.path);
      };
      cell.prepend(button);
      if (r.users || r.imports) {
        const open = document.createElement("button");
        open.className = "mapTrace";
        open.textContent = r.cycle ? "Trace cycle" : "Trace";
        open.setAttribute("aria-label", open.textContent + " · " + r.file.path);
        open.onclick = () => {
          resume();
          trace(r.file.path, r.cycle);
        };
        const loop = cell.querySelector(".inLoop");
        if (loop) loop.classList.add("printLoop");
        cell.append(open);
      }
    }
    window.addEventListener(
      "keydown",
      (event) => {
        if (document.body.classList.contains("isCity")) return;
        event.stopPropagation();
        if (event.key === "Escape" && !search.value) resume();
      },
      true,
    );
  };
}
