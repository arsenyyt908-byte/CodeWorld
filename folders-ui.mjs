import { folderRows, parentOf, MAX_FILES } from "./scope.mjs";

const $ = (s) => document.querySelector(s);
const element = (tag, text) => {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  return e;
};
const num = (n) => n.toLocaleString("en");

export function setupFolders({ editor, navigate, showExample }) {
  const panel = $("#folderDialog"),
    filter = $("#folderFilter"),
    rows = $("#folderRows"),
    more = $("#loadMoreFolders");
  let city,
    findFiles = false,
    results = [],
    shown = 0,
    directories,
    paths,
    animation;
  const open = (scope, page = 1, path) => {
    if (panel.open) panel.close();
    navigate(scope, page, path);
  };
  const crumb = (text, path) => {
    const b = element("button", text);
    b.title = path || city.name;
    b.onclick = () => open(path);
    return b;
  };
  function trail(node, compact = false) {
    node.replaceChildren();
    if (compact && !city.scope) return;
    const parts = city.scope ? city.scope.split("/") : [];
    const root = crumb(compact ? "Root" : city.name, "");
    if (!parts.length) root.setAttribute("aria-current", "location");
    node.append(root);
    for (let i = 0; i < parts.length; i++) {
      if (compact && i < parts.length - 2) {
        if (i === 0) node.append(element("span", " / …"));
        continue;
      }
      const btn = crumb(parts[i], parts.slice(0, i + 1).join("/"));
      if (i === parts.length - 1) btn.setAttribute("aria-current", "location");
      node.append(element("span", " / "), btn);
    }
  }
  function appendRows() {
    const frag = document.createDocumentFragment(),
      offset = city.scope ? city.scope.length + 1 : 0;
    const end = Math.min(shown + 60, results.length);
    for (; shown < end; shown++) {
      const { path, count, page } = results[shown],
        btn = element("button");
      btn.className = findFiles ? "fileRow" : "folderRow";
      btn.title = path;
      btn.append(element("span", path.slice(offset)));
      if (findFiles) {
        btn.append(
          element(
            "span",
            city.pages > 1 ? "Page " + num(page) + "  →" : "Select  →",
          ),
        );
        btn.onclick = () => open(city.scope, page, path);
      } else {
        btn.style.setProperty(
          "--share",
          Math.max(1, (100 * count) / city.total) + "%",
        );
        btn.append(
          element(
            "span",
            city.index.truncated ? "Open  →" : num(count) + "  →",
          ),
        );
        btn.onclick = () => open(path);
      }
      frag.append(btn);
    }
    rows.append(frag);
    more.hidden = shown >= results.length;
  }
  function render() {
    const q = filter.value.trim().toLowerCase(),
      prefix = city.scope ? city.scope + "/" : "";
    if (findFiles) {
      paths ??= city.index.entries
        .filter((e) => e.path.startsWith(prefix))
        .map(({ path }, i) => ({ path, page: 1 + Math.floor(i / MAX_FILES) }));
      results = paths;
    } else if (q)
      results = directories ??= folderRows(city.index, city.scope, true);
    else results = folderRows(city.index, city.scope);
    if (q)
      results = results.filter((e) =>
        e.path.slice(prefix.length).toLowerCase().includes(q),
      );
    $("#dirMode").setAttribute("aria-pressed", String(!findFiles));
    $("#fileMode").setAttribute("aria-pressed", String(findFiles));
    const label = findFiles ? "file" : "folder";
    $("#folderSummary").textContent =
      num(results.length) +
      " " +
      label +
      (results.length === 1 ? "" : "s") +
      (city.index.truncated
        ? " · partial index"
        : " · " +
          num(city.total) +
          (city.local ? " candidate paths" : " files in scope"));
    rows.replaceChildren();
    rows.scrollTop = 0;
    shown = 0;
    if (!results.length)
      rows.append(
        element(
          "p",
          q
            ? "No matches here. Try a parent folder."
            : "No subfolders here. Switch to Files to select a tower.",
        ),
      );
    appendRows();
  }
  function reset() {
    cancelAnimationFrame(animation);
    directories = paths = undefined;
    results = [];
    rows.replaceChildren();
  }
  filter.oninput = () => {
    cancelAnimationFrame(animation);
    animation = requestAnimationFrame(render);
  };
  filter.onkeydown = (e) => {
    if (e.key === "Enter" && filter.value.trim()) {
      e.preventDefault();
      cancelAnimationFrame(animation);
      render();
      rows.querySelector("button")?.click();
    }
  };
  panel.onclose = reset;
  $("#dirMode").onclick = () => {
    findFiles = false;
    render();
  };
  $("#fileMode").onclick = () => {
    findFiles = true;
    render();
  };
  $("#closeFolders").onclick = () => panel.close();
  more.onclick = () => {
    const first = shown;
    appendRows();
    rows.children[first]?.focus();
  };
  $("#openFolders").onclick = () => {
    if (!city?.index) return;
    reset();
    trail($("#folderTrail"));
    filter.value = "";
    findFiles = !folderRows(city.index, city.scope).length;
    $("#demoFolders").hidden = !!editor || !!city.local || !!city.sampleTag;
    panel.showModal();
    render();
    filter.focus();
  };
  $("#pageBack").onclick = () => open(city.scope, city.page - 1);
  $("#pageForward").onclick = () => open(city.scope, city.page + 1);
  $("#sampleCode").onclick = $("#demoFolders").onclick = () => {
    if (panel.open) panel.close();
    showExample();
  };

  function update(next) {
    if (panel.open) panel.close();
    city = next;
    $("#scopeNav").hidden = !city?.index;
    if (!city?.index) return;
    $("#sampleCode").hidden = !!editor || !city.demo || !!city.scope;
    trail($("#scopePath"), true);
    $("#scopePages").hidden = city.pages <= 1;
    $("#pageCount").textContent = num(city.page) + " / " + num(city.pages);
    $("#pageBack").disabled = city.page <= 1;
    $("#pageForward").disabled = city.page >= city.pages;
    const label = city.scope ? city.name + " / " + city.scope : city.name;
    $("#openFolders").title = "Browse " + label;
    if (city.sampleTag)
      $("#tag").textContent = "OFFLINE  /  VS CODE " + city.sampleTag;
    const messages = [];
    if (city.pages > 1) {
      const start = (city.page - 1) * MAX_FILES;
      messages.push(
        num(start + 1) +
          "–" +
          num(Math.min(start + MAX_FILES, city.total)) +
          " of " +
          num(city.total) +
          (city.local ? " paths" : " files"),
      );
    }
    if (city.index.truncated)
      messages.push(
        city.local
          ? "Partial workspace index"
          : "Partial tree · open a folder for more",
      );
    if (city.skipped) messages.push(num(city.skipped) + " skipped");
    const cap = $("#limits").textContent.includes("Link limit reached");
    if (cap) messages.push("Link limit reached");
    $("#limits").textContent = messages.join(" · ");
  }
  function decorate(node, file) {
    if (!city?.index) return;
    const path = parentOf(file.path);
    if (!path || path === city.scope) return;
    const btn = element("button", "Focus folder");
    btn.className = "focusFolder";
    btn.title = path;
    btn.onclick = () => open(path, 1);
    node.append(btn);
  }
  return { update, decorate };
}
