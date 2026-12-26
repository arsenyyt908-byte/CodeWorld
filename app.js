import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import demo from "./demo.json";
const $ = (s) => document.querySelector(s),
  note = (t) => ($("#note").textContent = t);
const renderer = new T.WebGLRenderer({
  alpha: true,
  antialias: true,
  preserveDrawingBuffer: true,
});
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const canvas = renderer.domElement;
document.body.append(canvas);
const camera = new T.PerspectiveCamera(40, 1, 0.05, 3000),
  ctrl = new OrbitControls(camera, canvas);
ctrl.maxPolarAngle = 1.49;
ctrl.enableDamping = true;
ctrl.minDistance = 1.2;
let zoomGoal = null,
  focusGoal = null;
const offset = new T.Vector3();
ctrl.addEventListener("start", () => {
  zoomGoal = focusGoal = null;
});
// Intercept wheel input before OrbitControls applies an instantaneous dolly.
// Keep native touch and middle-button controls intact.
canvas.addEventListener(
  "wheel",
  (event) => {
    if (!ctrl.enabled) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const unit =
      event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1;
    const delta = T.MathUtils.clamp(
      event.deltaY * unit * (event.ctrlKey ? 6 : 1),
      -240,
      240,
    );
    const distance = ctrl.getDistance();
    if (zoomGoal !== null && (zoomGoal - distance) * delta < 0) zoomGoal = null;
    zoomGoal = T.MathUtils.clamp(
      (zoomGoal ?? distance) * Math.exp(delta * 0.00145),
      ctrl.minDistance,
      ctrl.maxDistance,
    );
  },
  { capture: true, passive: false },
);

function glide(dt) {
  if (zoomGoal === null && !focusGoal) return;
  offset.subVectors(camera.position, ctrl.target);
  if (focusGoal) {
    ctrl.target.lerp(focusGoal, 1 - Math.exp(-10 * dt));
    if (ctrl.target.distanceToSquared(focusGoal) < 0.000001) {
      ctrl.target.copy(focusGoal);
      focusGoal = null;
    }
  }
  if (zoomGoal !== null) {
    const remaining = Math.log(zoomGoal / offset.length()) * Math.exp(-13 * dt);
    if (Math.abs(remaining) < 0.0002) {
      offset.setLength(zoomGoal);
      zoomGoal = null;
    } else offset.setLength(zoomGoal * Math.exp(-remaining));
  }
  camera.position.copy(ctrl.target).add(offset);
}
window.onresize = () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
};
onresize();
const palettes = [
  ["56f9ee", "bd88ff", "ff8893", "77baff", "ffce64", "77ffa8"],
  ["dcffff", "7dbbff", "b9ffbf", "8cffe9", "ffc285", "d3ccff"],
  ["faf4ff", "f7aeff", "85baff", "8391ff", "dc96cb", "94fffb"],
  ["ffbb56", "ff6e65", "ec91ff", "ffeeab", "ff9969", "7cd6ff"],
];
let scene,
  mesh,
  items,
  repo,
  ref,
  local,
  span,
  chosen,
  epoch = 0,
  source,
  hover = -1;
