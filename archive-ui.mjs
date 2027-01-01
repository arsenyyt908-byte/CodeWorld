import { openArchive, compareArchives } from "./archive.mjs";
import { localPage, MAX_FILES } from "./data.mjs";
import sample from "./zip-demo.json" with { type: "json" };

const $ = (s) => document.querySelector(s);

export function setupArchives({
  run,
  note,
  stop,
  current,
  load,
  pickPath,
  openCoverage,
  openProblems,
}) {
  const input = $("#zipFiles"),
    other = $("#otherZip"),
    zone = $("#dropZone"),
    dialog = $("#zipDialog");
  const trim = $("#trimZipRoot");
  let pair,
    depth = 0;
  const progress = (i, n, part) => {
    const message =
      part === "index"
        ? "Reading ZIP"
        : part === "compare"
          ? "Comparing locally"
          : "Indexing locally";
    note(
      message + " · " + i.toLocaleString("en") + " / " + n.toLocaleString("en"),
    );
  };
  function describe() {
    for (const [i, id] of ["#zipBase", "#zipHead"].entries()) {
      const file = pair[i];
      $(id).textContent = file.name;
      $(id).title =
        file.name + " · " + file.size.toLocaleString("en") + " bytes";
    }
  }
  function choose(files) {
    if (!files.length) return;
    if (files.length === 1 && /\.(?:info|lcov)$/i.test(files[0].name))
      return openCoverage(files[0]);
    if (files.length === 1 && /\.json$/i.test(files[0].name))
      return openProblems(files[0]);
    stop();
    if (
      files.length > 2 ||
      files.some((file) => !file || !/\.zip$/i.test(file.name))
    ) {
      note("Choose one ZIP to explore or two ZIPs to compare.");
      return;
    }
    if (files.length === 2) {
      pair = files;
      trim.checked = true;
      describe();
      dialog.showModal();
      $("#compareZips").focus();
      return;
    }
    run("Opening ZIP…", async (signal) => {
      const city = await openArchive(files[0], signal, progress);
      return () => load(city);
    });
  }
  $("#archive").onclick = () => input.click();
  $("#backToZip").onclick = () => {
    const back = current().index?.zipBack;
    if (!back) return;
    stop();
    load(back.city);
    pickPath(back.path);
  };
  for (const picker of [input, other])
    picker.onchange = () => {
      const files = Array.from(picker.files);
      picker.value = "";
      if (!files.length) return;
      if (picker === other) {
        const initial = current().index?.source;
        if (!initial) return;
        files.unshift(initial);
      }
      choose(files);
    };
  $("#closeZip").onclick = () => dialog.close();
  dialog.onclose = () => {
    if (dialog.open) return;
    pair = null;
    $("#zipBase").textContent = $("#zipHead").textContent = "";
    $("#zipBase").title = $("#zipHead").title = "";
  };
  $("#swapZip").onclick = () => {
    pair.reverse();
    describe();
  };
  $("#compareZips").onclick = () => {
    const [base, head] = pair,
      normalize = trim.checked;
    dialog.close();
    run("Opening both ZIPs…", async (signal) => {
      const city = await compareArchives(
        base,
        head,
        signal,
        progress,
        normalize,
      );
      return () => load(city);
    });
  };
  const hasFiles = (e) =>
    Array.from(e.dataTransfer?.types || []).includes("Files");
  function clear() {
    depth = 0;
    zone.hidden = true;
  }
  function blocked() {
    return !!$("dialog[open]") || document.body.classList.contains("flying");
  }
  window.addEventListener("dragenter", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    if (!blocked()) {
      depth++;
      zone.hidden = false;
    }
  });
  window.addEventListener("dragover", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = blocked() ? "none" : "copy";
  });
  window.addEventListener("dragleave", (e) => {
    if (depth && (--depth <= 0 || !e.relatedTarget)) clear();
  });
  window.addEventListener("dragend", clear);
  window.addEventListener("blur", clear);
  window.addEventListener("drop", (e) => {
    clear();
    if (!hasFiles(e)) return;
    e.preventDefault();
    if (!blocked()) choose(Array.from(e.dataTransfer.files));
  });
  return {
    example() {
      if (!sample) return;
      run("Comparing the offline ZIPs…", async (signal) => {
        const [base, head] = sample.map(
          ({ base64, name }) =>
            new File(
              [Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))],
              name,
              { type: "application/zip" },
            ),
        );
        const city = await compareArchives(base, head, signal, progress);
        city.name = "CodeWorld · ZIP sample";
        return () => {
          load(city);
          pickPath("build.cjs");
        };
      });
    },
    inspect(index, path) {
      run("Opening ZIP…", async (signal) => {
        const page =
          1 +
          Math.floor(
            index.entries.findIndex((f) => f.path === path) / MAX_FILES,
          );
        const side = { ...index, zipBack: { city: current(), path } };
        const city = await localPage(side, "", page, signal, progress);
        return () => {
          load(city);
          pickPath(path);
        };
      });
    },
  };
}
