import { portableCity } from "./portable.mjs";
import { renderPortable } from "./portable-html.mjs";
const $ = (s) => document.getElementById(s);
const fmt = (n) => n.toLocaleString("en");

async function unpackTemplate(packed) {
  if (typeof DecompressionStream !== "function")
    throw Error("Use a browser with gzip support or choose --city in the CLI.");
  const bytes = Uint8Array.from(atob(packed), (ch) => ch.charCodeAt(0));
  const stream = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).text();
}

export function setupCityExport(packed, getView) {
  const dialog = $("cityExportDialog"),
    save = $("downloadCity"),
    hidden = $("privateNames"),
    named = $("realNames"),
    status = $("cityExportStatus"),
    sample = $("pathSample");
  let current, preview;
  function describe() {
    if (!current) return;
    const i = preview.portable.route?.start ?? preview.portable.focus ?? 0;
    const file = named.checked ? current.options.visible[i] : preview.files[i];
    sample.textContent = file.path;
    $("privacyText").textContent = named.checked
      ? "The file will show all included paths, including parent folders. Check them before sharing."
      : "Names and extensions become numbered labels. Sizes, line counts, folder structure and import links remain visible.";
    status.textContent = "";
  }
  $("saveCity").onclick = () => {
    const view = getView();
    if (!view) return;
    hidden.checked = true;
    named.checked = false;
    status.textContent = "";
    try {
      const snapshot = portableCity(view.files, view.options);
      preview = snapshot;
      current = view;
      const { portable, files } = snapshot;
      const count = portable.links.reduce((n, a) => n + a.length, 0);
      $("cityExportStats").textContent =
        fmt(files.length) +
        (files.length === 1 ? " file" : " files") +
        " · " +
        fmt(count) +
        (count === 1 ? " import link" : " import links") +
        (portable.subset ? " · Current view only" : "");
      $("exportContext").textContent = portable.route
        ? "Opens on the current trace."
        : portable.focus != null
          ? "Opens on the selected file."
          : "Opens on the city overview.";
      save.disabled = false;
      describe();
    } catch (e) {
      current = preview = null;
      save.disabled = true;
      $("cityExportStats").textContent = $("exportContext").textContent = "";
      sample.textContent = $("privacyText").textContent = "";
      status.textContent = e.message;
    }
    dialog.showModal();
  };
  $("closeCityExport").onclick = () => dialog.close();
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    current = preview = null;
    sample.textContent = status.textContent = "";
    hidden.checked = true;
    named.checked = false;
    save.disabled = hidden.disabled = named.disabled = false;
  });
  hidden.onchange = named.onchange = describe;
  save.onclick = async () => {
    if (!current || save.disabled) return;
    const token = current;
    save.disabled = hidden.disabled = named.disabled = true;
    status.textContent = "Preparing the offline viewer…";
    try {
      const city = named.checked
        ? portableCity(current.files, { ...current.options, names: true })
        : preview;
      const template = await unpackTemplate(packed);
      if (!dialog.open || current !== token) return;
      const html = renderPortable(city, template);
      const blob = new Blob([html], { type: "text/html;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.download = city.redacted
        ? "CodeWorld-Private.html"
        : "CodeWorld-City.html";
      a.href = url;
      try {
        a.click();
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
      dialog.close();
    } catch (e) {
      if (dialog.open && current === token) {
        status.textContent = e.message || "Could not build this city.";
        save.disabled = hidden.disabled = named.disabled = false;
      }
    }
  };
}
