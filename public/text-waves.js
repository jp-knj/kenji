/** Water-like text effects; the Hero name keeps drifting between gestures. */
import { createHeroTypeDrift } from './hero-type-drift.js';
import { mountHeroLetters } from './hero-letters.js';
const SVG_NS = 'http://www.w3.org/2000/svg';
let waveId = 0;

export function mountTextWaves() {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const controller = new AbortController();
  const active = new Map();
  const targets = new Set();
  const armedHeadings = new Set();
  const pendingPageHeadings = new Set();
  const heroHeading = document.querySelector('#hero-heading');
  const hero = heroHeading?.closest('.hero');
  const heroDrift = heroHeading ? createHeroTypeDrift() : null;
  const heroOriginalTransform = heroHeading?.style.transform || '';
  const heroOriginalFilter = heroHeading?.style.filter || '';
  let heroLastFrame = 0, heroEffectTilt = 0;
  let heroVisible = false, heroMotion = true, heroBounds = null;
  let lastHeroPulse = -Infinity;
  let previousScroll = scrollY, scrollTravel = 0;
  let raf = 0, lastFrame = 0;
  const heroLetters = heroHeading ? mountHeroLetters(heroHeading, {
    isActive: canDrift,
    onInteract: pulseHero,
    requestFrame,
  }) : null;

  const activeObserver = new IntersectionObserver(entries => {
    for (const entry of entries) if (!entry.isIntersecting && active.has(entry.target)) finish(entry.target);
  }, {threshold: 0});

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.classList.add('text-wave-filters');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const defs = document.createElementNS(SVG_NS, 'defs');
  svg.append(defs);
  document.body.append(svg);

  function primitive(name, attributes) {
    const node = document.createElementNS(SVG_NS, name);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    return node;
  }

  function makeFilter(element) {
    const id = `text-water-${++waveId}`;
    const filter = primitive('filter', {
      id, x: '-12%', y: '-40%', width: '124%', height: '180%',
      'color-interpolation-filters': 'sRGB',
    });
    if (element === heroHeading && heroBounds) {
      // Displaced letters still refract, including when dragged above the line.
      // Bound the offscreen filter to the Hero instead of the initial word box.
      const surface = hero.getBoundingClientRect();
      const x = surface.left - heroBounds.left - 100;
      const y = surface.top + scrollY - heroBounds.top - 100;
      filter.setAttribute('x', `${x / heroBounds.width * 100}%`);
      filter.setAttribute('y', `${y / heroBounds.height * 100}%`);
      filter.setAttribute('width', `${(surface.width + 200) / heroBounds.width * 100}%`);
      filter.setAttribute('height', `${(surface.height + 200) / heroBounds.height * 100}%`);
    }
    // Broad, stationary refraction keeps the letter shapes readable.
    const noise = primitive('feTurbulence', {
      type: 'fractalNoise', baseFrequency: '.0025 .004', numOctaves: '1',
      seed: '8', result: 'water',
    });
    const displacement = primitive('feDisplacementMap', {
      in: 'SourceGraphic', in2: 'water', scale: '0',
      xChannelSelector: 'R', yChannelSelector: 'G',
    });
    filter.append(noise, displacement);
    defs.append(filter);
    return {id, filter, displacement};
  }

  function canDrift() {
    return Boolean(heroDrift && heroBounds && heroVisible && heroMotion && !reduced.matches && !document.hidden && !transitionBusy());
  }

  function hasWork() {
    return canDrift() || [...active.values()].some(item => item.pausedAt === null);
  }

  function requestFrame() {
    if (!raf && !controller.signal.aborted && !reduced.matches && !document.hidden && hasWork()) raf = requestAnimationFrame(frame);
  }

  function paintHero() {
    if (!heroHeading || !heroDrift) return;
    const { x, y, time, tilt } = heroDrift.state;
    const rotation = tilt + heroEffectTilt;
    const prefix = heroOriginalTransform && heroOriginalTransform !== 'none' ? `${heroOriginalTransform} ` : '';
    heroHeading.style.transform = `${prefix}translate3d(${x.toFixed(3)}px,${y.toFixed(3)}px,0) rotate(${rotation.toFixed(3)}deg)`;
    heroHeading.dataset.waveX = x.toFixed(3);
    heroHeading.dataset.waveY = y.toFixed(3);
    heroHeading.dataset.waveDriftTime = time.toFixed(3);
    heroHeading.dataset.waveTilt = rotation.toFixed(3);
    heroHeading.classList.toggle('is-floating', canDrift());
    heroLetters?.paint({ x, y, tilt: rotation });
  }

  function finish(element, state = 'settled') {
    pendingPageHeadings.delete(element);
    activeObserver.unobserve(element);
    const item = active.get(element);
    if (item) {
      if (element !== heroHeading) element.style.transform = item.originalTransform;
      element.style.filter = item.originalFilter;
      item.effect?.filter.remove();
      active.delete(element);
    }
    element.classList.remove('is-rippling');
    element.dataset.waveState = state;
    if (element === heroHeading) {
      heroEffectTilt = 0;
      element.dataset.waveImpulses = '0';
      element.dataset.waveRefraction = '0';
      if (state === 'settled' && canDrift()) element.dataset.waveState = 'floating';
      paintHero();
    }
  }

  function paint(item, progress, now) {
    // One slow swell: lean and return without reversing the tilt or moving
    // the text's center. Refraction follows the same two-second rhythm.
    const swell = item.entrance ? Math.sin(Math.PI * progress) ** 2 : 0;
    let tilt = item.tilt * swell;
    let refraction = item.amplitude * swell;
    for (const impulse of item.impulses) {
      const phase = Math.min(1, Math.max(0, (now - impulse.start) / item.duration));
      const wave = Math.sin(Math.PI * phase) ** 2;
      tilt += impulse.tilt * wave;
      refraction += impulse.amplitude * wave;
    }
    if (item.element === heroHeading) {
      // Overlapping gestures stay soft rather than increasing without limit.
      tilt = 1.1 * Math.tanh(tilt / 1.1);
      const limit = Math.min(16, item.fontSize * .09);
      refraction = limit * Math.tanh(refraction / limit);
      item.element.dataset.waveImpulses = String(item.impulses.length);
      item.element.dataset.waveRefraction = refraction.toFixed(3);
      heroEffectTilt = tilt;
      paintHero();
    } else {
      item.element.style.transform = `rotate(${tilt.toFixed(3)}deg)`;
    }
    item.effect?.displacement.setAttribute('scale', refraction.toFixed(3));
  }

  function frame(now) {
    raf = 0;
    if (document.hidden || reduced.matches) { settleAll(); return; }
    if (now - lastFrame < 1000 / 30) { raf = requestAnimationFrame(frame); return; }
    lastFrame = now;
    if (canDrift()) {
      const dt = heroLastFrame ? (now - heroLastFrame) / 1000 : 0;
      if (!heroLetters?.isDragging) heroDrift.step(dt);
      heroLetters?.step(dt, {
        x: heroDrift.state.x, y: heroDrift.state.y,
        tilt: heroDrift.state.tilt + heroEffectTilt,
      });
      heroLastFrame = now;
    } else heroLastFrame = 0;
    for (const [element, item] of active) {
      if (item.pausedAt !== null) continue;
      const progress = Math.min(1, (now - item.start) / item.duration);
      item.impulses = item.impulses.filter(impulse => now - impulse.start < item.duration);
      if (progress >= 1 && !item.impulses.length) finish(element);
      else paint(item, progress, now);
    }
    if (canDrift() && !active.has(heroHeading)) {
      heroHeading.dataset.waveState = 'floating';
      paintHero();
    }
    requestFrame();
  }

  function ripple(element, entrance = true) {
    if (controller.signal.aborted) return;
    targets.add(element);
    element.classList.add('water-text');
    pendingPageHeadings.delete(element);
    if (active.has(element)) finish(element);
    if (reduced.matches || document.hidden) { finish(element, reduced.matches ? 'reduced' : 'settled'); return; }
    if (isPageHeading(element) && transitionBusy()) {
      if (element.dataset.waveManual !== undefined) { finish(element); return; }
      deferPageHeading(element);
      return;
    }
    if (element === heroHeading && !heroMotion) { finish(element, 'paused'); return; }
    const heading = element.matches('h1,h2');
    const lead = element.matches('.japanese-lead,.hero-intro,.note-title,.process-name');
    const fontSize = parseFloat(getComputedStyle(element).fontSize) || 16;
    // Only large headings refract; smaller text keeps its original contours.
    const effect = heading ? makeFilter(element) : null;
    const item = {
      element, effect, start: performance.now(),
      duration: 2000,
      pausedAt: null,
      entrance, impulses: [], fontSize,
      amplitude: heading ? Math.min(4, fontSize * .035) : 0,
      tilt: heading ? .4 : lead ? .14 : .04,
      originalTransform: element === heroHeading ? heroOriginalTransform : element.style.transform,
      originalFilter: element.style.filter,
    };
    active.set(element, item);
    element.classList.add('is-rippling');
    element.dataset.waveState = 'rippling';
    element.dataset.waveDuration = String(item.duration);
    if (effect) element.style.filter = `url(#${effect.id})`;
    paint(item, 0, item.start);
    if (!heading) activeObserver.observe(element);
    requestFrame();
  }

  function settleAll() {
    cancelAnimationFrame(raf); raf = 0; lastFrame = 0;
    heroLastFrame = 0;
    heroLetters?.setMotion(false);
    for (const element of active.keys()) finish(element, reduced.matches ? 'reduced' : 'settled');
    if (heroHeading) finish(heroHeading, reduced.matches ? 'reduced' : heroMotion ? 'settled' : 'paused');
  }

  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) {
      observer.unobserve(entry.target);
      ripple(entry.target);
    }
  }, {threshold: .12, rootMargin: '0px 0px -6% 0px'});

  // Headings replay on a new visit, after leaving the viewport completely.
  // Separate enter/exit thresholds avoid repeated starts near the edge.
  const headingObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.target === heroHeading) {
        heroVisible = entry.isIntersecting && entry.intersectionRatio >= .12;
        if (!heroVisible) { scrollTravel = 0; heroLastFrame = 0; heroHeading.classList.remove('is-floating'); }
        heroLetters?.setMotion(canDrift());
      }
      if (!entry.isIntersecting) {
        finish(entry.target, 'ready');
        armedHeadings.add(entry.target);
      } else if (entry.intersectionRatio >= .12 && armedHeadings.delete(entry.target)) {
        ripple(entry.target);
      }
    }
    requestFrame();
  }, {threshold: [0, .12]});

  function observe(element) {
    targets.add(element);
    element.classList.add('water-text');
    element.dataset.waveState = 'ready';
    if (element.matches('h1,h2')) {
      armedHeadings.add(element);
      headingObserver.observe(element);
    } else observer.observe(element);
  }

  document.querySelectorAll('h1,h2,.hero-intro,.reveal p:not(.eyebrow),.reveal .note-title,.reveal .process-name')
    .forEach(element => { if (!element.closest('.process-body') && element.dataset.waveManual === undefined) observe(element); });

  function isPageHeading(element) {
    return element.matches('h1,h2');
  }

  function transitionBusy(state = document.documentElement.dataset.vtState) {
    return state === 'entering' || state === 'active' || state === 'leaving';
  }

  function deferPageHeading(element) {
    // Every page heading waits for the same root reveal. Hero drift and
    // per-letter positions are held in place rather than reset.
    finish(element, 'transition-pending');
    pendingPageHeadings.add(element);
  }

  function flushPageHeadings() {
    if (controller.signal.aborted || transitionBusy() || document.hidden) return;
    for (const element of [...pendingPageHeadings]) {
      pendingPageHeadings.delete(element);
      if (!element.isConnected) continue;
      if (reduced.matches) { finish(element, 'reduced'); continue; }
      const box = element.getBoundingClientRect();
      const width = Math.max(0, Math.min(innerWidth, box.right) - Math.max(0, box.left));
      const height = Math.max(0, Math.min(innerHeight, box.bottom) - Math.max(0, box.top));
      const visible = box.width > 0 && box.height > 0 && width * height / (box.width * box.height) >= .12;
      if (visible) {
        armedHeadings.delete(element);
        ripple(element);
      } else {
        finish(element, 'ready');
        armedHeadings.add(element);
      }
    }
  }

  addEventListener('siteviewtransitionstatechange', event => {
    const state = event.detail?.state ?? document.documentElement.dataset.vtState;
    if (transitionBusy(state)) {
      heroLastFrame = 0;
      heroLetters?.setMotion(false);
      for (const element of [...active.keys()]) if (isPageHeading(element)) {
        if (element.dataset.waveManual !== undefined) finish(element);
        else deferPageHeading(element);
      }
    } else {
      // Includes initial/unsupported: a restored page may have no transition.
      flushPageHeadings();
      heroLetters?.setMotion(canDrift());
      requestFrame();
    }
  }, {signal: controller.signal});
  addEventListener('pageshow', event => {
    if (!event.persisted) return;
    // A BFCache restore need not cross an IntersectionObserver threshold.
    // Revisit page headings once, after any incoming transition has ended.
    for (const element of targets) if (isPageHeading(element) && element.dataset.waveManual === undefined) deferPageHeading(element);
    flushPageHeadings();
  }, {signal: controller.signal});

  function refreshHeroBounds() {
    if (!heroHeading || controller.signal.aborted) return;
    const rect = heroHeading.getBoundingClientRect();
    // Remove the current translation from the measured center. A resize or
    // font update must not add the existing drift to the layout origin again.
    const width = heroHeading.offsetWidth, height = heroHeading.offsetHeight;
    heroBounds = {
      left: rect.left + (rect.width - width) / 2 - heroDrift.state.x,
      top: rect.top + scrollY + (rect.height - height) / 2 - heroDrift.state.y,
      width, height,
    };
    const surface = hero.getBoundingClientRect();
    const bottom = hero.querySelector('.hero-bottom').getBoundingClientRect();
    const header = document.querySelector('.site-header')?.getBoundingClientRect();
    const topEdge = surface.top + Math.max(0, header?.bottom ?? 0);
    const size = Math.min(1, Math.max(.45, parseFloat(getComputedStyle(heroHeading).fontSize) / 200));
    const gutter = Math.max(12, 20 * size);
    const limits = {
      minX: -Math.max(0, Math.min(40 * size, heroBounds.left - surface.left - gutter)),
      maxX: Math.max(0, Math.min(72 * size, surface.right - heroBounds.left - width - gutter)),
      minY: -Math.max(0, Math.min(60 * size, heroBounds.top - topEdge - scrollY - 24)),
      maxY: Math.max(0, Math.min(14 * size, bottom.top + scrollY - heroBounds.top - height - Math.max(14, 18 * size))),
    };
    heroDrift.setBounds(limits, size);
    heroLetters?.measure({
      bounds: heroBounds,
      area: {
        left: surface.left + gutter,
        right: surface.right - gutter,
        top: topEdge + scrollY + 24,
        bottom: bottom.top + scrollY - Math.max(14, 18 * size),
      },
      size,
    });
    heroLetters?.setMotion(canDrift());
    heroHeading.dataset.waveBounds = JSON.stringify(limits);
    paintHero();
    requestFrame();
  }

  function pulseHero(source, strength, direction) {
    if (!heroHeading || !heroVisible || !heroMotion || reduced.matches || document.hidden) return false;
    const now = performance.now();
    // Each input adds a complete swell. Never reset an animation mid-gesture.
    if (now - lastHeroPulse < 500) return false;
    let item = active.get(heroHeading);
    if (!item) { ripple(heroHeading, false); item = active.get(heroHeading); }
    if (!item) return false;
    item.impulses = item.impulses.filter(impulse => now - impulse.start < item.duration);
    if (item.impulses.length >= 4) return false;
    lastHeroPulse = now;
    heroDrift.impulse(source, strength, direction);
    item.impulses.push({
      start: now,
      amplitude: Math.min(12, item.fontSize * .07) * (.55 + strength * .45),
      tilt: direction * (.45 + strength * .4),
    });
    heroHeading.dataset.waveInput = source;
    heroHeading.dataset.waveImpulses = String(item.impulses.length);
    requestFrame();
    return true;
  }

  const heroResize = heroHeading ? new ResizeObserver(refreshHeroBounds) : null;
  if (hero && heroHeading) {
    heroResize.observe(heroHeading);
    heroResize.observe(hero);
    refreshHeroBounds();
    document.fonts?.ready.then(refreshHeroBounds);
    addEventListener('resize', refreshHeroBounds, {passive: true, signal: controller.signal});
    // The letter controller owns pointer input; the same events bubble to
    // the Hero's cloth field so a dragged glyph also disturbs the water.
    heroHeading.addEventListener('focus', () => pulseHero('keyboard', .75, 1), {signal: controller.signal});
    addEventListener('scroll', () => {
      const delta = scrollY - previousScroll;
      previousScroll = scrollY;
      if (!heroVisible || !heroMotion || reduced.matches || document.hidden) { scrollTravel = 0; return; }
      if (delta * scrollTravel < 0) scrollTravel = 0;
      scrollTravel = Math.max(-180, Math.min(180, scrollTravel + delta));
      const strength = Math.min(1, Math.abs(scrollTravel) / 120);
      const direction = Math.sign(scrollTravel);
      if (Math.abs(scrollTravel) >= 4 && pulseHero('scroll', strength, direction)) {
        heroLetters?.scrollImpulse(strength, direction);
        scrollTravel = 0;
      }
    }, {passive: true, signal: controller.signal});
  }

  // Accordion copy gets the same small wave each time it is opened.
  document.querySelectorAll('.process-list details').forEach(details => {
    const copy = [...details.querySelectorAll('.process-body p')];
    if (details.open) copy.forEach(observe);
    details.addEventListener('toggle', () => {
      for (const element of copy) {
        if (details.open) {
          const rect = element.getBoundingClientRect();
          if (rect.height && rect.bottom > 0 && rect.top < innerHeight) {
            observer.unobserve(element); ripple(element);
          } else observe(element);
        } else { observer.unobserve(element); finish(element); }
      }
    }, {signal: controller.signal});
  });

  reduced.addEventListener('change', () => {
    if (reduced.matches) {
      settleAll();
      for (const element of [...pendingPageHeadings]) finish(element, 'reduced');
    }
    else { heroLetters?.setMotion(canDrift()); requestFrame(); }
  }, {signal: controller.signal});
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) settleAll();
    else { heroLastFrame = 0; heroLetters?.setMotion(canDrift()); flushPageHeadings(); requestFrame(); }
  }, {signal: controller.signal});

  return {
    play(element) {
      if (!element || !element.isConnected || controller.signal.aborted) return;
      ripple(element);
      activeObserver.observe(element);
    },
    stop(element) {
      if (!element || controller.signal.aborted) return;
      finish(element);
      if (!hasWork()) { cancelAnimationFrame(raf); raf = 0; }
    },
    setHeroMotion(enabled) {
      heroMotion = Boolean(enabled);
      if (!heroHeading) return;
      heroLetters?.setMotion(canDrift());
      heroLastFrame = 0;
      const item = active.get(heroHeading);
      if (!heroMotion) {
        // Keep the rendered pose, including an unfinished two-second effect.
        if (item && item.pausedAt === null) item.pausedAt = performance.now();
        heroHeading.dataset.waveState = 'paused';
        heroHeading.classList.remove('is-floating', 'is-rippling');
        scrollTravel = 0;
        if (!hasWork()) { cancelAnimationFrame(raf); raf = 0; }
      } else {
        if (item && item.pausedAt !== null) {
          const delay = performance.now() - item.pausedAt;
          item.start += delay;
          item.impulses.forEach(impulse => { impulse.start += delay; });
          item.pausedAt = null;
          heroHeading.classList.add('is-rippling');
          heroHeading.dataset.waveState = 'rippling';
        }
        requestFrame();
      }
    },
    destroy() {
      settleAll(); observer.disconnect(); headingObserver.disconnect(); activeObserver.disconnect();
      heroResize?.disconnect();
      heroLetters?.destroy();
      armedHeadings.clear(); pendingPageHeadings.clear(); controller.abort(); svg.remove();
      targets.forEach(element => {
        element.classList.remove('water-text');
        delete element.dataset.waveState;
        delete element.dataset.waveDuration;
        delete element.dataset.waveInput;
        delete element.dataset.waveImpulses;
        delete element.dataset.waveTilt;
        delete element.dataset.waveRefraction;
      });
      if (heroHeading) {
        heroHeading.style.transform = heroOriginalTransform;
        heroHeading.style.filter = heroOriginalFilter;
        heroHeading.classList.remove('is-floating');
        ['waveX', 'waveY', 'waveDriftTime', 'waveBounds'].forEach(key => { delete heroHeading.dataset[key]; });
      }
    },
  };
}
