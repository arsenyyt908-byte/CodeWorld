const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { exampleProject } = require("../import-examples.mjs");
const { importGraph, traceFrom } = require("../trace.mjs");
const { importLine } = require("../imports.mjs");
const zip = require("../scripts/zip-fixture.cjs");
const examples = require("../imports-demo.json");
const notes = require("./notes.json");

const site = "https://arsenyyt908-byte.github.io/CodeWorld/";
const github = "https://github.com/arsenyyt908-byte/CodeWorld";
const marketplace =
  "https://marketplace.visualstudio.com/items?itemName=arsenyyt908-byte.codeworld-city";
const read = (name) =>
  fs
    .readFileSync(path.join(__dirname, name), "utf8")
    .replace(/\r\n/g, "\n")
    .trim();
const script = read("view.js"),
  css = read("style.css");
const digest = (s) => createHash("sha256").update(s).digest("base64");
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
const aliases = {
  luau: "roblox роблокс луау",
  lua: "луа",
  go: "golang го",
  rust: "раст",
  csharp: "cs c sharp dotnet си шарп",
  java: "jvm джава",
  kotlin: "kt jvm котлин",
  godot: "gd годот гдскрипт",
  dart: "flutter",
  ruby: "rb руби",
  js: "jsx mjs javascript джаваскрипт",
  ts: "tsx typescript тайпскрипт",
  python: "py питон пайтон",
  c: "си",
  cpp: "cxx си++",
};
const svg = (body, box = "0 0 24 24") =>
  `<svg aria-hidden="true" viewBox="${box}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">${body}</svg>`;
const icons = {
  logo: svg(
    '<path d="M2 20V9l5-2v13m3 0V4l5-2v18m3 0V10l4 2v8" stroke-width="2.5"/>',
  ),
  arrow: svg('<path d="M5 12h14m-6-6 6 6-6 6"/>'),
  out: svg('<path d="M6 18 18 6M6 6h12v12"/>'),
  copy: svg(
    '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M15 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v9a1 1 0 0 0 1 1h1"/>',
  ),
  link: svg(
    '<path d="m10 14 4-4m-1-4 1-1a4 4 0 1 1 6 6l-4 4a4 4 0 0 1-5 0m0 3-1 1a4 4 0 1 1-6-6l4-4a4 4 0 0 1 5 0"/>',
  ),
  zip: svg('<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>'),
  search: svg('<circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/>'),
  city: svg('<path d="m12 2 9 5v10l-9 5-9-5V7l9-5Zm0 20V12M3 7l9 5 9-5"/>'),
  menu: svg('<path d="M4 6h16M4 12h16M4 18h16"/>'),
};

function tower(source) {
  const floors = Math.min(9, source.trimEnd().split("\n").length);
  const top = 56 - 5 * floors;
  const panes = Array.from(
    { length: floors },
    (_, i) =>
      `<path d="M29 ${top + 9 + i * 5}l13 6m7 0 12-6" stroke-width="1.6" stroke-dasharray="2 3" opacity=".9"/>`,
  ).join("");
  return svg(
    `<path d="M7 64 45 47l38 17-38 18Z" fill="currentColor" fill-opacity=".09" stroke-opacity=".34"/>
  <path d="m15 64 30-14 30 14-30 14Z" fill="currentColor" fill-opacity=".15" stroke-opacity=".5"/>
  <path d="M25 ${top}v${61 - top}l20 9 20-9V${top}" fill="#101a29"/>
  <path d="M25 ${top}v${61 - top}l20 9V${top + 9}Z" fill="currentColor" fill-opacity=".35"/>
  <path d="M65 ${top}v${61 - top}l-20 9V${top + 9}Z" fill="currentColor" fill-opacity=".11"/>
  ${panes}<path d="M25 ${top}l20-9 20 9-20 9Z" fill="currentColor" fill-opacity=".95"/>`,
    "0 0 90 84",
  );
}