const group = (f) => (f.path.includes("/") ? f.path.split("/")[0] : "root");
const kind = (f) => f.path.split("/").pop().split(".").pop().toLowerCase();
function layout(files) {
  const districts = Map.groupBy(files, group),
    blocks = [...districts].sort((a, b) => b[1].length - a[1].length);
  const n = Math.ceil(Math.sqrt(blocks.length)),
    rows = [];
  for (let j = 0; j < blocks.length; j += n) {
    const line = blocks.slice(j, j + n).map(([key, arr]) => {
      let side = Math.ceil(Math.sqrt(arr.length));
      return {
        key,
        arr,
        side,
        w: side * 1.6 + 1.5,
        d: Math.ceil(arr.length / side) * 1.6 + 1.5,
      };
    });
    rows.push({
      line,
      w: line.reduce((a, b) => a + b.w, 0),
      d: Math.max(...line.map((b) => b.d)),
    });
  }
  let depth = rows.reduce((a, b) => a + b.d, 0),
    z = -depth / 2;
  span = Math.max(depth, ...rows.map((r) => r.w), 14);
  for (const row of rows) {
    let x = -row.w / 2;
    for (const b of row.line) {
      const cz = z + row.d / 2;
      slab(x + b.w / 2, -0.42, cz, b.w - 0.41, 0.62, b.d - 0.41, 0x10233e);
      slab(x + b.w / 2, -0.115, cz, b.w - 0.48, 0.04, b.d - 0.48, 0x315775);
      slab(x + b.w / 2, -0.06, cz, b.w - 0.6, 0.09, b.d - 0.6, 0x111d35);
      b.arr
        .sort((a, b) => a.path.localeCompare(b.path))
        .forEach((f, i) => {
          f.x = x + 1.55 + (i % b.side) * 1.6;
          f.z = cz - b.d / 2 + 1.55 + Math.floor(i / b.side) * 1.6;
          f.h =
            0.42 +
            Math.pow(
              Math.log10(1 + (local ? f.lines * 40 : f.size) / 230),
              1.65,
            ) *
              Math.min(span / 21, 2.8);
        });
      x += b.w;
    }
    z += row.d;
  }
}
const box = new T.BoxGeometry(),
  mats = new Map();
