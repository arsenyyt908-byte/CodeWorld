import { currentDistrict, publicPage, districtBase } from "./scope.mjs";
import {
  fetchCity,
  fileSpec,
  fileURLCity,
  sourceFocus,
  sourceLink,
  folderSpec,
  folderURLCity,
  publicScope,
  codeSample,
} from "./folders.mjs";
import { setupFolders } from "./folders-ui.mjs";
import { setupArchives } from "./archive-ui.mjs";
import { setupSource } from "./source-ui.mjs";
import { setupCoverage } from "./coverage-ui.mjs";
import { setupProblems } from "./problems-ui.mjs";
import { issueHeight, issueLevel, issueSummary, tones } from "./problems.mjs";
import { band, coverageBands, percent } from "./coverage.mjs";
import { setupImpact } from "./impact-ui.mjs";
import { streets } from "./living.mjs";
import { streetView } from "./street-ui.mjs";
import { setupReportView } from "./cli/view.mjs";
import { setupCityTable } from "./portable-view.mjs";
import { setupCityExport } from "./portable-ui.mjs";
import { openPortable, portablePage, savedView } from "./portable.mjs";
import { setupRevisions } from "./revisions-ui.mjs";
import { comparePublic, statusColors } from "./comparison.mjs";
import {
  fetchPull,
  pullSpec,
  reviewTarget,
  serializeReview,
  balanceRatio,
  balanceColors,
} from "./review.mjs";
import { demoReview } from "./review-ui.mjs";
import { flightModel, guidedFlight } from "./flight.mjs";
import { sequence, snapshots } from "./evolution.mjs";
import {
  recordingFormats,
  videoSize,
  drawRecordingFrame,
} from "./recording.mjs";
import { openMp4 } from "./mp4.mjs";
import { unpackHistory, changedAt } from "./history-data.mjs";
import {
  revisionLabel,
  setupHistoryList,
  setupHistoryTable,
  fileHistory,
} from "./history-ui.mjs";
import { catalog, language } from "./language.mjs";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import demo from "./demo.json";
import expressImports from "./express-imports.json";
import { importGraph } from "./trace.mjs";
import { setupTrace } from "./trace-ui.mjs";
import { setupImportExamples, showExampleGuide } from "./import-examples.mjs";
import { highlight, overviewArcs } from "./trace-view.mjs";
import { traceCard } from "./trace-card.mjs";
const demoEdges = new Map(expressImports.links);
import {
  MAX_LINKS,
  groupBy,
  repository,
  profile,
  localPage,
  indexFolder,
  api,
} from "./data.mjs";
const editor =
  typeof acquireVsCodeApi === "function" ? acquireVsCodeApi() : null;
let heat = false,
  importLayer,
  graph,
  overlay;
const $ = (s) => document.querySelector(s),
  note = (t) => ($("#note").textContent = t);
const reportNode = $("#offline-report");
const report = reportNode ? JSON.parse(reportNode.textContent) : null;
const attachCityTable = report?.portable ? setupCityTable(report) : null;
let atOverview = true,
  selectedFile = null;
let dirty = true,
  contextLost = false;
const invalidate = () => {
  dirty = true;
};
let renderer;
try {
  renderer = new T.WebGLRenderer({
    canvas: reportNode ? $("#reportCanvas") : undefined,
    alpha: true,
    antialias: true,
    preserveDrawingBuffer: true,
  });
} catch (error) {
  if (!editor && !reportNode)
    showExampleGuide(
      $("#fallbackGuide"),
      new URLSearchParams(location.hash.slice(1)).get("imports"),
    );
  $("#fallback").hidden = false;
  throw error;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const canvas = renderer.domElement;
document.body.append(canvas);
canvas.addEventListener("webglcontextlost", (e) => {
  e.preventDefault();
  if (capture) {
    stopVideo(true);
    playing(false);
  }
  exitStreet();
  contextLost = true;
  note("Graphics paused. Waiting for WebGL to recover…");
});
canvas.addEventListener("webglcontextrestored", () => {
  contextLost = false;
  invalidate();
  note("");
});

const camera = new T.PerspectiveCamera(40, 1, 0.05, 3000),
  ctrl = new OrbitControls(camera, canvas);
ctrl.addEventListener("change", invalidate);
ctrl.maxPolarAngle = 1.49;
ctrl.enableDamping = true;
ctrl.minDistance = 1.2;
let street = null,
  tour = null,
  route = null,
  flight,
  air,
  overviewDistance;
let zoomGoal = null,
  focusGoal = null;
const offset = new T.Vector3();
ctrl.addEventListener("start", () => {
  stopTour();
  atOverview = false;
  zoomGoal = focusGoal = null;
});
// Intercept wheel input before OrbitControls applies an instantaneous dolly.
// Keep native touch and middle-button controls intact.
canvas.addEventListener(
  "wheel",
  (event) => {
    if (!ctrl.enabled) return;
    stopTour();
    atOverview = false;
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
  invalidate();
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
  if (!innerWidth || !innerHeight) return;
  if (
    capture &&
    (innerWidth !== capture.width || innerHeight !== capture.height)
  ) {
    stopVideo(true);
    playing(false);
    note("Video cancelled after resizing. Start again at the new size.");
  }
  renderer.setSize(innerWidth, innerHeight);
  invalidate();
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  if (overlay) frameTrace(true);
  else if (items && atOverview && ctrl.enabled && !ctrl.autoRotate) center();
  else fitOnResize();
};
const palettes = [
  ["56f9ee", "bd88ff", "ff8893", "77baff", "ffce64", "77ffa8"],
  ["dcffff", "7dbbff", "b9ffbf", "8cffe9", "ffc285", "d3ccff"],
  ["faf4ff", "f7aeff", "85baff", "8391ff", "dc96cb", "94fffb"],
  ["ffbb56", "ff6e65", "ec91ff", "ffeeab", "ff9969", "7cd6ff"],
];
let scene,
  mesh,
  marker,
  items,
  repo,
  ref,
  local,
  span,
  activeCity,
  source,
  hover = -1;
let revisionSide = "both",
  morph = null;
const roads = [];
let living,
  districtPath = "";
const group = (f) =>
  f.owner ||
  (activeCity.profile ? f.language : currentDistrict(f.path, districtPath));
const kind = (f) => f.language;
const colorKey = (f) =>
  activeCity.folderColors && !movie
    ? group(f)
      ? group(f) + "/"
      : "./"
    : kind(f);
function layout(files) {
  roads.length = 0;
  const districts = groupBy(files, group),
    blocks = activeCity.battle
      ? [...districts]
      : [...districts].sort((a, b) => b[1].length - a[1].length);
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
  span = Math.max(depth, ...rows.map((r) => r.w), 5.5);
  for (const row of rows) {
    let x = -row.w / 2;
    for (const b of row.line) {
      const cz = z + row.d / 2;
      roads.push({ x, z: cz - b.d / 2, w: b.w, d: b.d });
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
              Math.log10(
                1 +
                  (local && !movie && !activeCity.comparison
                    ? f.lines * 40
                    : activeCity.profile
                      ? (f.size / 1024) * 230
                      : f.size) /
                    230,
              ),
              1.65,
            ) *
              Math.min(span / 21, 2.8);
          if (activeCity.problems) f.h = issueHeight(f);
          else if (activeCity.review) f.h = heightOf(f.size * 42);
          else if (activeCity.comparison)
            f.peak = heightOf(Math.max(f.before ?? 0, f.after ?? 0));
        });
      x += b.w;
    }
    z += row.d;
  }
}
const box = new T.BoxGeometry(),
  districts = [];
