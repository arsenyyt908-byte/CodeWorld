import demo from "./problems-demo.json" with { type: "json" };
import {
  countLabel,
  issueSummary,
  matchingRows,
  MAX_REPORT,
  parseProblems,
  reportSizeError,
} from "./problems.mjs";
const $ = (id) => document.getElementById(id);
const levelName = (issue) => (issue.level === 2 ? "Error" : "Warning");
const position = (issue) =>
  issue.line
    ? "L" + issue.line + (issue.column ? " · Col " + issue.column : "")
    : "File";
const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
};
function button(text, title, handle) {
  const b = el("button", "", text);
  b.title = title;
  b.setAttribute("aria-label", title);
  b.onclick = handle;
  return b;
}
function sampleLine(issue) {
  const code = el("code", "problemCode", "");
  const from = issue.column - 1,
    tail = issue.excerpt.slice(from);
  const token = tail.match(/^(?:[\w$]+|[!=<>]+|.)/)?.[0] || "";
  code.append(
    issue.excerpt.slice(0, from),
    el("mark", "", token),
    tail.slice(token.length),
  );
  return code;
}

export function setupProblems({ run, stop, load, select, editor, report }) {
  const dialog = $("problemDialog"),
    rows = $("problemRows"),
    query = $("problemQuery"),
    severity = $("problemSeverity");
  let current,
    chosen,
    order = [],
    results = [],
    shown = 0;
  function open(file) {
    if (!file) return;
    $("toolsDialog").close();
    run("Reading ESLint locally…", async (signal) => {
      if (file.size > MAX_REPORT) throw Error(reportSizeError);
      const bytes = await file.arrayBuffer();
      signal.throwIfAborted();
      const city = parseProblems(bytes);
      return () => load(city);
    });
  }
  function example(params) {
    if (!demo || editor || report) return;
    stop();
    load(structuredClone(demo));
    const file = current.files.find((f) => f.path === params?.get("file"));
    if (file)
      select(
        file,
        file.issues.findIndex(
          (i) =>
            i.line === Number(params.get("line")) &&
            (!params.has("column") ||
              i.column === Number(params.get("column"))) &&
            (!params.has("rule") || i.rule === params.get("rule")),
        ),
      );
    else if (params?.get("list") === "errors") showList(2);
    else if (params?.get("list") === "warnings") showList(1);
  }
  if (!editor && !report) {
    $("problemTools").hidden = false;
    $("tryProblems").onclick = () => example();
    $("loadProblems").onclick = () => $("problemInput").click();
    $("problemInput").onchange = ({ target }) => {
      const file = target.files[0];
      target.value = "";
      open(file);
    };
  }
  function addRows() {
    const fragment = document.createDocumentFragment();
    const end = Math.min(results.length, shown + 60);
    for (; shown < end; shown++) {
      const { file, issue, index } = results[shown];
      const row = el("button", "problemRow", "");
      row.dataset.level = issue.level;
      const head = el("span", "problemRowTop", "");
      head.append(
        el("strong", "problemSeverity", levelName(issue)),
        el("span", "problemRule", issue.rule),
      );
      const where = el("span", "problemRowBottom", "");
      where.append(
        el("span", "problemPath", file.path),
        el("span", "problemLocation", position(issue)),
      );
      row.append(head, where);
      if (issue.message)
        row.append(el("span", "problemMessage", issue.message));
      row.onclick = () => {
        dialog.close();
        select(file, index);
        $("detail").querySelector("button")?.focus({ preventScroll: true });
      };
      fragment.append(row);
    }
    rows.append(fragment);
    $("problemMore").hidden = shown >= results.length;
  }
  function search(preserve = false) {
    const scroll = preserve ? rows.scrollTop : 0,
      limit = preserve ? shown : 0;
    results = matchingRows(current.files, Number(severity.value), query.value);
    $("problemCount").textContent = results.length
      ? countLabel(results.length, "problem") +
        " in " +
        countLabel(new Set(results.map((row) => row.file.path)).size, "file")
      : order.length
        ? "No matching problems."
        : "No errors or warnings reported.";
    rows.replaceChildren();
    shown = 0;
    do {
      addRows();
    } while (shown < Math.min(limit, results.length));
    rows.scrollTop = scroll;
  }
  function showList(level = 0, keep = false) {
    if (!current) return;
    if (!keep) {
      severity.value = String(level);
      query.value = "";
    }
    search();
    if (!dialog.open) dialog.showModal();
    query.focus();
  }
  $("closeProblems").onclick = () => dialog.close();
  $("openProblems").onclick = () => showList();
  $("problemErrors").onclick = () => showList(2);
  $("problemWarnings").onclick = () => showList(1);
  $("problemMore").onclick = addRows;
  severity.onchange = query.oninput = () => search();
  query.onkeydown = (e) => {
    if (e.key === "Enter" && !e.isComposing) {
      e.preventDefault();
      rows.firstElementChild?.click();
    }
  };
  $("nextProblem").onclick = () => {
    if (!order.length) return;
    const idx = order.findIndex((row) => row.issue === chosen);
    const row = order[(idx + 1) % order.length];
    select(row.file, row.index);
  };
  function update(city) {
    const enabled = !!city.problems;
    const same = city.problems?.live && current?.problems.live;
    if (!same) {
      if (dialog.open) dialog.close();
      rows.replaceChildren();
      results = [];
      query.value = "";
      severity.value = "0";
    }
    current = enabled ? city : undefined;
    chosen = undefined;
    order = [];
    document.body.classList.toggle("problemMode", enabled);
    $("problemSummary").hidden = !enabled;
    if (!enabled) return;
    const info = city.problems;
    order = matchingRows(city.files, 0, "");
    const origin = info.live
      ? "VS CODE  /  LIVE PROBLEMS"
      : city.problemExample
        ? "EXAMPLE  /  ESLINT"
        : "LOCAL  /  ESLINT";
    $("tag").textContent = $("problemOrigin").textContent = origin;
    $("stats").textContent =
      countLabel(city.files.length, "file") + " · height by problem count";
    $("legend").replaceChildren();
    $("limits").textContent = [
      info.capped ? "Problem limit reached. Showing a subset." : "",
      info.partial
        ? "Partial view · " + info.total.toLocaleString("en") + " indexed"
        : "",
    ]
      .filter(Boolean)
      .join(" · ");
    $("problemErrors").querySelector("b").textContent =
      info.errors.toLocaleString("en");
    $("problemWarnings").querySelector("b").textContent =
      info.warnings.toLocaleString("en");
    $("problemStatus").textContent = order.length
      ? countLabel(order.length, "problem") +
        " in " +
        countLabel(info.affected, "file")
      : "No errors or warnings reported.";
    $("nextProblem").hidden = !order.length;
    $("problemHint").textContent = info.live
      ? "Only errors and warnings reported by VS Code in indexed files appear here. Refresh to rescan the workspace."
      : "Errors come first. Choose a problem to find its tower. The report stays in this tab.";
    if (dialog.open) search(true);
  }
  function decorate(panel, file, issueIndex) {
    const index =
      Number.isInteger(issueIndex) && file.issues[issueIndex] ? issueIndex : 0;
    const issue = (chosen = file.issues[index]);
    const title = el("div", "problemFile", file.path);
    panel.replaceChildren(title);
    if (!issue) {
      panel.append(
        el(
          "p",
          "problemClear",
          "No errors or warnings reported for this file.",
        ),
      );
      return;
    }
    const info = current.problems;
    const body = el("div", "problemDetail", "");
    body.dataset.level = issue.level;
    const header = el("div", "problemRowTop", "");
    header.append(
      el("strong", "problemSeverity", levelName(issue)),
      el("span", "problemLocation", position(issue)),
    );
    body.append(header, el("div", "problemRule", issue.rule));
    if (issue.message) body.append(el("p", "problemMessage", issue.message));
    if (current.problemExample && issue.excerpt) body.append(sampleLine(issue));
    panel.append(body);
    const nav = el("div", "problemNav", "");
    if (file.issues.length > 1) {
      const step = (direction) =>
        select(
          file,
          (index + direction + file.issues.length) % file.issues.length,
        );
      nav.append(
        button("‹", "Previous problem in this file", () => step(-1)),
        el("span", "", index + 1 + " / " + file.issues.length),
        button("›", "Next problem in this file", () => step(1)),
      );
    }
    const back = button("List", "Return to problem list", () =>
      showList(0, true),
    );
    nav.append(back);
    panel.append(nav);
    if (editor && info.live) {
      const action = button(
        "Open at line " + issue.line,
        "Open diagnostic in VS Code",
        () =>
          editor.postMessage({
            type: "problem",
            version: info.version,
            slot: issue.slot,
          }),
      );
      action.className = "openProblem";
      panel.append(action);
    }
  }
  function serialize(params, file) {
    params.set("problems", "eslint");
    if (!file) return;
    params.set("file", file);
    if (chosen) {
      params.set("line", chosen.line);
      params.set("column", chosen.column);
      params.set("rule", chosen.rule);
    }
  }
  function remember(path) {
    if (!current || !path) return;
    const before = chosen;
    return () => {
      const file = current?.files.find((f) => f.path === path);
      if (!file) return;
      const index = file.issues.findIndex(
        (i) =>
          i.line === before?.line &&
          i.column === before.column &&
          i.rule === before.rule &&
          i.level === before.level,
      );
      select(file, index);
    };
  }
  return {
    open,
    example,
    update,
    decorate,
    serialize,
    remember,
    clear: () => {
      chosen = undefined;
    },
  };
}
