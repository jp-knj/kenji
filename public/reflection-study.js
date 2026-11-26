/* A single clock refracts reflected scenery and the ripples made on its surface. */
const FRAME_INTERVAL = 1000 / 30 - 0.4;
const RIPPLE_LIMIT = 8;
const RIPPLE_LIFETIME = 6;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

const VERTEX_SHADER = `
attribute vec2 a_position;
varying vec2 v_uv;
void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
  v_uv = vec2(a_position.x * .5 + .5, .5 - a_position.y * .5);
}`;

const FRAGMENT_SHADER = `
precision mediump float;
varying vec2 v_uv;
uniform vec2 u_resolution;
uniform float u_time;
uniform sampler2D u_image;
uniform vec2 u_size;
uniform vec4 u_ripples[8];

vec2 cover(vec2 uv, vec2 imageSize) {
  float viewportAspect = u_resolution.x / u_resolution.y;
  float imageAspect = imageSize.x / imageSize.y;
  vec2 crop = vec2(min(1.0, viewportAspect / imageAspect), min(1.0, imageAspect / viewportAspect));
  return clamp(.5 + (uv - .5) * crop, .002, .998);
}

void main() {
  float aspect = u_resolution.x / u_resolution.y;
  vec2 p = v_uv * vec2(aspect, 1.0);
  float slow = p.x * 8.0 + p.y * 12.0 - u_time * .52;
  float crossing = p.x * 13.0 - p.y * 9.0 + u_time * .37;
  float fine = p.y * 76.0 + sin(p.x * 7.0 + u_time * .23) * 1.9 - u_time * .81;
  vec2 slope = vec2(cos(slow) * .0047 + cos(crossing) * .0028,
                    cos(slow) * .0058 - cos(crossing) * .0022 + cos(fine) * .0008);
  float glint = cos(fine) * .004;
  for (int i = 0; i < 8; i++) {
    vec4 ripple = u_ripples[i];
    float age = max(0.0, u_time - ripple.z);
    vec2 offset = (v_uv - ripple.xy) * vec2(aspect, 1.0);
    float distance = length(offset);
    float front = distance - age * .145;
    float width = .027 + age * .005;
    float envelope = exp(-pow(front / width, 2.0)) * exp(-age * .48) * min(age * 8.0, 1.0);
    float wave = cos(front * 125.0) * envelope * ripple.w;
    slope += offset / max(distance, .001) * wave * .022;
    glint += wave * .04;
  }
  // The same cloud image fills the surface while its reflections breathe.
  float pool = 1.0 - smoothstep(.34, .82, length((v_uv - .5) * vec2(.95, 1.15)));
  vec2 drift = vec2(sin(u_time * .043) * .006, sin(u_time * .037) * .004);
  vec2 warped = v_uv + (slope / vec2(aspect, 1.0)) * 1.3 * (.25 + pool * .75) + drift;
  vec3 color = texture2D(u_image, cover(warped, u_size)).rgb;
  color += vec3(.77, .89, .95) * glint * pool;
  gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}`;

function webglRenderer(gl) {
  const shaders = [];
  let texture, size = [1, 1];
  let program, buffer;
  const release = () => {
    if (texture) gl.deleteTexture(texture);
    shaders.forEach(shader => gl.deleteShader(shader));
    if (buffer) gl.deleteBuffer(buffer);
    if (program) gl.deleteProgram(program);
  };
  try {
    const compile = (type, source) => {
      const shader = gl.createShader(type);
      if (!shader) throw new Error('Shader unavailable');
      shaders.push(shader);
      gl.shaderSource(shader, source); gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error('Shader compilation failed');
      return shader;
    };
    program = gl.createProgram();
    if (!program) throw new Error('Program unavailable');
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX_SHADER));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('Shader linking failed');
    gl.useProgram(program);
    buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(position); gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    const uniforms = Object.fromEntries(['resolution', 'time', 'ripples[0]', 'size']
      .map(name => [name, gl.getUniformLocation(program, `u_${name}`)]));
    texture = gl.createTexture();
    if (!texture) throw new Error('Texture unavailable');
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.uniform1i(gl.getUniformLocation(program, 'u_image'), 0);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    const rippleData = new Float32Array(RIPPLE_LIMIT * 4);
    let paints = 0;
    return {
      kind: 'webgl',
      setImage(image) {
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        if (gl.getError() !== gl.NO_ERROR) throw new Error('Texture upload failed');
        size = [image.naturalWidth, image.naturalHeight];
      },
      render({width, height, time, ripples}) {
        if (gl.isContextLost()) throw new Error('Context lost');
        gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
        gl.useProgram(program);
        gl.uniform2f(uniforms.resolution, width, height); gl.uniform1f(uniforms.time, time);
        gl.uniform2f(uniforms.size, ...size);
        rippleData.fill(0);
        ripples.forEach((ripple, index) => rippleData.set([ripple.x, ripple.y, ripple.born, ripple.strength], index * 4));
        gl.uniform4fv(uniforms['ripples[0]'], rippleData);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        if (paints++ % 30 === 0 && gl.getError() !== gl.NO_ERROR) throw new Error('Canvas draw failed');
      },
      destroy: release,
    };
  } catch (error) { release(); throw error; }
}

