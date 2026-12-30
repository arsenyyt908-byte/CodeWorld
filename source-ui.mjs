import { sourceRows, sourceText } from "./source.mjs";
import { importLine } from "./imports.mjs";

const $ = (s) => document.querySelector(s);
const num = (n) => n.toLocaleString("en");
const pageSize = 160;

export function setupSource(run) {
  const dialog = $("#sourceDialog"),
    box = $("#sourceRows"),
    wrap = $("#wrapLines"),
    prev = $("#prevEdit"),
    next = $("#nextEdit");
  let model, page, change, importIndex;
  const field = (tag, value) => {
    const el = document.createElement(tag);
    el.textContent = value;
    return el;
  };
  function paint(target = importIndex) {
    const start = page * pageSize,
      end = Math.min(start + pageSize, model.rows.length);
    const fragment = document.createDocumentFragment();
    let highlight;
    for (let i = start; i < end; i++) {
      const { kind, left, right, text } = model.rows[i];
      const row = field("div", "");
      row.className =
        "sourceLine" + (kind > 0 ? " inserted" : kind < 0 ? " deleted" : "");
      const eol = text.match(/(\r\n?|\n)$/)?.[0] || "";
      const code = field(
        "code",
        text.slice(0, text.length - eol.length).replace(/^\ufeff/, "⟨BOM⟩") ||
          "\u200b",
      );
      if (kind)
        code.append(
          field(
            "small",
            eol === "\r\n"
              ? "CRLF"
              : eol === "\n"
                ? "LF"
                : eol
                  ? "CR"
                  : "No newline",
          ),
        );
      row.append(
        field("span", left ?? ""),
        field("span", right ?? ""),
        field("span", kind > 0 ? "+" : kind < 0 ? "−" : ""),
        code,
      );
      if (i === target) {
        highlight = row;
        row.setAttribute("aria-current", "true");
      }
      fragment.append(row);
    }
    if (!model.rows.length) fragment.append(field("p", "Empty file"));
    box.replaceChildren(fragment);
    box.scrollTop = box.scrollLeft = 0;
    if (highlight)
      highlight.scrollIntoView({ block: "center", inline: "nearest" });
    $("#sourceRange").textContent = model.rows.length
      ? num(start + 1) + "–" + num(end) + " / " + num(model.rows.length)
      : "0 lines";
    $("#sourcePrev").disabled = !page;
    $("#sourceNext").disabled = end >= model.rows.length;
    const n = model.changes.length;
    prev.disabled = next.disabled = !n;
    $("#editPosition").textContent = n
      ? (change === -1 ? "" : change + 1 + " / ") +
        num(n) +
        (n === 1 ? " change" : " changes")
      : "";
  }
  function jump(step) {
    const { changes } = model;
    if (!changes.length) return;
    if (change === -1) {
      const boundary = page * pageSize;
      change =
        step > 0
          ? changes.findIndex((i) => i >= boundary)
          : changes.findLastIndex((i) => i < boundary + pageSize);
      if (change < 0) change = step > 0 ? 0 : changes.length - 1;
    } else change = (change + step + changes.length) % changes.length;
    const index = changes[change];
    page = Math.floor(index / pageSize);
    paint(index);
  }
  prev.onclick = () => jump(-1);
  next.onclick = () => jump(1);
  for (const [id, step] of [
    ["#sourcePrev", -1],
    ["#sourceNext", 1],
  ])
    $(id).onclick = () => {
      page += step;
      change = -1;
      paint();
    };
  wrap.onclick = () => {
    const wrapped = box.classList.toggle("wrapped");
    wrap.setAttribute("aria-pressed", String(wrapped));
  };
  $("#closeSource").onclick = () => dialog.close();
  dialog.onclose = () => {
    if (dialog.open) return;
    model = null;
    box.replaceChildren();
    $("#sourcePath").textContent = $("#sourceSummary").textContent = "";
  };
  return (city, path, target) => {
    const diff = city.archiveDiff;
    run("Reading local source…", async (signal) => {
      const [before, after] = await Promise.all([
        diff ? sourceText(diff.base, path, signal) : null,
        sourceText(diff ? diff.head : city.index, path, signal),
      ]);
      signal.throwIfAborted();
      if (before === null && after === null)
        throw Error("File unavailable. Reopen the project.");
      const data = sourceRows(before, after, !!diff);
      const line =
        target && !diff && after
          ? importLine(
              new Map(city.files.map((f) => [f.path, f])),
              path,
              target,
              after,
            )
          : undefined;
      return () => {
        model = data;
        change = -1;
        importIndex = line ? line - 1 : -1;
        page = line ? Math.floor(importIndex / pageSize) : 0;
        $("#sourcePath").textContent = path;
        $("#sourceSummary").textContent = diff
          ? (before === null
              ? "New file · "
              : after === null
                ? "Removed file · "
                : "") +
            (data.coarse ? "Large block grouped · " : "") +
            "+" +
            num(data.added) +
            "  −" +
            num(data.removed)
          : (line ? "Import on line " + num(line) + " · " : "") +
            num(data.rows.length) +
            (data.rows.length === 1 ? " line" : " lines");
        $("#sourceChanges").hidden = !data.changes.length;
        box.classList.toggle("single", !diff);
        dialog.showModal();
        if (data.changes.length) jump(1);
        else paint();
        box.focus({ preventScroll: true });
      };
    });
  };
}
