export const GALLERY_SPEED = .6;
export const PHOTO_PARTICLE_SPREAD = 1.8;
// The reference's v13 flow uses 0.8 of its original 26 / 18 px/s rate.
export const galleryFlowSpeed = width => (width < 700 ? 18 : 26) * .8 * GALLERY_SPEED;
export const wrap = (value, length) => ((value % length) + length) % length;
const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, value));
export const photoObjectPosition = value => Number.isFinite(value) ? clamp(value) : .5;
const smooth = (a, b, value) => { const t = clamp((value - a) / (b - a)); return t * t * (3 - 2 * t); };
function random(seed) {
  let n = Math.imul(seed ^ seed >>> 16, 0x21f0aaad);
  n = Math.imul(n ^ n >>> 15, 0x735a2d97);
  return ((n ^ n >>> 15) >>> 0) / 4294967296;
}

/** The photograph and every sample use this exact object-fit: cover crop. */
export function photoCrop(imageWidth, imageHeight, width, height, objectX = .5, objectY = .5) {
  const scale = Math.max(width / imageWidth, height / imageHeight);
  const sw = width / scale, sh = height / scale;
  return {sx: (imageWidth - sw) * photoObjectPosition(objectX), sy: (imageHeight - sh) * photoObjectPosition(objectY), sw, sh};
}

/** Stable, non-overlapping source cells. DPR changes never reshuffle their UVs. */
export function createPhotoCells(width, height, seed = 1, budget = 9000) {
  const pitch = Math.max(3.5, Math.sqrt(width * height / budget));
  const cols = Math.max(1, Math.floor(width / pitch)), rows = Math.max(1, Math.floor(height / pitch));
  const cellWidth = width / cols, cellHeight = height / rows;
  const cells = [];
  for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
    const key = Math.imul(seed + 1, 73856093) ^ Math.imul(row + 1, 19349663) ^ Math.imul(col + 1, 83492791);
    cells.push({x: (col + .5) * cellWidth, y: (row + .5) * cellHeight,
      u: (col + .5) / cols, v: (row + .5) / rows, width: cellWidth, height: cellHeight,
      phase: random(key) * Math.PI * 2, spread: .35 + random(key + 1) * .65,
      delay: (random(key + 2) - .5) * .08, size: .85 + random(key + 3) * .3});
  }
  return cells;
}

/** Linear-light area sampling preserves bright water and small dark details. */
export function samplePhotoCell(data, pixelWidth, pixelHeight, cell) {
  const channel = [0, 0, 0]; let alpha = 0;
  for (const dy of [-.28, 0, .28]) for (const dx of [-.28, 0, .28]) {
    const x = clamp(Math.floor((cell.u + dx * cell.width / cell.photoWidth) * pixelWidth), 0, pixelWidth - 1);
    const y = clamp(Math.floor((cell.v + dy * cell.height / cell.photoHeight) * pixelHeight), 0, pixelHeight - 1);
    const at = (y * pixelWidth + x) * 4, a = data[at + 3] / 255;
    alpha += a;
    for (let c = 0; c < 3; c++) {
      const value = data[at + c] / 255;
      channel[c] += (value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4) * a;
    }
  }
  return {color: `rgb(${channel.map(value => {
    const linear = alpha ? value / alpha : 0;
    return Math.round(clamp(linear <= .0031308 ? linear * 12.92 : 1.055 * linear ** (1 / 2.4) - .055) * 255);
  }).join(',')})`, alpha: alpha / 9};
}

/** CPU reference for the single textured-cell shader, used for geometry verification. */
export function createPhotoParticleField() {
  const pose = {x: 0, y: 0, radius: 0, transfer: 0, alpha: 0,
    form: 0, release: 0, colorBlend: 0, halfWidth: 0, halfHeight: 0, cornerRadius: 0};
  return {
    sample(cell, left, top, width, height, cardWidth, time) {
      const x = left + cell.x, y = top + cell.y;
      const edge = Math.max(1, Math.min(width < 700 ? 78 : 300, width * .24, (width - cardWidth) / 2));
      const distance = Math.min(x, width - x);
      const raw = 1 - distance / edge;
      // A coherent curved boundary with a little per-cell timing variation.
      const front = raw + Math.sin(cell.v * 7 + cell.u * 2) * .035 + cell.delay;
      const transfer = distance >= edge * 1.1 ? 0 : smooth(.04, .88, front);
      const form = smooth(.08, .62, transfer);
      const release = smooth(.58, 1, transfer) ** 2;
      const direction = x < width / 2 ? -1 : 1;
      const spreadX = Math.min(156, edge * .64);
      const spreadY = Math.min(46, Math.max(12, top * .85));
      const current = Math.sin(cell.v * 9 + time * .32);
      pose.x = x + direction * release * PHOTO_PARTICLE_SPREAD * (spreadX * cell.spread + Math.sin(time * .43 + cell.phase) * 2.2);
      pose.y = y + release * PHOTO_PARTICLE_SPREAD * (current * spreadY * cell.spread + Math.sin(time * .37 + cell.phase) * 3);
      const dotRadius = Math.min(cell.width, cell.height) * .27 * cell.size;
      pose.halfWidth = cell.width * .5 * (1 - form) + dotRadius * form;
      pose.halfHeight = cell.height * .5 * (1 - form) + dotRadius * form;
      pose.radius = Math.min(pose.halfWidth, pose.halfHeight);
      pose.cornerRadius = pose.radius * form;
      pose.form = form; pose.release = release; pose.colorBlend = smooth(.72, 1, transfer);
      pose.transfer = transfer;
      pose.alpha = (1 - smooth(.82, 1.18, raw))
        * smooth(-2, 12, pose.x) * (1 - smooth(width - 12, width + 2, pose.x))
        * smooth(0, 10, pose.y) * (1 - smooth(height - 10, height, pose.y));
      return pose;
    },
  };
}