function canvasRenderer(canvas) {
  const context = canvas.getContext('2d', {alpha: false});
  if (!context) return null;
  let image;
  return {
    kind: 'canvas2d',
    setImage(value) { image = value; },
    render({width, height, dpr, time, ripples}) {
      if (!image) return;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.fillStyle = '#d9e8f3'; context.fillRect(0, 0, width, height);
      const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight) * 1.03;
      const sourceWidth = width / scale, sourceHeight = height / scale;
      const left = (image.naturalWidth - sourceWidth) / 2, top = (image.naturalHeight - sourceHeight) / 2;
      const stripHeight = Math.max(4, Math.ceil(height / 140));
      const drift = Math.sin(time * .043) * 1.1;
      for (let y = 0; y < height; y += stripHeight) {
        const h = Math.min(stripHeight, height - y), normalY = (y + h / 2) / height;
        let displacement = Math.sin(normalY * 10 - time * .52) * 3.8
          + Math.sin(normalY * 22 + time * .37) * 1.1 + drift;
        for (const ripple of ripples) {
          const age = time - ripple.born, front = Math.abs(normalY - ripple.y) - age * .145;
          displacement += Math.cos(front * 125) * Math.exp(-Math.pow(front / (.027 + age * .005), 2))
            * Math.exp(-age * .48) * ripple.strength * 4;
        }
        context.drawImage(image, left + displacement / scale, top + y / scale,
          sourceWidth, h / scale, 0, y, width, h + .5);
      }
      for (const ripple of ripples) {
        const age = time - ripple.born;
        context.beginPath();
        context.arc(ripple.x * width, ripple.y * height, Math.max(.1, age * height * .145), 0, Math.PI * 2);
        context.strokeStyle = `rgba(244,251,255,${Math.exp(-age * .65) * ripple.strength * .18})`;
        context.lineWidth = 1.2; context.stroke();
      }
    },
    destroy() { image = null; },
  };
}

