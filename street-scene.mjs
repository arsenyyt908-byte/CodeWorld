import * as T from "three";
import { EYE, HALF, clamp, distance } from "./street-model.mjs";
import * as shader from "./street-shaders.mjs";

// The street has its own small scene. Orbit, traces, editor highlights and
// the saved view in an offline city keep their matrices and camera intact.
export function streetScene({ files, blocks, span, start, renderer }) {
  const scene = new T.Scene();
  const reach = clamp(span * 1.42, 17, 62);
  const camera = new T.PerspectiveCamera(
    65,
    1,
    0.016,
    Math.max(120, span * 1.6),
  );
  const material = (vertexShader, fragmentShader, extra = {}) =>
    new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader, ...extra });
  const sign = document.createElement("canvas");
  sign.width = 768;
  sign.height = 136;
  const ctx = sign.getContext("2d");
  const texture = new T.CanvasTexture(sign);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 2;
  const uniforms = {
    day: { value: 0 },
    wet: { value: 0 },
    haze: { value: 0 },
    clockTime: { value: 0 },
    reach: { value: reach },
    selected: { value: -1 },
    aimed: { value: -1 },
    fileSign: { value: texture },
    sun: {
      value: new T.Vector3(
        -Math.sin(start.yaw - 0.57),
        0.32,
        -Math.cos(start.yaw - 0.57),
      ).normalize(),
    },
  };
  const sky = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    material(shader.skylineVertex, shader.skylineFragment, {
      depthTest: false,
      depthWrite: false,
    }),
  );
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);
  scene.background = new T.Color(0x0b1227);
  const matrix = new T.Matrix4();
  function batch(shape, mat, count) {
    const obj = new T.InstancedMesh(shape, mat, count);
    obj.frustumCulled = false;
    scene.add(obj);
    return obj;
  }
  const bodies = batch(
    new T.BoxGeometry(),
    material(shader.buildingVertex, shader.buildingFragment),
    files.length,
  );
  const heights = new Float32Array(files.length),
    colors = new Float32Array(files.length * 3);
  const index = new Map();
  files.forEach((f, i) => {
    index.set(f, i);
    matrix.makeScale(HALF * 2, f.h, HALF * 2).setPosition(f.x, f.h / 2, f.z);
    bodies.setMatrixAt(i, matrix);
    heights[i] = f.h;
    f.color.toArray(colors, i * 3);
  });
  bodies.geometry.setAttribute(
    "towerHeight",
    new T.InstancedBufferAttribute(heights, 1),
  );
  bodies.geometry.setAttribute(
    "hue",
    new T.InstancedBufferAttribute(colors, 3),
  );
  const lots = batch(
    new T.PlaneGeometry().rotateX(-Math.PI / 2),
    material(shader.plazaVertex, shader.plazaFragment),
    blocks.length,
  );
  const dimensions = new Float32Array(2 * blocks.length);
  blocks.forEach(({ x, w, z, d }, i) => {
    matrix.makeScale(w, 1, d).setPosition(x + w / 2, -0.002, z + d / 2);
    lots.setMatrixAt(i, matrix);
    dimensions.set([w, d], i * 2);
  });
  lots.geometry.setAttribute(
    "extent",
    new T.InstancedBufferAttribute(dimensions, 2),
  );
  const ground = new T.Mesh(
    new T.PlaneGeometry(span + reach * 2.5, span + reach * 2.5),
    material(shader.groundVertex, shader.groundFragment),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.01;
  scene.add(ground);

  // The lamp glows, roof equipment and edge lights share one draw call.
  const fixtures = [];
  const part = (x, y, z, w, h, d, c) => fixtures.push({ x, y, z, w, h, d, c });
  const posts = [];
  for (const { x, z, w, d } of blocks) {
    for (let i = 0; i <= 1; i++) {
      const countW = Math.max(1, Math.floor(w / 3.65));
      const countD = Math.max(1, Math.floor(d / 3.65));
      for (let j = 0; j < countW; j++)
        posts.push([
          x + ((j + 0.5) * w) / countW,
          z + 0.457 + i * (d - 0.914),
          0,
          i ? 1 : -1,
        ]);
      if (d > 5)
        for (let j = 0; j < countD; j++)
          posts.push([
            x + 0.457 + i * (w - 0.914),
            z + ((j + 0.5) * d) / countD,
            i ? 1 : -1,
            0,
          ]);
    }
  }
  for (const [x, z, dx, dz] of posts) {
    const near = files.length > 1800 ? 0.47 : 0.54;
    part(x, near / 2, z, 0.019, near, 0.019, 0x46566b);
    part(x, 0.047, z, 0.044, 0.094, 0.044, 0x2e405b);
    part(
      x + dx * 0.042,
      near,
      z + dz * 0.042,
      dx ? 0.13 : 0.04,
      0.02,
      dz ? 0.13 : 0.04,
      0x9daac4,
    );
    part(
      x + dx * 0.076,
      near - 0.015,
      z + dz * 0.076,
      dx ? 0.082 : 0.038,
      0.019,
      dz ? 0.082 : 0.038,
      0xffecad,
    );
  }
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    if (f.h < 0.72) continue;
    const top = 0.05 + (i % 4) * 0.044;
    part(f.x, f.h + top / 2, f.z, 0.82, top, 0.82, 0x2b405e);
    part(f.x, f.h + top, f.z, 0.78, 0.018, 0.78, f.color);
    if (i % 3 === 1) {
      part(f.x + 0.19, f.h + top + 0.15, f.z, 0.021, 0.3, 0.021, 0x677898);
      part(f.x + 0.19, f.h + top + 0.304, f.z, 0.038, 0.036, 0.038, 0xff697e);
    }
  }
  const props = batch(
    new T.BoxGeometry(),
    new T.MeshBasicMaterial(),
    fixtures.length,
  );
  fixtures.forEach(({ x, y, z, w, h, d, c }, i) => {
    props.setMatrixAt(i, matrix.makeScale(w, h, d).setPosition(x, y, z));
    props.setColorAt(i, c?.isColor ? c : new T.Color(c));
  });
  // A warm pool below each lamp on the pavement and a softer halo in air.
  const glow = new T.ShaderMaterial({
    uniforms,
    vertexShader: `varying vec2 xy;
   void main(){xy=uv*2.-1.;vec4 p=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
   if(instanceMatrix[1].y>.1){p.xy+=position.xy*instanceMatrix[0].x;}
   else{p=modelViewMatrix*instanceMatrix*vec4(position,1.);}
   gl_Position=projectionMatrix*p;}`,
    fragmentShader: `uniform float day;varying vec2 xy;
   void main(){float a=1.-smoothstep(0.,1.,length(xy));gl_FragColor=vec4(1.,.7,.32,a*a*(.26-.2*day));}`,
    blending: T.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
  });
  const lights = batch(new T.PlaneGeometry(), glow, posts.length * 2);
  posts.forEach(([x, z, dx, dz], i) => {
    lights.setMatrixAt(
      2 * i,
      matrix
        .makeScale(0.255, 0.255, 0.255)
        .setPosition(
          x + dx * 0.076,
          files.length > 1800 ? 0.455 : 0.525,
          z + dz * 0.076,
        ),
    );
    lights.setMatrixAt(
      2 * i + 1,
      matrix
        .makeRotationX(-Math.PI / 2)
        .scale(new T.Vector3(0.81, 0.81, 0.81))
        .setPosition(x, 0.0005, z),
    );
  });
  scene.fog = new T.Fog(0x887fa7, reach * 0.28, reach);

  const moving = blocks.flatMap((b, i) =>
    i > 26
      ? []
      : [
          { ...b, seed: (i * 0.618 + 0.17) % 1 },
          { ...b, seed: (i * 0.618 + 0.67) % 1 },
        ],
  );
  const vehicles = batch(
    new T.BoxGeometry(),
    new T.MeshBasicMaterial(),
    moving.length * 4,
  );
  moving.forEach((b, i) => {
    [i % 2 ? 0xd59459 : 0x6684c5, 0x263853, 0xc0ffff, 0xff5261].forEach(
      (c, n) => vehicles.setColorAt(4 * i + n, new T.Color(c)),
    );
  });
  function animateTraffic(time, p) {
    moving.forEach(({ x, z, w, d, seed }, i) => {
      const length = 2 * (w + d);
      let t = (seed * length + time * (0.73 + (i % 5) * 0.09)) % length,
        dx = 0,
        dz = 0;
      if (t < w) {
        x += t;
        dx = 1;
      } else if (t < w + d) {
        x += w;
        z += t - w;
        dz = 1;
      } else if (t < 2 * w + d) {
        x += 2 * w + d - t;
        z += d;
        dx = -1;
      } else {
        z += length - t;
        dz = -1;
      }
      x -= dz * 0.174;
      z += dx * 0.174;
      const shrink = clamp((Math.hypot(x - p.x, z - p.z) - 0.25) * 3, 0, 1);
      for (let j = 0; j < 4; j++) {
        const a = j === 0 ? 0.31 : j === 1 ? 0.17 : 0.018,
          b = j < 2 ? 0.138 : 0.114;
        const offset = j < 2 ? 0 : j === 2 ? 0.154 : -0.154;
        matrix.makeScale(
          (dx ? a : b) * shrink,
          (j === 0 ? 0.067 : j === 1 ? 0.053 : 0.022) * shrink,
          (dz ? a : b) * shrink,
        );
        matrix.setPosition(
          x + dx * offset,
          j === 1 ? 0.09 : 0.043,
          z + dz * offset,
        );
        vehicles.setMatrixAt(4 * i + j, matrix);
      }
    });
    vehicles.instanceMatrix.needsUpdate = true;
  }
  const precipitation = new Float32Array(360 * 6);
  for (let i = 0; i < precipitation.length; i += 6) {
    const x = (Math.random() - 0.5) * 12,
      z = (Math.random() - 0.5) * 12,
      y = Math.random() * 6;
    precipitation.set([x, y, z, x + 0.017, y + 0.16, z], i);
  }
  const rain = new T.LineSegments(
    new T.BufferGeometry().setAttribute(
      "position",
      new T.BufferAttribute(precipitation, 3),
    ),
    new T.LineBasicMaterial({
      color: 0xbce2ff,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    }),
  );
  rain.frustumCulled = false;
  scene.add(rain);
  const strip = new T.MeshBasicMaterial({
    color: 0x84ffde,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  const marks = batch(new T.PlaneGeometry().rotateX(-Math.PI / 2), strip, 400);
  marks.count = 0;
  function trail(points) {
    let n = 0;
    if (points)
      for (let i = 1; i < points.length && n < 400; i++) {
        const a = points[i - 1],
          b = points[i],
          length = distance(a, b);
        const angle = Math.atan2(b.x - a.x, b.z - a.z);
        for (let s = 0.078; s < length && n < 400; s += 0.25) {
          const t = s / length;
          const x = a.x + (b.x - a.x) * t,
            z = a.z + (b.z - a.z) * t;
          marks.setMatrixAt(
            n++,
            matrix
              .makeRotationY(angle)
              .scale(new T.Vector3(0.05, 1, 0.13))
              .setPosition(x, 0.009, z),
          );
        }
      }
    marks.count = n;
    marks.instanceMatrix.needsUpdate = true;
  }
  function select(f) {
    uniforms.selected.value = index.get(f) ?? -1;
    if (!f) return;
    const name = f.path.split("/").at(-1);
    ctx.fillStyle = "#081523";
    ctx.fillRect(0, 0, 768, 136);
    ctx.strokeStyle = "#81ffde";
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, 762, 130);
    ctx.fillStyle = "#85ffdc";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 63px Consolas, monospace";
    const text = Array.from(name);
    const label =
      text.length > 26
        ? text.slice(0, 12).join("") + "…" + text.slice(-12).join("")
        : name;
    ctx.fillText(label, 384, 69, 700);
    texture.needsUpdate = true;
  }
  const direction = new T.Vector3();
  function look(p, bob = 0, aspect = innerWidth / Math.max(1, innerHeight)) {
    const fov = clamp(
      T.MathUtils.radToDeg(2 * Math.atan(0.55 / aspect)),
      66,
      103,
    );
    if (camera.aspect !== aspect || camera.fov !== fov) {
      camera.aspect = aspect;
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.position.set(p.x, EYE + bob, p.z);
    camera.rotation.set(p.pitch, p.yaw, 0, "YXZ");
    camera.updateMatrixWorld();
  }
  function ray(x = 0, y = 0) {
    return direction
      .set(x, y, 0.5)
      .unproject(camera)
      .sub(camera.position)
      .normalize();
  }
  function render(p, t, day, weather, traffic, aim) {
    uniforms.clockTime.value = t;
    uniforms.aimed.value = index.get(aim) ?? -1;
    uniforms.day.value = day;
    uniforms.wet.value = Number(weather === "Rain");
    uniforms.haze.value =
      weather === "Fog" ? 0.93 : weather === "Rain" ? 0.26 : 0;
    scene.fog.color.set(0x887fa7).lerp(new T.Color(0xa8d4f6), day);
    vehicles.visible = traffic;
    if (traffic) animateTraffic(t, p);
    rain.visible = weather === "Rain";
    if (rain.visible) {
      rain.position.set(p.x, 0, p.z);
      const a = rain.geometry.attributes.position;
      for (let i = 1; i < precipitation.length; i += 6) {
        const y =
          (((17 + (Math.floor(i * 1.27) % 13)) / 40) * 6 +
            Math.sin(i * 321) * 3 -
            t * 2.87) %
          6;
        a.array[i] = (y + 6) % 6;
        a.array[i + 3] = a.array[i] + 0.16;
      }
      a.needsUpdate = true;
    }
    strip.opacity = 0.74 + 0.21 * Math.sin(4 * t);
    renderer.render(scene, camera);
  }
  function dispose() {
    texture.dispose();
    scene.traverse((obj) => {
      obj.geometry?.dispose();
      obj.material?.dispose();
      if (obj.isInstancedMesh) obj.dispose();
    });
    scene.clear();
  }
  return { look, ray, camera, render, select, trail, dispose };
}
