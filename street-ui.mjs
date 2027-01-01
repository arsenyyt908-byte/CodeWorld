import {
  streetMap,
  pedestrian,
  journey,
  clamp,
  distance,
  shortAngle,
} from "./street-model.mjs";
import { streetScene } from "./street-scene.mjs";
import { streetAtlas } from "./street-map.mjs";
import { setupStreetFilm, tourFiles } from "./street-film.mjs";

const $ = (id) => document.getElementById("street" + id);
const basename = (f) => f.path.split("/").at(-1);
const count = (n, label) => n + " " + label + (n === 1 ? "" : "s");
const lights = ["Night", "Day", "Cycle"],
  weather = ["Clear", "Rain", "Fog"];
const turn = (n, choices) => choices[(choices.indexOf(n) + 1) % choices.length];

export function streetView({
  files,
  blocks,
  span,
  project,
  renderer,
  graph,
  itinerary = [],
  start,
  light,
  sky,
  traffic,
  publicLink,
  source,
  editor,
  profile,
  share,
  details,
  exit,
}) {
  // Widen the street cross-section without mutating the overview or its graph.
  const original = new Map(files.map((f) => [f.path, f]));
  const spacing = 1.48;
  files = files.map((f) => ({ ...f, x: f.x * spacing, z: f.z * spacing }));
  span *= spacing;
  blocks = blocks.map(({ x, z, w, d }) => ({
    x: x * spacing,
    z: z * spacing,
    w: w * spacing,
    d: d * spacing,
  }));
  const byPath = new Map(files.map((f) => [f.path, f]));
  const map = streetMap(files, span);
  const order = itinerary.map((name) => byPath.get(name)).filter(Boolean);
  let file =
    byPath.get(start) ||
    order[0] ||
    byPath.get(graph?.busiest?.path) ||
    files.reduce((a, b) => (a.h > b.h ? a : b));
  const position = map.entrance(file);
  if (!position) throw Error("No open street near this building.");
  const scene = streetScene({ files, blocks, span, start: position, renderer });
  const walker = pedestrian(map, position);
  const atlas = streetAtlas($("Map"), files, blocks, span);
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const abort = new AbortController(),
    signal = abort.signal;
  const listen = (el, type, fn, opts = {}) =>
    el.addEventListener(type, fn, { ...opts, signal });
  const on = (id, fn) => listen($(id), "click", fn);
  const previousFocus = document.activeElement;
  const focus = () => $("Look").focus({ preventScroll: true });
  const keys = new Set(),
    back = [];
  let trip = null,
    aim = null,
    next = null,
    links = [],
    zoom = false,
    drag = null,
    pad = null;
  let sequence = order.indexOf(file),
    elapsed = 0,
    tick = -1,
    stride = 0,
    bob = 0,
    notice;
  let category = "all",
    shown = 0,
    matches = [],
    clock = lights.includes(light) ? light : "Night";
  let skyMode = weather.includes(sky) ? sky : "Clear";
  let dirty = true,
    lastDraw = -1,
    refresh = true;
  function message(text) {
    clearTimeout(notice);
    $("Report").textContent = text;
    $("Report").hidden = !text;
    if (text)
      notice = setTimeout(() => {
        $("Report").hidden = true;
      }, 2200);
  }
  function mode() {
    $("Time").textContent = clock;
    $("Time").title = "Light · " + clock;
    $("Time").setAttribute("aria-label", "Light · " + clock);
    $("Weather").textContent = skyMode;
    $("Weather").title = "Weather · " + skyMode;
    $("Weather").setAttribute("aria-label", "Weather · " + skyMode);
    dirty = true;
  }
  function adjacent() {
    const node = graph?.nodes.get(file.path);
    const visible = (arr) =>
      (arr || []).map((f) => byPath.get(f.path)).filter(Boolean);
    return { imports: visible(node?.imports), users: visible(node?.users) };
  }
  function choose(f, index = order.indexOf(f)) {
    file = f;
    sequence = index;
    scene.select(file);
    $("Name").textContent = basename(file);
    $("Name").title = file.path;
    $("Folder").textContent =
      file.path.slice(0, -basename(file).length) || "Project root";
    $("Step").textContent =
      sequence >= 0
        ? "STEP " + (sequence + 1) + " / " + order.length
        : profile
          ? "REPOSITORY"
          : "FILE";
    const stats = [
      file.language,
      file.issues
        ? count(file.errors, "error") + " · " + count(file.warnings, "warning")
        : profile
          ? (file.size / 1024).toLocaleString() + " KiB"
          : file.size.toLocaleString() + " bytes",
    ];
    if (profile) stats.push("★ " + file.stars);
    else if (Number.isFinite(file.lines)) stats.push(count(file.lines, "line"));
    else if (file.status) stats.push(file.status);
    $("Meta").textContent = stats.filter(Boolean).join("  ·  ");
    $("Back").hidden = !back.length;
    const { imports, users } = adjacent();
    links = imports.concat(users);
    $("Links").hidden = !links.length;
    $("Links").textContent = count(links.length, "link");
    $("Links").title =
      count(imports.length, "import") + " · " + users.length + " used by";
    const inRoute = sequence >= 0 && order.length > 1;
    const final = inRoute && sequence === order.length - 1;
    next = inRoute
      ? final
        ? order[0]
        : order[sequence + 1]
      : imports[0] || users[0];
    $("Next").hidden = !next;
    $("NextName").textContent = next ? basename(next) : "";
    $("NextLabel").textContent = final
      ? "Restart"
      : inRoute
        ? "Next"
        : imports.length
          ? "Imports"
          : "Used by";
    $("Next").title = next ? "Walk to " + next.path + " (N)" : "";
    $("Source").hidden = !source;
    $("Source").textContent = editor ? "Open in VS Code" : "View source";
    $("Public").hidden = !publicLink;
    if (publicLink) $("Public").href = publicLink(file);
    $("Card").style.setProperty(
      "--street-file",
      "#" + file.color.getHexString(),
    );
    $("Card").dataset.file = file.path;
    $("Share").hidden = !share;
    refresh = dirty = true;
    tick = -1;
  }
  function pressBack() {
    cancel();
    const old = back.pop();
    if (!old) return;
    Object.assign(position, old.position);
    choose(old.file, old.sequence);
    focus();
  }
  function remember() {
    back.push({ file, sequence, position: { ...position } });
    if (back.length > 50) back.shift();
  }
  function resetPad() {
    pad = null;
    $("Stick").style.transform = "";
    $("Pad").classList.remove("pressed");
  }
  function reset() {
    keys.clear();
    walker.reset();
    drag = null;
    resetPad();
    bob = 0;
    dirty = true;
  }
  function cancel() {
    if (!trip) return;
    trip = null;
    scene.trail(null);
    $("Trip").hidden = true;
    $("Card").hidden = false;
    dirty = refresh = true;
  }
  function arrive() {
    if (!trip) return;
    const { file: destination, index, end } = trip;
    Object.assign(position, end);
    cancel();
    choose(destination, index);
    focus();
  }
  function go(f, index = order.indexOf(f)) {
    if (!f) return;
    cancel();
    reset();
    focus();
    const end = map.entrance(f, position);
    if (!end) return message("No open street found here.");
    if (file !== f || distance(position, end) > 0.2) remember();
    const points =
      motion.matches || distance(position, end) > 32
        ? null
        : map.path({ ...position }, end);
    if (!points || distance(position, end) < 0.04) {
      Object.assign(position, end);
      choose(f, index);
      if (!motion.matches && !points) message("Moved to " + basename(f));
      return;
    }
    trip = { ...journey(points), elapsed: 0, file: f, index, end };
    $("Destination").textContent = basename(f);
    $("Trip").hidden = false;
    $("Card").hidden = true;
    $("Progress").value = 0;
    $("Target").hidden = true;
    scene.trail(points);
    scene.select(f);
    refresh = dirty = true;
  }
  function interrupt() {
    if (!trip) return;
    cancel();
    choose(file, sequence);
  }
  function advance() {
    if (trip) return arrive();
    if (!next) return;
    const dest =
      sequence >= 0 && order.length > 1
        ? (sequence + 1) % order.length
        : order.indexOf(next);
    go(next, dest);
  }
  function inspect(f) {
    if (!f) return;
    interrupt();
    if (file !== f) remember();
    choose(f);
    focus();
  }
  function open() {
    if (!source) return;
    reset();
    const target = adjacent().imports.find((f) => f === next)?.path;
    source(file, target);
  }
  function atPoint(e) {
    const x = e ? (e.clientX / innerWidth) * 2 - 1 : 0;
    const y = e ? 1 - (e.clientY / innerHeight) * 2 : 0;
    scene.look(position, bob);
    return map.pick(scene.camera.position, scene.ray(x, y));
  }
  function renderMore() {
    const list = $("Results");
    for (const f of matches.slice(shown, shown + 50)) {
      const el = document.createElement("button");
      el.type = "button";
      el.title = f.path;
      const name = document.createElement("span");
      name.textContent = f.path;
      name.dir = "ltr";
      el.dataset.path = f.path;
      el.style.setProperty("--street-file", "#" + f.color.getHexString());
      const type = document.createElement("small");
      type.textContent = f.language;
      el.append(name, type);
      list.append(el);
    }
    shown = Math.min(shown + 50, matches.length);
    $("More").replaceChildren();
    if (shown < matches.length) {
      const el = document.createElement("button");
      el.textContent = "Show more · " + shown + " / " + matches.length;
      el.onclick = renderMore;
      $("More").append(el);
    } else
      $("More").textContent = matches.length
        ? count(matches.length, "destination")
        : "No matching destinations";
  }
  function filter() {
    const q = $("Query").value.trim().toLowerCase();
    const { imports, users } = adjacent();
    const sets = { all: files, imports, users };
    for (const b of $("Filters").children) {
      const key = b.dataset.walkList;
      b.hidden = !graph && key !== "all";
      b.textContent =
        { all: "All", imports: "Imports", users: "Used by" }[key] +
        " · " +
        sets[key].length;
      b.setAttribute("aria-pressed", String(category === key));
    }
    matches = sets[category].filter((f) => f.path.toLowerCase().includes(q));
    if (q) matches.sort((a, b) => a.path.length - b.path.length);
    $("Results").replaceChildren();
    $("Results").scrollTop = 0;
    shown = 0;
    renderMore();
  }
  function find(which = "all") {
    interrupt();
    reset();
    category = which;
    $("Origin").textContent = file.path;
    $("Query").value = "";
    filter();
    $("Picker").showModal();
    $("Query").focus();
  }
  listen($("Query"), "input", filter);
  listen($("Query"), "keydown", (e) => {
    if (e.key === "Enter" && !e.isComposing) {
      e.preventDefault();
      $("Results").querySelector("button")?.click();
    }
  });
  listen($("Filters"), "click", (e) => {
    if (e.target.dataset.walkList) {
      category = e.target.dataset.walkList;
      filter();
    }
  });
  listen($("Results"), "click", (e) => {
    const button = e.target.closest("[data-path]");
    if (button) {
      $("Picker").close();
      go(byPath.get(button.dataset.path));
    }
  });
  on("Dismiss", () => $("Picker").close());
  on("Exit", exit);
  on("Back", pressBack);
  on("Home", () => go(file, sequence));
  on("Skip", arrive);
  on("Stop", interrupt);
  on("Next", advance);
  on("Inspect", () => details(original.get(file.path)));
  on("Source", open);
  on("Links", () => find(adjacent().imports.length ? "imports" : "users"));
  on("Find", () => find());
  on("Time", () => {
    clock = turn(clock, lights);
    mode();
  });
  on("Weather", () => {
    skyMode = turn(skyMode, weather);
    mode();
  });
  on("Target", () => inspect(aim));
  on("Map", (event) => {
    if (!event.detail) return find();
    const dest = atlas.pick(event.clientX, event.clientY);
    if (dest) go(dest);
    else message("Choose a colored building on the map.");
  });
  on("Zoom", () => {
    zoom = !zoom;
    $("Zoom").textContent = zoom ? "−" : "+";
    $("Zoom").setAttribute("aria-pressed", String(zoom));
    refresh = dirty = true;
  });
  on("Share", async () => {
    if (!share) return;
    const url = share(file, clock, skyMode);
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      if (!signal.aborted) message("Street link copied");
    } catch {
      if (!signal.aborted) window.prompt("Copy this street link", url);
    }
  });

  const film = setupStreetFilm({
    files,
    blocks,
    span,
    map,
    getShot: () => ({
      route: tourFiles(files, file, graph, order, sequence),
      light: clock,
      weather: skyMode,
      traffic,
      showNames: !!share,
    }),
  });
  $("Export").hidden = editor || !film.ready;
  on("Export", () => {
    interrupt();
    reset();
    film.open();
  });
  const free = () => !document.querySelector("dialog[open]");
  listen(
    window,
    "keydown",
    (e) => {
      if (!free() || e.ctrlKey || e.metaKey || e.altKey || e.isComposing)
        return;
      if (e.code === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (trip) interrupt();
        else exit();
        return;
      }
      if (
        [
          "KeyW",
          "KeyA",
          "KeyS",
          "KeyD",
          "ShiftRight",
          "ShiftLeft",
          "ArrowUp",
          "ArrowDown",
          "ArrowRight",
          "ArrowLeft",
        ].includes(e.code)
      ) {
        e.preventDefault();
        if (!e.code.startsWith("Shift")) interrupt();
        keys.add(e.code);
        return;
      }
      if (e.repeat) return;
      if (e.code === "KeyN") advance();
      else if (e.code === "KeyE") inspect(atPoint());
      else if (e.code === "Slash") {
        e.preventDefault();
        find();
      } else if (e.code === "KeyR") go(file, sequence);
      else if (e.code === "Backspace") {
        e.preventDefault();
        pressBack();
      } else if (e.code === "Space" && trip) {
        e.preventDefault();
        arrive();
      }
    },
    { capture: true },
  );
  listen(window, "keyup", (e) => keys.delete(e.code));
  listen(window, "blur", reset);
  listen(window, "resize", () => {
    refresh = dirty = true;
    tick = -1;
  });
  listen(document, "visibilitychange", reset);
  listen($("Look"), "pointerdown", (e) => {
    if (drag || e.button !== 0) return;
    focus();
    interrupt();
    $("Look").setPointerCapture(e.pointerId);
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      yaw: position.yaw,
      pitch: position.pitch,
      changed: false,
    };
  });
  listen($("Look"), "pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!drag.changed && Math.hypot(dx, dy) < 4) return;
    drag.changed = true;
    const sensitivity = e.pointerType === "touch" ? 0.006 : 0.0042;
    position.yaw = drag.yaw - dx * sensitivity;
    position.pitch = clamp(drag.pitch - dy * sensitivity, -1.19, 1.46);
    dirty = refresh = true;
  });
  listen($("Look"), "pointerup", (e) => {
    if (e.pointerId !== drag?.id) return;
    if (!drag.changed) inspect(atPoint(e));
    drag = null;
  });
  listen($("Look"), "lostpointercapture", (e) => {
    if (e.pointerId === drag?.id) drag = null;
  });
  function movePad(e) {
    if (e.pointerId !== pad?.id) return;
    const r = $("Pad").getBoundingClientRect();
    const x = e.clientX - r.left - r.width / 2,
      y = e.clientY - r.top - r.height / 2;
    const size = r.width * 0.31,
      len = Math.max(size, Math.hypot(x, y));
    pad.x = x / len;
    pad.y = y / len;
    $("Stick").style.transform =
      "translate(" + pad.x * size + "px," + pad.y * size + "px)";
  }
  listen($("Pad"), "pointerdown", (e) => {
    if (pad) return;
    interrupt();
    pad = { id: e.pointerId };
    $("Pad").setPointerCapture(e.pointerId);
    $("Pad").classList.add("pressed");
    movePad(e);
  });
  listen($("Pad"), "pointermove", movePad);
  for (const event of ["pointerup", "pointercancel", "lostpointercapture"])
    listen($("Pad"), event, (e) => {
      if (pad?.id === e.pointerId) resetPad();
    });
  const held = (code) => Number(keys.has(code));
  function draw(dt, t) {
    if (document.hidden || film.active) return;
    elapsed += dt;
    if (free() && trip) {
      trip.elapsed += dt;
      const goal = trip.pose(trip.elapsed);
      position.x = goal.x;
      position.z = goal.z;
      const amount = 1 - Math.exp(-dt * 14);
      position.yaw += shortAngle(position.yaw, goal.yaw) * amount;
      position.pitch = goal.pitch;
      $("Progress").value = trip.elapsed / trip.duration;
      if (trip.elapsed >= trip.duration) arrive();
      dirty = refresh = true;
    } else if (free()) {
      const turn = held("ArrowLeft") - held("ArrowRight");
      const tilt = held("ArrowUp") - held("ArrowDown");
      if (turn || tilt) {
        position.yaw += turn * dt * 1.86;
        position.pitch = clamp(position.pitch + tilt * dt * 1.35, -1.19, 1.46);
        dirty = refresh = true;
      }
      const travelled = walker.update(
        held("KeyW") - held("KeyS") - (pad?.y || 0),
        held("KeyD") - held("KeyA") + (pad?.x || 0),
        held("ShiftLeft") || held("ShiftRight"),
        dt,
      );
      if (travelled > 0.00001 || Math.abs(bob) > 0.0001) {
        stride += travelled;
        const step =
          travelled > 0.001 && !motion.matches
            ? 0.007 * Math.sin(stride * 9)
            : 0;
        bob += (step - bob) * (1 - Math.exp(-dt * 20));
        dirty = refresh = true;
      }
    }
    if (clock === "Cycle" || skyMode === "Rain" || traffic) {
      if (t - lastDraw >= 1000 / 30) dirty = true;
    }
    if (!dirty && tick > t) return;
    scene.look(position, bob);
    if (t >= tick) {
      const target = trip ? null : map.pick(scene.camera.position, scene.ray());
      if (aim !== target || refresh) {
        aim = target;
        $("Target").hidden = !aim || aim === file || !!trip;
        $("Target").textContent = aim ? "E  ·  " + basename(aim) : "";
        $("Cross").classList.toggle("aimed", !!aim);
        dirty = true;
      }
      if (refresh) {
        atlas.draw(position, file, links, trip, zoom);
        refresh = false;
      }
      tick = t + 60;
    }
    if (!dirty) return;
    const day =
      clock === "Cycle"
        ? 0.5 - 0.5 * Math.cos((elapsed * Math.PI) / 28)
        : Number(clock === "Day");
    scene.render(position, elapsed, day, skyMode, traffic, aim);
    lastDraw = t;
    dirty = false;
  }
  function dispose() {
    clearTimeout(notice);
    abort.abort();
    reset();
    if ($("Picker").open) $("Picker").close();
    $("Hud").hidden = true;
    $("Report").hidden = $("Trip").hidden = $("Target").hidden = true;
    $("Card").hidden = false;
    $("Zoom").setAttribute("aria-pressed", "false");
    $("Zoom").textContent = "+";
    $("Results").replaceChildren();
    $("More").replaceChildren();
    $("Query").value = "";
    $("Public").removeAttribute("href");
    for (const id of [
      "Name",
      "Project",
      "Folder",
      "Meta",
      "Origin",
      "Target",
      "NextName",
      "Destination",
      "Report",
    ]) {
      $(id).textContent = "";
      $(id).removeAttribute("title");
    }
    delete $("Card").dataset.file;
    $("Next").removeAttribute("title");
    film.dispose();
    scene.dispose();
    atlas.dispose();
    document.body.classList.remove("onStreet");
    if (previousFocus?.isConnected)
      previousFocus.focus({ preventScroll: true });
  }
  $("Project").textContent = project;
  document.body.classList.add("onStreet");
  $("Hud").hidden = false;
  mode();
  choose(file, sequence);
  focus();
  return {
    draw,
    dispose,
    invalidate() {
      dirty = refresh = true;
    },
  };
}