function slab(x, y, z, w, h, d, color) {
  if (!mats.has(color)) mats.set(color, new T.MeshBasicMaterial({ color }));
  const obj = new T.Mesh(box, mats.get(color));
  obj.scale.set(w, h, d);
  obj.position.set(x, y, z);
  scene.add(obj);
}
function build() {
  if (scene) {
    scene.traverse((o) => {
      if (o.geometry !== box) o.geometry?.dispose();
      if (![...mats.values()].includes(o.material)) o.material?.dispose();
      if (o.isInstancedMesh) o.dispose();
    });
  }
  scene = new T.Scene();
  items = source.slice(0, 3500);
  chosen = null;
  hover = -1;
  $("#detail").hidden = true;
  layout(items);
  let palette = palettes[$("#theme").selectedIndex];
  let types = [...Map.groupBy(items, kind)]
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 5)
    .map((a) => a[0]);
  const legend = $("#legend");
  legend.replaceChildren();
  for (let [i, t] of [...types, "other"].entries()) {
    const el = document.createElement("span");
    el.style.setProperty("--c", "#" + palette[i]);
    el.textContent = t.toUpperCase().slice(0, 16);
    legend.append(el);
  }
  const g = box.clone(),
    heights = [],
    colors = [],
    matrix = new T.Matrix4();
  mesh = new T.InstancedMesh(
    g,
    new T.ShaderMaterial({
      vertexShader: `attribute float floors;attribute vec3 hue;varying vec3 col;varying vec2 st;varying vec3 nn;varying float level;void main(){col=hue;nn=normal;st=uv;st.y*=floors;level=uv.y;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 col;varying vec2 st;varying vec3 nn;varying float level;
 void main(){vec2 cell=st*vec2(6.,4.);vec2 a=fract(cell);float r=fract(sin(dot(floor(cell),vec2(42.8,69.51)))*6243.23);
 float lit=step(.15,a.x)*step(a.x,.79)*step(.19,a.y)*step(a.y,.68);
 vec3 c=vec3(.006,.012,.036)+col*(.037+.085*level+lit*(.08+step(.56,r)*.86));
 c*=.66+.32*abs(nn.z);if(level>.97||st.x<.023)c=col*.93;
 if(nn.y>.5){float edge=min(min(st.x,1.-st.x),min(level,1.-level));c=col*(edge<.068?1.4:.39);}
 gl_FragColor=vec4(c,1.);
 #include <colorspace_fragment>
 }`,
    }),
    items.length,
  );
  items.forEach((f, i) => {
    let k = types.indexOf(kind(f));
    f.color = new T.Color("#" + palette[k < 0 ? 5 : k]);
    colors.push(...f.color);
    heights.push(f.h);
    matrix.makeScale(1.19, f.h, 1.19).setPosition(f.x, f.h / 2, f.z);
    mesh.setMatrixAt(i, matrix);
  });
  g.setAttribute(
    "floors",
    new T.InstancedBufferAttribute(new Float32Array(heights), 1),
  );
  g.setAttribute(
    "hue",
    new T.InstancedBufferAttribute(new Float32Array(colors), 3),
  );
  scene.add(mesh);
  const grid = new T.GridHelper(span * 5, 120, 0x395376, 0x354775);
  grid.position.y = -0.95;
  grid.material.transparent = true;
  grid.material.opacity = 0.27;
  scene.add(grid);
  let paths = new Map(items.map((f) => [f.path, f])),
    links = [];
  for (const f of items)
    for (const spec of f.deps || []) {
      let path;
      try {
        path = decodeURIComponent(
          new URL(spec, "https://local/" + f.path).pathname.slice(1),
        );
      } catch {
        continue;
      }
      let dest = ["", ".js", ".ts", ".tsx", ".jsx", "/index.js", "/index.ts"]
        .map((ext) => paths.get(path + ext))
        .find(Boolean);
      if (!dest || links.length >= 12000) continue;
      let a = new T.Vector3(f.x, f.h, f.z),
        b = new T.Vector3(dest.x, dest.h, dest.z),
        m = a.clone().lerp(b, 0.5);
      m.y = Math.max(a.y, b.y) + 3;
      let points = new T.QuadraticBezierCurve3(a, m, b).getPoints(14);
      for (let i = 1; i < points.length; i++)
        links.push(points[i - 1], points[i]);
    }
  if (links.length)
    scene.add(
      new T.LineSegments(
        new T.BufferGeometry().setFromPoints(links),
        new T.LineBasicMaterial({
          color: 0xffcf66,
          transparent: true,
          opacity: 0.62,
        }),
      ),
    );
  $("#tag").textContent = local
    ? "LOCAL  /  LINES OF CODE"
    : "GITHUB  /  " + ref.slice(0, 7);
  $("h1").textContent = repo;
  $("#stats").textContent =
    items.length.toLocaleString("en") +
    " files  ·  " +
    Map.groupBy(items, group).size +
    " districts  ·  " +
    (local ? links.length / 28 + " imports" : "height by bytes");
  $("#history").hidden = local;
  center();
}
function center() {
  zoomGoal = focusGoal = null;
  ctrl.maxDistance = Math.max(100, (span * 5) / Math.min(camera.aspect, 1));
  if (document.pointerLockElement) document.exitPointerLock();
  ctrl.target.set(0, span * 0.085, 0);
  camera.position
    .set(0.62, 0.59, 0.82)
    .multiplyScalar(span * Math.max(1, 1.18 / camera.aspect));
  ctrl.update();
}
function load(name, files, sha = "", isLocal = false, partial = false) {
  if (!files.length) throw Error("No supported files");
  repo = name;
  source = files;
  ref = sha;
  local = isLocal;
  build();
  note(
    partial || files.length > 3500
      ? "Partial view · first 3,500 files maximum"
      : "",
  );
}
const ray = new T.Raycaster(),
  tip = $("#tip");
