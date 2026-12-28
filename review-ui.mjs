import sample from "./review-demo.json" with { type: "json" };
import {
  lineReview,
  localReview,
  pullUrl,
  reviewProgress,
  reviewStates,
} from "./review.mjs";
import { statusColors } from "./comparison.mjs";
const $ = (s) => document.querySelector(s);
const create = (name, text) => {
  const el = document.createElement(name);
  el.textContent = text;
  return el;
};
const num = (n) => n.toLocaleString("en");
export function demoReview() {
  const { name, review, files } = sample;
  return {
    ...lineReview(
      name,
      review,
      files.map(([path, status, additions, deletions]) => ({
        path,
        status,
        additions,
        deletions,
      })),
    ),
    sampleReview: true,
  };
}
export function lineLabel(f) {
  return f.binary
    ? "Binary"
    : "+" + num(f.additions) + "  −" + num(f.deletions);
}
function totals(el, f) {
  el.replaceChildren(
    create("b", "+" + num(f.additions)),
    "  ",
    create("b", "−" + num(f.deletions)),
  );
  el.classList.add("reviewTotals");
}
function readSessionStorage() {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}
function external(text, url) {
  const link = create("a", text);
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}
function diffLink(city, f) {
  const url = pullUrl(city) + "/files";
  const link = external("GitHub diff ↗", url);
  // GitHub file anchors use the SHA-256 of the UTF-8 repository path.
  // Without Web Crypto the ordinary files tab is still available.
  if (window.crypto?.subtle) {
    crypto.subtle
      .digest("SHA-256", new TextEncoder().encode(f.path))
      .then((hash) => {
        link.href =
          url +
          "#diff-" +
          Array.from(new Uint8Array(hash), (n) =>
            n.toString(16).padStart(2, "0"),
          ).join("");
      })
      .catch(() => {});
  }
  return link;
}
export function setupReview({ editor, load, select, openList, recolor }) {
  let city = null,
    progress = null,
    parent = null,
    balance = false;
  function colors(useBalance) {
    balance = useBalance;
    $("#reviewStatus").setAttribute("aria-pressed", String(!balance));
    $("#reviewBalance").setAttribute("aria-pressed", String(balance));
    $("#balanceLegend").hidden = !balance;
    $("#changeCounts").hidden = balance;
  }
  function changeMode(useBalance) {
    if (!city?.review) return;
    colors(useBalance);
    recolor();
  }
  $("#reviewStatus").onclick = () => changeMode(false);
  $("#reviewBalance").onclick = () => changeMode(true);
  const bar = $("#reviewBar"),
    next = $("#reviewNext"),
    count = $("#reviewCount"),
    filter = $("#filterStatus");
  const standard = Array.from(filter.options);
  const activePath = () =>
    $("#detail").hidden ? undefined : $("#detail").dataset.reviewFile;
  function viewed(f) {
    return !!progress?.seen.has(f.path);
  }
  function update() {
    bar.max = city.files.length;
    bar.value = progress.seen.size;
    count.textContent = num(bar.value) + " / " + num(bar.max) + " viewed";
    const done = bar.value === bar.max;
    next.disabled = done;
    next.textContent = done ? "All viewed ✓" : "Next file →";
    const skip = $("#detail .skipFile");
    if (skip) skip.disabled = done;
  }
  function advance() {
    const current = activePath();
    const f = progress.next(current);
    if (!f) return;
    if (f.path === current && progress.seen.size === city.files.length - 1) {
      $("#detail .toggleViewed")?.focus();
      return;
    }
    select(f);
  }
  next.onclick = advance;
  $("#reviewLocal").onclick = () => {
    parent = city;
    load(localReview(city));
  };
  function setCity(data) {
    const keep =
      city?.review &&
      city.name === data.name &&
      city.review.head === data.review?.head &&
      city.review.base === data.review?.base;
    city = data;
    const mode = !!city.review;
    $("#reviewMode").hidden = !mode;
    colors(mode && !!city.balance);
    document.body.classList.toggle("reviewing", mode);
    $("#snapshotMode").hidden = mode;
    $("#reviewPanel").hidden = !mode;
    $("#reviewLocal").hidden = !editor || mode || !data.lineStats;
    $("#exitDiff").textContent = mode
      ? parent && data.local
        ? "Back to compare"
        : "Exit review"
      : "Exit compare";
    $("#diffListTitle").textContent = mode
      ? "Files by changed lines"
      : "Changes";
    if (!mode) {
      parent = null;
      progress = null;
      filter.replaceChildren(...standard);
      return;
    }
    if (!keep)
      progress = reviewProgress(city, city.local ? null : readSessionStorage());
    const jump = $("#openPull");
    jump.hidden = city.local;
    if (!city.local) {
      jump.href = pullUrl(city);
      jump.textContent = city.review.state + " #" + city.review.number + " ↗";
    } else jump.removeAttribute("href");
    totals($("#lineTotals"), city.review);
    count.title = city.local
      ? "Only in this view. No GitHub review is submitted."
      : "Stored in this tab when available. No GitHub review is submitted.";
    filter.replaceChildren(
      new Option("All changes", "changes"),
      new Option("Not viewed", "pending"),
      new Option("Viewed", "viewed"),
      ...reviewStates
        .filter((k) => city.comparison.counts[k])
        .map((k) => new Option(k[0].toUpperCase() + k.slice(1), k)),
    );
    update();
  }
  function decorate(box, f) {
    box.dataset.reviewFile = f.path;
    const status = create(
      "strong",
      f.status[0].toUpperCase() + f.status.slice(1),
    );
    status.style.setProperty("--status", statusColors[f.status]);
    const lines = create("span", f.binary ? "Binary file" : "");
    if (!f.binary) totals(lines, f);
    box.replaceChildren(status, " · " + f.language + "\n", f.path, "\n");
    if (f.previous) box.append("Previously " + f.previous + "\n");
    box.append(lines);
    const actions = create("div", "");
    actions.className = "diffActions";
    if (editor) {
      const preview = create(
        "button",
        f.status === "modified" ? "Open diff in VS Code" : "Open snapshot",
      );
      preview.onclick = () =>
        editor.postMessage({ type: "snapshot", path: f.path });
      actions.append(preview);
    } else if (!city.local) {
      actions.append(diffLink(city, f));
      if (f.status !== "removed")
        actions.append(
          external(
            "Source ↗",
            "https://github.com/" +
              city.name +
              "/blob/" +
              city.review.head +
              "/" +
              f.path.split("/").map(encodeURIComponent).join("/"),
          ),
        );
    }
    const toggle = create("button", "");
    toggle.className = "toggleViewed";
    const sync = () => {
      toggle.textContent = viewed(f) ? "✓ Viewed" : "Mark viewed";
      toggle.setAttribute("aria-pressed", String(viewed(f)));
    };
    toggle.onclick = () => {
      progress.toggle(f.path);
      recolor(f);
      sync();
      update();
    };
    sync();
    const skip = create("button", "Next →");
    skip.className = "skipFile";
    skip.disabled = next.disabled;
    skip.onclick = advance;
    skip.title = "Next unviewed file";
    const list = create("button", "Files");
    list.onclick = () => openList("changes");
    actions.append(toggle, skip, list);
    box.append(actions);
  }
  function back() {
    if (city.review && parent) {
      const previous = parent;
      parent = null;
      load(previous);
      return true;
    }
    return false;
  }
  return {
    setCity,
    viewed,
    decorate,
    back,
    activePath,
    get balance() {
      return balance;
    },
  };
}