// Escape the entire source, including the HTML example. Color tokens only.
// The import location itself always comes from the application's resolver.
const keyword = new Set(
  "using namespace public class static const string int inline constexpr final as object import export from show fun func function void return end mod pub fn use package module def val extends echo local require require_relative require_once include __DIR__ preload @import @forward @use #include #define".split(
    " ",
  ),
);
function codeLine(line) {
  const tokens =
    line.match(
      /"[^"]*"|'[^']*'|#[a-f0-9]{6}\b|[@#]?[A-Za-z_]\w*|\d+(?:\.\d+)?|./giu,
    ) || [];
  return tokens
    .map((s) => {
      const c = /^["']/.test(s)
        ? "str"
        : keyword.has(s)
          ? "kw"
          : /^(\d|#[a-f\d]{6}|[A-Z]\w+)/.test(s)
            ? "sym"
            : "";
      return c ? `<span class="${c}">${esc(s)}</span>` : esc(s);
    })
    .join("");
}
async function analyze(ex) {
  assert.match(ex.id, /^[a-z]+$/);
  assert.equal(notes[ex.id]?.length, 2);
  const { files } = await exampleProject(ex, new AbortController().signal);
  const graph = importGraph(files);
  const route = traceFrom(graph, ex.start, "imports").route(ex.end);
  assert.ok(route.length >= 2);
  const paths = new Map(files.map((f) => [f.path, f]));
  const order = [
    ...route,
    ...Object.keys(ex.files).filter((p) => !route.includes(p)),
  ];
  assert.equal(order.length, files.length);
  const key = (p) => ex.id + "-" + (order.indexOf(p) + 1);
  const panels = order.map((p, i) => {
    const source = ex.files[p],
      node = graph.nodes.get(p);
    const next = route[i + 1];
    const line = next && importLine(paths, p, next, source);
    if (next) assert.ok(line > 0, `No import for ${p} → ${next}`);
    const lines = source.split("\n");
    if (lines.at(-1) === "") lines.pop();
    const html =
      lines
        .map((s, n) =>
          n + 1 === line
            ? `<a class="line current" data-line="${n + 1}" href="#${key(next)}" title="${esc(next)}">${codeLine(s)}</a>`
            : `<span class="line" data-line="${n + 1}">${codeLine(s)}</span>`,
        )
        .join("\n") + (source.endsWith("\n") ? "\n" : "");
    return { p, i, next, line, html, imports: node.imports, users: node.users };
  });
  // ZIP32 stored entries keep these tiny archives byte-identical across zlib versions.
  const name = "CodeWorld-" + ex.id;
  const data = zip(
    Object.entries(ex.files).map(([p, s]) => [
      name + "/" + p,
      s,
      { method: 0 },
    ]),
  ).toString("base64");
  return { ex, route, order, panels, key, name, data };
}

function render(projects, ru) {
  const t = (en, rus) => (ru ? rus : en);
  const lang = t("en", "ru"),
    other = t("ru", "en");
  const enPath = "examples.html",
    ruPath = "examples.ru.html";
  const count = projects.length;
  const form = new Intl.PluralRules("ru").select(count);
  const noun =
    { one: "пример", few: "примера", many: "примеров" }[form] || "примеров";
  const title = t(
    `Trace imports in ${count} languages and formats`,
    `Импорты в коде · ${count} ${noun}`,
  );
  const desc = t(
    "Explore Luau, Lua, Python, C++ and more. Follow highlighted imports file by file, download the examples or open them as 3D cities in CodeWorld.",
    "Разбери импорты в Luau, Lua, Python, C++ и других языках. Переходи по выделенным строкам, скачивай примеры или открывай их в 3D в CodeWorld.",
  );
  const languages = t("Languages and formats", "Языки и форматы");
  const search = t("Find a language", "Найти язык");
  const nav = projects
    .map(
      ({ ex }) =>
        `<a href="#${ex.id}" data-search="${esc([ex.id, ex.label, aliases[ex.id]].join(" ").trim().toLowerCase())}">${esc(ex.label)}${icons.arrow}</a>`,
    )
    .join("\n");
  const article = ({ ex, route, order, panels, key, name, data }) => {
    const fileLink = (p) => `<a href="#${key(p)}">${esc(p)}</a>`;
    const routeLink = (p, i) => {
      const cut = p.lastIndexOf("/") + 1;
      return `<a class="step" href="#${key(p)}" aria-label="${t("Step", "Шаг")} ${i + 1} · ${esc(p)}">
        ${tower(ex.files[p])}<span class="filename">${esc(p.slice(cut))}</span><span class="folder">${esc(p.slice(0, cut)) || "/"}</span>
      </a>`;
    };
    const heading = t(esc(ex.label) + " imports", "Импорты в " + esc(ex.label));
    const panel = ({ p, i, next, line, html, imports, users }) => {
      const relations = (name, files) =>
        files.length
          ? `<div class="links"><span>${name}</span> ${files.map((file) => fileLink(file.path)).join(" ")}</div>`
          : "";
      return `<section id="${key(p)}" class="file" aria-labelledby="title-${key(p)}">
      <div class="filetop">
        <h3 id="title-${key(p)}" tabindex="-1">${esc(p)}</h3>
        <button type="button" class="action" data-copy="source">${icons.copy}${t("Copy code", "Копировать код")}</button>
      </div>
      <pre tabindex="0" aria-label="${esc(p)}"><code>${html}</code></pre>
      ${next ? `<a class="follow" href="#${key(next)}"><span>${t("Line", "Строка")} ${line}</span> ${icons.arrow}<strong>${esc(next)}</strong></a>` : i === route.length - 1 ? `<div class="end">${t("End of the route", "Конец маршрута")} <a href="#${key(route[0])}">${t("Back to start", "В начало")}</a></div>` : ""}
      ${relations(
        t(
          next ? "Also imports" : "Imports",
          next ? "Ещё подключает" : "Подключает",
        ),
        imports.filter((f) => f.path !== next),
      )}
      ${relations(t("Imported by", "Подключают"), users)}
      </section>`;
    };
    return `<article id="${ex.id}" data-label="${esc(ex.label)}" aria-labelledby="title-${ex.id}">
      <div class="heading">
        <h2 id="title-${ex.id}" tabindex="-1">${heading}</h2>
        <a class="primary" href="./index.html#imports=${ex.id}">${icons.city}${t("Open in 3D", "Открыть в 3D")}</a>
      </div>
      <p class="note">${esc(notes[ex.id][Number(ru)])}</p>
      <div class="workspace">
      <nav class="route" aria-label="${t("Import route", "Маршрут импортов")}">${route.map(routeLink).join("\n")}</nav>
      ${panels.map(panel).join("\n")}
      ${order.length > route.length ? `<div class="links extra"><span>${t("Other files", "Другие файлы")}</span> ${order.slice(route.length).map(fileLink).join(" ")}</div>` : ""}
      </div>
      <div class="bottom">
      <a class="action" data-street href="./index.html#imports=${ex.id}&amp;walk=${encodeURIComponent(ex.start)}">${icons.arrow}${t("Walk from this file", "Начать прогулку")}</a>
      <a class="action" download="${name}.zip" href="data:application/zip;base64,${data}">${icons.zip}${t("Download ZIP", "Скачать ZIP")}</a>
      <button type="button" class="action" data-copy="url">${icons.link}${t("Copy link", "Скопировать ссылку")}</button>
      </div>
    </article>`;
  };
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${digest(script)}'; style-src 'sha256-${digest(css)}'; img-src data:; base-uri 'none'; form-action 'none'">
<title>${title} · CodeWorld</title>
<meta name="description" content="${desc}">
<link rel="icon" href="data:,">
<link rel="alternate" hreflang="ru" href="${site + ruPath}">
<link rel="alternate" hreflang="en" href="${site + enPath}">
<link rel="alternate" hreflang="x-default" href="${site + enPath}">
<link rel="canonical" href="${site + t(enPath, ruPath)}">
<meta property="og:url" content="${site + t(enPath, ruPath)}">
<meta property="og:type" content="website">
<meta property="og:locale" content="${t("en_US", "ru_RU")}">
<meta property="og:image" content="${site}imports.jpg">
<meta property="og:title" content="${title} · CodeWorld">
<meta property="og:description" content="${desc}">
<style>${css}</style>
<script>${script}</script>
</head>
<body>
<a href="#main" class="skip">${t("Skip to example", "К примеру")}</a>
<header>
  <div class="wrap top">
  <a class="brand" href="./index.html">${icons.logo}CodeWorld</a>
  <h1>${t("Import explorer", "Разбор импортов")}</h1>
  <a id="locale" lang="${other}" hreflang="${other}" href="./${t(ruPath, enPath)}">${t("Русский", "English")}</a>
  <a href="${github}">GitHub ${icons.out}</a>
  </div>
</header>
<p id="pending" class="wrap" role="status">${t("Loading source files…", "Загружаю исходники…")}</p>
<div class="wrap layout">
<aside>
  <details open id="picker">
    <summary>${icons.menu}<span>${languages}</span><output id="count">${count}</output></summary>
    <label class="search">${icons.search}<input type="search" placeholder="${search}" aria-label="${search}" autocomplete="off" spellcheck="false"></label>
    <nav id="languages" aria-label="${languages}">${nav}</nav>
    <p id="empty" hidden>${t("No match. Try Lua or C++.", "Ничего не найдено. Попробуй Lua или C++.")}</p>
  </details>
</aside>
<main id="main" tabindex="-1">
${projects.map(article).join("\n")}
<footer>
<div class="editorTip">
  <a id="installEditor" href="${marketplace}" target="_blank" rel="noopener noreferrer">${t("Install CodeWorld in VS Code", "Установить CodeWorld в VS Code")} ${icons.out}</a>
  <p>${t("Extract the example ZIP and open the folder in a trusted VS Code workspace. In Explorer, right-click", "Распакуй ZIP с примером и открой папку в доверенной рабочей области VS Code. В проводнике редактора нажми правой кнопкой на")} <strong id="editorPath">${t("a source file", "файл с кодом")}</strong> ${t("and choose", "и выбери")} <b>CodeWorld: Trace Imports</b>.</p>
</div>
${t("Want to explore your own code?", "Хочешь разобрать свой проект?")} <a href="./index.html">${t("Open CodeWorld", "Открой CodeWorld")}</a> ${t("and choose Open folder or Open ZIP. These source samples illustrate imports. Running them may require project setup.", "и выбери Open folder или Open ZIP. Примеры показывают связи файлов. Для запуска может понадобиться настройка проекта.")}
<a href="${github}/blob/main/IMPORTS.md">${t("Scanner limits", "Ограничения анализа")} ${icons.out}</a></footer>
</main>
</div>
<div role="status" id="message" aria-live="polite"></div>
</body>
</html>\n`;
}
async function build() {
  const projects = await Promise.all(examples.map(analyze));
  assert.equal(new Set(examples.map((e) => e.id)).size, examples.length);
  const check = process.argv.includes("--check");
  for (const ru of [false, true]) {
    const name = ru ? "examples.ru.html" : "examples.html";
    const file = path.join(__dirname, "../docs", name);
    const output = render(projects, ru);
    if (check)
      assert.ok(
        fs.readFileSync(file, "utf8") === output,
        `${name} is stale. Run npm run examples.`,
      );
    else fs.writeFileSync(file, output);
    console.log(
      name,
      Buffer.byteLength(output),
      "bytes",
      projects.length,
      "projects",
      projects.reduce((n, p) => n + p.order.length, 0),
      "source files",
    );
  }
}
build().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
