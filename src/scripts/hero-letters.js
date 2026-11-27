/** Independent, bounded letters. The page owns the clock and the Hero pose. */
export function mountHeroLetters(heading, {
  isActive = () => true,
  onInteract = () => {},
  requestFrame = () => {},
} = {}) {
  const idle = {
    measure() {}, step() {}, paint() {}, setMotion() {}, destroy() {},
    scatter: () => false, scrollImpulse: () => false,
  };
  if (!heading?.replaceChildren) return idle;
  const characters = Array.from(heading.textContent.trim());
  if (!characters.length) return idle;

  const originalChildren = [...heading.childNodes];
  const originalState = heading.getAttribute('data-letter-state');
  const originalInteraction = heading.getAttribute('data-letter-interaction');
  const controller = new AbortController();
  const surface = heading.closest('.hero') || heading;
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
  const radians = degrees => degrees * Math.PI / 180;
  const listen = (target, name, handler, options = {}) => target.addEventListener(name, handler, {
    ...options, signal: controller.signal,
  });
  const letters = characters.map((character, index) => {
    const element = document.createElement('span');
    element.className = `hero-letter${character === '.' ? ' title-period' : ''}`;
    element.setAttribute('aria-hidden', 'true');
    element.textContent = character;
    return {
      element, index, left: 0, top: 0, width: 0, height: 0,
      x: 0, y: 0, vx: 0, vy: 0, rotation: 0, spin: 0,
      awake: false, lastHover: -Infinity,
    };
  });
  const byElement = new Map(letters.map(letter => [letter.element, letter]));
  heading.replaceChildren(...letters.map(letter => letter.element));
  heading.dataset.letterState = 'intact';
  heading.dataset.letterInteraction = 'idle';

  let metrics = null, fontSize = 1, size = 1, time = 0, scatterCount = 0;
  let pose = {x: 0, y: 0, tilt: 0};
  let motion = true, destroyed = false;
  let lastNotice = -Infinity, lastHoverX = 0, lastHoverY = 0;

  function canInteract() {
    return !destroyed && motion && Boolean(metrics) && !document.hidden && isActive();
  }

  function rememberPose(next = pose) {
    pose = {x: finite(next.x), y: finite(next.y), tilt: finite(next.tilt)};
  }

  // Both bounds and area use document coordinates. Local letter positions stay
  // independent of scroll, parent translation and the parent's small rotation.
  function localPoint(clientX, clientY) {
    const {bounds} = metrics;
    const angle = radians(pose.tilt), c = Math.cos(angle), s = Math.sin(angle);
    const x = clientX + scrollX - bounds.left - pose.x - bounds.width / 2;
    const y = clientY + scrollY - bounds.top - pose.y - bounds.height / 2;
    return {x: c * x + s * y + bounds.width / 2, y: -s * x + c * y + bounds.height / 2};
  }

  function constrain(letter) {
    if (!metrics || !letter.width || !letter.height) return;
    const previousX = letter.x, previousY = letter.y;
    const {bounds, area} = metrics;
    const parentAngle = radians(pose.tilt), c = Math.cos(parentAngle), s = Math.sin(parentAngle);
    const angle = radians(pose.tilt + letter.rotation);
    const padding = Math.max(2, fontSize * .015);
    const halfWidth = (Math.abs(Math.cos(angle)) * letter.width + Math.abs(Math.sin(angle)) * letter.height) / 2 + padding;
    const halfHeight = (Math.abs(Math.sin(angle)) * letter.width + Math.abs(Math.cos(angle)) * letter.height) / 2 + padding;
    const centerX = bounds.left + pose.x + bounds.width / 2;
    const centerY = bounds.top + pose.y + bounds.height / 2;
    const baseX = letter.left + letter.width / 2 - bounds.width / 2;
    const baseY = letter.top + letter.height / 2 - bounds.height / 2;
    const worldLowX = area.left + halfWidth, worldHighX = area.right - halfWidth;
    const worldLowY = area.top + halfHeight, worldHighY = area.bottom - halfHeight;
    // Only the Hero boundary limits the letters, including parent rotation.
    const worldX = centerX + c * (baseX + letter.x) - s * (baseY + letter.y);
    const worldY = centerY + s * (baseX + letter.x) + c * (baseY + letter.y);
    const safeX = worldLowX <= worldHighX ? clamp(worldX, worldLowX, worldHighX) : (area.left + area.right) / 2;
    const safeY = worldLowY <= worldHighY ? clamp(worldY, worldLowY, worldHighY) : (area.top + area.bottom) / 2;
    letter.x += c * (safeX - worldX) + s * (safeY - worldY);
    letter.y += -s * (safeX - worldX) + c * (safeY - worldY);
    if ((previousX - letter.x) * letter.vx > 0) letter.vx = 0;
    if ((previousY - letter.y) * letter.vy > 0) letter.vy = 0;
  }

  function setState() {
    heading.dataset.letterState = !motion ? 'paused' : letters.some(letter => letter.awake) ? 'scattered' : 'intact';
  }

  function notify(source, strength, direction, force = false) {
    heading.dataset.letterInteraction = source;
    const now = performance.now();
    if (force || now - lastNotice >= 500) {
      lastNotice = now;
      onInteract(source, strength, direction);
    }
    requestFrame();
  }

  function scatter(source = 'keyboard', direction = 0) {
    if (!canInteract()) return false;
    scatterCount++;
    const middle = (letters.length - 1) / 2;
    for (const letter of letters) {
      const lane = middle ? (letter.index - middle) / middle : 0;
      const variation = Math.sin(letter.index * 2.17 + scatterCount * .73);
      letter.awake = true;
      letter.vx = clamp(letter.vx + fontSize * (lane * .52 + variation * .09 + direction * .12), -fontSize * .8, fontSize * .8);
      letter.vy = clamp(letter.vy - fontSize * (.76 + .38 * (variation * .5 + .5)), -fontSize * 1.3, fontSize * .4);
      letter.spin = clamp(letter.spin + lane * 26 + variation * 7, -36, 36);
    }
    setState();
    notify(source, 1, direction || 1, true);
    return true;
  }

  function pointerMove(event) {
    if (event.pointerType === 'touch' || event.buttons || !canInteract()) return;
    if (event.target.closest?.('a,button,input,select,textarea,summary')) return;
    if (Math.hypot(event.clientX - lastHoverX, event.clientY - lastHoverY) < 5) return;
    lastHoverX = event.clientX; lastHoverY = event.clientY;
    const point = localPoint(event.clientX, event.clientY);
    let closest = null, nearest = Infinity;
    for (const letter of letters) {
      const dx = letter.left + letter.width / 2 + letter.x - point.x;
      const dy = letter.top + letter.height / 2 + letter.y - point.y;
      const distance = Math.hypot(dx, dy);
      if (distance < nearest) { closest = letter; nearest = distance; }
    }
    const now = performance.now();
    if (!closest || now - closest.lastHover < 220 || nearest > fontSize * .85) return;
    const dx = closest.left + closest.width / 2 + closest.x - point.x;
    const dy = closest.top + closest.height / 2 + closest.y - point.y;
    const edgeDistance = Math.hypot(Math.max(0, Math.abs(dx) - closest.width / 2), Math.max(0, Math.abs(dy) - closest.height / 2));
    if (edgeDistance > fontSize * .12) return;
    closest.lastHover = now; closest.awake = true;
    const length = Math.max(10, Math.hypot(dx, dy));
    const direction = dx < 0 ? -1 : 1;
    closest.vx = clamp(closest.vx + (dx / length || direction * .35) * fontSize * .16, -fontSize * .65, fontSize * .65);
    closest.vy = clamp(closest.vy + Math.min(-.25, dy / length) * fontSize * .18, -fontSize, fontSize * .25);
    closest.spin = clamp(closest.spin + direction * 8, -30, 30);
    setState();
    notify('pointer', .55, direction);
  }

  listen(heading, 'click', event => {
    if (event.button > 0 || !byElement.has(event.target.closest?.('.hero-letter'))) return;
    scatter(event.pointerType === 'touch' ? 'touch' : 'pointer');
  });
  listen(surface, 'pointermove', pointerMove, {passive: true});
  listen(heading, 'dragstart', event => event.preventDefault());
  listen(heading, 'keydown', event => {
    if (event.target !== heading || event.repeat || !canInteract()) return;
    const keys = ['Enter', ' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
    if (!keys.includes(event.key)) return;
    event.preventDefault(); event.stopPropagation();
    const direction = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    scatter('keyboard', direction);
  });

  return {
    measure({bounds, area, size: nextSize = 1} = {}) {
      if (destroyed || !bounds || !area || !(bounds.width > 0 && bounds.height > 0)) return;
      const values = [bounds.left, bounds.top, bounds.width, bounds.height, area.left, area.right, area.top, area.bottom];
      if (!values.every(Number.isFinite) || area.right <= area.left || area.bottom <= area.top) return;
      const nextFont = parseFloat(getComputedStyle(heading).fontSize) || bounds.height;
      const ratio = metrics ? nextFont / fontSize : 1;
      fontSize = nextFont;
      size = clamp(finite(nextSize, 1), .4, 1);
      metrics = {bounds: {...bounds}, area: {...area}};
      for (const letter of letters) {
        letter.left = letter.element.offsetLeft;
        letter.top = letter.element.offsetTop;
        letter.width = letter.element.offsetWidth;
        letter.height = letter.element.offsetHeight;
        letter.x *= ratio; letter.y *= ratio; letter.vx *= ratio; letter.vy *= ratio;
      }
      requestFrame();
    },
    step(elapsed, nextPose) {
      if (destroyed) return;
      rememberPose(nextPose);
      if (!canInteract()) return;
      const dt = clamp(finite(elapsed), 0, .05);
      time += dt;
      const damping = Math.exp(-2.6 * dt), angularDamping = Math.exp(-3 * dt);
      for (const letter of letters) {
        if (letter.awake) {
          const phase = letter.index * 1.37;
          const driftX = .65 * size * Math.sin(time * .29 + phase);
          const driftY = .45 * size * Math.cos(time * .23 + phase + .8);
          letter.vx = letter.vx * damping + driftX * (1 - damping);
          letter.vy = letter.vy * damping + driftY * (1 - damping);
          letter.spin = letter.spin * angularDamping + .13 * Math.sin(time * .37 + phase) * (1 - angularDamping);
          letter.x += letter.vx * dt; letter.y += letter.vy * dt;
          const nextRotation = letter.rotation + letter.spin * dt;
          letter.rotation = clamp(nextRotation, -12, 12);
          if (letter.rotation !== nextRotation) letter.spin = 0;
        }
        constrain(letter);
      }
    },
    paint(nextPose) {
      if (destroyed || !metrics) return;
      rememberPose(nextPose);
      for (const letter of letters) {
        constrain(letter);
        letter.element.style.transform = `translate3d(${letter.x.toFixed(3)}px,${letter.y.toFixed(3)}px,0) rotate(${letter.rotation.toFixed(3)}deg)`;
        letter.element.dataset.letterX = letter.x.toFixed(3);
        letter.element.dataset.letterY = letter.y.toFixed(3);
        letter.element.dataset.letterRotation = letter.rotation.toFixed(3);
      }
      setState();
    },
    setMotion(enabled) {
      if (destroyed) return;
      motion = Boolean(enabled);
      setState();
      if (canInteract()) requestFrame();
    },
    scatter,
    scrollImpulse(strength = .5, direction = 1) {
      if (!canInteract()) return false;
      const force = clamp(finite(strength, .5), 0, 1);
      const sign = direction < 0 ? -1 : 1;
      for (const letter of letters) {
        letter.awake = true;
        const weight = .7 + letter.index / Math.max(1, letters.length - 1) * .3;
        letter.vx = clamp(letter.vx + sign * fontSize * .075 * force * weight, -fontSize * .65, fontSize * .65);
        letter.vy = clamp(letter.vy - fontSize * .12 * force * weight, -fontSize, fontSize * .25);
        letter.spin = clamp(letter.spin + sign * 6 * force * weight, -30, 30);
      }
      heading.dataset.letterInteraction = 'scroll';
      setState(); requestFrame();
      return true;
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      controller.abort();
      heading.replaceChildren(...originalChildren);
      if (originalState === null) delete heading.dataset.letterState;
      else heading.setAttribute('data-letter-state', originalState);
      if (originalInteraction === null) delete heading.dataset.letterInteraction;
      else heading.setAttribute('data-letter-interaction', originalInteraction);
    },
  };
}
