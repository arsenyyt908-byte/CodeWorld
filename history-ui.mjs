import { stepChanges, changedAt } from "./history-data.mjs";

const $ = (s) => document.querySelector(s);
const fmt = (n) => n.toLocaleString("en");
const size = (n) => (n === undefined ? "—" : fmt(n) + " B");
const labels = {
  initial: "Initial",
  added: "Added",
  modified: "Edited",
  removed: "Removed",
};
const span = (text, name) => {
  const el = document.createElement("span");
  el.textContent = text;
  el.className = name;
  return el;
};

export function revisionLabel(frame) {
  return frame.date + (frame.ref ? "  /  " + frame.ref.slice(0, 7) : "");
}

// A missing file is a gap. An empty file has a short, selectable bar.
export function fileHistory(clip, path, jump) {
  const { frames, index } = clip;
  const values = frames.map((f) => f.sizes.get(path));
  const peak = Math.max(1, ...values.map((n) => n ?? 0));
  const wrap = document.createElement("div"),
    chart = document.createElement("div");
  wrap.className = "fileHistory";
  chart.className = "fileBars";
  chart.setAttribute("role", "group");
  chart.setAttribute("aria-label", "File size by snapshot");
  let edits = 0;
  for (let i = 0; i < frames.length; i++) {
    const value = values[i],
      edited = changedAt(frames, i, path);
    if (edited) edits++;
    const bar = document.createElement("button");
    bar.type = "button";
    bar.disabled = value === undefined;
    const label =
      i +
      1 +
      " · " +
      revisionLabel(frames[i]) +
      " · " +
      (bar.disabled ? "absent" : size(value)) +
      (edited && !bar.disabled
        ? value === values[i - 1]
          ? " · same size edit"
          : " · changed"
        : "");
    bar.title = label;
    bar.setAttribute("aria-label", label);
    if (i === index) bar.setAttribute("aria-current", "step");
    bar.classList.toggle("edited", edited);
    bar.style.setProperty(
      "--height",
      bar.disabled ? "2px" : 4 + Math.round((26 * value) / peak) + "px",
    );
    bar.onclick = () => {
      jump(i, path);
      $(".fileBars [aria-current=step]")?.focus({ preventScroll: true });
    };
    chart.append(bar);
  }
  wrap.append(
    span(
      "Size by snapshot · " + edits + (edits === 1 ? " change" : " changes"),
      "fileChartLabel",
    ),
    chart,
  );
  return wrap;
}

export function setupHistoryList({ seek, pick }) {
  const dialog = $("#stepDialog"),
    steps = $("#stepSelect"),
    search = $("#stepSearch"),
    filter = $("#stepFilter"),
    rows = $("#stepRows"),
    title = $("#stepTitle");
  let data, index, changes;
  function render() {
    const term = search.value.trim().toLowerCase();
    const selected = filter.value;
    const matches = changes.filter(
      (row) =>
        (selected === "all" ||
          selected === row.status ||
          (selected === "equal" && row.equal)) &&
        row.path.toLowerCase().includes(term),
    );
    $("#stepCount").textContent =
      fmt(matches.length) +
      " of " +
      fmt(changes.length) +
      (index ? " changed paths" : " initial paths");
    rows.replaceChildren();
    rows.scrollTop = 0;
    if (!matches.length) {
      rows.textContent = !changes.length
        ? "No file changes in this snapshot."
        : "No matching paths.";
      return;
    }
    let i = 0;
    const more = document.createElement("button");
    more.className = "moreRows";
    more.textContent = "Show more paths";
    more.onclick = () => {
      more.remove();
      const first = i,
        end = Math.min(matches.length, i + 80);
      for (; i < end; i++) {
        const row = matches[i];
        const button = document.createElement("button");
        button.className = "stepRow";
        button.dataset.change = row.status;
        const badge = row.equal ? "Same size" : labels[row.status];
        const amount =
          row.equal || !index
            ? size(row.after)
            : size(row.before) + " → " + size(row.after);
        const path = span(row.path, "stepPath");
        path.dir = "auto";
        button.append(span(badge, "stepBadge"), path, span(amount, "stepSize"));
        button.title =
          row.status === "removed"
            ? "Show in the preceding snapshot"
            : "Show in the city";
        button.onclick = () => {
          const removed = row.status === "removed";
          dialog.close();
          seek(removed ? index - 1 : index);
          pick(row.path, removed);
        };
        rows.append(button);
      }
      if (i < matches.length) rows.append(more);
      if (first) rows.children[first].focus();
    };
    more.onclick();
  }
  function selectStep() {
    const next = Number(steps.value);
    if (!data || !data.frames[next]) return;
    index = next;
    seek(index);
    changes = stepChanges(data.frames, index);
    title.textContent = index ? "Snapshot changes" : "First snapshot";
    $("#stepHint").textContent = index
      ? (data.exact
          ? "Edits include file mode changes."
          : "Edits here are based on size.") +
        " Removed files open in the preceding snapshot."
      : "This is the starting point. Choose a later snapshot to compare it with the one before.";
    filter.disabled = index === 0;
    if (!index) filter.value = "all";
    filter.options[0].textContent = index ? "All changes" : "Initial files";
    filter.options[3].disabled = !data.exact;
    filter.options[3].hidden = !data.exact;
    render();
  }
  steps.onchange = selectStep;
  search.oninput = filter.onchange = render;
  search.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      rows.querySelector(".stepRow")?.click();
    }
  };
  $("#stepClose").onclick = () => dialog.close();
  function reset() {
    if (dialog.open) dialog.close();
    rows.replaceChildren();
    steps.replaceChildren();
    search.value = "";
    data = changes = undefined;
  }
  return {
    reset,
    open(clip, mode = "all") {
      reset();
      data = clip;
      const index = clip.index;
      steps.replaceChildren(
        ...clip.frames.map(
          (frame, i) =>
            new Option(
              i +
                1 +
                " / " +
                clip.frames.length +
                " · " +
                revisionLabel(frame) +
                " · " +
                fmt(frame.files.length) +
                (frame.files.length === 1 ? " file" : " files"),
              i,
            ),
        ),
      );
      steps.value = String(index);
      filter.value = mode;
      selectStep();
      dialog.showModal();
      search.focus();
    },
  };
}

// Each report includes a complete printable table even without JS or WebGL.
// Upgrade the snapshot names to buttons without creating external links.
export function setupHistoryTable(clip, seek, stop, resize) {
  const table = $("#showTable"),
    back = $("#showCity");
  const rows = [...$("#reportText tbody").rows];
  back.hidden = true;
  table.textContent = "Snapshots";
  $("#offlineHelp").textContent =
    "Choose a snapshot to jump to that point in the city.";
  function open() {
    document.body.classList.add("isCity");
    resize();
    table.focus();
  }
  rows.forEach((row, i) => {
    const label = row.cells[0];
    const btn = document.createElement("button");
    btn.textContent = label.textContent;
    btn.onclick = () => {
      open();
      seek(i);
    };
    label.replaceChildren(btn);
  });
  back.onclick = open;
  table.onclick = () => {
    stop();
    rows.forEach((row, i) => {
      if (clip.index === i) row.setAttribute("aria-current", "step");
      else row.removeAttribute("aria-current");
    });
    back.hidden = false;
    document.body.classList.remove("isCity");
    back.focus();
  };
}
