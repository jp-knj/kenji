/** A small, incompressible flow field. Advected coordinates keep pigment in the liquid. */
export function createLiquidFlow(aspect = 1) {
  const width = Math.max(40, Math.round(aspect >= 1 ? 112 : 112 * aspect));
  const height = Math.max(40, Math.round(aspect >= 1 ? 112 / aspect : 112));
  const count = width * height;
  let vx = new Float32Array(count), vy = new Float32Array(count);
  let nextX = new Float32Array(count), nextY = new Float32Array(count);
  let offsetX = new Float32Array(count), offsetY = new Float32Array(count);
  let nextOffsetX = new Float32Array(count), nextOffsetY = new Float32Array(count);
  const pressure = new Float32Array(count), divergence = new Float32Array(count);
  let pigment = new Float32Array(count), nextPigment = new Float32Array(count);
  const original = new Float32Array(count), data = new Uint8Array(count * 4);
  let previousPointer = null;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const short = Math.min(width, height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x;
    const px = x / short, py = y / short;
    original[i] = pigment[i] = .5 + .24 * Math.sin(px * 5 + Math.cos(py * 4) * 2)
      + .18 * Math.cos(py * 7 - Math.sin(px * 3) * 2);
  }
  function sample(field, x, y) {
    x = clamp(x, 0, width - 1.001); y = clamp(y, 0, height - 1.001);
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const i = iy * width + ix;
    return (field[i] * (1 - fx) + field[i + 1] * fx) * (1 - fy)
      + (field[i + width] * (1 - fx) + field[i + width + 1] * fx) * fy;
  }
  function encode() {
    for (let i = 0; i < count; i++) {
      data[i * 4] = clamp(Math.round((.5 + offsetX[i] / .36) * 255), 0, 255);
      data[i * 4 + 1] = clamp(Math.round((.5 + offsetY[i] / .36) * 255), 0, 255);
      data[i * 4 + 2] = clamp(Math.round(pigment[i] * 255), 0, 255);
      data[i * 4 + 3] = 255;
    }
  }
  function step(delta, time, pointer = {}) {
    const dt = clamp(delta, 0, 1 / 20);
    if (!dt) return;
    const active = pointer.strength > .01;
    const dx = active && previousPointer ? clamp((pointer.x - previousPointer.x) * width / dt, -180, 180) : 0;
    const dy = active && previousPointer ? clamp((pointer.y - previousPointer.y) * height / dt, -180, 180) : 0;
    previousPointer = active ? { x: pointer.x, y: pointer.y } : null;
    const vortices = [
      [.28 + Math.sin(time * .19) * .12, .50 + Math.cos(time * .16) * .18, 1],
      [.72 + Math.cos(time * .15) * .13, .65 + Math.sin(time * .18) * .18, -1],
      [.53 + Math.sin(time * .12) * .24, .22 + Math.cos(time * .14) * .12, .7],
    ];
    const damping = Math.exp(-.38 * dt);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = y * width + x;
      let fx = 0, fy = 0;
      for (const [cx, cy, spin] of vortices) {
        const rx = (x - cx * width) / short, ry = (y - cy * height) / short;
        const force = Math.exp(-(rx * rx + ry * ry) * 10) * spin * 21;
        fx -= ry * force; fy += rx * force;
      }
      if (active) {
        const rx = (x - pointer.x * width) / short, ry = (y - pointer.y * height) / short;
        const influence = Math.exp(-(rx * rx + ry * ry) * 48) * pointer.strength;
        fx += dx * influence * 13; fy += dy * influence * 13;
      }
      nextX[i] = (sample(vx, x - vx[i] * dt, y - vy[i] * dt) + fx * dt) * damping;
      nextY[i] = (sample(vy, x - vx[i] * dt, y - vy[i] * dt) + fy * dt) * damping;
    }
    [vx, nextX] = [nextX, vx]; [vy, nextY] = [nextY, vy];
    pressure.fill(0);
    for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      divergence[i] = -.5 * (vx[i + 1] - vx[i - 1] + vy[i + width] - vy[i - width]);
    }
    for (let iteration = 0; iteration < 12; iteration++) {
      for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
        const i = y * width + x;
        pressure[i] = (divergence[i] + pressure[i - 1] + pressure[i + 1] + pressure[i - width] + pressure[i + width]) * .25;
      }
    }
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) { vx[i] = 0; vy[i] = 0; }
      else {
        vx[i] -= .5 * (pressure[i + 1] - pressure[i - 1]);
        vy[i] -= .5 * (pressure[i + width] - pressure[i - width]);
      }
      const sx = x - vx[i] * dt, sy = y - vy[i] * dt;
      nextOffsetX[i] = clamp((sample(offsetX, sx, sy) - vx[i] * dt / width) * Math.exp(-.11 * dt), -.175, .175);
      nextOffsetY[i] = clamp((sample(offsetY, sx, sy) - vy[i] * dt / height) * Math.exp(-.11 * dt), -.175, .175);
      nextPigment[i] = sample(pigment, sx, sy) * (1 - dt * .025) + original[i] * dt * .025;
    }
    [offsetX, nextOffsetX] = [nextOffsetX, offsetX];
    [offsetY, nextOffsetY] = [nextOffsetY, offsetY];
    [pigment, nextPigment] = [nextPigment, pigment];
    encode();
  }
  encode();
  return { width, height, data, step, resetPointer() { previousPointer = null; } };
}
