import { Vector3, MathUtils } from "three";

// A narrow collision grid keeps flight independent of the total file count.
export function flightModel(files) {
  const grid = new Map();
  for (const file of files) {
    for (let i = Math.floor(file.x - 0.7); i <= Math.floor(file.x + 0.7); i++)
      for (
        let j = Math.floor(file.z - 0.7);
        j <= Math.floor(file.z + 0.7);
        j++
      ) {
        const key = i + ":" + j;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(file);
      }
  }
  function roof(x, z) {
    const near = grid.get(Math.floor(x) + ":" + Math.floor(z));
    let y = 0.32;
    if (near)
      for (const f of near) {
        if (f.h > 0 && Math.abs(f.x - x) < 0.69 && Math.abs(f.z - z) < 0.69)
          y = Math.max(y, f.h + 0.14);
      }
    return y;
  }
  const velocity = new Vector3(),
    target = new Vector3(),
    step = new Vector3(),
    side = new Vector3();
  function update(camera, keys, span, dt) {
    const held = (code) => Number(keys.has(code));
    const forward = held("KeyW") - held("KeyS");
    const strafe = held("KeyD") - held("KeyA");
    const lift = held("KeyE") - held("KeyQ");
    const fast = held("ShiftLeft") || held("ShiftRight");
    const speed = MathUtils.clamp(span * 0.26, 4.5, 23) * (fast ? 2.45 : 1);
    camera.getWorldDirection(target);
    side.set(1, 0, 0).applyQuaternion(camera.quaternion);
    target.multiplyScalar(forward).addScaledVector(side, strafe);
    target.y += lift;
    if (target.lengthSq() > 1) target.normalize();
    target.multiplyScalar(speed);
    const brake = held("Space");
    if (brake) target.setScalar(0);
    // Exact integral of exponential damping. The same key press should cover
    // the same distance at 30, 60 and 144 frames per second.
    const decay = brake ? 30 : target.lengthSq() ? 6 : 10;
    const blend = 1 - Math.exp(-decay * dt);
    step
      .copy(velocity)
      .sub(target)
      .multiplyScalar(blend / decay)
      .addScaledVector(target, dt);
    velocity.lerp(target, blend);
    if (velocity.lengthSq() < 0.000001) velocity.setScalar(0);
    const pos = camera.position;
    const n = Math.max(1, Math.ceil(step.length() / 0.12));
    step.divideScalar(n);
    for (let j = 0; j < n; j++) {
      const ground = roof(pos.x, pos.z);
      pos.y = Math.max(ground, pos.y + step.y);
      if (pos.y === ground && velocity.y < 0) velocity.y = 0;
      if (roof(pos.x + step.x, pos.z) <= pos.y) pos.x += step.x;
      else velocity.x = 0;
      if (roof(pos.x, pos.z + step.z) <= pos.y) pos.z += step.z;
      else velocity.z = 0;
    }
    return velocity.length();
  }
  return { update, reset: () => velocity.setScalar(0) };
}

// Fly down a real aisle, clear the tallest roof before banking over the city.
export function guidedFlight(files, roads, span, overview) {
  const block = roads.reduce((a, b) => (a.w * a.d >= b.w * b.d ? a : b));
  const local = files.filter(
    (f) =>
      f.x > block.x &&
      f.x < block.x + block.w &&
      f.z > block.z &&
      f.z < block.z + block.d,
  );
  const cols = Math.round((block.w - 1.5) / 1.6);
  const scores = new Array(Math.max(1, cols - 1)).fill(0);
  for (const f of local) {
    const column = Math.round((f.x - block.x - 1.55) / 1.6);
    for (const i of [column - 1, column])
      if (i >= 0 && i < scores.length) scores[i] += Math.sqrt(f.h);
  }
  const x =
    block.x +
    (cols === 1 ? 0.54 : 2.35 + scores.indexOf(Math.max(...scores)) * 1.6);
  const z = block.z + block.d - 0.31;
  const height = Math.max(...files.map((f) => f.peak ?? f.h));
  const eye = MathUtils.clamp(height * 0.1, 0.38, 1.35);
  const ceiling = height + 1.5;
  const target = new Vector3(),
    exit = new Vector3();
  const destination = new Vector3(0.66, 0.59, -0.76)
    .normalize()
    .multiplyScalar(overview);
  const endCenter = new Vector3(0, Math.max(span * 0.085, height * 0.42), 0);
  destination.add(endCenter);
  destination.y = Math.max(destination.y, ceiling);
  const smooth = (t, a, b) => MathUtils.smootherstep(t, a, b);
  return function pose(camera, t) {
    const run = Math.min(1, t / 7.5);
    const rise = smooth(t, 4.2, 8.2);
    const bank = smooth(t, 8.2, 14);
    const along = run + run * run - run * run * run;
    const p = camera.position;
    p.set(
      x + 0.047 * Math.sin(t * 1.35),
      eye + 0.08 * Math.sin(t * 0.85),
      z - along * (block.d - 0.65),
    );
    p.y = MathUtils.lerp(p.y, ceiling, rise);
    exit.copy(destination);
    exit.x += span * 0.22 * Math.sin(Math.PI * bank);
    p.lerp(exit, bank);
    // Keep an explicit viewing direction at the top of the climb. Interpolating
    // a look-at point through the eye can make the camera flip in tiny cities.
    const yaw = Math.atan2(destination.x, -destination.z);
    const angle = Math.PI + (Math.PI - yaw) * bank;
    const pitch =
      0.115 + 0.055 * Math.sin(t * 0.92) - 0.74 * smooth(t, 3.8, 8.9);
    target.set(Math.sin(angle), Math.sin(pitch), Math.cos(angle)).normalize();
    const down = new Vector3().subVectors(endCenter, destination).normalize();
    target.lerp(down, smooth(t, 10, 14)).normalize();
    camera.lookAt(target.add(p));
    return t >= 14;
  };
}