function slab(x, y, z, w, h, d, color) {
  districts.push({
    matrix: new T.Matrix4().makeScale(w, h, d).setPosition(x, y, z),
    color,
  });
}
function drawDistricts() {
  const bases = new T.InstancedMesh(
    box,
    new T.MeshBasicMaterial(),
    districts.length,
  );
  districts.forEach(({ matrix, color }, i) => {
    bases.setMatrixAt(i, matrix);
    bases.setColorAt(i, new T.Color(color));
  });
  scene.add(bases);
  districts.length = 0;
}
const scaleColors = balanceColors.map((c) => new T.Color(c));
function reviewColor(f) {
  const color = new T.Color(statusColors[f.status]);
  if (revisions.review.balance) {
    const position = balanceRatio(f) * (scaleColors.length - 1);
    color
      .copy(scaleColors[Math.floor(position)])
      .lerp(scaleColors[Math.ceil(position)], position % 1);
  }
  if (revisions.review.viewed(f)) color.multiplyScalar(0.16);
  return color;
}
function build() {
  exitStreet();
  overlay?.dispose();
  overlay = null;
  if (scene) {
    scene.traverse((o) => {
      if (o.geometry !== box) o.geometry?.dispose();
      o.material?.dispose();
      if (o.isInstancedMesh) o.dispose();
    });
  }
  scene = new T.Scene();
  morph = null;
  revisionSide = "both";
  for (const btn of $("#snapshotMode").children)
    btn.setAttribute("aria-pressed", String(btn.dataset.side === revisionSide));
  items = source;
  districtPath =
    activeCity.index && !movie ? districtBase(items, activeCity.scope) : "";
  tip.hidden = true;
  down = null;
  hover = -1;
  $("#detail").hidden = true;
  layout(items);
  flight = flightModel(items);
  drawDistricts();
  let palette = palettes[$("#theme").selectedIndex];
  let types = [...groupBy(items, colorKey)]
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 5)
    .map((a) => a[0]);
  const legend = $("#legend");
  legend.replaceChildren();
  if (groupBy(items, colorKey).size > 5) types.push("Other");
  for (let [i, t] of types.entries()) {
    const el = document.createElement("span");
    el.style.setProperty("--c", "#" + palette[i]);
    el.textContent = t;
    legend.append(el);
  }
  const g = box.clone(),
    heights = [],
    colors = [],
    matrix = new T.Matrix4();
  mesh = new T.InstancedMesh(
    g,
    new T.ShaderMaterial({
      uniforms: {
        day: { value: 0 },
        mist: { value: 0 },
        extent: { value: span },
        focusIndex: { value: -1 },
      },
      vertexShader: `uniform float focusIndex;attribute float floors;attribute vec3 hue;varying vec3 col;varying vec2 st;varying vec3 nn;varying float level;varying float distanceToEye;void main(){float activeId=float(gl_InstanceID);col=hue;
      if(focusIndex>=0.) col=activeId==focusIndex?mix(hue,vec3(1.,.98,.65),.74)*1.6:hue*.22;
      nn=normal;st=uv;st.y*=floors;level=uv.y;vec3 p=position;float shape=fract(float(gl_InstanceID)*.618);if(shape>.66)p.xz*=1.-uv.y*.27*step(abs(normal.y),.5)-.27*step(.5,normal.y);else if(shape>.33)p.z*=.72;vec4 eye=modelViewMatrix*instanceMatrix*vec4(p,1.);distanceToEye=length(eye.xyz);gl_Position=projectionMatrix*eye;}`,
      fragmentShader: `uniform float day;uniform float mist;uniform float extent;varying float distanceToEye;varying vec3 col;varying vec2 st;varying vec3 nn;varying float level;
 void main(){vec2 cell=st*vec2(6.,4.);vec2 a=fract(cell);float r=fract(sin(dot(floor(cell),vec2(42.8,69.51)))*6243.23);
 vec2 fw=max(vec2(.003),fwidth(cell)*.56);
 vec2 bars=smoothstep(vec2(.15,.19)-fw,vec2(.15,.19)+fw,a)*(1.-smoothstep(vec2(.79,.68)-fw,vec2(.79,.68)+fw,a));
 float lit=mix(bars.x*bars.y*(.08+step(.56,r)*.86),.145,smoothstep(.18,.5,max(fw.x,fw.y)));
 vec3 c=vec3(.006,.012,.036)+col*(.037+.085*level+lit);
 c*=.66+.32*abs(nn.z);float rim=min(st.x,1.-st.x);
 c+=col*(.48*exp(-rim*28.)+.42*exp(-abs(level-.96)*50.));
 if(level>.972||rim<.014)c=col*1.25;
 if(level<.035)c+=col*.65;
 if(nn.y>.5){float edge=min(min(st.x,1.-st.x),min(level,1.-level));c=col*(edge<.055?1.55:.13+.55*exp(-edge*10.));if(edge>.22&&edge<.26)c+=col*.48;}
 c=mix(c,c*.54+vec3(.16,.21,.28)*(.7+.4*nn.x+.28*nn.y),day);c=mix(c,vec3(.34,.48,.61),mist*smoothstep(.22,1.7,distanceToEye/extent)); gl_FragColor=vec4(c,1.);
 #include <colorspace_fragment>
 }`,
    }),
    items.length,
  );
  items.forEach((f, i) => {
    let k = types.indexOf(colorKey(f));
    f.paletteIndex = k < 0 ? 5 : k;
    f.color = new T.Color(
      activeCity.comparison
        ? statusColors[f.status]
        : "#" + palette[k < 0 ? 5 : k],
    );
    if (activeCity.review) f.color = reviewColor(f);
    if (activeCity.coverage) f.color.set(coverageBands[band(f)][1]);
    if (activeCity.problems) f.color.set(tones[issueLevel(f)]);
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
  if (activeCity.comparison && !activeCity.review)
    mesh.boundingSphere = new T.Sphere(
      new T.Vector3(),
      span * 2 + Math.max(...items.map((f) => f.peak)),
    );
  marker = new T.Mesh(
    new T.RingGeometry(0.72, 0.79, 48),
    new T.MeshBasicMaterial({ color: 0xffffff, side: T.DoubleSide }),
  );
  marker.rotation.x = -Math.PI / 2;
  marker.visible = false;
  scene.add(marker);
  living = streets(scene, roads, span, box, mesh);
  updateEnvironment(0);
  air = new T.InstancedMesh(
    box,
    new T.MeshBasicMaterial(),
    Math.min(18, Math.ceil(span / 4)),
  );
  air.userData.altitude = Math.max(...items.map((f) => f.peak ?? f.h)) + 0.9;
  air.frustumCulled = false;
  for (let i = 0; i < air.count; i++)
    air.setColorAt(i, new T.Color(i % 2 ? 0xffac64 : 0x83ffff));
  scene.add(air);
  const grid = new T.GridHelper(span * 5, 120, 0x395376, 0x354775);
  grid.position.y = -0.95;
  grid.material.transparent = true;
  grid.material.opacity = 0.27;
  scene.add(grid);
  graph =
    !movie &&
    !activeCity.comparison &&
    !activeCity.coverage &&
    !activeCity.problems &&
    (local || activeCity.demo)
      ? importGraph(
          activeCity.files,
          items,
          activeCity.demo ? demoEdges : activeCity.graphLinks,
        )
      : null;
  $("#saveCity").hidden = !(
    __CW_BROWSER_EXPORT__ &&
    !editor &&
    !reportNode &&
    local &&
    activeCity.index &&
    graph
  );
  trace.update(graph, activeCity);
  importLayer = local ? overviewArcs(graph) : null;
  if (importLayer) scene.add(importLayer);
  if (editor && !movie) applyEditorView();
  const { demo: sample, treeId, skipped, partial } = activeCity;
  $("#tag").textContent = activeCity.comparison
    ? activeCity.archiveDiff
      ? "LOCAL  /  ZIP COMPARE"
      : (activeCity.sampleDiff ? "OFFLINE" : local ? "LOCAL" : "GITHUB") +
        "  /  GIT COMPARE"
    : activeCity.profile
      ? "PROFILE CITY  /  PUBLIC REPOS"
      : local
        ? (activeCity.importExample
            ? "IMPORT EXAMPLE"
            : activeCity.index?.archive
              ? "LOCAL ZIP"
              : "LOCAL") + "  /  LINES OF CODE"
        : (sample
            ? "DEMO  /  COMMIT "
            : ref === "HEAD"
              ? "GITHUB  /  TREE "
              : "GITHUB  /  COMMIT ") +
          (ref === "HEAD" ? treeId : ref).slice(0, 7);
  $("h1").textContent = repo;
  $("#battleStats").textContent = (activeCity.battle || [])
    .map((name) => {
      const a = items.filter((f) => f.owner === name);
      return (
        "@" +
        name +
        "   ·   " +
        a.length +
        " repos   ·   ★ " +
        a.reduce((n, f) => n + f.stars, 0) +
        "   ·   " +
        a.reduce((n, f) => n + f.forks, 0) +
        " forks"
      );
    })
    .join("\n");
  if (activeCity.battle) $("#tag").textContent = "CITY BATTLE  /  PUBLIC REPOS";
  const count = (n, unit) =>
    n.toLocaleString("en") + " " + unit + (n === 1 ? "" : "s");
  $("#stats").textContent = [
    count(items.length, activeCity.profile ? "repo" : "file"),
    count(groupBy(items, group).size, "district"),
    activeCity.profile
      ? "height by repo size"
      : local
        ? count(graph?.edges || 0, "import")
        : "height by bytes",
  ].join("  ·  ");
  $("#limits").textContent = [
    partial && activeCity.profile
      ? "Profile limit · 3,500 repos"
      : partial
        ? "Partial tree · up to 3,500 files"
        : "",
    skipped ? skipped + " skipped" : "",
    graph?.edges > MAX_LINKS ? "Link limit reached" : "",
  ]
    .filter(Boolean)
    .join(" · ");
  if (activeCity.comparison && !activeCity.review) {
    const { counts } = activeCity.comparison;
    $("#stats").textContent =
      items.length -
      counts.added +
      " → " +
      (items.length - counts.removed) +
      " files · " +
      (items.length - counts.unchanged) +
      " changed paths";
  }
  if (activeCity.review) {
    $("#tag").textContent = local
      ? "LOCAL  /  REVIEW"
      : (activeCity.sampleReview ? "OFFLINE" : "GITHUB") + "  /  PULL REQUEST";
    $("h1").textContent = local ? repo : reviewTarget(activeCity);
    $("#stats").textContent =
      items.length.toLocaleString("en") +
      " changed " +
      (items.length === 1 ? "file" : "files") +
      " · height by lines changed";
    if (reportNode)
      $("#tag").textContent = activeCity.redacted
        ? "OFFLINE  /  NAMES HIDDEN"
        : "OFFLINE  /  GIT REVIEW";
  }
  if (!movie) {
    $("#machine").hidden =
      $("#history").hidden =
      $("#watch").hidden =
        local ||
        !!activeCity.profile ||
        !!activeCity.comparison ||
        !!activeCity.scope ||
        !!activeCity.sampleTag ||
        activeCity.page > 1;
    if (
      editor &&
      local &&
      !activeCity.comparison &&
      !activeCity.coverage &&
      !activeCity.problems
    )
      $("#machine").hidden = false;
  }
  folders.update(movie ? null : activeCity);
  if (activeCity.portable) {
    $("#tag").textContent = activeCity.redacted
      ? "OFFLINE  /  NAMES HIDDEN"
      : "OFFLINE  /  CITY MAP";
    const limits = $("#limits");
    limits.textContent = [
      limits.textContent,
      activeCity.portable.subset ? "Selected files only" : "",
      activeCity.portable.capped
        ? activeCity.portable.capped + " at scan limit"
        : "",
    ]
      .filter(Boolean)
      .join(" · ");
  }
  if (activeCity.index && !movie) {
    if (districtPath && districtPath !== activeCity.scope) {
      const limits = $("#limits");
      limits.textContent +=
        (limits.textContent ? " · " : "") + "Districts in " + districtPath;
    }
    $("#colorBy").textContent =
      "Color · " +
      (editor && heat ? "Git" : activeCity.folderColors ? "Folder" : "Type");
    $("#colorBy").setAttribute(
      "aria-pressed",
      String(!!activeCity.folderColors && !heat),
    );
  }
  coverage.update(activeCity);
  problems.update(activeCity);
  center();
}
function fitOnResize() {
  if (!span) return;
  camera.clearViewOffset();
  let room;
  if (movie && !route && ctrl.enabled && !timeline.hidden) {
    const panel = $("aside").getBoundingClientRect();
    const landscape = innerHeight < 520 && innerWidth > innerHeight * 1.3;
    const left = landscape ? Math.min(panel.right, innerWidth * 0.46) : 0;
    const top = landscape
      ? $("header").getBoundingClientRect().bottom
      : Math.min(panel.bottom, innerHeight * 0.38);
    const bottom = timeline.getBoundingClientRect().top;
    room = {
      x: ((innerWidth - left) * 0.94) / innerWidth,
      y: (Math.max(80, bottom - top) * 0.94) / innerHeight,
    };
    camera.setViewOffset(
      innerWidth,
      innerHeight,
      -left / 2,
      (innerHeight - top - bottom) / 2,
      innerWidth,
      innerHeight,
    );
  }
  if (
    (activeCity?.index || activeCity?.coverage || activeCity?.problems) &&
    !movie &&
    innerWidth <= 900 &&
    !route &&
    ctrl.enabled
  ) {
    const rect = $("aside").getBoundingClientRect();
    const landscape = innerHeight < 550 && innerWidth > innerHeight * 1.35;
    const left = landscape ? Math.min(rect.right, innerWidth * 0.45) : 0;
    const top = landscape
      ? $("header").getBoundingClientRect().bottom
      : rect.bottom;
    const bottom =
      (activeCity?.coverage || activeCity?.problems) &&
      !landscape &&
      !$("#detail").hidden
        ? $("#rail").getBoundingClientRect().top
        : $("footer").getBoundingClientRect().top;
    const w = innerWidth - left,
      h = Math.max(100, bottom - top);
    room = { x: (w / innerWidth) * 0.93, y: (h / innerHeight) * 0.91 };
    camera.setViewOffset(
      innerWidth,
      innerHeight,
      -left / 2,
      (innerHeight - top - bottom) / 2,
      innerWidth,
      innerHeight,
    );
  }
  if (activeCity?.comparison && innerWidth < 1180 && !route && ctrl.enabled) {
    // On a phone the controls sit above the scene. When rotated they sit
    // beside it. Project the city into the free space in both orientations.
    const panel = $("#comparison").getBoundingClientRect();
    const side = panel.right < innerWidth * 0.6;
    const left = side ? panel.right : 0;
    const top = side
      ? $("header").getBoundingClientRect().bottom
      : panel.bottom;
    const bottom = $("footer").getBoundingClientRect().top;
    const width = Math.max(120, innerWidth - left);
    const height = Math.max(100, bottom - top);
    room = { x: (width / innerWidth) * 0.91, y: (height / innerHeight) * 0.87 };
    camera.setViewOffset(
      innerWidth,
      innerHeight,
      -left / 2,
      (innerHeight - top - bottom) / 2,
      innerWidth,
      innerHeight,
    );
  }
  ctrl.maxDistance = Math.max(100, (span * 5) / Math.min(camera.aspect, 1));
  camera.far = Math.max(3000, ctrl.maxDistance * 2);
  camera.updateProjectionMatrix();
  return room;
}
function center() {
  stopTour();
  if (activeCity?.problems) problems.clear();
  zoomGoal = focusGoal = null;
  invalidate();
  selectedFile = null;
  if (marker) marker.visible = false;
  mesh.material.uniforms.focusIndex.value = -1;
  $("#detail").hidden = true;
  const room = fitOnResize();
  if (document.pointerLockElement) document.exitPointerLock();
  const tallest = items.reduce((h, f) => Math.max(h, f.peak ?? f.h), 0);
  // Fit all towers into the viewport from the default orbit direction.
  atOverview = true;
  ctrl.target.set(0, Math.max(span * 0.085, tallest * 0.42), 0);
  const direction = new T.Vector3(0.62, 0.505, 0.82).normalize();
  camera.position.copy(ctrl.target).add(direction);
  camera.lookAt(ctrl.target);
  overviewDistance = fitDistance(camera, ctrl.target, room);
  camera.position
    .copy(ctrl.target)
    .addScaledVector(direction, overviewDistance);
  ctrl.update();
}
function fitDistance(
  camera,
  target,
  room = { x: 0.85, y: 0.74 },
  buildings = items,
) {
  const inverse = camera.quaternion.clone().invert();
  const corner = new T.Vector3();
  const tanY = Math.tan(T.MathUtils.degToRad(camera.fov / 2)),
    tanX = tanY * camera.aspect;
  let distance = ctrl.minDistance;
  for (const f of buildings) {
    for (let i = 0; i < 8; i++) {
      corner
        .set(
          f.x + (i & 1 ? 0.65 : -0.65),
          i & 2 ? (f.peak ?? f.h) : 0,
          f.z + (i & 4 ? 0.65 : -0.65),
        )
        .sub(target)
        .applyQuaternion(inverse);
      distance = Math.max(
        distance,
        corner.z +
          Math.max(
            Math.abs(corner.x) / (tanX * room.x),
            Math.abs(corner.y) / (tanY * room.y),
          ),
      );
    }
  }
  return distance;
}
function load(city, initialMovie) {
  exitStreet();
  exitMovie();
  for (const dialog of [
    $("#zipDialog"),
    $("#sourceDialog"),
    $("#cityExportDialog"),
  ])
    if (dialog.open) dialog.close();
  if (toolsDialog.open) toolsDialog.close();
  if ($("#catalog").open) $("#catalog").close();
  if ($("#cardDialog").open) $("#cardDialog").close();
  $("#card").hidden = !!city.local;
  $("#share").hidden =
    !!city.local &&
    !city.coverageExample &&
    !city.importExample &&
    !city.problemExample;
  $("#copyurl").hidden = true;
  if (city.local || city.demo) $("#url").value = "";
  else if (city.sampleTag) $("#url").value = city.name;
  if (city.scope || city.sampleTag || city.page > 1) versions.hidden = true;
  if (city.review && !city.local) $("#url").value = reviewTarget(city);
  if (city.index) city.folderColors ??= !!city.sampleTag;
  activeCity = city;
  revisions.setCity(city);
  impact.update(city);
  repo = city.name;
  if (!city.profile)
    for (const f of city.files)
      f.language =
        city.portable && city.redacted
          ? "Type " + f.group
          : language(f.path) || "Other files";
  source = city.files;
  if (!editor && !reportNode)
    showExampleGuide($("#sourceGuide"), city.importExample);
  $("#languages").textContent = "Languages";
  ref = city.ref || "HEAD";
  local = !!city.local;
  if (initialMovie) showMovie(initialMovie, false);
  else build();
  note("");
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
  return (
    ray
      .intersectObject(mesh)
      .find(
        (hit) =>
          !movie ||
          movie.frames[movie.index].sizes.has(items[hit.instanceId].path),
      )?.instanceId ?? -1
  );
}
let down;
canvas.onpointerdown = (e) => (down = [e.clientX, e.clientY]);
let pointer = null;
canvas.onpointerleave = () => {
  pointer = null;
  tip.hidden = true;
};
canvas.onpointermove = (e) => {
  pointer = e;
};
function inspect(e) {
  if (document.pointerLockElement || e.buttons) return (tip.hidden = true);
  hover = hit(e);
  tip.hidden = hover < 0;
  if (hover >= 0) {
    tip.textContent =
      items[hover].path +
      " · " +
      (activeCity.problems
        ? issueSummary(items[hover])
        : activeCity.coverage
          ? percent(coverage.metric(items[hover]))
          : items[hover].status || kind(items[hover]));
    tip.style.left =
      Math.max(0, Math.min(innerWidth - 310, e.clientX + 15)) + "px";
    tip.style.top = Math.min(innerHeight - 60, e.clientY + 15) + "px";
  }
}
canvas.onclick = (e) => {
  if (document.pointerLockElement === canvas) {
    const index = hit({ clientX: innerWidth / 2, clientY: innerHeight / 2 });
    if (index >= 0) {
      focusAfterFlight = items[index];
      document.exitPointerLock();
    }
    return;
  }
  if (
    !down ||
    document.pointerLockElement ||
    Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5
  )
    return;
  if (trace.active) trace.pick(items[hit(e)]);
  else selectTower(items[hit(e)]);
};
function selectTower(f, location) {
  stopTour();
  if (
    activeCity.comparison &&
    f &&
    (morph || (revisionSide !== "both" && f[revisionSide] === null))
  )
    showRevision("both", true);
  const p = $("#detail");
  marker.visible = !!f;
  selectedFile = f?.path || null;
  mesh.material.uniforms.focusIndex.value =
    (activeCity.index || activeCity.coverage || activeCity.problems) &&
    !movie &&
    f
      ? items.indexOf(f)
      : -1;
  if (f) marker.position.set(f.x, f.h + 0.08, f.z);
  invalidate();
  p.hidden = !f;
  if (activeCity.review && innerWidth <= 700) fitOnResize();
  if (!f) {
    if (activeCity.problems) problems.clear();
    if (activeCity.coverage || activeCity.problems) fitOnResize();
    return;
  }
  if (movie && !capture) playing(false);
  if (activeCity.problems) problems.decorate(p, f, location);
  else if (activeCity.coverage) coverage.decorate(p, f, location);
  else
    p.textContent =
      f.path +
      "\n" +
      kind(f) +
      " · " +
      f.size.toLocaleString() +
      " bytes" +
      (local && !movie
        ? " · " + f.lines + (f.lines === 1 ? " line" : " lines")
        : "");
  if (activeCity.index && !movie) {
    const path = document.createElement("span");
    path.className = "filePath";
    const parts = f.path.split("/");
    for (const dir of parts.slice(0, -1))
      path.append(dir + "/", document.createElement("wbr"));
    const name = document.createElement("strong");
    name.textContent = parts.at(-1);
    path.append(name);
    p.replaceChildren(
      path,
      "\n" +
        kind(f) +
        " · " +
        f.size.toLocaleString() +
        " bytes" +
        (local ? " · " + f.lines + (f.lines === 1 ? " line" : " lines") : ""),
    );
  }
  if (activeCity.profile) {
    p.textContent =
      f.path +
      " · " +
      kind(f) +
      "\n" +
      (f.size / 1024).toLocaleString() +
      " KiB · ★ " +
      f.stars +
      " · " +
      f.forks +
      " forks";
    const open = document.createElement("button");
    open.textContent = "Explore repo";
    open.onclick = () => {
      $("#url").value = f.owner ? f.path : repo.slice(1) + "/" + f.path;
      $("form").requestSubmit();
    };
    p.append(document.createElement("br"), open);
  }
  if (movie && !capture)
    p.append(
      fileHistory(movie, f.path, (i, path) => {
        seekStep(i);
        pickPath(path);
      }),
    );
  if (movie?.exact && editor) {
    const open = document.createElement("button");
    const index = movie.index,
      request = movie.request;
    open.textContent = "Open snapshot";
    open.onclick = () =>
      editor.postMessage({ type: "historyFile", request, index, path: f.path });
    p.append(open);
  }
  if (activeCity.comparison) revisions.decorate(p, f);
  else if (local && !movie && !activeCity.coverage && !activeCity.problems) {
    if (editor) {
      const open = document.createElement("button");
      open.textContent = "Open in VS Code";
      open.onclick = () => editor.postMessage({ type: "open", path: f.path });
      p.append(open);
      if (activeCity.historyAvailable)
        p.append(
          document.createTextNode(f.changes + " changes · last 50 commits"),
        );
    } else if (activeCity.index && viewSource) {
      const open = document.createElement("button");
      open.textContent = "View source";
      open.onclick = () => viewSource(activeCity, f.path);
      p.append(open);
    }
  }
  const node = graph?.nodes.get(f.path);
  if (node && (node.imports.length || node.users.length)) {
    const btn = document.createElement("button");
    btn.className = "traceButton";
    btn.textContent = "Trace imports";
    btn.onclick = () => trace.open(f.path);
    p.append(btn);
    for (const [title, entries] of [
      ["Imports", node.imports],
      ["Imported by", node.users],
    ]) {
      if (!entries.length) continue;
      const list = document.createElement("details"),
        summary = document.createElement("summary");
      summary.textContent = title + " (" + entries.length + ")";
      list.append(summary);
      for (const entry of entries) {
        const jump = document.createElement("button");
        jump.textContent = entry.path;
        jump.onclick = () => selectTower(entry);
        list.append(jump);
      }
      p.append(list);
    }
  }
  if (!local && !activeCity.comparison) {
    let a = document.createElement("a");
    a.href = githubFile(f);
    a.target = "_blank";
    a.rel = "noopener";
    const lines =
      !movie && activeCity.sourceFocus?.path === f.path
        ? activeCity.sourceFocus.lines
        : "";
    a.textContent = activeCity.profile
      ? "GitHub ↗"
      : lines
        ? "View " +
          (lines.includes("-") ? "lines " : "line ") +
          lines.replaceAll("L", "").replace("-", "–") +
          " on GitHub ↗"
        : "View source ↗";
    p.append(a);
  }
  const walkHere = document.createElement("button");
  walkHere.textContent = "Walk here";
  walkHere.className = "walkHere";
  walkHere.onclick = () => enterStreet(f.path);
  p.append(walkHere);
  folders.decorate(p, f);
  const dismiss = document.createElement("button");
  dismiss.className = "dismiss";
  dismiss.textContent = "×";
  dismiss.setAttribute("aria-label", "Close file details");
  dismiss.onclick = () => selectTower(null);
  p.append(dismiss);
  p.scrollTop = 0;
  if (activeCity.coverage || activeCity.problems) fitOnResize();
  atOverview = false;
  focusGoal = new T.Vector3(f.x, f.h * 0.5, f.z);
  zoomGoal = Math.min(ctrl.getDistance(), Math.max(6, f.h * 2.1));
}
$("#colorBy").onclick = () => {
  if (!activeCity?.index || movie) return;
  if (editor && heat) heat = false;
  else activeCity.folderColors = !activeCity.folderColors;
  const prior = selectedFile;
  build();
  if (prior) pickPath(prior);
};
$("#theme").onchange = () => {
  if (activeCity.comparison || activeCity.coverage || activeCity.problems)
    return;
  const palette = palettes[$("#theme").selectedIndex];
  const hue = mesh.geometry.getAttribute("hue");
  items.forEach((f, i) => {
    f.color.set("#" + palette[f.paletteIndex]);
    hue.setXYZ(i, ...f.color);
  });
  if (movie && heat) {
    colorActivity(
      movie.exact ? "changes in this timeline" : "snapshot size changes",
    );
    return;
  }
  if (editor && heat) {
    applyEditorView();
    return;
  }
  hue.needsUpdate = true;
  living.recolor();
  $("#legend")
    .querySelectorAll("span")
    .forEach((el, i) => el.style.setProperty("--c", "#" + palette[i]));
  invalidate();
};
$("#reset").onclick = () => (overlay ? frameTrace(false) : center());
function stopTour() {
  tour = null;
  if (route) {
    route = null;
    fitOnResize();
    $("#routeStop").hidden = true;
    const ahead = camera.getWorldDirection(new T.Vector3());
    ctrl.target
      .copy(camera.position)
      .addScaledVector(ahead, Math.max(1.5, camera.position.y * 1.35));
    ctrl.target.y = Math.max(
      0,
      Math.min(ctrl.target.y, camera.position.y - 0.15),
    );
  }
  if (air) air.visible = false;
  $("#spin").setAttribute("aria-pressed", "false");
  invalidate();
}
$("#spin").onclick = () => {
  if (tour) return stopTour();
  stopTour();
  atOverview = false;
  zoomGoal = focusGoal = null;
  tour = {
    elapsed: 0,
    start: new T.Spherical().setFromVector3(
      offset.copy(camera.position).sub(ctrl.target),
    ),
  };
  air.visible = true;
  $("#spin").setAttribute("aria-pressed", "true");
};
function orbit(dt) {
  const t = (tour.elapsed += dt),
    s = tour.start;
  const blend = T.MathUtils.smoothstep(t, 0, 5);
  const radius = overviewDistance * (0.88 + 0.16 * Math.cos(t * 0.29));
  camera.position
    .setFromSphericalCoords(
      T.MathUtils.lerp(s.radius, radius, blend),
      T.MathUtils.lerp(s.phi, 1.05 + 0.25 * Math.sin(t * 0.21), blend),
      s.theta + t * 0.115,
    )
    .add(ctrl.target);
  const m = new T.Matrix4();
  for (let i = 0; i < air.count; i++) {
    const a = t * (0.22 + (i % 3) * 0.045) + i * 2.4;
    const d = span * (0.29 + 0.045 * (i % 5));
    m.makeRotationY(a)
      .scale(new T.Vector3(0.38, 0.075, 0.11))
      .setPosition(
        d * Math.sin(a),
        air.userData.altitude + 0.6 * Math.sin(t + i) + (i % 3),
        d * Math.cos(a),
      );
    air.setMatrixAt(i, m);
  }
  air.instanceMatrix.needsUpdate = true;
  invalidate();
}
const lockFailed = () =>
  note(
    "First-person controls unavailable. Click Explore again or use orbit controls.",
  );
document.onpointerlockerror = lockFailed;
$("#fly").hidden = !canvas.requestPointerLock;
let focusAfterFlight = null,
  aimTime = 0;
$("#route").onclick = () => {
  toolsDialog.close();
  stopTour();
  atOverview = false;
  zoomGoal = focusGoal = null;
  $("#detail").hidden = tip.hidden = true;
  marker.visible = false;
  selectedFile = null;
  mesh.material.uniforms.focusIndex.value = -1;
  if (movie) playing(false);
  route = { pose: guidedFlight(items, roads, span, overviewDistance), time: 0 };
  camera.clearViewOffset();
  $("#routeStop").hidden = false;
};
$("#routeStop").onclick = center;
$("#walk").onclick = $("#walkQuick").onclick = () => enterStreet();
$("#traceWalk").onclick = () => enterStreet(trace.exportData.path?.[0]);
$("#fly").onclick = enterCamera;
let sourceRequest = null,
  deferredProblems;
function exitStreet() {
  if (!street) return;
  if (sourceRequest && sourceRequest === pending) stop();
  sourceRequest = null;
  const old = street;
  street = null;
  old.dispose();
  keys.clear();
  pointer = down = null;
  invalidate();
  if (deferredProblems) {
    const next = deferredProblems;
    deferredProblems = undefined;
    queueMicrotask(() => {
      if (
        activeCity?.problems?.live &&
        next.problems.version > activeCity.problems.version
      )
        loadProblems(next);
    });
  }
}
function githubFile(f) {
  return activeCity.profile
    ? "https://github.com/" + (f.owner ? f.path : repo.slice(1) + "/" + f.path)
    : sourceLink(
        repo,
        activeCity.demo && !movie ? demo.sha : ref,
        f.path,
        movie ? null : activeCity.sourceFocus,
      );
}
function walkLink(params) {
  const requested = params.get("walk");
  enterStreet(
    requested === "1" && !items.some((f) => f.path === requested)
      ? undefined
      : requested,
    params.get("light"),
    params.get("weather"),
  );
}
function enterStreet(start, daylight, weatherMode) {
  if (
    street ||
    !items?.length ||
    capture ||
    contextLost ||
    document.pointerLockElement
  )
    return;
  if (toolsDialog.open) toolsDialog.close();
  if (movie) playing(false);
  if (morph) animateRevision(1);
  const visible = items.filter(
    (f) => f.h > 0 && (!movie || movie.frames[movie.index].sizes.has(f.path)),
  );
  if (!visible.length) {
    note("No buildings in this snapshot.");
    return;
  }
  stopTour();
  stop();
  tip.hidden = true;
  pointer = down = null;
  const city = activeCity;
  const focus = trace.active ? trace.exportData : null;
  const origin =
    start ||
    focus?.chosen ||
    selectedFile ||
    (city.demo ? "lib/express.js" : null);
  const canShare =
    !movie &&
    !editor &&
    !reportNode &&
    !city.comparison &&
    !city.coverage &&
    (!local || city.importExample);
  const visitSource =
    !movie &&
    !city.comparison &&
    !city.coverage &&
    !city.problems &&
    city.local &&
    !reportNode &&
    (editor || (city.index && viewSource));
  street = streetView({
    files: visible,
    blocks: roads,
    span,
    project: repo,
    renderer,
    graph,
    itinerary: focus?.path || [],
    start: origin,
    light: daylight || light.value,
    sky: weatherMode || weather.value,
    traffic: traffic.checked,
    profile: city.profile,
    editor: !!editor,
    publicLink:
      !local && !movie && !reportNode && !editor && !city.comparison
        ? githubFile
        : null,
    source: !visitSource
      ? null
      : (file, target) => {
          if (editor)
            editor.postMessage({
              type: "open",
              path: file.path,
              ...(target ? { importTarget: target } : {}),
            });
          else {
            viewSource(city, file.path, target);
            sourceRequest = pending;
          }
        },
    share: !canShare
      ? null
      : (file, clock, sky) => {
          if (city !== activeCity || !street) return;
          const url = cityURL(file.path),
            params = new URLSearchParams(url.hash.slice(1));
          params.delete("file");
          params.set("walk", file.path);
          if (clock !== "Night") params.set("light", clock);
          if (sky !== "Clear") params.set("weather", sky);
          url.hash = params.toString();
          return url.href;
        },
    details(file) {
      exitStreet();
      if (trace.active) trace.close(file.path);
      else selectTower(file);
    },
    exit: exitStreet,
  });
}
async function enterCamera() {
  stopTour();
  focusAfterFlight = null;
  flight.reset();
  zoomGoal = focusGoal = null;
  if (movie) playing(false);
  try {
    await canvas.requestPointerLock();
  } catch {
    lockFailed();
  }
}
const keys = new Set();
window.onkeydown = (e) => {
  if (street) return;
  if (!ctrl.enabled) {
    if (e.code === "Space") e.preventDefault();
    keys.add(e.code);
  } else if (e.key === "Escape" && !$("dialog[open]")) {
    if (trace.active) trace.escape();
    else if (route) center();
    else selectTower(null);
  }
};
window.onblur = () => {
  keys.clear();
  flight?.reset();
};
window.onkeyup = (e) => keys.delete(e.code);
document.onpointerlockchange = () => {
  ctrl.enabled = !document.pointerLockElement;
  if (!ctrl.enabled) camera.clearViewOffset();
  document.body.classList.toggle("flying", !ctrl.enabled);
  $("#flightHud").hidden = ctrl.enabled;
  $("#targetName").textContent = "";
  $("#flightStatus").textContent = "FREE FLIGHT";
  aimTime = 0;
  keys.clear();
  tip.hidden = true;
  if (!ctrl.enabled) {
    atOverview = false;
    camera.rotation.order = "YXZ";
    note(
      "WASD fly · Q/E down/up · Shift boost · Space brake · Click a tower · Esc exit",
    );
  } else {
    note("");
    center();
    if (focusAfterFlight && items.includes(focusAfterFlight))
      selectTower(focusAfterFlight);
    focusAfterFlight = null;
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
  if (reportNode && !document.body.classList.contains("isCity")) {
    last = t;
    requestAnimationFrame(frame);
    return;
  }
  if (capture?.fixed && (capture.busy || document.hidden)) {
    last = t;
    requestAnimationFrame(frame);
    return;
  }
  const dt = capture?.fixed
    ? 1 / capture.fps
    : Math.min(0.05, (t - last) / 1000);
  last = t;
  if (street) {
    if (!document.hidden && !contextLost) street.draw(dt, t);
    requestAnimationFrame(frame);
    return;
  }
  if (morph) animateRevision(dt);
  if (capture?.fixed) {
    paint(((movie.frames.length - 1) * capture.index) / (capture.count - 1));
  } else if (movie?.running) {
    const end = movie.frames.length - 1;
    paint(Math.min(end, movie.pos + (dt * Number($("#speed").value)) / 1.45));
    if (movie.pos >= end) playing(false);
  }
  if (route) pointer = null;
  if (pointer) {
    inspect(pointer);
    pointer = null;
  }
  if (route) {
    if (route.pose(camera, (route.time += dt))) {
      route = null;
      $("#routeStop").hidden = true;
      fitOnResize();
      ctrl.target.set(
        0,
        Math.max(span * 0.085, (air.userData.altitude - 0.9) * 0.42),
        0,
      );
    }
    invalidate();
  } else if (ctrl.enabled) {
    if (tour) orbit(dt);
    else glide(dt);
    ctrl.update(dt);
  } else {
    invalidate();
    const speed = flight.update(camera, keys, span, dt);
    if (t >= aimTime)
      $("#flightStatus").textContent =
        "FREE FLIGHT  /  " +
        speed.toFixed(1) +
        " u/s  ·  ALT " +
        camera.position.y.toFixed(1);
  }
  if (!ctrl.enabled && t >= aimTime) {
    camera.updateMatrixWorld();
    const target =
      items[hit({ clientX: innerWidth / 2, clientY: innerHeight / 2 })];
    $("#targetName").textContent = target?.path || "";
    aimTime = t + 100;
  }
  if (!document.hidden && !contextLost) updateEnvironment(dt);
  if (dirty && !contextLost) {
    overlay?.animate(elapsed, traffic.checked);
    renderer.render(scene, capture ? recordingCamera(capture) : camera);
    overlay?.project(camera);
    dirty = false;
  }
  if (capture) {
    drawRecordingFrame(capture, canvas, repo, movie);
    if (capture.fixed) void encodeFrame(capture);
    else if (!movie.running) stopVideo();
  }
  requestAnimationFrame(frame);
}
$("#save").onclick = () => {
  if (contextLost) return;
  if (overlay) {
    const image = traceCard(
      renderer,
      scene,
      camera,
      traceCenter(),
      fitDistance,
      overlay,
      trace.exportData,
    );
    return downloadPNG(image, "codeworld-imports.png");
  }
  renderer.render(scene, camera);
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
  downloadPNG(c, "codeworld.png");
};
function downloadPNG(c, filename) {
  let a = document.createElement("a");
  a.download = filename;
  c.toBlob((blob) => {
    if (!blob) return note("Export failed. Try a smaller window.");
    a.href = URL.createObjectURL(blob);
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }, "image/png");
}

// Only the current operation can replace the visible scene or its status.
const versions = $("#versions"),
  live = $("#watch"),
  cancel = $("#cancel");
let pending = null,
  watching = false;
function setLive(on) {
  watching = on;
  live.setAttribute("aria-pressed", String(on));
  live.textContent = on ? "Live • on" : "Live";
}
function stop() {
  pending?.abort();
  pending = null;
  cancel.hidden = true;
  setLive(false);
  note("");
  if (!versions.hidden) versions.value = ref === "HEAD" ? "" : ref;
}
cancel.onclick = stop;
async function run(status, task, polling = false) {
  if (!polling) stop();
  const operation = new AbortController();
  pending = operation;
  const { signal } = operation;
  cancel.hidden = false;
  note(status);
  try {
    const commit = await task(signal);
    if (!signal.aborted) {
      note("");
      commit();
    }
  } catch (error) {
    if (signal.aborted) return;
    stop();
    note(error.message || "Could not open this project.");
  } finally {
    if (pending === operation) {
      pending = null;
      cancel.hidden = true;
    }
  }
}
function demoCity(scope = "", page = 1) {
  return publicPage(
    {
      name: "expressjs/express",
      treeId: demo.sha,
      demo: true,
      index: { entries: demo.files },
    },
    scope,
    page,
  );
}
function pickPath(path) {
  if (!path) return;
  const file = items.find((f) => f.path === path);
  if (file) selectTower(file);
  else note("This file is unavailable on the current page or filter.");
}
function navigate(scope, page = 1, path) {
  const prior = activeCity;
  if (!prior?.index) return;
  if (prior.scope === scope && prior.page === page) {
    stop();
    if (source !== prior.files) {
      source = prior.files;
      $("#languages").textContent = "Languages";
      build();
    } else if (!path) center();
    pickPath(path);
    return;
  }
  if (prior.portable) {
    stop();
    load(portablePage(prior, scope));
    pickPath(path);
    return;
  }
  if (editor) {
    stop();
    note("Reading folder…");
    editor.postMessage({ type: "scope", scope, page, path });
    return;
  }
  run("Opening folder…", async (signal) => {
    const city = prior.local
      ? await localPage(prior.index, scope, page, signal, (i, n) =>
          note("Indexing locally · " + i + " / " + n),
        )
      : await publicScope(prior, scope, page, signal);
    return () => {
      city.folderColors = prior.folderColors;
      load(city);
      pickPath(path);
    };
  });
}
function showExample() {
  run("Opening VS Code…", async () => {
    const city = await codeSample("src/vs/editor");
    return () => load(city);
  });
}
const folders = setupFolders({ editor, navigate, showExample });
const viewSource = !editor && !reportNode ? setupSource(run) : null;
const problems = setupProblems({
  run,
  stop,
  select: selectTower,
  editor,
  report: !!reportNode,
  load: (city) => {
    versions.hidden = true;
    load(city);
  },
});
const coverage = setupCoverage({
  recolor() {
    if (!activeCity.coverage) return;
    const attr = mesh.geometry.getAttribute("hue");
    items.forEach((file, i) => {
      file.color.set(coverageBands[band(coverage.metric(file))][1]);
      attr.setXYZ(i, ...file.color);
    });
    attr.needsUpdate = true;
    living.recolor();
    if (selectedFile) pickPath(selectedFile);
    else if (atOverview) center();
    invalidate();
  },
  run,
  stop,
  select: selectTower,
  editor,
  report: !!reportNode,
  load: (city) => {
    versions.hidden = true;
    load(city);
  },
});
const archives =
  !editor && !reportNode
    ? setupArchives({
        openCoverage: coverage.open,
        openProblems: problems.open,
        run,
        note,
        stop,
        pickPath,
        current: () => activeCity,
        load: (city) => {
          versions.hidden = true;
          load(city);
        },
      })
    : null;

$("form").onsubmit = (e) => {
  e.preventDefault();
  const input = $("#url").value;
  run("Reading GitHub…", async (signal) => {
    const file = fileSpec(input);
    if (file) {
      const city = await fileURLCity(file, signal);
      return () => {
        versions.hidden = true;
        $("#url").value = city.name;
        load(city);
        pickPath(city.sourceFocus.path);
      };
    }
    const folder = folderSpec(input);
    if (folder) {
      const city = await folderURLCity(folder, 1, signal);
      return () => {
        versions.hidden = true;
        load(city);
      };
    }
    const pr = pullSpec(input);
    if (pr) {
      const city = await fetchPull(pr, signal);
      return () => load(city);
    }
    const city =
      (await profile(input, signal)) ||
      (await fetchCity(repository(input), "HEAD", signal));
    return () => {
      versions.hidden = true;
      load(city);
    };
  });
};
$("#history").onclick = () =>
  run("Loading commits…", async (signal) => {
    const commits = await api(repo, "commits?per_page=20", signal);
    if (!Array.isArray(commits) || !commits.length)
      throw Error("No commits available.");
    const options = commits
      .filter((c) => /^[0-9a-f]{40,64}$/i.test(c.sha))
      .map(
        (c) =>
          new Option(
            c.sha.slice(0, 7) + " " + c.commit.message.slice(0, 32),
            c.sha,
          ),
      );
    return () => {
      versions.replaceChildren(new Option("Latest revision", ""), ...options);
      versions.value = ref === "HEAD" ? "" : ref;
      versions.hidden = false;
    };
  });
versions.onchange = () => {
  const revision = versions.value;
  run("Opening revision…", async (signal) => {
    const city = await fetchCity(repo, revision || "HEAD", signal);
    return () => {
      load(city);
      versions.value = revision;
    };
  });
};
$("#folder").onclick = () => $("#files").click();
$("#files").onchange = (e) => {
  const files = Array.from(e.target.files);
  e.target.value = "";
  if (!files.length) return;
  run("Indexing locally…", async (signal) => {
    const city = await indexFolder(files, signal, (i, total) =>
      note("Indexing locally · " + i + " / " + total),
    );
    return () => {
      versions.hidden = true;
      load(city);
    };
  });
};
function poll() {
  if (
    $("#cardDialog").open ||
    $("#toolsDialog").open ||
    $("#catalog").open ||
    !watching ||
    pending ||
    local ||
    document.hidden
  )
    return;
  run(
    "Checking for updates…",
    async (signal) => {
      const city = await fetchCity(repo, "HEAD", signal);
      return () => {
        versions.hidden = true;
        if (
          activeCity.demo ||
          ref !== "HEAD" ||
          activeCity.treeId !== city.treeId
        )
          load(city);
      };
    },
    true,
  );
}
live.onclick = () => {
  const next = !watching;
  stop();
  if (next && !local) {
    setLive(true);
    poll();
  }
};
setInterval(poll, 120000);
const dialog = $("#catalog"),
  search = $("#search");
function listLanguages() {
  const query = search.value.trim().toLowerCase();
  const results = catalog.filter(([name, type, extensions, names]) =>
    [name, ...extensions, ...names].some((t) =>
      t.toLowerCase().includes(query),
    ),
  );
  $("#summary").textContent =
    results.length +
    " of " +
    catalog.length +
    " catalog entries · by filename and extension";
  const rows = results.map(([name, type, extensions, names]) => {
    const row = document.createElement("div"),
      label = document.createElement("strong"),
      suffix = document.createElement("span");
    label.textContent = name;
    label.title = type;
    suffix.textContent = [...extensions, ...names].join(", ");
    row.append(label, suffix);
    const id = importExamples?.lookup.get(name);
    if (id) {
      const open = document.createElement("button");
      open.className = "tryImport";
      open.textContent = "Trace →";
      open.setAttribute("aria-label", "Try " + name + " imports");
      open.onclick = () => importExamples.open(id);
      label.append(open);
    }
    return row;
  });
  $("#list").replaceChildren(...rows);
  $("#list").scrollTop = 0;
}
function showTypes() {
  const counts = [...groupBy(activeCity.files, kind)].sort(
    (a, b) => b[1].length - a[1].length,
  );
  $("#projectTypes").replaceChildren(
    ...[["All", activeCity.files], ...counts].map(([name, files]) => {
      const btn = document.createElement("button");
      btn.textContent = name + " · " + files.length;
      btn.setAttribute(
        "aria-pressed",
        String(
          source === activeCity.files
            ? files === activeCity.files
            : kind(source[0]) === name && files !== activeCity.files,
        ),
      );
      btn.onclick = () => {
        source = files;
        $("#languages").textContent =
          source === activeCity.files ? "Languages" : "Languages · " + name;
        dialog.close();
        build();
      };
      return btn;
    }),
  );
}
$("#languages").onclick = () => {
  search.value = "";
  showTypes();
  listLanguages();
  dialog.showModal();
  search.focus();
};
search.oninput = listLanguages;
$("#closeLanguages").onclick = () => dialog.close();

let capture = null;
const record = $("#record");
const options =
  window.MediaRecorder && canvas.captureStream
    ? recordingFormats.filter((o) => MediaRecorder.isTypeSupported(o.type))
    : [];
if (openMp4 && window.VideoEncoder && window.VideoFrame && !editor) {
  options.unshift({ type: "video/mp4", fixed: true, height: 1080, fps: 60 });
}
function downloadVideo(blob, extension) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "CodeWorld-Timeline." + extension;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
// Fit the export to the video, independent of the space occupied by the
// timeline, file panel and toolbar. Preserve a user's manual zoom.
function recordingCamera(job) {
  const view = job.camera;
  view.position.copy(camera.position);
  view.quaternion.copy(camera.quaternion);
  if (atOverview || tour) {
    const distance = fitDistance(view, ctrl.target, { x: 0.9, y: 0.8 });
    view.position.sub(ctrl.target).setLength(distance).add(ctrl.target);
  }
  return view;
}
function recordLabel() {
  const opt = options[0];
  record.hidden = !opt || !!editor;
  if (!opt) return;
  record.textContent = opt.type.includes("mp4") ? "Export MP4" : "Export WebM";
  record.title =
    "Record silent video at up to " +
    opt.height +
    "p and " +
    opt.fps +
    " fps. Keep this tab visible at the same size.";
}
recordLabel();
function stopVideo(cancel = false) {
  if (!capture) return;
  const previous = capture;
  capture = null;
  previous.cancel = cancel;
  if (previous.fixed) {
    if (cancel) previous.controller.abort();
  } else {
    if (previous.recorder.state !== "inactive") previous.recorder.stop();
    previous.stream.getTracks().forEach((t) => t.stop());
  }
  for (const el of timeline.querySelectorAll("button,input,select"))
    el.disabled = false;
  renderer.setPixelRatio(previous.originalRatio);
  invalidate();
  recordLabel();
}
async function encodeFrame(job) {
  job.busy = true;
  try {
    await job.encoder.add(job.index);
    if (capture !== job) return;
    job.index++;
    if (job.index < job.count) {
      record.textContent =
        "Cancel · " + Math.floor((100 * job.index) / job.count) + "%";
      job.busy = false;
      return;
    }
    playing(false);
    record.textContent = "Finishing…";
    const blob = await job.encoder.finish();
    if (capture !== job) return;
    stopVideo();
    downloadVideo(blob, "mp4");
  } catch {
    if (capture !== job) return;
    options.shift();
    stopVideo(true);
    playing(false);
    note(
      options.length
        ? "Encoding stopped. Try real-time export."
        : "Video encoder unavailable.",
    );
  }
}
function beginCapture(job, ratio) {
  capture = job;
  job.camera = camera.clone();
  const headHeight =
    job.w / job.h < 1.2
      ? (job.w * 90) / 800
      : 62 * Math.min(job.w / 1280, job.h / 720);
  job.camera.setViewOffset(job.w, job.h, 0, -headHeight / 2, job.w, job.h);
  marker.visible = false;
  $("#detail").hidden = true;
  selectedFile = null;
  renderer.setPixelRatio(ratio);
  invalidate();
  for (const el of timeline.querySelectorAll("button,input,select"))
    el.disabled = el !== record;
  record.textContent = "Cancel export";
  note("");
  paint(0);
  playing(true);
}
record.onclick = async () => {
  if (capture) {
    stopVideo(true);
    playing(false);
    return;
  }
  const opt = options[0];
  if (!opt || !movie || contextLost || editor) return;
  const format = opt.type,
    extension = format.includes("mp4") ? "mp4" : "webm";
  const surface = document.createElement("canvas");
  const {
    width: w,
    height: h,
    ratio,
  } = videoSize(innerWidth, innerHeight, opt.height);
  surface.width = w;
  surface.height = h;
  const ctx = surface.getContext("2d"),
    chunks = [];
  const base = {
    ctx,
    w,
    h,
    originalRatio: renderer.getPixelRatio(),
    width: innerWidth,
    height: innerHeight,
  };
  if (opt.fixed) {
    const seconds =
      (1.45 * (movie.frames.length - 1)) / Number($("#speed").value);
    const job = {
      ...base,
      fixed: true,
      fps: opt.fps,
      controller: new AbortController(),
      busy: true,
      index: 0,
      count: Math.max(2, Math.round(seconds * opt.fps)),
    };
    try {
      beginCapture(job, ratio);
      job.encoder = await openMp4(surface, job.fps, job.controller.signal);
      job.busy = false;
    } catch {
      if (capture !== job) return;
      options.shift();
      stopVideo(true);
      playing(false);
      if (options.length) record.click();
      else note("Video encoder unavailable.");
    }
    return;
  }
  let stream;
  try {
    stream = surface.captureStream(opt.fps);
    const recorder = new MediaRecorder(stream, {
      mimeType: format,
      videoBitsPerSecond:
        opt.height === 720 ? 5000000 : opt.fps === 60 ? 16000000 : 10000000,
    });
    const job = { ...base, stream, recorder };
    recorder.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    recorder.onstop = () => {
      if (job.cancel) return;
      if (!chunks.length) return note("Video export failed.");
      downloadVideo(new Blob(chunks, { type: format }), extension);
    };
    recorder.onerror = () => {
      if (job === capture) {
        options.shift();
        stopVideo(true);
        playing(false);
        note(
          options.length
            ? "Encoder unavailable. Try the next export format."
            : "Video encoder unavailable.",
        );
      }
    };
    beginCapture(job, ratio);
    recorder.start();
  } catch {
    stream?.getTracks().forEach((t) => t.stop());
    options.shift();
    stopVideo(true);
    playing(false);
    recordLabel();
    note(
      options.length
        ? "Encoder unavailable. Try the next export format."
        : "Video export not supported in this browser.",
    );
  }
};

let movie = null;
const timeline = $("#timeline"),
  slider = $("#scrub"),
  player = $("#play");
function playing(on) {
  movie.running = on;
  player.textContent = on
    ? "Ⅱ Pause"
    : movie.pos >= movie.frames.length - 1
      ? "↻ Replay"
      : "▶ Play";
}
function paint(t) {
  const { frames } = movie;
  const index = Math.round(t),
    frame = frames[index],
    a = frames[Math.floor(t)],
    b = frames[Math.ceil(t)];
  const x = T.MathUtils.clamp((t - Math.floor(t) - 0.24) / 0.52, 0, 1),
    blend = x * x * (3 - 2 * x);
  movie.pos = t;
  if (movie.index !== index) {
    marker.visible = false;
    selectedFile = null;
    if (movie.removalNote) {
      if ($("#note").textContent === movie.removalNote) note("");
      movie.removalNote = "";
    }
    movie.index = index;
    $("#detail").hidden = tip.hidden = true;
    ref = frame.ref;
    $("#revision").textContent = revisionLabel(frame);
    if (local) $("#revision").removeAttribute("href");
    else $("#revision").href = "https://github.com/" + repo + "/commit/" + ref;
    $("#revision").title = local
      ? "Committed snapshot"
      : "View commit on GitHub";
    slider.setAttribute(
      "aria-valuetext",
      index + 1 + " of " + frames.length + " · " + revisionLabel(frame),
    );
    $("#frameChanges").textContent = index ? "Changes" : "Files";
    $("#tag").textContent =
      (activeCity.redacted ? "PRIVATE TIMELINE" : "GIT TIME MACHINE") +
      "  /  " +
      (index + 1) +
      " OF " +
      frames.length;
    const prev = frames[index - 1]?.sizes;
    let added = 0,
      removed = 0,
      changed = 0;
    for (const f of items) {
      const size = frame.sizes.get(f.path),
        old = prev?.get(f.path);
      if (size !== undefined && old === undefined) added++;
      else if (size === undefined && old !== undefined) removed++;
      else if (old !== size || (prev && frame.edits?.has(f.path))) changed++;
      f.size = size ?? 0;
    }
    $("#stats").textContent =
      frame.sizes.size +
      (frame.sizes.size === 1 ? " file" : " files") +
      (prev
        ? "   ·   +" +
          added +
          " added   −" +
          removed +
          " removed   ·   " +
          changed +
          (movie.exact ? " edited" : " resized")
        : "   ·   First snapshot");
  }
  slider.value = t;
  const floors = mesh.geometry.getAttribute("floors");
  const matrix = mesh.instanceMatrix;
  for (let i = 0; i < items.length; i++) {
    const f = items[i];
    const start = heightOf(a.sizes.get(f.path)),
      end = heightOf(b.sizes.get(f.path));
    const h = (f.h = start + (end - start) * blend);
    const w = 1.19 * Math.min(1, h / 0.35);
    const offset = i * 16;
    matrix.array[offset] = matrix.array[offset + 10] = w;
    matrix.array[offset + 5] = h;
    matrix.array[offset + 13] = h * 0.5;
    floors.array[i] = h;
  }
  matrix.needsUpdate = floors.needsUpdate = true;
  invalidate();
}
function heightOf(bytes) {
  return bytes === undefined
    ? 0
    : 0.42 +
        Math.pow(Math.log10(1 + bytes / 230), 1.65) * Math.min(span / 21, 2.8);
}

function showRevision(side, instant = false) {
  if (!activeCity.comparison || activeCity.review) return;
  revisionSide = side;
  for (const btn of $("#snapshotMode").children)
    btn.setAttribute("aria-pressed", String(btn.dataset.side === side));
  $("#detail").hidden = tip.hidden = true;
  marker.visible = false;
  morph = {
    time: 0,
    start: items.map((f) => f.h),
    end: items.map((f) =>
      side === "both"
        ? heightOf(f.size)
        : f[side] === null
          ? 0
          : heightOf(f[side]),
    ),
  };
  if (instant || matchMedia("(prefers-reduced-motion: reduce)").matches)
    animateRevision(1);
}
for (const btn of $("#snapshotMode").children)
  btn.onclick = () => showRevision(btn.dataset.side);
function animateRevision(dt) {
  const { start, end } = morph;
  const k = T.MathUtils.smootherstep((morph.time += dt), 0, 0.62);
  const floors = mesh.geometry.getAttribute("floors"),
    matrix = mesh.instanceMatrix;
  for (let i = 0; i < items.length; i++) {
    const h = (items[i].h = T.MathUtils.lerp(start[i], end[i], k));
    const n = i * 16;
    matrix.array[n] = matrix.array[n + 10] = 1.19 * Math.min(1, h / 0.35);
    matrix.array[n + 5] = floors.array[i] = h;
    matrix.array[n + 13] = h * 0.5;
  }
  matrix.needsUpdate = floors.needsUpdate = true;
  if (k === 1) morph = null;
  invalidate();
}
function seekStep(index) {
  if (!movie) return;
  paint(index);
  playing(false);
}
function applySnapshotLink(clip, params) {
  const position = Number(params.get("step"));
  if (
    Number.isInteger(position) &&
    position >= 1 &&
    position <= clip.frames.length
  ) {
    seekStep(position - 1);
    if (params.get("changes") === "same" && position > 1 && clip.exact)
      stepList.open(clip, "equal");
    else if (params.get("changes") === "all") stepList.open(clip);
    else if (
      params.has("file") &&
      clip.frames[position - 1].sizes.has(params.get("file"))
    )
      pickPath(params.get("file"));
  } else {
    playing(!matchMedia("(prefers-reduced-motion: reduce)").matches);
  }
}
const stepList = setupHistoryList({
  seek: seekStep,
  pick(path, removed) {
    pickPath(path);
    movie.removalNote = removed
      ? "File removed. Showing the preceding snapshot."
      : "";
    note(movie.removalNote);
  },
});
$("#frameChanges").onclick = () => stepList.open(movie);

const hideDuringMovie = [
  "#languages",
  "#history",
  "#watch",
  "#machine",
  "#compareGit",
  "#share",
  "#card",
];
function exitMovie() {
  stopVideo(true);
  if (!movie) return;
  if (editor && movie.request != null)
    editor.postMessage({ type: "cancelHistory", request: movie.request });
  stepList.reset();
  heat = movie.priorHeat;
  movie = null;
  document.body.classList.remove("hasTimeline");
  $("#activity").setAttribute("aria-pressed", "false");
  timeline.hidden = true;
  for (const id of hideDuringMovie) $(id).hidden = false;
}
$("#exitMovie").onclick = () => {
  if (reportNode) return;
  exitMovie();
  load(activeCity);
};
function localMovie(data, request) {
  return { ...sequence(unpackHistory(data)), exact: true, request };
}
function showMovie(clip, autoPlay) {
  if ($("#catalog").open) $("#catalog").close();
  if (toolsDialog.open) toolsDialog.close();
  if (trace.active) trace.close();
  stopTour();
  movie = clip;
  clip.priorHeat = heat;
  heat = false;
  for (const f of clip.files) {
    f.changes = 0;
    for (let i = 1; i < clip.frames.length; i++)
      if (changedAt(clip.frames, i, f.path)) f.changes++;
    f.language = activeCity.redacted
      ? "File"
      : language(f.path) || "Other files";
  }
  versions.hidden = $("#copyurl").hidden = true;
  for (const id of hideDuringMovie) $(id).hidden = true;
  $("#activity").title = clip.exact
    ? "Count edits, additions and removals across these commits"
    : "Count size changes across loaded snapshots";
  $("#exitMovie").hidden = !!reportNode;
  document.body.classList.add("hasTimeline");
  $("#historyExample").hidden = !!editor || !!reportNode || !activeCity.demo;
  timeline.hidden = false;
  source = clip.files;
  build();
  if (editor && clip.exact && activeCity.scope)
    $("h1").textContent = repo + " / " + activeCity.scope;
  clip.legend = Array.from($("#legend").children);
  for (const f of items) f.peak = f.h;
  mesh.computeBoundingSphere();
  slider.max = clip.frames.length - 1;
  paint(0);
  playing(autoPlay);
  center();
  if (editor && clip.request != null)
    editor.postMessage({ type: "acceptHistory", request: clip.request });
}
let historyJob,
  historyId = 0;
function editorHistory(signal) {
  return new Promise((resolve, reject) => {
    const request = ++historyId;
    historyJob = { request, resolve, reject };
    signal.addEventListener(
      "abort",
      () => {
        if (historyJob?.request !== request) return;
        historyJob = null;
        editor.postMessage({ type: "cancelHistory", request });
        reject(signal.reason);
      },
      { once: true },
    );
    editor.postMessage({ type: "history", request });
  });
}
function historyMessage(m) {
  if (m?.type !== "historyResult" && m?.type !== "historyProgress")
    return false;
  if (!historyJob || historyJob.request !== m.request) return true;
  if (m.type === "historyProgress") {
    note("Reading local commit " + m.current + " / " + m.total);
    return true;
  }
  const job = historyJob;
  historyJob = null;
  if (m.error) job.reject(Error(m.error));
  else {
    try {
      job.resolve(localMovie(m.data, m.request));
    } catch (e) {
      job.reject(e);
    }
  }
  return true;
}
$("#machine").onclick = () =>
  run("Preparing history…", async (signal) => {
    const city = activeCity;
    const clip = editor
      ? await editorHistory(signal)
      : await snapshots(city, signal, (i, n) =>
          note("Loading revision " + i + " / " + n),
        );
    return () => {
      if (activeCity !== city) return;
      showMovie(clip, true);
    };
  });
slider.oninput = () => {
  paint(Number(slider.value));
  playing(false);
};
player.onclick = () => {
  if (movie.pos >= movie.frames.length - 1) paint(0);
  playing(!movie.running);
};
for (const [id, increment] of [
  ["#prev", -1],
  ["#next", 1],
]) {
  $(id).onclick = () => {
    paint(
      T.MathUtils.clamp(movie.index + increment, 0, movie.frames.length - 1),
    );
    playing(false);
  };
}

window.onresize();
const toolsDialog = $("#toolsDialog"),
  findTower = $("#findTower");
const traffic = $("#traffic"),
  weather = $("#weather"),
  light = $("#light");
traffic.checked = !matchMedia("(prefers-reduced-motion: reduce)").matches;
let elapsed = 0,
  age = 0;
function updateEnvironment(dt) {
  if (
    dt &&
    !traffic.checked &&
    weather.value !== "Rain" &&
    light.value !== "Cycle"
  )
    return;
  age += dt;
  if (
    dt &&
    ((!traffic.checked &&
      weather.value !== "Rain" &&
      light.value !== "Cycle") ||
      age < 1 / 30)
  )
    return;
  elapsed += age;
  age = 0;
  const day =
    light.value === "Cycle"
      ? 0.5 - 0.5 * Math.cos((elapsed * Math.PI) / 45)
      : Number(light.value === "Day");
  const mist =
    weather.value === "Fog" ? 0.9 : weather.value === "Rain" ? 0.24 : 0;
  mesh.material.uniforms.day.value = day;
  mesh.material.uniforms.mist.value = mist;
  const sky = new T.Color(0x080f24)
    .lerp(new T.Color(0x95c6ee), day)
    .lerp(new T.Color(0x8ca6c5), mist);
  scene.background = day || mist ? sky : null;
  document.querySelector("aside").classList.toggle("backlit", !!day || !!mist);
  living.draw(elapsed, traffic.checked, weather.value, day);
  invalidate();
}
for (const control of [traffic, light, weather])
  control.onchange = () => updateEnvironment(0);
function searchTowers() {
  const term = findTower.value.trim().toLowerCase();
  const results = items
    .filter(
      (f) =>
        (!movie || movie.frames[movie.index].sizes.has(f.path)) &&
        f.path.toLowerCase().includes(term),
    )
    .sort((a, b) => a.path.length - b.path.length)
    .slice(0, 20);
  const list = $("#matches");
  list.replaceChildren();
  if (!term) {
    list.textContent = "Press / to search the current city.";
    return;
  }
  if (!results.length) list.textContent = "No matching towers.";
  for (const f of results) {
    const btn = document.createElement("button");
    btn.textContent = f.path + "  ·  " + kind(f);
    btn.onclick = () => {
      toolsDialog.close();
      selectTower(f);
    };
    list.append(btn);
  }
}
findTower.oninput = searchTowers;
findTower.onkeydown = (e) => {
  if (e.key === "Enter" && findTower.value.trim()) {
    e.preventDefault();
    $("#matches button")?.click();
  }
};
$("#score").onclick = () => {
  const board = $("#scoreboard");
  board.hidden = !board.hidden;
  const visible = items.filter((f) => f.h > 0),
    types = groupBy(visible, kind).size,
    districts = groupBy(visible, group).size;
  if (!visible.length) {
    board.textContent = "No files in this snapshot.";
    return;
  }
  const tall = visible.reduce((a, b) => (a.h > b.h ? a : b));
  const points = visible.length + 5 * districts + 10 * types;
  const badges = [
    visible.length >= 100 ? "Metropolis" : "",
    types >= 5 ? "Polyglot" : "",
    districts >= 10 ? "Urban sprawl" : "",
  ].filter(Boolean);
  board.style.overflowWrap = "anywhere";
  board.textContent = [
    "City Score · " + points.toLocaleString("en") + " points",
    visible.length +
      " towers + " +
      districts +
      " districts × 5 + " +
      types +
      " file types × 10",
    "Tallest · " + tall.path,
    badges.join("  ◆  "),
    "Measures city size and variety, not code quality.",
  ]
    .filter(Boolean)
    .join("\n");
};
$("#openTools").onclick = () => {
  $("#scoreboard").hidden = true;
  if (capture) return;
  if (route) center();
  if (movie) playing(false);
  toolsDialog.showModal();
  findTower.value = "";
  searchTowers();
  findTower.focus();
};
window.addEventListener("keydown", (e) => {
  if (
    e.key === "/" &&
    !street &&
    !$("dialog[open]") &&
    ctrl.enabled &&
    !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)
  ) {
    e.preventDefault();
    if (trace.active) trace.search();
    else $("#openTools").click();
  }
});
$("#closeTools").onclick = () => toolsDialog.close();
$("#compare").onclick = () => {
  toolsDialog.close();
  compare([$("#leftUser").value, $("#rightUser").value]);
};
function compare(inputs, apply) {
  run("Building both profiles…", async (signal) => {
    const names = inputs.map((n) => n.trim().replace(/^@/, ""));
    if (
      names.length !== 2 ||
      names.some((n) => !/^[a-z0-9][a-z0-9-]{0,38}$/i.test(n)) ||
      names[0].toLowerCase() === names[1].toLowerCase()
    )
      throw Error("Enter two different GitHub usernames.");
    const cities = await Promise.all(names.map((n) => profile(n, signal)));
    const files = cities.flatMap((city, i) =>
      city.files.map((f) => ({
        ...f,
        owner: names[i],
        path: names[i] + "/" + f.path,
      })),
    );
    return () => {
      versions.hidden = true;
      $("#url").value = "";
      load({
        name: "@" + names.join(" vs @"),
        profile: true,
        battle: names,
        partial: cities.some((c) => c.partial),
        files,
      });
      apply?.();
    };
  });
}

function applyEditorView() {
  if (activeCity.comparison || activeCity.coverage || activeCity.problems)
    return;
  $("#heat").disabled = !activeCity.historyAvailable;
  if (!activeCity.historyAvailable) heat = false;
  $("#heat").setAttribute("aria-pressed", String(heat));
  if (importLayer)
    importLayer.visible = $("#imports").getAttribute("aria-pressed") === "true";
  if (!heat) return;
  colorActivity("changes in the last 50 commits");
}
$("#activity").onclick = () => {
  if (!movie) return;
  heat = !heat;
  $("#activity").setAttribute("aria-pressed", String(heat));
  if (!heat) $("#legend").replaceChildren(...movie.legend);
  $("#theme").onchange();
};
function colorActivity(unit) {
  const hue = mesh.geometry.getAttribute("hue"),
    max = Math.max(0, ...items.map((f) => f.changes));
  items.forEach((f, i) => {
    const c = new T.Color(0x488ac7).lerp(
      new T.Color(0xff4029),
      Math.sqrt(f.changes / (max || 1)),
    );
    hue.setXYZ(i, ...c);
  });
  hue.needsUpdate = true;
  living.recolor();
  $("#legend").textContent = "Blue → red · up to " + max + " " + unit;
  invalidate();
}
function traceCenter() {
  const min = new T.Vector3(Infinity, 0, Infinity),
    max = new T.Vector3(-Infinity, 0, -Infinity);
  for (const f of overlay.bounds) {
    min.x = Math.min(min.x, f.x);
    min.z = Math.min(min.z, f.z);
    max.x = Math.max(max.x, f.x);
    max.z = Math.max(max.z, f.z);
    max.y = Math.max(max.y, f.h);
  }
  return min.add(max).multiplyScalar(0.5);
}
function frameTrace(instant) {
  // Keep the route in the part of the viewport left free by the panel.
  const panel = $("#tracePanel").getBoundingClientRect();
  const below = panel.width > innerWidth * 0.7;
  const edge = below ? innerWidth : panel.left - 8;
  const top = $("#traceBanner").getBoundingClientRect().bottom + 10;
  const bottom = below ? panel.top - 4 : innerHeight - 32;
  const room = {
    x: (0.9 * edge) / innerWidth,
    y: (0.89 * Math.max(80, bottom - top)) / innerHeight,
  };
  camera.setViewOffset(
    innerWidth,
    innerHeight,
    (innerWidth - edge) / 2,
    (innerHeight - top - bottom) / 2,
    innerWidth,
    innerHeight,
  );
  focusGoal = traceCenter();
  zoomGoal = Math.max(6, fitDistance(camera, focusGoal, room, overlay.bounds));
  ctrl.maxDistance = Math.max(100, span * 5, zoomGoal * 1.65);
  camera.far = Math.max(3000, ctrl.maxDistance * 2);
  camera.updateProjectionMatrix();
  if (instant || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const dir = camera.position.clone().sub(ctrl.target).normalize();
    ctrl.target.copy(focusGoal);
    camera.position.copy(ctrl.target).addScaledVector(dir, zoomGoal);
    zoomGoal = focusGoal = null;
    ctrl.update();
  }
  invalidate();
}

const trace = setupTrace({
  editor,
  viewSource,
  inspect: selectTower,
  draw(tree, path, chosen) {
    stopTour();
    atOverview = false;
    $("#detail").hidden = true;
    $("#copyurl").hidden = true;
    marker.visible = false;
    selectedFile = null;
    mesh.material.uniforms.focusIndex.value = -1;
    if (importLayer) importLayer.visible = false;
    overlay?.dispose();
    overlay = highlight(scene, mesh, items, graph, tree, path, chosen);
    living.recolor();
    frameTrace(false);
  },
  focus(f) {
    overlay.mark(f.path);
    marker.visible = true;
    marker.position.set(f.x, f.h + 0.08, f.z);
    focusGoal = new T.Vector3(f.x, f.h * 0.55, f.z);
    zoomGoal = Math.max(7, (f.h * 2.7) / Math.min(camera.aspect, 1));
    invalidate();
  },
  leave() {
    overlay?.dispose();
    overlay = null;
    if (importLayer)
      importLayer.visible =
        !editor || $("#imports").getAttribute("aria-pressed") === "true";
    if (activeCity.comparison) {
      graph = null;
      trace.update(null, activeCity);
    }
    living.recolor();
    $("#copyurl").hidden = true;
    center();
  },
});
const impact = setupImpact({
  editor,
  report: !!reportNode,
  run,
  stop,
  load,
  showTrace(next, side, start, direction, end, cycle) {
    showRevision("both", true);
    graph = next;
    trace.update(graph, activeCity, side);
    return trace.open(start, direction, end, cycle);
  },
  leaveTrace: () => trace.close(),
});
$("#traceOpen").onclick = () => {
  const example =
    activeCity.demo && graph.nodes.has("lib/utils.js")
      ? "lib/utils.js"
      : undefined;
  trace.open(selectedFile || example || graph.busiest.path);
};
const revisions = setupRevisions({
  editor,
  archives,
  viewSource,
  load,
  select: selectTower,
  stop,
  recolor: (f) => {
    const attr = mesh.geometry.getAttribute("hue");
    const update = (file, i) => {
      if (i < 0) return;
      file.color = reviewColor(file);
      attr.setXYZ(i, ...file.color);
    };
    if (f) update(f, items.indexOf(f));
    else items.forEach(update);
    if (!f && atOverview && innerWidth < 1180) center();
    attr.needsUpdate = true;
    living.recolor();
    invalidate();
  },
});
function loadProblems(next, focus) {
  if (street) {
    deferredProblems = next;
    return;
  }
  const same = activeCity?.problems?.live;
  const restore = same && problems.remember(selectedFile);
  const keep =
    same &&
    !atOverview &&
    items.length === next.files.length &&
    items.every((f, i) => f.path === next.files[i].path);
  const position = keep && camera.position.clone(),
    target = keep && ctrl.target.clone();
  load(next);
  if (restore) restore();
  else if (Number.isSafeInteger(focus)) {
    const file = next.files.find((f) => f.issues.some((i) => i.slot === focus));
    if (file)
      selectTower(
        file,
        file.issues.findIndex((i) => i.slot === focus),
      );
  }
  if (keep) {
    camera.position.copy(position);
    ctrl.target.copy(target);
    atOverview = false;
    ctrl.update();
    invalidate();
  }
}
if (editor) {
  $("#refresh").onclick = () => {
    if (historyJob) stop();
    editor.postMessage({ type: "refresh" });
  };
  $("#heat").onclick = () => {
    heat = !heat;
    build();
  };
  $("#imports").onclick = (e) => {
    const show = e.target.getAttribute("aria-pressed") !== "true";
    e.target.setAttribute("aria-pressed", String(show));
    if (importLayer) importLayer.visible = show;
    invalidate();
  };

  window.addEventListener("message", (e) => {
    if (historyMessage(e.data)) return;
    if (!revisions.editorMessage(e.data)) return;
    if (e.data?.type === "city" && e.data.city?.local) {
      if (historyJob) stop();
      if (e.data.city.index && activeCity?.local)
        e.data.city.folderColors = activeCity.folderColors;
      document.body.classList.add("loaded");
      if (e.data.city.problems?.live)
        return loadProblems(e.data.city, e.data.focus);
      const lastTrace =
        activeCity?.scope === e.data.city.scope &&
        activeCity?.page === e.data.city.page &&
        !e.data.path
          ? trace.state
          : null;
      load(e.data.city);
      if (e.data.history) $("#machine").click();
      else if (e.data.trace && e.data.path) trace.open(e.data.path);
      else if (lastTrace) {
        if (
          !trace.open(
            lastTrace.start,
            lastTrace.direction,
            lastTrace.end,
            lastTrace.cycle,
          )
        )
          note("Starting file unavailable after refresh.");
        else if (lastTrace.end && !trace.state.end)
          note("That import path changed. Showing current results.");
      } else pickPath(e.data.path);
      if (e.data.notice) note(e.data.notice);
    }
    if (e.data?.type === "scopeError") note(e.data.message);
    if (e.data?.type === "error") {
      if (historyJob) stop();
      document.body.classList.remove("loaded");
      note(e.data.message);
    }
  });
  editor.postMessage({ type: "ready" });
}
if (__CW_BROWSER_EXPORT__ && !editor && !reportNode) {
  setupCityExport(__CW_BROWSER_EXPORT__, () => {
    if (!local || !activeCity.index || !graph || movie) return;
    return {
      files: activeCity.files,
      options: {
        visible: items,
        theme: $("#theme").selectedIndex,
        folders: activeCity.folderColors,
        subset: !!(
          activeCity.partial ||
          activeCity.scope ||
          activeCity.skipped
        ),
        focus: graph.nodes.has(selectedFile) ? selectedFile : undefined,
        route: trace.state,
      },
    };
  });
}
if (reportNode) {
  document.body.classList.add("isCity");
  if (report.portable) {
    const city = openPortable(report);
    $("#theme").selectedIndex = city.portable.theme;
    load(city);
    const view = savedView(city);
    if (view.route) {
      const { start, direction, end, cycle } = view.route;
      trace.open(start, direction, end, cycle);
    } else pickPath(view.focus);
    function resetCity() {
      if (trace.active) trace.close();
      navigate("", 1);
    }
    attachCityTable({
      stop: stopTour,
      select(path) {
        resetCity();
        pickPath(path);
      },
      trace(path, cycle) {
        resetCity();
        trace.open(path, undefined, undefined, cycle);
      },
    });
  } else if (report.coverage) load(report);
  else if (report.timeline) {
    const clip = localMovie(report.timeline);
    report.files = clip.files;
    load(report, clip);
    setupHistoryTable(
      clip,
      seekStep,
      () => {
        stopTour();
        stopVideo(true);
        playing(false);
      },
      () => window.onresize(),
    );
    applySnapshotLink(clip, new URLSearchParams(location.hash.slice(1)));
  } else {
    load(report);
    setupReportView(report, {
      select: selectTower,
      viewed: revisions.review.viewed,
      stop: stopTour,
    });
  }
} else load(demoCity());
if (editor) note("Reading workspace…");
requestAnimationFrame(frame);

// Public links contain only repository metadata. Never include a local path.
const share = $("#share"),
  copyUrl = $("#copyurl");
let copiedTimer;

const preview = $("#cardPreview"),
  cardDialog = $("#cardDialog");
function drawCard() {
  const ctx = preview.getContext("2d");
  const cameraCopy = camera.clone();
  cameraCopy.aspect = 840 / 640;
  cameraCopy.updateProjectionMatrix();
  const target = new T.Vector3(
    0,
    Math.max(span * 0.085, Math.max(...items.map((f) => f.h)) * 0.42),
    0,
  );
  const direction = new T.Vector3(0, 0, 1).applyQuaternion(camera.quaternion);
  direction.y = Math.max(0.32, direction.y);
  direction.normalize();
  cameraCopy.position.copy(target).add(direction);
  cameraCopy.lookAt(target);
  cameraCopy.position
    .copy(target)
    .addScaledVector(direction, fitDistance(cameraCopy, target));
  const sky = ctx.createRadialGradient(890, 190, 5, 890, 190, 740);
  sky.addColorStop(0, "#284771");
  sky.addColorStop(1, "#070e23");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1280, 640);
  const size = renderer.getSize(new T.Vector2()),
    ratio = renderer.getPixelRatio();
  try {
    renderer.setDrawingBufferSize(1680, 1280, 1);
    renderer.render(scene, cameraCopy);
    ctx.drawImage(canvas, 440, 0, 840, 640);
  } finally {
    renderer.setDrawingBufferSize(size.x, size.y, ratio);
    invalidate();
  }
  const shade = ctx.createLinearGradient(440, 0, 540, 0);
  shade.addColorStop(0, "#080f23");
  shade.addColorStop(1, "#080f2300");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 540, 640);
  const colors = palettes[$("#theme").selectedIndex];
  const accent = "#" + colors[0];
  function label(value, x, y, size, color, max = 405) {
    ctx.fillStyle = color;
    ctx.font = "600 " + size + "px Segoe UI, sans-serif";
    ctx.fillText(value, x, y, max);
  }
  label("◈  CodeWorld", 54, 76, 32, accent);
  label(
    activeCity.profile ? "GITHUB   /   PROFILE" : "GITHUB   /   REPOSITORY",
    56,
    164,
    19,
    "#a7bbdc",
  );
  const parts = repo.split("/");
  if (activeCity.scope) label(activeCity.scope, 56, 349, 17, accent);
  if (parts.length > 1) label(parts[0] + "/", 54, 208, 26, "#baccdf");
  label(parts.at(-1), 52, 263, 50, "white");
  label(
    items.length.toLocaleString("en") +
      (activeCity.profile
        ? items.length === 1
          ? " repo"
          : " repos"
        : items.length === 1
          ? " file"
          : " files") +
      "   ·   " +
      groupBy(items, group).size +
      " district" +
      (groupBy(items, group).size === 1 ? "" : "s"),
    56,
    312,
    26,
    "#c5d6f2",
  );
  const groups = [...groupBy(items, colorKey)].sort(
    (a, b) => b[1].length - a[1].length,
  );
  let x = 56;
  for (const [, files] of groups) {
    const w = (385 * files.length) / items.length;
    ctx.fillStyle = "#" + colors[files[0].paletteIndex];
    ctx.fillRect(x, 356, w, 10);
    x += w;
  }
  groups.slice(0, 3).forEach(([name, files], i) => {
    const y = 414 + 40 * i;
    ctx.fillStyle = "#" + colors[files[0].paletteIndex];
    ctx.fillRect(56, y - 15, 14, 14);
    label(name, 85, y, 22, "#e6f0ff", 260);
    label(
      ((100 * files.length) / items.length).toFixed(1) + "%",
      358,
      y,
      21,
      "#a7bbdc",
    );
  });
  label("Explore city  ↗", 55, 588, 26, accent);
  if (activeCity.partial) label("Partial data", 302, 588, 18, "#a7bbdc");
}
$("#card").onclick = () => {
  if (local || movie || contextLost) return;
  drawCard();
  $("#markdown").value =
    "[![CodeWorld city for " +
    repo +
    "](./codeworld-city.png)](" +
    cityURL().href +
    ")";
  $("#cardStatus").textContent = "";
  cardDialog.showModal();
};
$("#cardClose").onclick = () => cardDialog.close();
$("#cardSave").onclick = () => downloadPNG(preview, "codeworld-city.png");
$("#cardCopy").onclick = async () => {
  const field = $("#markdown");
  try {
    await navigator.clipboard.writeText(field.value);
    $("#cardStatus").textContent = "Copied!";
  } catch {
    field.select();
    $("#cardStatus").textContent = "Selected for manual copy.";
  }
};
const importExamples =
  !editor && !reportNode
    ? setupImportExamples({
        run,
        load,
        openRoute: trace.open,
        walk: walkLink,
      })
    : null;
