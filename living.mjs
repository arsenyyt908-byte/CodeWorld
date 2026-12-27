import * as T from "three";
export function streets(scene, blocks, span, box, mesh) {
  const cars = [],
    matrix = new T.Matrix4(),
    limit = Math.min(90, blocks.length * 4);
  for (let i = 0; i < limit; i++) {
    const b = blocks[Math.floor((i * blocks.length) / limit)];
    cars.push({
      ...b,
      start: (i * 0.618034) % 1,
      speed: 1.45 + (i % 5) * 0.24,
    });
  }
  const fleet = new T.InstancedMesh(
    box,
    new T.MeshBasicMaterial(),
    cars.length * 3,
  );
  fleet.frustumCulled = false;
  cars.forEach((v, i) =>
    [i % 2 ? 0x889fcb : 0xf9aa56, 0xc0ffff, 0xff334d].forEach((c, j) =>
      fleet.setColorAt(3 * i + j, new T.Color(c)),
    ),
  );
  scene.add(fleet);
  const road = new T.Mesh(
    new T.PlaneGeometry(span * 1.12, span * 1.12),
    new T.MeshBasicMaterial({
      color: 0x101a30,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
    }),
  );
  road.rotation.x = -Math.PI / 2;
  road.position.y = -0.065;
  road.renderOrder = 2;
  scene.add(road);
  const lanes = [];
  for (const { x, z, w, d } of blocks) {
    for (const [a, b] of [
      [x, z],
      [x + w, z],
      [x + w, z + d],
      [x, z + d],
      [x, z],
    ])
      lanes.push(new T.Vector3(a, -0.045, b));
  }
  const stripes = new T.LineSegments(
    new T.BufferGeometry().setFromPoints(
      blocks.flatMap((_, i) => {
        const [a, b, c, d] = lanes.slice(i * 5, i * 5 + 4);
        return [a, b, b, c, c, d, d, a];
      }),
    ),
    new T.LineDashedMaterial({
      color: 0x84b9df,
      dashSize: 0.28,
      gapSize: 0.26,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
    }),
  );
  stripes.computeLineDistances();
  stripes.renderOrder = 3;
  scene.add(stripes);
  const mirror = new T.InstancedMesh(
    mesh.geometry,
    new T.MeshBasicMaterial({
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    }),
    mesh.count,
  );
  mirror.instanceMatrix = mesh.instanceMatrix;
  mirror.position.y = -0.14;
  mirror.scale.y = -0.72;
  mirror.frustumCulled = false;
  mirror.renderOrder = 1;
  scene.add(mirror);
  function recolor() {
    const attr = mesh.geometry.getAttribute("hue");
    for (let i = 0; i < mesh.count; i++)
      mirror.setColorAt(i, new T.Color().fromBufferAttribute(attr, i));
    mirror.instanceColor.needsUpdate = true;
  }
  recolor();
  const drops = new Float32Array(2 * 3 * 1250);
  for (let i = 0; i < drops.length; i += 6) {
    const x = (Math.random() - 0.5) * span * 1.35,
      z = (Math.random() - 0.5) * span * 1.35,
      y = Math.random() * span;
    drops.set([x, y, z, x + 0.06, y + 0.48, z], i);
  }
  const rain = new T.LineSegments(
    new T.BufferGeometry().setAttribute(
      "position",
      new T.BufferAttribute(drops.slice(), 3),
    ),
    new T.LineBasicMaterial({
      color: 0xbfeaff,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    }),
  );
  rain.frustumCulled = false;
  rain.renderOrder = 3;
  scene.add(rain);
  return {
    recolor,
    draw(t, traffic, weather, day) {
      const wet = weather === "Rain";
      rain.visible = mirror.visible = wet;
      road.material.opacity = wet ? 0.58 : 0.96;
      road.material.color.set(0x060b17).lerp(new T.Color(0x7d91a8), day);
      fleet.visible = traffic;
      if (traffic)
        cars.forEach(({ x, z, w, d, start, speed }, i) => {
          let q = (start * 2 * (w + d) + t * speed) % (2 * (w + d)),
            dx = 0,
            dz = 0;
          if (q < w) {
            x += q;
            dx = 1;
          } else if (q < w + d) {
            x += w;
            z += q - w;
            dz = 1;
          } else if (q < 2 * w + d) {
            x += 2 * w + d - q;
            z += d;
            dx = -1;
          } else {
            z += 2 * (w + d) - q;
            dz = -1;
          }
          x -= dz * 0.095;
          z += dx * 0.095;
          for (let j = 0; j < 3; j++) {
            const off = j === 0 ? 0 : j === 1 ? 0.146 : -0.146;
            matrix
              .makeScale(
                j ? (dx ? 0.024 : 0.1) : dx ? 0.28 : 0.12,
                j ? 0.042 : 0.1,
                j ? (dz ? 0.024 : 0.1) : dz ? 0.28 : 0.12,
              )
              .setPosition(x + off * dx, 0.012, z + off * dz);
            fleet.setMatrixAt(3 * i + j, matrix);
          }
        });
      if (traffic) fleet.instanceMatrix.needsUpdate = true;
      if (wet) {
        const p = rain.geometry.attributes.position;
        for (let i = 1; i < drops.length; i += 6) {
          p.array[i] = (((p.array[i] - t * 12) % span) + span) % span;
          p.array[i + 3] = p.array[i] + 0.48;
        }
        p.needsUpdate = true;
      }
    },
  };
}
