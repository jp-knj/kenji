/**
 * Photograph deformation driven by frame-provided image or cloth projections.
 * This module has no animation clock: one cloth frame produces one image frame.
 */
const BORDER = 128;
const MAX_PIXELS = 3_000_000;
const SAMPLE_EDGE = 320;
const APPEARANCE_BINS = 16;
const FLOW_OVERLAP = .16;
const TAU = Math.PI * 2;
const CLOUD_EXPAND_PERIOD = 22;
const CLOUD_GATHER_PERIOD = 29;
const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
const wrap = (value, period) => ((value % period) + period) % period;
const smoothstep = (low, high, value) => {
  const t = clamp((value - low) / (high - low), 0, 1);
  return t * t * (3 - 2 * t);
};

export function createImageSurface(canvas, image, {
  sourceElement = canvas, skyImage = image, foregroundImage = null,
} = {}) {
  const ctx = canvas.getContext('2d', {alpha: false});
  const textureCanvas = document.createElement('canvas');
  const textureContext = textureCanvas.getContext('2d', {alpha: false});
  const flowTileCanvas = document.createElement('canvas');
  const flowTileContext = flowTileCanvas.getContext('2d', {alpha: false});
  const flowBlendCanvas = document.createElement('canvas');
  const flowBlendContext = flowBlendCanvas.getContext('2d');
  const flowFrameCanvas = document.createElement('canvas');
  const flowFrameContext = flowFrameCanvas.getContext('2d', {alpha: false});
  const sampleCanvas = document.createElement('canvas');
  const sampleContext = sampleCanvas.getContext('2d', {alpha: false, willReadFrequently: true});
  const foregroundCanvas = document.createElement('canvas');
  const foregroundContext = foregroundCanvas.getContext('2d');
  const gpuCanvas = document.createElement('canvas');
  const controller = new AbortController();
  let destroyed = false, ready = false, dirty = true, textureDirty = true;
  let width = 0, height = 0, dpr = 1, offsetX = 0, offsetY = 0;
  let gpu = null, gpuLost = false, lastFrame = null, frameCount = 0;
  let lastReference = null, lastReferenceY = null, lastCols = 0, lastRows = 0, backend = 'none';
  let meshCols = 0, meshRows = 0, sourceIndices = new Int32Array(0);
  let source = new Float32Array(0), positions = new Float32Array(0);
  let uv = new Float32Array(0), indices = new Uint16Array(0);
  let sourceTime = 0, sourceFrame = 0, error = '';
  let motionMode = 'coupled', sampleOffsetX = 0, sampleOffsetY = 0;
  let textureRevision = 0, textureFilter = 'none';
  let appearance = null, appearanceRevision = -1, sampleRevision = 0;
  let appearanceReferenceX = null, appearanceReferenceY = null;
  let appearanceCols = 0, appearanceRows = 0, appearanceError = '';
  let minRadius = 0, maxRadius = 0;
  let flowPeriod = 0, flowCropX = 0, flowX = 0, flowSpeed = 0;
  let flowPattern = null;
  let cloudExpansion = 0, cloudGathering = 0, cloudLimit = 0, cloudMaxOffset = 0;
  let cloudSampleX = 0, cloudSampleY = 0;
  const cloudOffset = new Float64Array(2);

  function setReady(value) {
    ready = value;
    canvas.dataset.imageSurface = value ? 'ready' : 'fallback';
    canvas.dataset.surfaceState = value ? 'ready' : 'fallback';
    canvas.parentElement?.classList.toggle('has-live-image', value);
  }

  function createGPU() {
    if (gpuLost || destroyed) return null;
    let gl = null;
    const resources = [];
    try {
      gl = gpuCanvas.getContext('webgl', {
        alpha: false, antialias: false, premultipliedAlpha: false,
        preserveDrawingBuffer: true, powerPreference: 'low-power',
      });
      if (!gl) return null;
      const compile = (type, code) => {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, code); gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
          gl.deleteShader(shader); throw new Error('Image surface shader compilation failed.');
        }
        return shader;
      };
      const vertex = compile(gl.VERTEX_SHADER, `
        attribute vec2 a_position;
        attribute vec2 a_uv;
        uniform vec2 u_resolution;
        varying vec2 v_uv;
        void main() {
          vec2 p = a_position / u_resolution;
          gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0);
          v_uv = a_uv;
        }`);
      const fragment = compile(gl.FRAGMENT_SHADER, `
        precision mediump float;
        uniform sampler2D u_image;
        uniform vec2 u_flow_uv;
        varying vec2 v_uv;
        void main() {
          vec2 uv = vec2(fract(v_uv.x * u_flow_uv.x + u_flow_uv.y), v_uv.y);
          gl_FragColor = texture2D(u_image, uv);
        }`);
      const program = gl.createProgram();
      gl.attachShader(program, vertex); gl.attachShader(program, fragment);
      gl.linkProgram(program); gl.deleteShader(vertex); gl.deleteShader(fragment);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        gl.deleteProgram(program); throw new Error('Image surface shader link failed.');
      }
      const positionBuffer = gl.createBuffer(), uvBuffer = gl.createBuffer();
      const indexBuffer = gl.createBuffer(), texture = gl.createTexture();
      resources.push(positionBuffer, uvBuffer, indexBuffer);
      gl.useProgram(program);
      gl.uniform1i(gl.getUniformLocation(program, 'u_image'), 0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      return {gl, program, positionBuffer, uvBuffer, indexBuffer, texture,
        positionLocation: gl.getAttribLocation(program, 'a_position'),
        uvLocation: gl.getAttribLocation(program, 'a_uv'),
        resolution: gl.getUniformLocation(program, 'u_resolution'),
        flowUV: gl.getUniformLocation(program, 'u_flow_uv'),
        maxTexture: gl.getParameter(gl.MAX_TEXTURE_SIZE)};
    } catch (failure) {
      if (gl) for (const buffer of resources) gl.deleteBuffer(buffer);
      error = failure.message;
      return null;
    }
  }

  function disposeGPU() {
    if (!gpu) return;
    const {gl, program, positionBuffer, uvBuffer, indexBuffer, texture} = gpu;
    if (!gl.isContextLost()) {
      gl.deleteBuffer(positionBuffer); gl.deleteBuffer(uvBuffer);
      gl.deleteBuffer(indexBuffer); gl.deleteTexture(texture); gl.deleteProgram(program);
    }
    gpu = null;
  }

  gpu = createGPU();
  backend = gpu ? 'webgl' : ctx && textureContext ? 'canvas2d' : 'none';

  function setAppearanceState(state) {
    canvas.dataset.dotAppearance = state;
    canvas.dataset.dotAppearanceBins = String(appearance?.palette.length || 0);
    canvas.dataset.dotSampleRevision = String(sampleRevision);
    canvas.dataset.dotRadiusMin = minRadius.toFixed(3);
    canvas.dataset.dotRadiusMax = maxRadius.toFixed(3);
  }

  function resize() {
    dirty = true; textureDirty = true;
    appearance = null; appearanceRevision = -1;
    minRadius = maxRadius = 0;
    setAppearanceState('pending');
  }

  function measure() {
    const bounds = canvas.getBoundingClientRect();
    const stage = sourceElement.getBoundingClientRect();
    if (!(bounds.width > 0 && bounds.height > 0)) return false;
    width = bounds.width; height = bounds.height;
    offsetX = stage.left - bounds.left; offsetY = stage.top - bounds.top;
    dpr = Math.min(window.devicePixelRatio || 1, 1.5,
      Math.sqrt(MAX_PIXELS / (width * height)));
    const pixelWidth = Math.max(1, Math.round(width * dpr));
    const pixelHeight = Math.max(1, Math.round(height * dpr));
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth; canvas.height = pixelHeight;
    }
    if (gpuCanvas.width !== pixelWidth || gpuCanvas.height !== pixelHeight) {
      gpuCanvas.width = pixelWidth; gpuCanvas.height = pixelHeight;
    }
    return true;
  }

  function prepareTexture() {
    const iw = image.naturalWidth, ih = image.naturalHeight;
    if (!iw || !ih || !textureContext) return false;
    const tw = width + BORDER * 2, th = height + BORDER * 2;
    const maximum = gpu ? gpu.maxTexture : 4096;
    const scale = Math.min(dpr, maximum / tw, maximum / th,
      Math.sqrt(MAX_PIXELS / (tw * th)));
    textureCanvas.width = Math.max(1, Math.round(tw * scale));
    textureCanvas.height = Math.max(1, Math.round(th * scale));
    textureContext.setTransform(textureCanvas.width / tw, 0, 0,
      textureCanvas.height / th, 0, 0);
    const imageStyle = getComputedStyle(image);
    const objectPosition = imageStyle.objectPosition.split(/\s+/);
    textureFilter = imageStyle.filter || 'none';
    const fraction = (value, fallback) => value?.endsWith('%')
      ? clamp(parseFloat(value) / 100, 0, 1) : fallback;
    const px = fraction(objectPosition[0], width <= 680 ? .63 : .56);
    const py = fraction(objectPosition[1], width <= 680 ? .50 : .46);
    const cover = Math.max(width / iw, height / ih);
    const sw = width / cover, sh = height / cover;
    const sx = (iw - sw) * px, sy = (ih - sh) * py;
    textureContext.drawImage(image, sx, sy, sw, sh, BORDER, BORDER, width, height);
    // Extend edge pixels outside the viewport, rather than introducing white
    // gaps when an outer triangle is stretched toward the fixed border.
    textureContext.drawImage(image, sx, sy, 1, sh, 0, BORDER, BORDER, height);
    textureContext.drawImage(image, sx + sw - 1, sy, 1, sh, BORDER + width, BORDER, BORDER, height);
    textureContext.drawImage(image, sx, sy, sw, 1, BORDER, 0, width, BORDER);
    textureContext.drawImage(image, sx, sy + sh - 1, sw, 1, BORDER, BORDER + height, width, BORDER);
    textureContext.drawImage(image, sx, sy, 1, 1, 0, 0, BORDER, BORDER);
    textureContext.drawImage(image, sx + sw - 1, sy, 1, 1, BORDER + width, 0, BORDER, BORDER);
    textureContext.drawImage(image, sx, sy + sh - 1, 1, 1, 0, BORDER + height, BORDER, BORDER);
    textureContext.drawImage(image, sx + sw - 1, sy + sh - 1, 1, 1,
      BORDER + width, BORDER + height, BORDER, BORDER);
    // The moving texture contains sky only. The original photograph remains
    // the stable source for dot colors and the no-JavaScript fallback.
    const skyCover = Math.max(width / skyImage.naturalWidth, height / skyImage.naturalHeight);
    const skyHeight = height / skyCover;
    prepareFlowTile({iw: skyImage.naturalWidth, cover: skyCover,
      sy: (skyImage.naturalHeight - skyHeight) * py, sh: skyHeight, px, maximum});
    if (foregroundImage) {
      if (!foregroundContext) throw new Error('Fixed foreground canvas is not available.');
      foregroundCanvas.width = canvas.width;
      foregroundCanvas.height = canvas.height;
      const cover = Math.max(width / foregroundImage.naturalWidth, height / foregroundImage.naturalHeight);
      const sw = width / cover, sh = height / cover;
      foregroundContext.drawImage(foregroundImage,
        (foregroundImage.naturalWidth - sw) * px, (foregroundImage.naturalHeight - sh) * py, sw, sh,
        0, 0, foregroundCanvas.width, foregroundCanvas.height);
    }
    if (gpu) {
      const {gl, texture} = gpu;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, flowTileCanvas);
      if (gl.getError() !== gl.NO_ERROR) throw new Error('Image texture upload failed.');
    }
    textureDirty = false;
    textureRevision++;
    return true;
  }

  // The original crop above is retained for cached dot sampling. A separate
  // periodic photo strip supplies horizontal flow without moving mesh vertices
  // outside their bounded overscan or uploading a texture on every frame.
  function prepareFlowTile({iw, cover, sy, sh, px, maximum}) {
    if (!flowTileContext || !flowBlendContext || !flowFrameContext) {
      throw new Error('Photo flow canvas is not available.');
    }
    const fullWidth = iw * cover;
    const overlap = fullWidth * FLOW_OVERLAP;
    const th = height + BORDER * 2;
    flowPeriod = fullWidth - overlap;
    flowCropX = (fullWidth - width) * px;
    flowSpeed = width <= 680 ? 8 : 12;
    const scale = Math.min(dpr, maximum / flowPeriod, maximum / th,
      Math.sqrt(MAX_PIXELS / (flowPeriod * th)));
    flowTileCanvas.width = Math.max(1, Math.round(flowPeriod * scale));
    flowTileCanvas.height = Math.max(1, Math.round(th * scale));
    flowTileContext.setTransform(flowTileCanvas.width / flowPeriod, 0, 0,
      flowTileCanvas.height / th, 0, 0);
    const drawStrip = (target, sourceX, sourceWidth, destinationWidth) => {
      target.drawImage(skyImage, sourceX, sy, sourceWidth, sh,
        0, BORDER, destinationWidth, height);
      target.drawImage(skyImage, sourceX, sy, sourceWidth, 1,
        0, 0, destinationWidth, BORDER);
      target.drawImage(skyImage, sourceX, sy + sh - 1, sourceWidth, 1,
        0, BORDER + height, destinationWidth, BORDER);
    };
    drawStrip(flowTileContext, 0, flowPeriod / cover, flowPeriod);

    // At the join, the strip's right edge and its new left edge both sample
    // source x=period. Across the overlap the tail fades into the original head.
    // The endpoint slopes are softened, so repeated clouds have no hard seam.
    flowBlendCanvas.width = Math.max(1, Math.round(overlap * scale));
    flowBlendCanvas.height = flowTileCanvas.height;
    flowBlendContext.setTransform(flowBlendCanvas.width / overlap, 0, 0,
      flowBlendCanvas.height / th, 0, 0);
    flowBlendContext.globalCompositeOperation = 'source-over';
    drawStrip(flowBlendContext, flowPeriod / cover, overlap / cover, overlap);
    const feather = flowBlendContext.createLinearGradient(0, 0, overlap, 0);
    for (let step = 0; step <= 16; step++) {
      const position = step / 16;
      feather.addColorStop(position, `rgba(0,0,0,${1 - smoothstep(0, 1, position)})`);
    }
    flowBlendContext.globalCompositeOperation = 'destination-in';
    flowBlendContext.fillStyle = feather;
    flowBlendContext.fillRect(0, 0, overlap, th);
    flowBlendContext.globalCompositeOperation = 'source-over';
    flowTileContext.drawImage(flowBlendCanvas, 0, 0, overlap, th);

    flowPattern = null;
    // The GPU reads the tile directly and does not need a full CPU frame buffer.
    if (gpu) flowFrameCanvas.width = flowFrameCanvas.height = 1;
  }

  function composeFlowFrame() {
    const tw = width + BORDER * 2, th = height + BORDER * 2;
    if (flowFrameCanvas.width !== textureCanvas.width || flowFrameCanvas.height !== textureCanvas.height) {
      flowFrameCanvas.width = textureCanvas.width;
      flowFrameCanvas.height = textureCanvas.height;
    }
    if (!flowPattern) flowPattern = flowFrameContext.createPattern(flowTileCanvas, 'repeat-x');
    if (!flowPattern) throw new Error('Photo flow pattern is not available.');
    const phase = wrap(flowCropX + flowX - BORDER, flowPeriod);
    const scaleX = flowFrameCanvas.width / tw, scaleY = flowFrameCanvas.height / th;
    const tileScaleX = flowPeriod / flowTileCanvas.width;
    const tileScaleY = th / flowTileCanvas.height;
    // One continuous pattern avoids fractional coverage gaps between tiles.
    flowFrameContext.setTransform(scaleX * tileScaleX, 0, 0,
      scaleY * tileScaleY, -phase * scaleX, 0);
    flowFrameContext.fillStyle = flowPattern;
    flowFrameContext.fillRect(phase / tileScaleX, 0, tw / tileScaleX, flowTileCanvas.height);
  }

  function buildMesh(frame) {
    // Both motion modes share the cloth's reference grid. The GPU uses every
    // vertex; the CPU renderer samples that grid while retaining the shared clock.
    const innerCols = gpu ? frame.cols : Math.min(frame.cols, width < 600 ? 19 : 23);
    const innerRows = gpu ? frame.rows : Math.min(frame.rows, width < 600 ? 13 : 15);
    meshCols = innerCols + 2; meshRows = innerRows + 2;
    const count = meshCols * meshRows;
    sourceIndices = new Int32Array(count); sourceIndices.fill(-1);
    source = new Float32Array(count * 2);
    positions = new Float32Array(count * 2);
    uv = new Float32Array(count * 2);
    for (let row = 0; row < meshRows; row++) for (let col = 0; col < meshCols; col++) {
      const at = row * meshCols + col;
      const boundary = row === 0 || col === 0 || row === meshRows - 1 || col === meshCols - 1;
      let x, y;
      if (boundary) {
        x = -BORDER + col / (meshCols - 1) * (width + BORDER * 2);
        y = -BORDER + row / (meshRows - 1) * (height + BORDER * 2);
      } else {
        const sourceCol = Math.round((col - 1) / (innerCols - 1) * (frame.cols - 1));
        const sourceRow = Math.round((row - 1) / (innerRows - 1) * (frame.rows - 1));
        const original = sourceRow * frame.cols + sourceCol;
        sourceIndices[at] = original;
        x = frame.referenceX[original] + offsetX;
        y = frame.referenceY[original] + offsetY;
      }
      source[at * 2] = positions[at * 2] = x;
      source[at * 2 + 1] = positions[at * 2 + 1] = y;
      uv[at * 2] = (x + BORDER) / (width + BORDER * 2);
      uv[at * 2 + 1] = (y + BORDER) / (height + BORDER * 2);
    }
    indices = new Uint16Array((meshCols - 1) * (meshRows - 1) * 6);
    let index = 0;
    for (let row = 0; row < meshRows - 1; row++) for (let col = 0; col < meshCols - 1; col++) {
      const a = row * meshCols + col, b = a + 1, c = a + meshCols, d = c + 1;
      indices[index++] = a; indices[index++] = c; indices[index++] = b;
      indices[index++] = b; indices[index++] = c; indices[index++] = d;
    }
    if (gpu) {
      const {gl, positionBuffer, uvBuffer, indexBuffer} = gpu;
      gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer); gl.bufferData(gl.ARRAY_BUFFER, positions, gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, uvBuffer); gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    }
    lastReference = frame.referenceX; lastReferenceY = frame.referenceY;
    lastCols = frame.cols; lastRows = frame.rows;
  }

  // Both consumers prepare the identical crop and reference mesh, including
  // the first dot paint and a paused resize. Time never invalidates this work.
  function ensurePrepared(frame) {
    if (destroyed || !ctx || !textureContext || !frame?.referenceX || !frame.referenceY
      || !image.complete || !image.naturalWidth
      || !skyImage.complete || !skyImage.naturalWidth
      || (foregroundImage && (!foregroundImage.complete || !foregroundImage.naturalWidth))) return false;
    const rebuild = dirty || lastReference !== frame.referenceX || lastReferenceY !== frame.referenceY
      || lastCols !== frame.cols || lastRows !== frame.rows;
    if (rebuild) {
      if (!measure()) return false;
      textureDirty = true; buildMesh(frame); dirty = false;
    }
    return !textureDirty || prepareTexture();
  }

  function getDotAppearance(frame) {
    try {
      if (!ensurePrepared(frame) || !sampleContext) return null;
    } catch (failure) {
      // The photograph's render path owns GPU fallback. A failed sampler must
      // never hide a successfully painted photograph or interrupt the cloth.
      appearanceError = failure.message;
      appearance = null; minRadius = maxRadius = 0;
      setAppearanceState('fallback');
      return null;
    }
    if (appearanceRevision === textureRevision && appearanceReferenceX === frame.referenceX
      && appearanceReferenceY === frame.referenceY && appearanceCols === frame.cols
      && appearanceRows === frame.rows) return appearance;

    appearanceRevision = textureRevision;
    appearanceReferenceX = frame.referenceX; appearanceReferenceY = frame.referenceY;
    appearanceCols = frame.cols; appearanceRows = frame.rows;
    appearance = null; minRadius = maxRadius = 0;
    try {
      const count = frame.cols * frame.rows;
      if (!count || frame.referenceX.length < count || frame.referenceY.length < count) return null;
      const scale = SAMPLE_EDGE / Math.max(textureCanvas.width, textureCanvas.height);
      sampleCanvas.width = Math.max(1, Math.round(textureCanvas.width * scale));
      sampleCanvas.height = Math.max(1, Math.round(textureCanvas.height * scale));
      sampleContext.imageSmoothingEnabled = true;
      sampleContext.imageSmoothingQuality = 'high';
      const nativeFilter = 'filter' in sampleContext;
      if (nativeFilter) sampleContext.filter = textureFilter;
      sampleContext.drawImage(textureCanvas, 0, 0, sampleCanvas.width, sampleCanvas.height);
      const pixels = sampleContext.getImageData(0, 0, sampleCanvas.width, sampleCanvas.height).data;
      sampleRevision++;
      // Older 2D contexts can still match the Hero's saturation/contrast without
      // relying on CanvasFilter support. These are the image's actual CSS values.
      const filterValue = name => {
        const match = textureFilter.match(new RegExp(`${name}\\(([-.\\d]+)(%)?\\)`));
        return match ? Number(match[1]) / (match[2] ? 100 : 1) : 1;
      };
      const saturation = nativeFilter ? 1 : filterValue('saturate');
      const contrast = nativeFilter ? 1 : filterValue('contrast');
      const samples = new Float32Array(count * 4);
      const histogram = new Uint32Array(256);
      const sampleScaleX = sampleCanvas.width / (width + BORDER * 2);
      const sampleScaleY = sampleCanvas.height / (height + BORDER * 2);
      for (let i = 0; i < count; i++) {
        // These are the very same material UVs as the image mesh. Reading the
        // moving destination instead would make the color swim across the dots.
        const x = clamp(Math.floor((frame.referenceX[i] + offsetX + BORDER) * sampleScaleX), 0, sampleCanvas.width - 1);
        const y = clamp(Math.floor((frame.referenceY[i] + offsetY + BORDER) * sampleScaleY), 0, sampleCanvas.height - 1);
        const pixel = (y * sampleCanvas.width + x) * 4;
        let r = pixels[pixel], g = pixels[pixel + 1], b = pixels[pixel + 2];
        if (!nativeFilter) {
          const grey = r * .2126 + g * .7152 + b * .0722;
          r = clamp((grey + (r - grey) * saturation - 127.5) * contrast + 127.5, 0, 255);
          g = clamp((grey + (g - grey) * saturation - 127.5) * contrast + 127.5, 0, 255);
          b = clamp((grey + (b - grey) * saturation - 127.5) * contrast + 127.5, 0, 255);
        }
        const luminance = r * .2126 + g * .7152 + b * .0722;
        const at = i * 4;
        samples[at] = r; samples[at + 1] = g; samples[at + 2] = b; samples[at + 3] = luminance;
        histogram[Math.round(luminance)]++;
      }
      const percentile = fraction => {
        const target = Math.max(1, Math.ceil(count * fraction));
        let sum = 0;
        for (let i = 0; i < histogram.length; i++) { sum += histogram[i]; if (sum >= target) return i; }
        return 255;
      };
      const low = Math.min(195, percentile(.08));
      const range = Math.max(36, percentile(.92) - low);
      const totals = new Float64Array(APPEARANCE_BINS * 5);
      const colorIndex = new Uint8Array(count), radiusScale = new Float32Array(count);
      minRadius = Infinity; maxRadius = 0;
      for (let i = 0; i < count; i++) {
        const at = i * 4;
        const level = clamp((samples[at + 3] - low) / range, 0, 1);
        const bin = Math.min(APPEARANCE_BINS - 1, Math.floor(level * APPEARANCE_BINS));
        const total = bin * 5;
        colorIndex[i] = bin;
        totals[total] += samples[at]; totals[total + 1] += samples[at + 1];
        totals[total + 2] += samples[at + 2]; totals[total + 3] += level; totals[total + 4]++;
        const radius = .78 + .64 * Math.pow(level, .9);
        radiusScale[i] = radius; minRadius = Math.min(minRadius, radius); maxRadius = Math.max(maxRadius, radius);
      }
      const palette = [], binMap = new Uint8Array(APPEARANCE_BINS);
      for (let bin = 0; bin < APPEARANCE_BINS; bin++) {
        const at = bin * 5, n = totals[at + 4];
        if (!n) continue;
        const r = totals[at] / n, g = totals[at + 1] / n, b = totals[at + 2] / n;
        const level = totals[at + 3] / n, cloud = smoothstep(.4, .85, level);
        const shade = .34 + .16 * level, lift = .73 + .12 * level;
        let red = r * shade * (1 - cloud) + (r + (255 - r) * lift) * cloud;
        let green = g * shade * (1 - cloud) + (g + (255 - g) * lift) * cloud;
        let blue = b * shade * (1 - cloud) + (b + (255 - b) * lift) * cloud;
        const photoLuminance = r * .2126 + g * .7152 + b * .0722;
        const dotLuminance = red * .2126 + green * .7152 + blue * .0722;
        // Keep the middle tones legible after depth opacity. The hue always
        // comes from sampled water/cloud RGB, rather than a fixed cobalt ink.
        if (Math.abs(dotLuminance - photoLuminance) < 28) {
          const target = cloud >= .65 ? Math.min(251, photoLuminance + 34) : Math.max(12, photoLuminance - 40);
          const adjustment = target - dotLuminance;
          red += adjustment; green += adjustment; blue += adjustment;
        }
        binMap[bin] = palette.length;
        palette.push({
          color: `rgb(${Math.round(clamp(red, 0, 255))}, ${Math.round(clamp(green, 0, 255))}, ${Math.round(clamp(blue, 0, 255))})`,
          alpha: .88 - .18 * cloud,
        });
      }
      for (let i = 0; i < count; i++) colorIndex[i] = binMap[colorIndex[i]];
      appearance = {palette, colorIndex, radiusScale};
      appearanceError = '';
      setAppearanceState('ready');
      return appearance;
    } catch (failure) {
      // Cache readback failures for this texture revision as well: tainted or
      // unavailable image data should not throw again on every animation frame.
      appearanceError = failure.message;
      appearance = null; minRadius = maxRadius = 0;
      setAppearanceState('fallback');
      return null;
    }
  }

  function drawGPU() {
    const {gl, program, positionBuffer, uvBuffer, indexBuffer, positionLocation,
      uvLocation, resolution, flowUV, texture} = gpu;
    if (gl.isContextLost()) throw new Error('Image surface context was lost.');
    gl.viewport(0, 0, gpuCanvas.width, gpuCanvas.height);
    gl.useProgram(program); gl.disable(gl.CULL_FACE); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.uniform2f(resolution, width, height);
    gl.uniform2f(flowUV, (width + BORDER * 2) / flowPeriod,
      (flowCropX + flowX - BORDER) / flowPeriod);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, positions);
    gl.enableVertexAttribArray(positionLocation);
    gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuffer);
    gl.enableVertexAttribArray(uvLocation); gl.vertexAttribPointer(uvLocation, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
    gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(gpuCanvas, 0, 0, canvas.width, canvas.height);
  }

  function triangle(a, b, c) {
    const ax = source[a * 2], ay = source[a * 2 + 1];
    const bx = source[b * 2], by = source[b * 2 + 1];
    const cx = source[c * 2], cy = source[c * 2 + 1];
    const x0 = positions[a * 2], y0 = positions[a * 2 + 1];
    const x1 = positions[b * 2], y1 = positions[b * 2 + 1];
    const x2 = positions[c * 2], y2 = positions[c * 2 + 1];
    const determinant = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(determinant) < .0001) return;
    const m11 = ((x1 - x0) * (cy - ay) - (x2 - x0) * (by - ay)) / determinant;
    const m12 = ((y1 - y0) * (cy - ay) - (y2 - y0) * (by - ay)) / determinant;
    const m21 = ((x2 - x0) * (bx - ax) - (x1 - x0) * (cx - ax)) / determinant;
    const m22 = ((y2 - y0) * (bx - ax) - (y1 - y0) * (cx - ax)) / determinant;
    const tx = x0 - m11 * ax - m21 * ay, ty = y0 - m12 * ax - m22 * ay;
    const centerX = (x0 + x1 + x2) / 3, centerY = (y0 + y1 + y2) / 3;
    // A sub-pixel overlap prevents antialiasing hairlines between triangles.
    const grow0 = 1 + .45 / (Math.hypot(x0 - centerX, y0 - centerY) || 1);
    const grow1 = 1 + .45 / (Math.hypot(x1 - centerX, y1 - centerY) || 1);
    const grow2 = 1 + .45 / (Math.hypot(x2 - centerX, y2 - centerY) || 1);
    ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.beginPath();
    ctx.moveTo(centerX + (x0 - centerX) * grow0, centerY + (y0 - centerY) * grow0);
    ctx.lineTo(centerX + (x1 - centerX) * grow1, centerY + (y1 - centerY) * grow1);
    ctx.lineTo(centerX + (x2 - centerX) * grow2, centerY + (y2 - centerY) * grow2);
    ctx.closePath(); ctx.clip();
    ctx.setTransform(m11 * dpr, m12 * dpr, m21 * dpr, m22 * dpr, tx * dpr, ty * dpr);
    ctx.drawImage(flowFrameCanvas, -BORDER, -BORDER, width + BORDER * 2, height + BORDER * 2);
    ctx.restore();
  }

  function drawCPU() {
    composeFlowFrame();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.drawImage(flowFrameCanvas, -BORDER, -BORDER, width + BORDER * 2, height + BORDER * 2);
    for (let i = 0; i < indices.length; i += 3) triangle(indices[i], indices[i + 1], indices[i + 2]);
  }

  // Two broad regions expand and gather with the clouds as the source flows.
  // The horizontal field is periodic, so it stays continuous at the tile seam.
  // This changes only the photo mesh; the independent dots retain their rhythm.
  function cloudBreathingOffset(x, y, output) {
    const u = clamp(x / width, 0, 1), v = clamp(y / height, 0, 1);
    const edge = smoothstep(0, .14, u) * smoothstep(0, .14, 1 - u)
      * smoothstep(0, .18, v) * smoothstep(0, .14, 1 - v);
    if (edge === 0) { output[0] = output[1] = 0; return; }
    const sourcePhase = (x + flowCropX + flowX) / flowPeriod * TAU;
    const angleA = sourcePhase - TAU * .28;
    const angleB = sourcePhase - TAU * .72;
    const distanceA = (y - height * .32) / (height * .32);
    const distanceB = (y - height * .52) / (height * .34);
    const lobeA = Math.pow((Math.cos(angleA) + 1) * .5, 2)
      * Math.exp(-.5 * distanceA * distanceA);
    const lobeB = Math.pow((Math.cos(angleB) + 1) * .5, 2)
      * Math.exp(-.5 * distanceB * distanceB);
    const dx = (Math.sin(angleA) * cloudExpansion * lobeA
      + Math.sin(angleB) * cloudGathering * lobeB * .72) * cloudLimit * 1.7;
    const dy = (distanceA * cloudExpansion * lobeA
      + distanceB * cloudGathering * lobeB * .8) * cloudLimit * 1.3;
    const magnitude = Math.hypot(dx, dy);
    const gain = magnitude > .00001
      ? cloudLimit * Math.tanh(magnitude / cloudLimit) / magnitude * edge : 0;
    output[0] = dx * gain;
    output[1] = dy * gain;
  }

  function render(frame) {
    if (destroyed || !ctx || !textureContext || !frame?.referenceX || !frame.projectedX || !frame.projectedY) return false;
    lastFrame = frame;
    if (!image.complete || !image.naturalWidth) return false;
    try {
      if (!ensurePrepared(frame)) return false;
      // Increasing source offset moves the photo from right to left. The shared
      // simulation clock freezes this offset for Pause and reduced motion.
      const time = Math.max(0, Number(frame.time) || 0);
      flowX = wrap(time * flowSpeed, flowPeriod);
      cloudExpansion = Math.sin(time * TAU / CLOUD_EXPAND_PERIOD);
      cloudGathering = Math.sin(time * TAU / CLOUD_GATHER_PERIOD);
      cloudLimit = clamp(Math.min(width, height) * .06, 16, 28);
      cloudMaxOffset = 0;
      const independent = frame.imageProjectedX?.length === frame.projectedX.length
        && frame.imageProjectedY?.length === frame.projectedY.length;
      const imageX = independent ? frame.imageProjectedX : frame.projectedX;
      const imageY = independent ? frame.imageProjectedY : frame.projectedY;
      for (let i = 0; i < sourceIndices.length; i++) {
        const original = sourceIndices[i];
        if (original < 0) continue;
        cloudBreathingOffset(source[i * 2], source[i * 2 + 1], cloudOffset);
        positions[i * 2] = imageX[original] + offsetX + cloudOffset[0];
        positions[i * 2 + 1] = imageY[original] + offsetY + cloudOffset[1];
        cloudMaxOffset = Math.max(cloudMaxOffset, Math.hypot(cloudOffset[0], cloudOffset[1]));
      }
      if (gpu) drawGPU(); else drawCPU();
      // Composite the branches after every deformation with an identity
      // transform: neither flow, waves nor cloud expansion can move them.
      if (foregroundImage) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(foregroundCanvas, 0, 0);
      }
      frameCount++; sourceTime = frame.time; sourceFrame = frame.frames;
      motionMode = independent ? 'independent-flow' : 'coupled-flow';
      const sample = Math.floor(frame.rows / 2) * frame.cols + Math.floor(frame.cols / 2);
      cloudBreathingOffset(frame.referenceX[sample] + offsetX,
        frame.referenceY[sample] + offsetY, cloudOffset);
      cloudSampleX = cloudOffset[0]; cloudSampleY = cloudOffset[1];
      sampleOffsetX = imageX[sample] - frame.referenceX[sample] + cloudSampleX;
      sampleOffsetY = imageY[sample] - frame.referenceY[sample] + cloudSampleY;
      if (!ready) setReady(true);
      canvas.dataset.surfaceRenderer = backend;
      canvas.dataset.surfaceTime = Number(sourceTime).toFixed(3);
      canvas.dataset.surfaceFrame = String(sourceFrame);
      canvas.dataset.surfaceMotion = frame.motion ? 'on' : 'off';
      canvas.dataset.surfaceMotionMode = motionMode;
      canvas.dataset.surfaceSampleOffset = `${sampleOffsetX.toFixed(3)},${sampleOffsetY.toFixed(3)}`;
      canvas.dataset.surfaceVertices = String(sourceIndices.length);
      canvas.dataset.surfaceFlowX = flowX.toFixed(3);
      canvas.dataset.surfaceFlowPeriod = flowPeriod.toFixed(3);
      canvas.dataset.surfaceFlowSpeed = String(flowSpeed);
      canvas.dataset.surfaceFlowDirection = 'right-to-left';
      canvas.dataset.surfaceCloudCycles = `${CLOUD_EXPAND_PERIOD},${CLOUD_GATHER_PERIOD}`;
      canvas.dataset.surfaceCloudExpansion = cloudExpansion.toFixed(3);
      canvas.dataset.surfaceCloudGathering = cloudGathering.toFixed(3);
      canvas.dataset.surfaceCloudMaxOffset = cloudMaxOffset.toFixed(3);
      canvas.dataset.surfaceCloudLimit = cloudLimit.toFixed(3);
      canvas.dataset.surfaceCloudSample = `${cloudSampleX.toFixed(3)},${cloudSampleY.toFixed(3)}`;
      canvas.dataset.surfaceForeground = foregroundImage ? 'fixed' : 'none';
      return true;
    } catch (failure) {
      error = failure.message;
      if (gpu) {
        disposeGPU(); backend = 'canvas2d'; dirty = textureDirty = true;
        return render(frame);
      }
      setReady(false);
      return false;
    }
  }

  for (const asset of new Set([image, skyImage, foregroundImage].filter(Boolean))) {
    asset.addEventListener('load', () => {
      resize(); if (lastFrame) render(lastFrame);
    }, {signal: controller.signal});
    asset.addEventListener('error', () => {
      appearance = null; appearanceRevision = -1; minRadius = maxRadius = 0;
      setAppearanceState('fallback'); setReady(false);
    }, {signal: controller.signal});
  }
  gpuCanvas.addEventListener('webglcontextlost', event => {
    event.preventDefault(); gpuLost = true; disposeGPU();
    backend = 'canvas2d'; resize(); if (lastFrame) render(lastFrame);
  }, {signal: controller.signal});
  gpuCanvas.addEventListener('webglcontextrestored', () => {
    gpuLost = false; gpu = createGPU(); backend = gpu ? 'webgl' : 'canvas2d';
    resize(); if (lastFrame) render(lastFrame);
  }, {signal: controller.signal});
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  if (sourceElement !== canvas) observer.observe(sourceElement);
  setReady(false);
  setAppearanceState('pending');

  return {
    render, resize, getDotAppearance,
    getState: () => ({ready, backend, width, height, frames: frameCount,
      sourceTime, sourceFrame, vertices: sourceIndices.length, error,
      motionMode, sampleOffset: {x: sampleOffsetX, y: sampleOffsetY},
      foreground: foregroundImage ? 'fixed' : 'none',
      flow: {x: flowX, period: flowPeriod, speed: flowSpeed, direction: 'right-to-left'},
      clouds: {cycles: [CLOUD_EXPAND_PERIOD, CLOUD_GATHER_PERIOD],
        expansion: cloudExpansion, gathering: cloudGathering, maxOffset: cloudMaxOffset,
        limit: cloudLimit, sample: {x: cloudSampleX, y: cloudSampleY}},
      appearanceReady: Boolean(appearance), appearanceBins: appearance?.palette.length || 0,
      sampleRevision, minRadius, maxRadius, appearanceError}),
    destroy() {
      destroyed = true; controller.abort(); observer.disconnect(); disposeGPU();
      setReady(false); lastFrame = null;
      appearance = null; minRadius = maxRadius = 0; setAppearanceState('destroyed');
      sampleCanvas.width = sampleCanvas.height = 1;
      flowTileCanvas.width = flowTileCanvas.height = 1;
      flowBlendCanvas.width = flowBlendCanvas.height = 1;
      flowFrameCanvas.width = flowFrameCanvas.height = 1;
      foregroundCanvas.width = foregroundCanvas.height = 1;
      flowPattern = null;
    },
  };
}
