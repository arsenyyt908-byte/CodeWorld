const $ = (s) => document.querySelector(s);
// Enhance the existing printable table only when a working WebGL view exists.
export function setupReportView(city, { select, viewed, stop }) {
  const showCity = $("#showCity"),
    showTable = $("#showTable"),
    search = $("#reportSearch"),
    filter = $("#reportFilter"),
    sort = $("#reportSort"),
    body = $("#reportText tbody"),
    summary = $("#reportSummary");
  const rows = Array.from(body.rows, (row, index) => ({
    row,
    file: city.files[index],
    index,
  }));
  function cityView() {
    document.body.classList.add("isCity");
    window.onresize();
    showTable.focus();
  }
  function jump(file) {
    cityView();
    select(file);
    $("#detail .toggleViewed")?.focus({ preventScroll: true });
  }
  for (const { row, file } of rows) {
    const cell = row.cells[0],
      button = document.createElement("button");
    button.title = "Fly to this file";
    button.append(cell.firstElementChild);
    button.onclick = () => jump(file);
    cell.prepend(button);
  }
  function update() {
    const term = search.value.trim().toLowerCase(),
      mode = filter.value;
    let count = 0,
      add = 0,
      del = 0;
    for (const { file, row } of rows) {
      const done = viewed(file);
      row.classList.toggle("seen", done);
      row.hidden =
        !file.path.toLowerCase().includes(term) ||
        !(
          mode === "all" ||
          mode === file.status ||
          (mode === "pending" && !done) ||
          (mode === "viewed" && done) ||
          (mode === "binary" && file.binary)
        );
      if (row.hidden) continue;
      count++;
      add += file.additions;
      del += file.deletions;
    }
    const fmt = (n) => n.toLocaleString("en");
    summary.textContent = count
      ? fmt(count) +
        " of " +
        fmt(rows.length) +
        "  ·  +" +
        fmt(add) +
        "  −" +
        fmt(del)
      : "No files match your filters.";
  }
  sort.onchange = () => {
    const key = sort.value;
    rows.sort((a, b) =>
      key === "path"
        ? a.file.path.localeCompare(b.file.path)
        : b.file[key] - a.file[key] || a.index - b.index,
    );
    body.replaceChildren(...rows.map((item) => item.row));
  };
  filter.onchange = search.oninput = update;
  showCity.hidden = false;
  $("#reportControls").hidden = false;
  $("#offlineHelp").hidden = true;
  showTable.onclick = () => {
    stop();
    if (document.pointerLockElement) document.exitPointerLock();
    document.body.classList.remove("isCity");
    update();
    search.focus();
  };
  showCity.onclick = cityView;
  const impact = $("#reportImpact");
  if (impact) {
    const shortcut = $("#showImpactReport");
    shortcut.hidden = false;
    shortcut.onclick = () => {
      showTable.click();
      impact.focus({ preventScroll: true });
      impact.scrollIntoView({ block: "start" });
    };
    for (const target of impact.querySelectorAll("[data-change]")) {
      const button = document.createElement("button");
      button.title = "Fly to the changed file";
      button.append(target.firstElementChild);
      const file = city.files[Number(target.dataset.change)];
      button.onclick = () => jump(file);
      target.replaceWith(button);
    }
  }
  window.addEventListener(
    "keydown",
    (event) => {
      if (document.body.classList.contains("isCity")) return;
      event.stopPropagation();
      if (event.key === "Escape" && !search.value) cityView();
    },
    true,
  );
}
