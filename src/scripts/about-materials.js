import {
  ShaderMount, getShaderColorFromString, getShaderNoiseTexture,
  grainGradientFragmentShader, GrainGradientShapes,
  metaballsFragmentShader, paperTextureFragmentShader,
  halftoneDotsFragmentShader, HalftoneDotsTypes, HalftoneDotsGrids,
} from '@paper-design/shaders';

const color = getShaderColorFromString;
const BLUE = '#2F57D8', PAPER = '#F6F3EA', TAN = '#B09469', GRAY = '#919090', INK = '#3E3D3F';
const sizing = { u_fit: 1, u_scale: 1, u_rotation: 0, u_offsetX: 0, u_offsetY: 0,
  u_originX: .5, u_originY: .5, u_worldWidth: 0, u_worldHeight: 0 };

function loaded(image) {
  if (!image) return Promise.reject(new Error('An About material image is missing.'));
  if (image.complete && image.naturalWidth) return image.decode?.().catch(() => {}) || Promise.resolve();
  return new Promise((resolve, reject) => {
    function clean() { image.removeEventListener('load', success); image.removeEventListener('error', failure); }
    function success() { clean(); resolve(); }
    function failure() { clean(); reject(new Error('An About material image could not be loaded.')); }
    image.addEventListener('load', success, { once: true });
    image.addEventListener('error', failure, { once: true });
    if (image.complete && !image.naturalWidth) failure();
  });
}

