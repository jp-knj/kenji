import { LEAF_LAYOUT } from '../data/journal-leaves.js';

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
export function createLeafState(layout, index) {
  return {...layout, index, x: 0, y: 0, vx: 0, vy: 0, spin: 0, awake: false};
}

export function constrainLeaf(leaf, width, height, radius) {
  for (const [axis, speed, extent] of [['x', 'vx', width], ['y', 'vy', height]]) {
    const low = Math.min(radius, extent / 2), high = Math.max(low, extent - radius);
    const next = clamp(leaf[axis], low, high);
    if (next !== leaf[axis]) leaf[speed] *= -.2;
    leaf[axis] = next;
  }
}

export function kickLeaf(leaf, dx, dy, strength = 1) {
  const length = Math.max(1, Math.hypot(dx, dy));
  leaf.awake = true;
  leaf.vx = clamp(leaf.vx + dx / length * 82 * strength, -125, 125);
  leaf.vy = clamp(leaf.vy + dy / length * 62 * strength, -100, 100);
  leaf.spin = clamp(leaf.spin + (dx < 0 ? -1 : 1) * 34 * strength, -55, 55);
}

export function advanceLeaf(leaf, elapsed, time, width, height, radius) {
  const dt = clamp(elapsed, 0, .05), damping = Math.exp(-2.6 * dt);
  const phase = leaf.index * 1.37;
  leaf.vx = leaf.vx * damping + Math.sin(time * .29 + phase) * .8 * (1 - damping);
  leaf.vy = leaf.vy * damping + Math.cos(time * .23 + phase + .8) * .5 * (1 - damping);
  leaf.spin = leaf.spin * Math.exp(-3 * dt);
  leaf.x += leaf.vx * dt; leaf.y += leaf.vy * dt;
  leaf.angle += (leaf.spin + Math.sin(time * .37 + phase) * .2) * dt;
  constrainLeaf(leaf, width, height, radius);
}