export function mountReflectionStudy(root) {
  if (!root) return null;
  let canvas = root.querySelector('[data-reflection-canvas]');
  const surface = root.querySelector('[data-reflection-interaction]');
  const image = root.querySelector('[data-reflection-fallback]');
  if (!canvas || !surface || !image) return null;
  const controls = root.querySelector('[data-reflection-controls]');
  const hint = root.querySelector('[data-reflection-hint]');
  const help = root.querySelector('#reflection-help');
  const status = root.querySelector('[data-reflection-status]');
  const motionButton = root.querySelector('[data-reflection-motion]');
  const motionLabel = root.querySelector('[data-reflection-motion-label]');
  const abort = new AbortController(), options = {signal: abort.signal};
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const initialTabindex = surface.getAttribute('tabindex'), initialRole = surface.getAttribute('role');
  let renderer = null, destroyed = false, ready = false, loaded = false;
  let width = 0, height = 0, dpr = 1, raf = 0, lastStamp = null, time = 0, frames = 0;
  let visible = false, dirty = true, motion = !reduced.matches, explicitMotion = false;
  let lastInput = 'idle', error = '', ripples = [], lastPointer = null;

  function updateControls() {
    const label = motion ? '揺らぎを止める' : '揺らぎを再開する';
    if (controls) controls.hidden = !ready;
    if (hint) hint.hidden = !ready;
    if (help) help.hidden = !ready;
    if (motionButton) {
      motionButton.disabled = !ready;
      motionButton.setAttribute('aria-label', label);
      motionButton.setAttribute('aria-pressed', String(motion));
    }
    if (motionLabel) motionLabel.textContent = label;
    if (ready) { surface.setAttribute('tabindex', '0'); surface.setAttribute('role', 'group'); }
    else {
      if (initialTabindex === null) surface.removeAttribute('tabindex'); else surface.setAttribute('tabindex', initialTabindex);
      if (initialRole === null) surface.removeAttribute('role'); else surface.setAttribute('role', initialRole);
    }
    diagnose();
  }
  function diagnose() {
    const values = {
      reflectionRenderer: renderer?.kind || 'static', reflectionReady: String(ready),
      reflectionMotion: motion ? 'on' : 'off', reflectionFrames: String(frames),
      reflectionTime: time.toFixed(3), reflectionRipples: String(ripples.length),
      reflectionDpr: String(dpr), reflectionVisible: String(visible && !document.hidden),
      reflectionLastInput: lastInput, reflectionError: error,
    };
    for (const [key, value] of Object.entries(values)) if (root.dataset[key] !== value) root.dataset[key] = value;
  }
  const stop = () => { if (raf) cancelAnimationFrame(raf); raf = 0; lastStamp = null; };
  const canDraw = () => !destroyed && renderer && loaded && visible && !document.hidden && width > 0 && height > 0;
  const schedule = () => { if (!raf && canDraw() && (motion || dirty)) raf = requestAnimationFrame(frame); };
  const invalidate = () => { dirty = true; schedule(); };
  const replaceCanvas = () => {
    // A WebGL canvas cannot subsequently acquire a 2D context.
    const replacement = canvas.cloneNode(false); canvas.replaceWith(replacement); canvas = replacement;
    canvas.width = Math.max(1, Math.round(width * dpr)); canvas.height = Math.max(1, Math.round(height * dpr));
  };
  function useStatic(reason) {
    stop();
    try { renderer?.destroy(); } catch { /* A lost context may already be released. */ }
    renderer = null; ready = false; motion = false; error = reason;
    updateControls();
  }
  function useCanvas(reason) {
    stop(); ready = false; error = reason;
    try { renderer?.destroy(); } catch { /* A lost context may already be released. */ }
    renderer = null;
    try { replaceCanvas(); renderer = canvasRenderer(canvas); if (loaded) renderer?.setImage(image); }
    catch { renderer = null; }
    if (!renderer) motion = false;
    updateControls(); invalidate();
  }
  try {
    const gl = canvas.getContext('webgl', {alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power'});
    if (gl) {
      renderer = webglRenderer(gl);
      canvas.addEventListener('webglcontextlost', event => {
        event.preventDefault(); useCanvas('context-lost');
      }, options);
    } else renderer = canvasRenderer(canvas);
  } catch { useCanvas('webgl-unavailable'); }
  if (!renderer) motion = false;

  function frame(stamp) {
    raf = 0;
    if (!canDraw()) { lastStamp = null; return; }
    if (lastStamp !== null && stamp - lastStamp < FRAME_INTERVAL) { schedule(); return; }
    const delta = lastStamp === null ? 0 : Math.min(.067, (stamp - lastStamp) / 1000);
    lastStamp = stamp;
    if (motion) {
      time += delta;
      ripples = ripples.filter(ripple => time - ripple.born < RIPPLE_LIFETIME);
    }
    try {
      renderer.render({width, height, dpr, time, ripples});
      frames++; dirty = false;
      if (!ready) { ready = true; updateControls(); }
      diagnose();
    } catch {
      if (renderer?.kind === 'webgl') useCanvas('webgl-draw-failed');
      else useStatic('canvas-draw-failed');
    }
    schedule();
  }
  function setMotion(enabled, explicit = true) {
    if (destroyed) return false;
    if (explicit) explicitMotion = true;
    motion = Boolean(enabled && renderer && (!reduced.matches || explicitMotion));
    // Reset the timestamp on both pause and resume; wall time never advances a stopped surface.
    stop(); updateControls(); invalidate();
    return motion;
  }
  function pulse(x, y, strength = 1, source = 'pointer') {
    if (!motion || !ready || !visible || document.hidden) return;
    ripples.push({x: clamp(x, 0, 1), y: clamp(y, 0, 1), born: time, strength});
    if (ripples.length > RIPPLE_LIMIT) ripples.shift();
    lastInput = source; invalidate(); diagnose();
  }
  function pulseFromEvent(event, strength, source) {
    const rect = surface.getBoundingClientRect();
    if (rect.width && rect.height) pulse((event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height, strength, source);
  }
  surface.addEventListener('pointerdown', event => {
    if (event.button !== undefined && event.button !== 0) return;
    pulseFromEvent(event, 1, event.pointerType === 'touch' ? 'touch' : 'pointer');
  }, {...options, passive: true});
  surface.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch') return;
    const stamp = performance.now();
    if (lastPointer && (stamp - lastPointer.stamp < 170 || Math.hypot(event.clientX - lastPointer.x, event.clientY - lastPointer.y) < 18)) return;
    lastPointer = {x: event.clientX, y: event.clientY, stamp};
    pulseFromEvent(event, .34, 'wake');
  }, {...options, passive: true});
  surface.addEventListener('pointerleave', () => { lastPointer = null; }, options);
  surface.addEventListener('keydown', event => {
    if (event.target === surface && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault(); if (!event.repeat) pulse(.5, .58, 1.1, 'keyboard');
    }
  }, options);
  motionButton?.addEventListener('click', () => {
    setMotion(!motion);
    if (status) status.textContent = motion ? '水面の揺らぎを再開しました。' : '水面の揺らぎを止めました。';
  }, options);

  function resize() {
    const rect = surface.getBoundingClientRect();
    width = Math.round(rect.width); height = Math.round(rect.height);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const pixelWidth = Math.max(1, Math.round(width * dpr)), pixelHeight = Math.max(1, Math.round(height * dpr));
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth; canvas.height = pixelHeight;
    }
    if (!intersection) visible = rect.bottom > 0 && rect.top < window.innerHeight && rect.right > 0 && rect.left < window.innerWidth;
    diagnose(); invalidate();
  }
  let intersection = null, observer = null;
  const initialBounds = surface.getBoundingClientRect();
  visible = initialBounds.bottom > 0 && initialBounds.top < window.innerHeight && initialBounds.right > 0 && initialBounds.left < window.innerWidth;
  if (typeof IntersectionObserver !== 'undefined') {
    intersection = new IntersectionObserver(entries => {
      visible = entries.some(entry => entry.isIntersecting);
      if (!visible) stop(); else invalidate();
      diagnose();
    });
    intersection.observe(surface);
  } else window.addEventListener('scroll', resize, {...options, passive: true});
  if (typeof ResizeObserver !== 'undefined') { observer = new ResizeObserver(resize); observer.observe(surface); }
  window.addEventListener('resize', resize, {...options, passive: true});
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop(); else invalidate(); diagnose();
  }, options);
  reduced.addEventListener('change', () => { if (!explicitMotion) setMotion(!reduced.matches, false); }, options);
  function loadImage() {
    if (destroyed || !image.naturalWidth || !image.naturalHeight) return;
    loaded = true;
    try { renderer?.setImage(image); }
    catch { useCanvas('texture-upload-failed'); }
    invalidate();
  }
  image.addEventListener('load', loadImage, options);
  image.addEventListener('error', () => useStatic('image-unavailable'), options);
  resize(); updateControls();
  if (image.complete) loadImage();

  return {
    setMotion,
    getState() {
      return {renderer: renderer?.kind || 'static', ready, loaded, motion, reducedMotion: reduced.matches,
        visible, hidden: document.hidden, time, frames, width, height, dpr, ripples: ripples.length, lastInput, error};
    },
    destroy() {
      if (destroyed) return;
      destroyed = true; stop(); abort.abort(); observer?.disconnect(); intersection?.disconnect();
      renderer?.destroy(); renderer = null; ready = false; motion = false; updateControls();
    },
  };
}
