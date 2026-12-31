import { traceFrom } from "./trace.mjs";
import { MAX_LINKS } from "./data.mjs";
import { byPath } from "./scope.mjs";

const $ = (s) => document.querySelector(s);
const number = (n) => n.toLocaleString("en");
const count = (n, noun) => number(n) + " " + noun + (n === 1 ? "" : "s");
const example = "examples/hello-world/index.js";

function fileLabel(path) {
  const name = document.createElement("span");
  name.className = "traceName";
  const i = path.lastIndexOf("/") + 1;
  const file = document.createElement("strong");
  file.textContent = path.slice(i);
  const dir = document.createElement("span");
  dir.textContent = path.slice(0, i) || "Project root";
  name.append(file, dir);
  return name;
}

export function setupTrace({
  editor,
  viewSource,
  draw,
  leave,
  inspect,
  focus,
}) {
  const panel = $("#tracePanel"),
    list = $("#traceRows"),
    input = $("#traceFind"),
    root = $("#traceRoot"),
    summary = $("#traceSummary"),
    back = $("#traceBack");
  let graph,
    city,
    users,
    imports,
    walk,
    path,
    chosen,
    picking,
    cyclic,
    snapshot;
  let results, shown, copyTimer;

  function reset() {
    panel.hidden = $("#traceBanner").hidden = true;
    document.body.classList.remove("tracing");
    walk = users = imports = path = chosen = results = null;
    picking = cyclic = false;
    list.replaceChildren();
    input.value = "";
    $("#traceText").value = "";
    $("#traceText").hidden = true;
    $("#tracePins").replaceChildren();
    root.replaceChildren();
    root.removeAttribute("title");
    for (const button of $("#traceFocus").children)
      button.removeAttribute("title");
    $("#traceProject").textContent = $("#traceHeadline").textContent = "";
    clearTimeout(copyTimer);
  }

  function update(next, project, side) {
    reset();
    snapshot = side;
    $("#traceLabel").hidden = !!side;
    $("#backImpact").hidden = !side;
    graph = next;
    city = project;
    $("#traceLanguage").hidden = !city.importExample;
    if (city.importExample) $("#traceLanguage").value = city.importExample;
    $("#traceOpen").hidden = !!side || !graph || (!graph.edges && !city.local);
  }

  function close(toFile) {
    if (!walk) return;
    const file = graph.nodes.get(toFile)?.file;
    reset();
    leave();
    if (file) inspect(file);
    else if (!$("#traceOpen").hidden)
      $("#traceOpen").focus({ preventScroll: true });
  }

  function open(start, direction, end, cycle = false) {
    if (!graph?.nodes.has(start)) return false;
    users = traceFrom(graph, start, "users");
    imports = traceFrom(graph, start, "imports");
    panel.hidden = $("#traceBanner").hidden = false;
    document.body.classList.add("tracing");
    root.replaceChildren(fileLabel(start));
    root.title = start + " · Change starting file";
    $("#traceUsers").textContent = "Used by  " + number(users.results.length);
    $("#traceDeps").textContent = "Imports  " + number(imports.results.length);
    walk = (direction ? direction === "imports" : !users.results.length)
      ? imports
      : users;
    input.value = "";
    picking = false;
    show(end, cycle);
    return true;
  }

  function show(end, cycle = false) {
    cyclic = !!(cycle && walk.cycle.length);
    path = cyclic
      ? walk.cycle
      : end && end !== walk.start
        ? walk.route(end)
        : [];
    chosen = path.length
      ? cyclic
        ? path[1]
        : city.importExample
          ? path[0]
          : end
      : walk.start;
    render();
    draw(walk, path, chosen);
  }

  function summaryKey(type, label) {
    const span = document.createElement("span");
    span.className = type;
    span.textContent = label;
    return span;
  }

  function render() {
    const route = path.length > 0 && !picking;
    $("#traceProject").textContent = city.importExample
      ? city.name
      : city.name +
        "  /  " +
        (snapshot
          ? "IMPACT · " + snapshot.toUpperCase()
          : city.demo
            ? "EXPRESS DEMO"
            : "LOCAL");
    $("#traceHeadline").textContent = route
      ? (cyclic ? "Import cycle" : "Shortest path") +
        " · " +
        count(path.length - 1, "hop")
      : count(walk.results.length, "file") +
        (walk.direction === "users"
          ? walk.results.length === 1
            ? " depends on "
            : " depend on "
          : " imported by ") +
        walk.start.split("/").at(-1);
    const key = $("#traceKey");
    if (route)
      key.replaceChildren(
        summaryKey("traceDirect", "Importer"),
        summaryKey("traceIndirect", "Via"),
        summaryKey("traceOrigin", "Imported file"),
      );
    else
      key.replaceChildren(
        summaryKey("traceOrigin", "Start"),
        summaryKey("traceDirect", number(walk.direct) + " direct"),
        summaryKey("traceIndirect", number(walk.indirect) + " indirect"),
      );
    $("#traceUsers").setAttribute("aria-pressed", String(walk === users));
    $("#traceDeps").setAttribute("aria-pressed", String(walk === imports));
    $("#traceTabs").hidden = picking || route;
    $("#traceCopy").hidden = !route;
    $("#traceText").hidden = true;
    $("#traceText").value = "";
    $("#traceCopy").textContent = "Copy path";
    back.hidden = !picking && !route;
    back.textContent = picking ? "← Cancel" : "← Results";
    $("#traceCycle").hidden = picking || route || !walk.cycle.length;
    $("#traceExample").hidden =
      picking ||
      route ||
      !city.demo ||
      walk.start !== "lib/utils.js" ||
      !walk.parents.has(example);
    panel.classList.toggle("withPath", route);
    $("#traceFocus").hidden = !route;
    $("#traceEdit").hidden =
      !editor && !(viewSource && city.local && city.index && !snapshot);
    $("#traceEdit").textContent = !editor
      ? "View source"
      : snapshot
        ? "Open in comparison"
        : "Open in VS Code";
    input.hidden = route;
    input.placeholder = picking ? "Choose a starting file…" : "Filter by path…";
    const tips = ["Visible files only", "static imports"];
    if (
      [...graph.nodes.values()].some(
        (node) => node.imports.length && /\.go$/i.test(node.file.path),
      )
    )
      tips.push("Go links represent packages");
    if (graph.capped) tips.push(count(graph.capped, "file") + " at scan limit");
    if ((route ? path.length - 1 : walk.results.length) > MAX_LINKS)
      tips.push(number(MAX_LINKS) + " arcs shown");
    if (city.pages > 1) tips.push("page " + city.page + " of " + city.pages);
    $("#traceScope").textContent = tips.join(" · ");
    if (route) {
      summary.textContent =
        (cyclic ? "Cycle" : "Import order") +
        " · " +
        count(path.length - 1, "hop");
      results = path;
      showList();
    } else filter();
  }

  function filter() {
    const term = input.value.trim().toLowerCase();
    const pool = picking
      ? [...graph.nodes.keys()].sort((a, b) => {
          const left = graph.nodes.get(a),
            right = graph.nodes.get(b);
          return (
            right.users.length - left.users.length ||
            right.imports.length - left.imports.length ||
            byPath(left.file, right.file)
          );
        })
      : walk.results;
    results = term ? pool.filter((p) => p.toLowerCase().includes(term)) : pool;
    summary.textContent = picking
      ? "Start at any visible file"
      : term
        ? number(results.length) +
          (results.length === 1 ? " match" : " matches") +
          " · " +
          number(pool.length) +
          " total"
        : number(walk.direct) +
          " direct  ·  " +
          number(walk.indirect) +
          " indirect";
    showList();
  }
  function showList() {
    list.replaceChildren();
    shown = 0;
    list.scrollTop = 0;
    if (!results.length) {
      const p = document.createElement("p");
      p.textContent = input.value.trim()
        ? "No matches. Try a shorter path."
        : !graph.edges
          ? "No local imports found on this page. Try a wider folder or clear the language filter. Only static links to visible files are shown."
          : "No paths found in this direction. Switch direction or select another file. Static scans can miss imports.";
      list.append(p);
    }
    append();
  }
  function append() {
    const route = path.length > 0 && !picking;
    const stop = Math.min(results.length, shown + 50);
    const frag = document.createDocumentFragment();
    for (; shown < stop; shown++) {
      const entry = results[shown],
        index = shown;
      const row = document.createElement("button");
      row.title = entry;
      row.className = "traceRow";
      row.append(fileLabel(entry));
      if (route) {
        const step = document.createElement("span");
        step.className = "traceStep";
        step.textContent =
          cyclic && index === path.length - 1 ? "1" : index + 1;
        row.prepend(step);
        row.classList.add(
          index === 0
            ? "traceDirect"
            : index === path.length - 1
              ? "traceOrigin"
              : "traceIndirect",
        );
        row.setAttribute("aria-pressed", String(entry === chosen));
        row.onclick = () => {
          chosen = entry;
          mark();
          focus(graph.nodes.get(entry).file);
        };
      } else {
        const info = document.createElement("span");
        const depth = walk.depth.get(entry);
        info.className =
          "traceHops " +
          (depth === 1 || picking ? "traceDirect" : "traceIndirect");
        info.textContent = picking
          ? "Used by " + number(graph.nodes.get(entry).users.length)
          : depth === 1
            ? "Direct"
            : number(depth) + " hops";
        row.append(info);
        row.onclick = () => {
          if (picking) open(entry);
          else show(entry);
          (path.length ? back : root).focus({ preventScroll: true });
        };
      }
      frag.append(row);
    }
    if (shown < results.length) {
      const more = document.createElement("button");
      more.className = "traceMore";
      more.textContent = "More · " + number(results.length - shown) + " left";
      more.onclick = () => {
        const i = shown;
        more.remove();
        append();
        list.children[i]?.focus();
      };
      frag.append(more);
    }
    list.append(frag);
    if (route) mark();
  }

  function mark() {
    for (const row of list.querySelectorAll(".traceRow"))
      row.setAttribute("aria-pressed", String(row.title === chosen));
    $("#traceStart").disabled = walk.start === chosen;
    for (const el of $("#traceFocus").children) el.title = chosen;
  }
  function escape() {
    if (picking) {
      picking = false;
      input.value = "";
      render();
      root.focus({ preventScroll: true });
    } else if (path.length) {
      show();
      input.focus({ preventScroll: true });
    } else close();
  }
  function pick(file) {
    if (!walk || !file) return;
    if (picking) return open(file.path);
    if (path.includes(file.path)) {
      chosen = file.path;
      mark();
      focus(file);
      list
        .querySelector('[aria-pressed="true"]')
        ?.scrollIntoView({ block: "nearest" });
    } else if (walk.parents.has(file.path)) show(file.path);
    else open(file.path);
  }

  root.onclick = () => {
    if (picking) return escape();
    picking = true;
    input.value = "";
    render();
    input.focus();
  };
  input.oninput = filter;
  input.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      list.querySelector(".traceRow")?.click();
    }
  };
  $("#traceUsers").onclick = $("#traceDeps").onclick = (e) => {
    walk = e.currentTarget.id === "traceUsers" ? users : imports;
    input.value = "";
    show();
  };
  $("#traceCycle").onclick = () => show(null, true);
  $("#traceExample").onclick = () => show(example);
  $("#traceExit").onclick = () => close();
  $("#traceInspect").onclick = () => close(chosen);
  $("#traceStart").onclick = () => open(chosen);
  $("#traceEdit").onclick = () => {
    const step = path.indexOf(chosen);
    const next =
      step >= 0 && !picking && !snapshot ? path[step + 1] : undefined;
    if (editor)
      editor.postMessage({
        type: snapshot ? "snapshot" : "open",
        path: chosen,
        ...(next ? { importTarget: next } : {}),
      });
    else if (city.local && city.index && !snapshot && graph.nodes.has(chosen))
      viewSource?.(city, chosen, next);
  };
  back.onclick = escape;
  $("#traceCopy").onclick = async () => {
    const value = path.join("\n  → "),
      current = path;
    const btn = $("#traceCopy");
    clearTimeout(copyTimer);
    try {
      await navigator.clipboard.writeText(value);
      if (path !== current || picking) return;
      btn.textContent = "Copied!";
      copyTimer = setTimeout(() => (btn.textContent = "Copy path"), 1700);
    } catch {
      if (path !== current || picking) return;
      const field = $("#traceText");
      field.value = value;
      field.hidden = false;
      field.select();
    }
  };
  return {
    update,
    open,
    close,
    escape,
    pick,
    get active() {
      return !!walk;
    },
    get exportData() {
      return { path, walk, city, cyclic, snapshot, chosen };
    },
    get state() {
      return (
        walk && {
          start: walk.start,
          direction: walk.direction,
          end:
            path.length && !cyclic
              ? walk === users
                ? path[0]
                : path.at(-1)
              : undefined,
          cycle: cyclic,
        }
      );
    },
    search() {
      if (path.length && !picking) show();
      input.focus();
      input.select();
    },
  };
}