function cityURL(path = selectedFile) {
  const url = new URL("https://arsenyyt908-byte.github.io/CodeWorld/");
  const params = new URLSearchParams();
  if (activeCity.importExample) {
    importExamples.link(params, activeCity.importExample, trace.state);
    url.hash = params.toString();
    return url;
  }
  if (activeCity.coverageExample) {
    coverage.serialize(params, selectedFile);
    url.hash = params.toString();
    return url;
  }
  if (activeCity.problemExample) {
    problems.serialize(params, selectedFile);
    url.hash = params.toString();
    return url;
  }
  if (activeCity.review) {
    serializeReview(activeCity, revisions.review.activePath(), params);
    if (revisions.review.balance) params.set("color", "balance");
    url.hash = params.toString();
    return url;
  }
  if (activeCity.comparison) {
    if (activeCity.sampleImpact) impact.serialize(params, trace.state);
    else if (activeCity.sampleDiff) params.set("compare", "express");
    else {
      params.set("repo", repo);
      params.set("base", activeCity.comparison.base.sha);
      params.set("head", activeCity.comparison.head.sha);
    }
    if (revisionSide !== "both") params.set("view", revisionSide);
    url.hash = params.toString();
    return url;
  }
  if (activeCity.battle) params.set("battle", activeCity.battle.join(","));
  else if (activeCity.profile) params.set("profile", repo.slice(1));
  else if (activeCity.sampleTag) params.set("example", "vscode");
  else if (!activeCity.demo) params.set("repo", repo);
  if (activeCity.scope) params.set("folder", activeCity.scope);
  if (activeCity.index && !!activeCity.folderColors !== !!activeCity.sampleTag)
    params.set("color", activeCity.folderColors ? "folder" : "type");
  if (activeCity.page > 1) params.set("page", activeCity.page);
  if (activeCity.index && path && !trace.active) {
    params.set("file", path);
    const focus = activeCity.sourceFocus;
    if (!movie && focus?.path === path) {
      if (focus.lines) params.set("lines", focus.lines);
      if (focus.plain) params.set("plain", "1");
    }
  }
  if (activeCity.demo && trace.active) {
    const state = trace.state;
    params.set("trace", state.start);
    if (state.direction === "imports") params.set("direction", "imports");
    if (state.end) params.set("via", state.end);
    if (state.cycle) params.set("cycle", "1");
  }
  if (ref !== "HEAD" && !activeCity.sampleTag) params.set("ref", ref);
  if (source !== activeCity.files) params.set("language", kind(source[0]));
  if ($("#theme").selectedIndex) params.set("theme", $("#theme").selectedIndex);
  url.hash = params.toString();
  return url;
}
share.onclick = async () => {
  if (
    (local &&
      !activeCity.coverageExample &&
      !activeCity.importExample &&
      !activeCity.problemExample) ||
    movie
  )
    return;
  const url = cityURL();
  copyUrl.hidden = true;
  const current = activeCity;
  try {
    await navigator.clipboard.writeText(url.href);
    if (current !== activeCity) return;
    share.textContent = "Copied!";
    clearTimeout(copiedTimer);
    copiedTimer = setTimeout(() => (share.textContent = "Share"), 1800);
  } catch {
    if (current !== activeCity) return;
    copyUrl.value = url.href;
    copyUrl.hidden = false;
    copyUrl.select();
  }
};
function openLink() {
  if (editor || reportNode) return;
  const params = new URLSearchParams(location.hash.slice(1));
  if (
    params.has("imports") &&
    importExamples.open(params.get("imports"), params)
  )
    return;
  if (params.get("coverage") === "codeworld") {
    coverage.example(params);
    return;
  }
  if (params.get("problems") === "eslint") {
    problems.example(params);
    return;
  }
  if (params.get("replay") === "express") {
    run("Opening Git history…", async (signal) => {
      const city = demoCity(),
        clip = await snapshots(city, signal);
      return () => {
        load(city, clip);
        applySnapshotLink(clip, params);
      };
    });
    return;
  }
  const loadDiff = (city) => {
    load(city);
    const side = params.get("view");
    if (["before", "after"].includes(side)) showRevision(side, true);
  };
  if (params.get("zip") === "codeworld") {
    archives.example();
    return;
  }
  if (params.get("impact") === "codeworld") {
    impact.example(params);
    return;
  }
  if (params.has("pr")) {
    run("Opening pull request…", async (signal) => {
      const value = params.get("pr");
      const city =
        value === "luau"
          ? demoReview()
          : await fetchPull(pullSpec(value), signal);
      city.balance = params.get("color") === "balance";
      return () => {
        load(city);
        if (
          ["from", "to"].some(
            (key, i) =>
              params.has(key) &&
              params.get(key) !== city.review[i ? "head" : "base"],
          )
        ) {
          note("The pull request has changed. Showing the current version.");
          return;
        }
        if (params.has("file")) {
          const file = city.files.find((f) => f.path === params.get("file"));
          if (file) selectTower(file);
          else note("This path is no longer in the pull request.");
        }
      };
    });
    return;
  }
  if (params.get("compare") === "express") {
    stop();
    $("#url").value = "";
    loadDiff(revisions.sampleCity());
    return;
  }
  if (params.has("base") || params.has("head")) {
    run("Comparing shared revisions…", async (signal) => {
      const name = repository(params.get("repo") || "");
      const city = await comparePublic(
        name,
        params.get("base"),
        params.get("head"),
        signal,
      );
      return () => {
        $("#url").value = name;
        loadDiff(city);
      };
    });
    return;
  }
  const scope = params.get("folder") || "",
    page = Number(params.get("page") ?? "1");
  const theme = params.get("theme");
  const lang = params.get("language");
  const apply = () => {
    if (activeCity.index && ["folder", "type"].includes(params.get("color"))) {
      activeCity.folderColors = params.get("color") === "folder";
      build();
    }
    if (/^[0-3]$/.test(theme)) {
      $("#theme").selectedIndex = Number(theme);
      $("#theme").onchange();
    }
    if (lang) {
      const files = activeCity.files.filter((f) => kind(f) === lang);
      if (files.length) {
        source = files;
        $("#languages").textContent = "Languages · " + lang;
        build();
      } else note("This language isn't present in the current tree.");
    }
    if (activeCity.demo && params.has("trace")) {
      const opened = trace.open(
        params.get("trace"),
        params.get("direction") === "imports" ? "imports" : "users",
        params.get("via"),
        params.get("cycle") === "1",
      );
      if (!opened || (params.has("via") && !trace.state.end))
        note("This import path is unavailable in the current view.");
    } else if (activeCity.index) pickPath(params.get("file"));
    if (params.has("walk")) walkLink(params);
  };
  if (params.has("battle")) {
    compare(params.get("battle").split(","), apply);
    return;
  }
  if (params.has("profile")) {
    run("Opening profile…", async (signal) => {
      const city = await profile(params.get("profile"), signal);
      if (!city) throw Error("Invalid profile.");
      return () => {
        versions.hidden = true;
        $("#url").value = city.name;
        $("#theme").selectedIndex = 0;
        load(city);
        apply();
      };
    });
    return;
  }
  if (!params.has("repo")) {
    run("Opening example…", async () => {
      const city =
        params.get("example") === "vscode"
          ? await codeSample(scope, page)
          : demoCity(scope, page);
      return () => {
        versions.hidden = true;
        $("#theme").selectedIndex = 0;
        load(city);
        apply();
      };
    });
    return;
  }
  run("Opening shared city…", async (signal) => {
    const name = repository(params.get("repo"));
    const revision = params.get("ref") || "HEAD";
    if (revision !== "HEAD" && !/^[a-f0-9]{40}$/i.test(revision))
      throw Error("Invalid commit ID.");
    const city = scope
      ? await folderURLCity({ name, ref: revision, scope }, page, signal)
      : publicPage(await fetchCity(name, revision, signal), "", page);
    const linkedPath = params.get("walk") || params.get("file");
    if (revision !== "HEAD" && city.files.some((f) => f.path === linkedPath))
      city.sourceFocus = sourceFocus(
        linkedPath,
        params.get("lines"),
        params.get("plain"),
      );
    return () => {
      versions.hidden = true;
      $("#url").value = name;
      $("#theme").selectedIndex = 0;
      load(city);
      apply();
    };
  });
}
window.addEventListener("hashchange", openLink);
if (!editor && location.hash) openLink();