/** HTML leaves borrow the Journal's water clock; there is no additional RAF. */
export function createJournalLeaves(area, {
  isActive = () => true, onInteract = () => {}, requestFrame = () => {},
} = {}) {
  if (!area) return null;
  const buttons = [...area.querySelectorAll('[data-journal-leaf]')];
  if (!buttons.length) return null;
  const controller = new AbortController();
  const rings = [...area.querySelectorAll('[data-leaf-ripple]')].map(element => ({element, born: -Infinity, x: 0, y: 0}));
  let nextRing = 0;
  const leaves = buttons.map((element, index) => ({
    ...createLeafState(LEAF_LAYOUT[index % LEAF_LAYOUT.length], index), element,
    pose: element.querySelector('[data-leaf-pose]'), radius: 50, lastHover: -Infinity,
    original: {left: element.style.left, top: element.style.top, disabled: element.disabled},
  }));
  let width = 0, height = 0, clock = null, time = 0, motion = false, destroyed = false;
  const listen = (element, type, fn, options = {}) => element.addEventListener(type, fn, {...options, signal: controller.signal});
  const available = () => !destroyed && motion && width > 0 && !document.hidden && isActive();
  function paint() {
    for (const leaf of leaves) {
      leaf.element.style.left = `${leaf.x.toFixed(3)}px`;
      leaf.element.style.top = `${leaf.y.toFixed(3)}px`;
      leaf.pose.style.transform = `rotate(${leaf.angle.toFixed(3)}deg) scale(${leaf.scale})`;
    }
    for (const ring of rings) {
      const age = time - ring.born;
      const alpha = age >= 0 && age < 3.8 ? Math.min(1, age * 8) * Math.exp(-age * .9) * .65 : 0;
      ring.element.style.opacity = alpha.toFixed(4);
      if (!alpha) continue;
      ring.element.style.left = `${ring.x.toFixed(3)}px`;
      ring.element.style.top = `${ring.y.toFixed(3)}px`;
      ring.element.style.transform = `translate(-50%,-50%) scale(${(1 + age * 1.7).toFixed(4)})`;
    }
  }
  function resize() {
    if (destroyed) return;
    const rect = area.getBoundingClientRect();
    if (!(rect.width > 0 && rect.height > 0)) return;
    const oldWidth = width, oldHeight = height;
    width = rect.width; height = rect.height;
    for (const ring of rings) {
      ring.x *= oldWidth ? width / oldWidth : 1;
      ring.y *= oldHeight ? height / oldHeight : 1;
    }
    for (const leaf of leaves) {
      leaf.x = oldWidth ? leaf.x / oldWidth * width : 50 + leaf.u * Math.max(0, width - 100);
      leaf.y = oldHeight ? leaf.y / oldHeight * height : 50 + leaf.v * Math.max(0, height - 100);
      // Reserve all rotations and the keyboard focus outline inside the water.
      leaf.radius = Math.hypot(leaf.element.offsetWidth, leaf.element.offsetHeight) / 2 + 7;
      constrainLeaf(leaf, width, height, leaf.radius);
    }
    paint();
  }
  function disturb(leaf, dx, dy, strength, source) {
    if (!available()) return;
    kickLeaf(leaf, dx, dy, strength);
    if (rings.length) Object.assign(rings[nextRing++ % rings.length], {x: leaf.x, y: leaf.y, born: time});
    const rect = area.getBoundingClientRect();
    onInteract({clientX: rect.left + leaf.x, clientY: rect.top + leaf.y, strength, source});
    area.dataset.leafInteraction = source;
    requestFrame();
  }
  for (const leaf of leaves) {
    listen(leaf.element, 'click', event => {
      if (event.button > 0) return;
      const rect = leaf.element.getBoundingClientRect();
      const dx = event.detail ? rect.left + rect.width / 2 - event.clientX : Math.sin(leaf.index * 1.8) * .7;
      const dy = event.detail ? rect.top + rect.height / 2 - event.clientY : -1;
      disturb(leaf, Math.abs(dx) + Math.abs(dy) < 1 ? .4 : dx, Math.abs(dx) + Math.abs(dy) < 1 ? -1 : dy, 1, event.detail ? 'pointer' : 'keyboard');
    });
    listen(leaf.element, 'pointermove', event => {
      if (event.pointerType === 'touch' || event.buttons || !available()) return;
      const now = performance.now();
      if (now - leaf.lastHover < 240) return;
      leaf.lastHover = now;
      const rect = leaf.element.getBoundingClientRect();
      disturb(leaf, rect.left + rect.width / 2 - event.clientX || .4, rect.top + rect.height / 2 - event.clientY || -1, .35, 'hover');
    }, {passive: true});
    listen(leaf.element, 'keydown', event => {
      const direction = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[event.key];
      if (!direction || event.repeat || !available()) return;
      event.preventDefault(); event.stopPropagation();
      disturb(leaf, ...direction, .8, 'keyboard');
    });
    listen(leaf.element, 'dragstart', event => event.preventDefault());
  }
  resize();
  return {
    resize,
    setMotion(enabled) {
      if (destroyed) return;
      motion = Boolean(enabled); clock = null;
      for (const leaf of leaves) leaf.element.disabled = !motion;
      area.dataset.leafMotion = motion ? 'on' : 'off';
    },
    render(frame, reduced = false) {
      if (destroyed) return;
      const dt = clock === null ? 0 : Math.max(0, frame.time - clock);
      clock = frame.time;
      if (!frame.motion || reduced || !available()) return;
      time += Math.min(dt, .05);
      for (const leaf of leaves) {
        // A focused leaf stays still until the visitor intentionally moves it.
        if (document.activeElement === leaf.element && !leaf.awake) continue;
        advanceLeaf(leaf, dt, time, width, height, leaf.radius);
      }
      paint();
    },
    scrollImpulse(strength, direction) {
      if (!available()) return;
      for (const leaf of leaves) kickLeaf(leaf, direction * .6, -.4, strength * .22);
    },
    getState() { return {motion, time, width, height, leaves: leaves.map(({x, y, angle}) => ({x, y, angle}))}; },
    destroy() {
      if (destroyed) return;
      destroyed = true; controller.abort();
      for (const leaf of leaves) {
        leaf.element.style.left = leaf.original.left;
        leaf.element.style.top = leaf.original.top;
        leaf.element.disabled = leaf.original.disabled;
        leaf.pose.style.removeProperty('transform');
      }
      for (const {element} of rings) {
        for (const name of ['opacity', 'left', 'top', 'transform']) element.style.removeProperty(name);
      }
      delete area.dataset.leafMotion; delete area.dataset.leafInteraction;
    },
  };
}