function hit(e) {
  ray.setFromCamera(
    new T.Vector2(
      (e.clientX / innerWidth) * 2 - 1,
      1 - (e.clientY / innerHeight) * 2,
    ),
    camera,
  );
  return ray.intersectObject(mesh)[0]?.instanceId ?? -1;
}
let down;
canvas.onpointerdown = (e) => (down = [e.clientX, e.clientY]);
canvas.onpointermove = (e) => {
  if (document.pointerLockElement || e.buttons) return (tip.hidden = true);
  hover = hit(e);
  tip.hidden = hover < 0;
  if (hover >= 0) {
    tip.textContent = items[hover].path;
    tip.style.left = Math.min(innerWidth - 310, e.clientX + 15) + "px";
    tip.style.top = e.clientY + 15 + "px";
  }
};
canvas.onclick = (e) => {
  if (
    !down ||
    document.pointerLockElement ||
    Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5
  )
    return;
  let f = items[hit(e)],
    p = $("#detail");
  p.hidden = !f;
  if (!f) return;
  p.textContent =
    f.path +
    "\n" +
    f.size.toLocaleString() +
    " bytes" +
    (local ? " · " + f.lines + " lines" : "");
  if (!local) {
    let a = document.createElement("a");
    a.href =
      "https://github.com/" +
      repo +
      "/blob/" +
      ref +
      "/" +
      f.path.split("/").map(encodeURIComponent).join("/");
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = "View source ↗";
    p.append(a);
  }
  focusGoal = new T.Vector3(f.x, f.h * 0.5, f.z);
  zoomGoal = Math.min(ctrl.getDistance(), Math.max(6, f.h * 2.1));
};
$("#theme").onchange = build;
$("#reset").onclick = center;
$("#spin").onclick = () => (ctrl.autoRotate = !ctrl.autoRotate);
$("#fly").onclick = () => canvas.requestPointerLock();
const keys = new Set();
window.onkeydown = (e) => keys.add(e.code);
window.onkeyup = (e) => keys.delete(e.code);
document.onpointerlockchange = () => {
  ctrl.enabled = !document.pointerLockElement;
  keys.clear();
  tip.hidden = true;
  if (!ctrl.enabled) {
    camera.rotation.order = "YXZ";
    note("WASD move · Q/E down/up · Esc exit");
  } else {
    note("");
    center();
  }
};
document.onmousemove = (e) => {
  if (!ctrl.enabled) {
    camera.rotation.y -= e.movementX * 0.002;
    camera.rotation.x = T.MathUtils.clamp(
      camera.rotation.x - e.movementY * 0.002,
      -1.55,
      1.55,
    );
  }
};
let last = 0;
function frame(t) {
  const dt = Math.min(0.05, (t - last) / 1000);
  let d = dt * span * 0.3;
  last = t;
  if (ctrl.enabled) {
    glide(dt);
    ctrl.update();
  } else {
    camera.translateZ(d * (keys.has("KeyS") - keys.has("KeyW")));
    camera.translateX(d * (keys.has("KeyD") - keys.has("KeyA")));
    camera.position.y = Math.max(
      0.5,
      camera.position.y + d * (keys.has("KeyE") - keys.has("KeyQ")),
    );
  }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
$("#save").onclick = () => {
  let c = document.createElement("canvas");
  c.width = canvas.width;
  c.height = canvas.height;
  let ctx = c.getContext("2d");
  ctx.fillStyle = "#0a1026";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(canvas, 0, 0);
  ctx.fillStyle = "#b2fff5";
  ctx.font = "bold " + Math.round(c.width * 0.021) + "px Segoe UI";
  ctx.fillText("◈  " + repo, 40, 64);
  let a = document.createElement("a");
  a.download = "codeworld.png";
  a.href = c.toDataURL();
  a.click();
};
async function api(name, path) {
  let r = await fetch("https://api.github.com/repos/" + name + "/" + path);
  if (!r.ok)
    throw Error(
      r.status === 403
        ? "GitHub API limit. Try a local folder."
        : "GitHub HTTP " + r.status,
    );
  return r.json();
}
async function github(name, sha = "HEAD") {
  watch(false);
  let id = ++epoch;
  note("Reading GitHub…");
  try {
    if (
      !/^[\w.-]+\/[\w.-]+$/.test(name) ||
      name.split("/").some((x) => /^\.+$/.test(x))
    )
      throw Error("Enter owner/repo");
    let tree = await api(name, "git/trees/" + sha + "?recursive=1");
    if (id !== epoch) return;
    load(
      name,
      tree.tree.filter((f) => f.type === "blob"),
      sha,
      false,
      tree.truncated,
    );
    $("#tag").textContent = "GITHUB  /  " + tree.sha.slice(0, 7);
  } catch (e) {
    if (id === epoch) note(e.message);
  }
}
const versions = $("#versions");
$("form").onsubmit = (e) => {
  e.preventDefault();
  versions.hidden = true;
  github(
    $("#url")
      .value.trim()
      .replace(/^https?:\/\/github.com\//, "")
      .replace(/\/$/, "")
      .replace(/\.git$/, ""),
  );
};
$("#history").onclick = async () => {
  watch(false);
  let id = ++epoch;
  note("Loading commits…");
  try {
    let list = await api(repo, "commits?per_page=20");
    if (id !== epoch) return;
    versions.replaceChildren(
      new Option("Choose revision", ""),
      ...list.map(
        (c) =>
          new Option(
            c.sha.slice(0, 7) + " " + c.commit.message.slice(0, 28),
            c.sha,
          ),
      ),
    );
    versions.hidden = false;
    note("");
  } catch (e) {
    note(e.message);
  }
};
versions.onchange = () => versions.value && github(repo, versions.value);
$("#folder").onclick = () => $("#files").click();
$("#files").onchange = async (e) => {
  watch(false);
  const id = ++epoch;
  versions.hidden = true;
  note("Indexing locally…");
  try {
    let files = [...e.target.files].filter(
      (f) =>
        !/(^|\/)(node_modules|\.git|dist|build|vendor|\.venv)\//.test(
          f.webkitRelativePath,
        ) &&
        f.size < 500000 &&
        /\.(jsx?|tsx?|mjs|css|html|vue|py|rs|go|java|cs|cpp|c|h|rb|php|md|json|kt|swift)$/i.test(
          f.name,
        ),
    );
    let data = [];
    for (let f of files.slice(0, 3500)) {
      if (id !== epoch) return;
      let s = await f.text();
      data.push({
        path: f.webkitRelativePath.split("/").slice(1).join("/"),
        size: f.size,
        lines: s ? s.split(/\r?\n/).length : 0,
        deps: [
          ...s.matchAll(
            /(?:from\s*|import\s*|require\s*\(\s*)['"](\.[^'"]+)['"]/g,
          ),
        ].map((x) => x[1]),
      });
    }
    if (id === epoch)
      load(
        files[0]?.webkitRelativePath.split("/")[0],
        data,
        "",
        true,
        files.length > 3500,
      );
  } catch (e) {
    note(e.message);
  }
};
load("expressjs/express", demo.files, "HEAD");
$("#tag").textContent = "DEMO  /  TREE " + demo.sha.slice(0, 7);
requestAnimationFrame(frame);

let watching = false,
  previous = "",
  busy = false;
function watch(on) {
  watching = on;
  $("#watch").textContent = on ? "Live • on" : "Live";
}
$("#watch").onclick = () => {
  watch(!watching);
  if (watching) {
    previous = "";
    poll();
  }
};
async function poll() {
  if (!watching || busy || local || document.hidden) return;
  busy = true;
  let id = epoch;
  try {
    let tree = await api(repo, "git/trees/HEAD?recursive=1");
    if (id === epoch && watching && tree.sha !== previous) {
      previous = tree.sha;
      versions.hidden = true;
      load(
        repo,
        tree.tree.filter((f) => f.type === "blob"),
        "HEAD",
        false,
        tree.truncated,
      );
    }
  } catch (e) {
    if (id === epoch) {
      watch(false);
      note(e.message);
    }
  } finally {
    busy = false;
  }
}
setInterval(poll, 120000);