/** Paper's five material shaders arranged as one editorial collage. */
export function mountAboutMaterials(root, { motion = true, onAvailabilityChange } = {}) {
  if (!root) return null;
  const hosts = [...root.querySelectorAll('[data-about-material]')];
  if (!hosts.length) return null;
  const pauseButton = root.querySelector('[data-about-pause]');
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  const entries = hosts.map(host => ({ host, kind: host.dataset.aboutMaterial,
    mount: null, visible: false, loading: false, failed: false, ready: false,
    speed: 0, budget: 0, frames: [], contextLost: null }));
  let enabled = Boolean(motion), destroyed = false, pageActive = true, noisePromise, available = false;

  function noiseTexture() {
    if (!noisePromise) noisePromise = (async () => {
      const image = getShaderNoiseTexture();
      await loaded(image);
      return image;
    })();
    return noisePromise;
  }
  function budgetFor(host) {
    const bounds = host.getBoundingClientRect();
    // The pasted photograph is rotated in CSS. Its transformed bounding box
    // must not inflate the shader's pixel budget beyond its actual panel size.
    const width = host.clientWidth || bounds.width;
    const height = host.clientHeight || bounds.height;
    return Math.max(1, Math.floor(Math.min(400000, width * height * 2.25)));
  }
  function shouldMove(entry) {
    return enabled && !preference.matches && entry.visible && pageActive && !document.hidden && entry.ready;
  }
  function sync() {
    root.dataset.motion = enabled && !preference.matches ? 'on' : 'off';
    const nextAvailability = entries.some(entry => entry.ready && entry.speed > 0);
    if (onAvailabilityChange) {
      if (available !== nextAvailability) onAvailabilityChange(nextAvailability);
    } else if (pauseButton) pauseButton.hidden = preference.matches || !nextAvailability;
    available = nextAvailability;
    for (const entry of entries) {
      const active = shouldMove(entry) && entry.speed > 0;
      entry.mount?.setSpeed(active ? entry.speed : 0);
      entry.host.dataset.motion = active ? 'on' : 'off';
    }
  }
  function disposeEntry(entry) {
    for (const frame of entry.frames) cancelAnimationFrame(frame);
    entry.frames.length = 0;
    const canvas = entry.mount?.canvasElement;
    if (canvas && entry.contextLost) canvas.removeEventListener('webglcontextlost', entry.contextLost);
    entry.contextLost = null;
    entry.mount?.dispose();
    entry.mount = null;
    entry.ready = false;
    delete entry.host.dataset.ready;
    entry.host.dataset.renderer = 'fallback';
    entry.host.dataset.motion = 'off';
  }
  function fallback(entry, error) {
    entry.failed = true;
    disposeEntry(entry);
    sync();
    if (error) console.warn(`About ${entry.kind} is using its static material.`, error);
  }
  async function recipe(entry) {
    if (entry.kind === 'halftone') {
      const image = entry.host.querySelector('img');
      if (image) image.loading = 'eager';
      await loaded(image);
      return {
        shader: halftoneDotsFragmentShader, speed: 0, frame: 0,
        uniforms: { ...sizing, u_fit: 2, u_image: image,
          u_colorFront: color(BLUE), u_colorBack: color(PAPER),
          u_size: .5, u_radius: 1.25, u_contrast: .6, u_originalColors: false,
          u_inverted: false, u_grainMixer: .22, u_grainOverlay: .16, u_grainSize: .5,
          u_grid: HalftoneDotsGrids.hex, u_type: HalftoneDotsTypes.classic },
      };
    }
    const noise = await noiseTexture();
    if (entry.kind === 'paper') {
      const image = entry.host.querySelector('img');
      if (image) image.loading = 'eager';
      await loaded(image);
      return {
        shader: paperTextureFragmentShader, speed: 0, frame: 0, mipmaps: ['u_image'],
        uniforms: { ...sizing, u_fit: 2, u_image: image, u_isImage: true,
          u_colorBack: color(PAPER), u_colorPaper: color(PAPER), u_colorShadow: color(GRAY),
          u_blending: .75, u_distortion: .08, u_clip: true, u_angle: 300, u_seed: 4,
          u_roughness: .48, u_roughnessSize: .5, u_roughnessRows: 0,
          u_fiber: .28, u_fiberSize: .5, u_folds: 0, u_foldSizeX: 1, u_foldSizeY: 1,
          u_foldOffsetX: 0, u_foldOffsetY: 0, u_wrinkles: 0, u_wrinkleSize: .65,
          u_crumples: 0, u_crumpleCount: 6, u_drops: .15, u_noiseTexture: noise },
      };
    }
    if (entry.kind === 'drops') return {
      shader: metaballsFragmentShader, speed: .11, frame: 2300,
      uniforms: { ...sizing, u_colorBack: color(PAPER), u_colors: [color(BLUE)],
        u_colorsCount: 1, u_count: 7, u_size: .28, u_noiseTexture: noise },
    };
    if (entry.kind === 'gradient' || entry.kind === 'ink') {
      const isInk = entry.kind === 'ink';
      const colors = (isInk ? [INK, TAN, PAPER] : [TAN, PAPER, BLUE]).map(value => color(value));
      return {
        shader: grainGradientFragmentShader, speed: isInk ? .055 : .10, frame: isInk ? 2100 : 4700,
        uniforms: { ...sizing, u_fit: 0, u_scale: isInk ? 1.25 : 1,
          u_rotation: isInk ? 10 : 25, u_colorBack: color(isInk ? PAPER : INK),
          u_colors: colors, u_colorsCount: colors.length,
          u_softness: isInk ? .07 : .25, u_intensity: .15, u_noise: isInk ? .57 : .45,
          u_shape: isInk ? GrainGradientShapes.truchet : GrainGradientShapes.wave,
          u_noiseTexture: noise },
      };
    }
    throw new Error(`Unknown About material: ${entry.kind}`);
  }
  function verify(entry) {
    if (destroyed || !entry.mount) return;
    try {
      // The public frame setter draws once at speed zero. Inspect the linked
      // program after ResizeObserver has provided the actual panel dimensions.
      const mount = entry.mount;
      mount.setSpeed(0);
      mount.setFrame(mount.getCurrentFrame());
      const canvas = mount.canvasElement;
      const gl = canvas.getContext('webgl2');
      const program = gl?.getParameter(gl.CURRENT_PROGRAM);
      const resolution = program && gl.getUniform(program, gl.getUniformLocation(program, 'u_resolution'));
      if (!program || !gl.getProgramParameter(program, gl.LINK_STATUS) ||
          !resolution || resolution[0] <= 0 || resolution[1] <= 0 || gl.getError() !== gl.NO_ERROR) {
        throw new Error('The material shader did not produce its first frame.');
      }
      entry.ready = true;
      entry.host.dataset.ready = 'true';
      entry.host.dataset.renderer = 'paper-webgl2';
      sync();
    } catch (error) { fallback(entry, error); }
  }
  async function mountEntry(entry) {
    if (destroyed || entry.mount || entry.loading || entry.failed) return;
    entry.loading = true;
    const existing = new Set(entry.host.querySelectorAll('canvas'));
    try {
      const material = await recipe(entry);
      if (destroyed) return;
      entry.speed = material.speed;
      entry.budget = budgetFor(entry.host);
      entry.mount = new ShaderMount(entry.host, material.shader, material.uniforms,
        { alpha: true, preserveDrawingBuffer: false, antialias: false, powerPreference: 'low-power' },
        0, material.frame, .5, entry.budget, material.mipmaps || []);
      const canvas = entry.mount.canvasElement;
      canvas.classList.add('about-material-canvas');
      canvas.setAttribute('aria-hidden', 'true');
      entry.contextLost = event => { event.preventDefault(); fallback(entry); };
      canvas.addEventListener('webglcontextlost', entry.contextLost);
      entry.frames.push(requestAnimationFrame(() => {
        if (!destroyed && entry.mount) entry.frames.push(requestAnimationFrame(() => verify(entry)));
      }));
    } catch (error) {
      // ShaderMount appends its canvas before context allocation can fail.
      for (const canvas of entry.host.querySelectorAll('canvas')) if (!existing.has(canvas)) {
        // A later compile/initialization exception can leave an allocated
        // context even though the constructor never returned an instance.
        if (!entry.mount) {
          try { canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext(); } catch {}
        }
        canvas.remove();
      }
      fallback(entry, error);
    } finally { entry.loading = false; }
  }

  const visibility = new IntersectionObserver(records => {
    for (const record of records) {
      const entry = entries.find(item => item.host === record.target);
      if (!entry) continue;
      entry.visible = record.isIntersecting;
      if (entry.visible) mountEntry(entry);
    }
    sync();
  }, { rootMargin: '100px 0px', threshold: 0 });
  const resize = new ResizeObserver(records => {
    for (const record of records) {
      const entry = entries.find(item => item.host === record.target);
      if (!entry?.mount) continue;
      const budget = budgetFor(entry.host);
      if (budget !== entry.budget) { entry.budget = budget; entry.mount.setMaxPixelCount(budget); }
    }
  });
  for (const entry of entries) {
    entry.host.dataset.renderer = 'fallback';
    visibility.observe(entry.host);
    resize.observe(entry.host);
  }
  const pageHide = () => { pageActive = false; sync(); };
  const pageShow = () => { pageActive = true; sync(); };
  preference.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('pagehide', pageHide);
  window.addEventListener('pageshow', pageShow);
  sync();
  return {
    setMotion(value) { enabled = Boolean(value); sync(); },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      visibility.disconnect(); resize.disconnect();
      preference.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('pagehide', pageHide);
      window.removeEventListener('pageshow', pageShow);
      entries.forEach(disposeEntry);
      if (onAvailabilityChange) onAvailabilityChange(false);
      else if (pauseButton) pauseButton.hidden = true;
      delete root.dataset.motion;
    },
  };
}
