"use strict";

// The static document contains every project for script-free readers.
// Start in the head so parsing a partial response never shows all files.
document.documentElement.classList.add("opening");
document.addEventListener(
  "DOMContentLoaded",
  () => {
    try {
      startGuide();
    } finally {
      document.documentElement.classList.remove("opening");
    }
  },
  { once: true },
);

function startGuide() {
  const find = (s, root = document) => root.querySelector(s);
  const all = (s, root = document) => Array.from(root.querySelectorAll(s));
  const projects = all("article"),
    languages = all("#languages a");
  const picker = find("#picker"),
    search = find("input"),
    count = find("#count");
  const message = find("#message"),
    locale = find("#locale");
  const small = matchMedia("(max-width: 760px)");
  const ru = document.documentElement.lang === "ru";
  const base = find('link[rel="canonical"]').href;
  const pageTitle = document.title;
  const options = new Map();
  for (const project of projects) {
    const files = all(".file", project);
    options.set("#" + project.id, { project, file: files[0] });
    for (const file of files) options.set("#" + file.id, { project, file });
  }
  let active, timer;
  function announce(text) {
    clearTimeout(timer);
    message.textContent = text;
    timer = setTimeout(() => {
      message.textContent = "";
    }, 2200);
  }
  function filter() {
    const q = search.value.toLowerCase().trim();
    let n = 0;
    for (const a of languages) {
      a.hidden = !a.dataset.search.includes(q);
      if (!a.hidden) n++;
    }
    find("#empty").hidden = n > 0;
    count.textContent = q ? n + " / " + languages.length : String(n);
  }
  function mark(a, value) {
    if (value) a.setAttribute("aria-current", value);
    else a.removeAttribute("aria-current");
  }
  // Bringing e.g. C++ into view must scroll only the language list.
  // scrollIntoView also moves the whole document when the sidebar is tall.
  function revealLanguage() {
    if (!picker.open) return;
    const list = find("#languages");
    const box = list.getBoundingClientRect();
    const choice = find("[aria-current]", list).getBoundingClientRect();
    if (choice.top < box.top) list.scrollTop += choice.top - box.top;
    else if (choice.bottom > box.bottom)
      list.scrollTop += choice.bottom - box.bottom;
  }
  function show(hash, reason) {
    active = options.get(hash) || options.values().next().value;
    const { project, file } = active;
    for (const p of projects) p.hidden = p !== project;
    for (const f of all(".file", project)) f.hidden = f !== file;
    for (const a of languages) mark(a, a.hash === "#" + project.id && "page");
    for (const a of all(".route a,.extra a", project))
      mark(a, a.hash === "#" + file.id && "step");
    locale.hash = "#" + file.id;
    find("#editorPath").textContent = find("h3", file).textContent;
    find("[data-street]", project).hash =
      "imports=" +
      project.id +
      "&walk=" +
      encodeURIComponent(find("h3", file).textContent);
    document.title = !options.has(hash)
      ? pageTitle
      : find("h2", project).textContent +
        " · " +
        find("h3", file).textContent +
        " · CodeWorld";
    message.textContent = "";
    if (reason === "project" || reason === "history") {
      search.value = "";
      filter();
      if (small.matches) picker.open = false;
      else picker.open = true;
      revealLanguage();
      window.scrollTo(0, 0);
      find("h2", project).focus({ preventScroll: true });
    } else if (reason === "file") {
      find("h3", file).focus({ preventScroll: true });
      const box = find(".workspace", project).getBoundingClientRect();
      if (
        box.top < 0 ||
        find("pre", file).getBoundingClientRect().top > innerHeight - 100
      ) {
        find(".workspace", project).scrollIntoView({ block: "start" });
      }
    }
  }
  function navigate(a) {
    if (location.hash !== a.hash) history.pushState(null, "", a.hash);
    show(a.hash, a.closest("#languages") ? "project" : "file");
  }
  function fit() {
    picker.open = !small.matches;
  }
  fit();
  small.addEventListener("change", fit);
  search.addEventListener("input", filter);
  search.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    if (event.key === "Escape") {
      if (search.value) {
        search.value = "";
        filter();
      } else if (small.matches) {
        picker.open = false;
        find("summary").focus();
      }
      event.preventDefault();
      return;
    }
    const q = search.value.trim().toLowerCase();
    const first =
      languages.find((a) => a.textContent.toLowerCase() === q) ||
      languages.find((a) => a.hash === "#" + q) ||
      languages.find((a) => !a.hidden);
    if (!first) return;
    if (event.key === "Enter") {
      event.preventDefault();
      navigate(first);
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      first.focus();
    }
  });
  document.addEventListener("keydown", (event) => {
    if (
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.isComposing
    )
      return;
    if (event.key === "/" && event.target !== search) {
      event.preventDefault();
      picker.open = true;
      search.focus();
      search.select();
      return;
    }
    const nav = event.target.closest("nav");
    if (!nav) return;
    const isLang = nav.id === "languages";
    const keys = isLang
      ? ["ArrowUp", "ArrowDown"]
      : ["ArrowLeft", "ArrowRight"];
    const links = all("a:not([hidden])", nav);
    let i = links.indexOf(event.target);
    if (event.key === "Home") i = 0;
    else if (event.key === "End") i = links.length - 1;
    else if (event.key === keys[0]) i--;
    else if (event.key === keys[1]) i++;
    else return;
    event.preventDefault();
    if (isLang && i < 0) search.focus();
    else links[(i + links.length) % links.length].focus();
  });
  async function copy(button) {
    const url = button.dataset.copy === "url";
    const value = url
      ? base + "#" + active.file.id
      : find("code", active.file).textContent;
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      // The Clipboard API may be denied on a local file. Never claim a failed copy succeeded.
      const field = document.createElement("textarea");
      field.className = "clipboard";
      field.value = value;
      document.body.append(field);
      let ok = false;
      try {
        field.select();
        ok = document.execCommand("copy");
      } catch {}
      field.remove();
      button.focus({ preventScroll: true });
      if (!ok) {
        if (url) {
          window.prompt(ru ? "Скопируй ссылку" : "Copy this link", value);
          return;
        }
        const range = document.createRange();
        range.selectNodeContents(find("code", active.file));
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        announce(
          ru
            ? "Код выделен. Скопируй его вручную."
            : "Code selected. Copy it manually.",
        );
        return;
      }
    }
    announce(
      url
        ? ru
          ? "Ссылка скопирована"
          : "Link copied"
        : ru
          ? "Код скопирован"
          : "Code copied",
    );
  }
  document.addEventListener("click", (event) => {
    if (
      event.button !== 0 ||
      event.defaultPrevented ||
      event.altKey ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey
    )
      return;
    const a = event.target.closest('a[href^="#"]');
    if (a && options.has(a.hash)) {
      event.preventDefault();
      navigate(a);
      return;
    }
    const button = event.target.closest("[data-copy]");
    if (button) copy(button);
  });
  function restore() {
    if (location.hash === "#main") return;
    show(location.hash, "history");
  }
  window.addEventListener("hashchange", restore);
  document.documentElement.classList.add("interactive");
  show(location.hash, "initial");
  window.addEventListener("load", revealLanguage, { once: true });
}
