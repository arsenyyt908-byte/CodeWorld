import {
  branchNames,
  comparePublic,
  revision,
  statusNames,
  statusColors,
} from "./comparison.mjs";
import sample from "./comparison-demo.json" with { type: "json" };
import { fetchPull, pullSpec, reviewStates } from "./review.mjs";
import { setupReview, demoReview, lineLabel } from "./review-ui.mjs";
const $ = (s) => document.querySelector(s);
const el = (tag, label) => {
  const a = document.createElement(tag);
  a.textContent = label;
  return a;
};
const labelFor = (value) => value[0].toUpperCase() + value.slice(1);
const bytes = (n) => (n === null ? "—" : n.toLocaleString("en") + " B");
const short = (s) => (s.label === s.sha ? s.sha.slice(0, 7) : s.label);

export function setupRevisions({
  editor,
  archives,
  viewSource,
  load,
  select,
  stop,
  recolor,
}) {
  const review = setupReview({ editor, load, select, openList, recolor });
  const panel = $("#comparison"),
    dialog = $("#diffDialog"),
    list = $("#diffList"),
    project = $("#diffRepo"),
    base = $("#diffBase"),
    head = $("#diffHead"),
    choices = $("#refChoices"),
    filter = $("#filterStatus"),
    search = $("#filterPath"),
    rows = $("#diffRows");
  let current,
    previous,
    task,
    refTask,
    field = base,
    results = [],
    request = 0,
    busy = false;
  project.required = !editor;
  $("#tryPull").hidden = !!editor;
  $("#tryZip").hidden = !archives;
  let pullMode = false;
  if (editor) {
    $("#diffIntro").textContent =
      "Compare committed files in this local folder. Your working tree stays untouched.";
    $("#branches").textContent = "List local refs";
  }
  function message(text, error = false) {
    $("#diffNote").textContent = text;
    $("#diffNote").dataset.error = String(error);
  }
  function resetChoices() {
    refTask?.abort();
    choices.replaceChildren();
    choices.hidden = true;
    $("#refs").replaceChildren();
    message("");
  }
  function refs(names = [], error) {
    if (!dialog.open || busy) return;
    if (error) {
      message(error, true);
      return;
    }
    message(
      names.length
        ? "Pick a field, then a name below. You can also type a tag or commit ID."
        : "No names found. Try a commit ID.",
    );
    for (const name of names) {
      $("#refs").append(new Option(name, name));
      const b = el("button", name);
      b.type = "button";
      b.onclick = () => {
        field.value = name;
        field = field === base ? head : base;
        field.focus();
        field.select();
      };
      choices.append(b);
    }
    choices.hidden = !names.length;
  }
  function projectMode() {
    resetChoices();
    pullMode =
      !editor &&
      (/\/pull\//i.test(project.value) ||
        /^[\w.-]+\/[\w.-]+#/.test(project.value.trim()));
    base.required = head.required = !pullMode;
    $(".diffRefs").hidden = $("#branches").hidden = pullMode;
    $("#runDiff").textContent = pullMode
      ? "Review files ↗"
      : "Compare files ↗";
    if (pullMode) message("Tower height shows lines added plus lines removed.");
  }
  project.oninput = projectMode;
  for (const input of [base, head]) input.onfocus = () => (field = input);
  $("#branches").onclick = async () => {
    resetChoices();
    message(editor ? "Reading local refs…" : "Loading up to 100 branches…");
    if (editor) {
      editor.postMessage({ type: "refs" });
      return;
    }
    refTask = new AbortController();
    const { signal } = refTask;
    try {
      const names = await branchNames(project.value, signal);
      if (!signal.aborted) refs(names);
    } catch (e) {
      if (!signal.aborted) message(e.message, true);
    }
  };
  $("#swapRefs").onclick = () => {
    [base.value, head.value] = [head.value, base.value];
  };
  function working(on) {
    busy = on;
    for (const item of $("#diffForm").elements) item.disabled = on;
    $("#tryDiff").disabled = on;
    $("#tryPull").disabled = on;
    $("#tryZip").disabled = on;
    $("#tryImpact").disabled = on;
    $("#runDiff").textContent = on
      ? "Loading…"
      : pullMode
        ? "Review files ↗"
        : "Compare files ↗";
  }
  function cancel() {
    refTask?.abort();
    if (!busy) return;
    if (editor) editor.postMessage({ type: "cancelComparison" });
    task?.abort();
    working(false);
  }
  function close() {
    cancel();
    dialog.close();
  }
  $("#closeDiff").onclick = close;
  dialog.oncancel = cancel;
  $("#compareGit").onclick = () => {
    stop();
    if (current.index?.archive) return $("#otherZip").click();
    resetChoices();
    working(false);
    const diff = current.comparison;
    const reuse = diff && !current.sampleDiff && !current.review;
    project.value = editor ? "" : current.name;
    projectMode();
    base.value = reuse ? diff.base.label : editor ? "HEAD~1" : "";
    head.value = reuse ? diff.head.label : current.ref || "HEAD";
    dialog.showModal();
    base.focus();
    base.select();
  };
  function sampleCity() {
    return { ...sample, files: sample.files.map((f) => ({ ...f })) };
  }
  $("#tryDiff").onclick = () => {
    close();
    load(sampleCity());
  };
  $("#tryPull").onclick = () => {
    if (editor) return;
    close();
    load(demoReview());
  };
  $("#tryZip").onclick = () => {
    if (!archives) return;
    close();
    archives.example();
  };
  function failure(error) {
    working(false);
    message(error, true);
  }
  $("#diffForm").onsubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    resetChoices();
    task = new AbortController();
    const { signal } = task;
    try {
      if (!editor && pullMode) {
        const spec = pullSpec(project.value);
        if (!spec)
          throw Error("Paste a GitHub pull request URL or owner/repo#123.");
        working(true);
        message("Loading changed files…");
        const city = await fetchPull(spec, signal);
        if (!signal.aborted) {
          working(false);
          close();
          load(city);
        }
        return;
      }
      const a = revision(base.value),
        b = revision(head.value);
      working(true);
      message(
        editor
          ? "Reading committed files locally…"
          : "Reading both file trees from GitHub…",
      );
      if (editor) {
        editor.postMessage({
          type: "compare",
          base: a,
          head: b,
          request: ++request,
        });
        return;
      }
      const city = await comparePublic(project.value, a, b, signal);
      if (!signal.aborted) {
        working(false);
        close();
        load(city);
      }
    } catch (error) {
      if (!signal.aborted) failure(error.message);
    }
  };
  function openList(mode = "changes") {
    filter.value = mode;
    search.value = "";
    renderList();
    list.showModal();
    search.focus();
  }
  function renderList() {
    const term = search.value.toLowerCase().trim(),
      mode = filter.value;
    results = current.files.filter(
      (f) =>
        (mode === "all" ||
          (mode === "pending" && !review.viewed(f)) ||
          (mode === "viewed" && review.viewed(f)) ||
          (mode === "changes"
            ? f.status !== "unchanged"
            : mode === f.status)) &&
        (f.path.toLowerCase().includes(term) ||
          f.previous?.toLowerCase().includes(term)),
    );
    rows.replaceChildren();
    $("#diffTotal").textContent = results.length
      ? results.length.toLocaleString("en") +
        (results.length === 1 ? " path" : " paths") +
        " · Choose a file to fly to it"
      : "No matching paths.";
    const more = el("button", "Show more paths");
    more.className = "moreRows";
    let i = 0;
    more.onclick = () => {
      more.remove();
      const last = Math.min(i + 80, results.length);
      const start = i;
      for (; i < last; i++) {
        const f = results[i],
          btn = el("button", "");
        btn.style.setProperty("--status", statusColors[f.status]);
        btn.append(
          el("span", (review.viewed(f) ? "✓ " : "") + labelFor(f.status)),
          el("span", f.path),
          el(
            "span",
            current.review
              ? lineLabel(f)
              : bytes(f.before) + " → " + bytes(f.after),
          ),
        );
        btn.onclick = () => {
          list.close();
          select(f);
        };
        rows.append(btn);
      }
      if (i < results.length) rows.append(more);
      if (start) rows.children[start].focus();
    };
    more.onclick();
    rows.scrollTop = 0;
  }
  filter.onchange = search.oninput = renderList;
  search.onkeydown = (e) => {
    if (e.key === "Enter" && results.length) {
      e.preventDefault();
      rows.firstElementChild.click();
    }
  };
  $("#closeDiffList").onclick = () => list.close();
  $("#browseChanges").onclick = () =>
    openList(
      current.comparison.counts.unchanged === current.files.length
        ? "all"
        : "changes",
    );
  $("#exitDiff").onclick = () => {
    stop();
    if (review.back()) return;
    if (editor) editor.postMessage({ type: "refresh" });
    else {
      $("#url").value =
        previous.demo || previous.battle || previous.local ? "" : previous.name;
      load(previous);
    }
  };
  function setCity(city) {
    // Preserve the original city while inspecting either side of a ZIP diff.
    if (!city.comparison && !city.index?.zipBack) previous = undefined;
    else if (!current?.comparison && !current?.index?.zipBack)
      previous = current;
    $("#backToZip").hidden = !city.index?.zipBack;
    current = city;
    review.setCity(city);
    const diff = city.comparison;
    if (dialog.open) {
      working(false);
      close();
    }
    if (list.open) list.close();
    results = [];
    panel.hidden = !diff;
    $("#diffLabel").textContent = city.archiveDiff
      ? "ZIP / FILES"
      : "GIT / FILES";
    const skipped = city.archiveDiff && city.skipped;
    $("#zipSkipped").hidden = !skipped;
    $("#zipSkipped").textContent = skipped
      ? skipped.toLocaleString("en") + " skipped · filtered source files only"
      : "";
    document.body.classList.toggle("comparing", !!diff);
    $("#compareGit").hidden =
      !!city.profile || (!!city.local && !editor && !city.index?.archive);
    $("#compareGit").title = city.index?.archive
      ? "Choose a second ZIP to compare locally"
      : "Compare two branches, tags or commits";
    $("#compareGit").textContent = city.index?.archive
      ? "⇄ Compare ZIP"
      : diff && !city.review
        ? "⇄ Recompare"
        : "⇄ Compare";
    $("#languages").hidden = $("#theme").hidden = !!diff;
    $("#card").hidden = !!city.local || !!diff;
    if (editor) {
      $("#heat").hidden = $("#imports").hidden = !!diff;
      $("#refresh").hidden = !!diff;
    }
    if (!diff) return;
    $("#versions").hidden = true;
    $("#refLabels").replaceChildren();
    for (const ref of [diff.base, diff.head]) {
      if (ref === diff.head) $("#refLabels").append(" → ");
      const label = el("span", short(ref));
      label.title =
        !ref.sha || ref.label === ref.sha
          ? ref.label
          : ref.label + " · " + ref.sha;
      $("#refLabels").append(label);
    }
    const group = $("#changeCounts");
    group.replaceChildren();
    for (const key of city.review
      ? reviewStates.filter((k) => diff.counts[k])
      : statusNames) {
      const b = el("button", labelFor(key));
      b.prepend(el("strong", diff.counts[key].toLocaleString("en")));
      b.style.setProperty("--status", statusColors[key]);
      b.onclick = () => openList(key);
      group.append(b);
    }
  }
  function decorate(p, file) {
    if (current.review) return review.decorate(p, file);
    const status = el("strong", labelFor(file.status));
    status.style.setProperty("--status", statusColors[file.status]);
    p.replaceChildren(
      status,
      " · " +
        file.language +
        "\n" +
        file.path +
        "\n" +
        bytes(file.before) +
        " → " +
        bytes(file.after),
    );
    const box = el("div", "");
    box.className = "diffActions";
    if (editor) {
      const btn = el(
        "button",
        file.status === "modified" ? "Open diff in VS Code" : "Open snapshot",
      );
      btn.onclick = () =>
        editor.postMessage({ type: "snapshot", path: file.path });
      box.append(btn);
    } else if (current.archiveDiff) {
      const view = el(
        "button",
        file.status === "unchanged" ? "View source" : "View diff",
      );
      view.className = "viewDiff";
      view.onclick = () => viewSource(current, file.path);
      box.append(view);
      for (const [key, size] of [
        ["base", file.before],
        ["head", file.after],
      ]) {
        if (size === null) continue;
        const btn = el("button", "Open " + key);
        btn.onclick = () =>
          archives.inspect(current.archiveDiff[key], file.path);
        box.append(btn);
      }
    } else if (!current.local) {
      for (const [side, size] of [
        ["base", file.before],
        ["head", file.after],
      ]) {
        if (size === null) continue;
        const link = el("a", labelFor(side) + " ↗");
        link.href =
          "https://github.com/" +
          current.name +
          "/blob/" +
          current.comparison[side].sha +
          "/" +
          file.path.split("/").map(encodeURIComponent).join("/");
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        box.append(link);
      }
    }
    const more = el("button", "Files");
    more.onclick = () => openList(file.status);
    box.append(more);
    p.append(box);
  }
  function editorMessage(data) {
    if (data?.type === "refs") refs(data.names, data.error);
    if (data?.type === "comparisonError" && busy && data.request === request)
      failure(data.error);
    if (data?.type === "city" && data.city?.comparison) {
      if (!busy || data.request !== request) return false;
      editor.postMessage({ type: "acceptComparison", request });
    }
    return true;
  }
  return { setCity, decorate, editorMessage, sampleCity, review };
}
