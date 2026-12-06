/** Snapshot each text run, including descendant hover colors and outlined titles. */
export function getFluidTextRuns(content) {
  const runs = [];
  const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const style = getComputedStyle(node.parentElement);
    runs.push({
      node,
      font: `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`,
      color: style.webkitTextFillColor || style.color,
      strokeWidth: parseFloat(style.webkitTextStrokeWidth) || 0,
      strokeColor: style.webkitTextStrokeColor || style.color,
      letterSpacing: style.letterSpacing === 'normal' ? '0px' : style.letterSpacing,
    });
  }
  return runs;
}

/** Rasterize the existing text layout once; the WebGL mesh moves the whole text block. */
export function createFluidTextTexture(content, bounds, scale = 1, runs = getFluidTextRuns(content)) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(bounds.width * scale));
  canvas.height = Math.max(1, Math.ceil(bounds.height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Text canvas unavailable');
  context.scale(scale, scale);
  context.textBaseline = 'alphabetic';
  const spacingSupported = 'letterSpacing' in context;
  const segmenter = new Intl.Segmenter(undefined, {granularity: 'grapheme'});
  const range = document.createRange();
  for (const {node, font, color, strokeWidth, strokeColor, letterSpacing} of runs) {
    context.font = font;
    context.fillStyle = color;
    context.strokeStyle = strokeColor;
    if (strokeWidth) context.lineWidth = strokeWidth;
    if (spacingSupported) context.letterSpacing = letterSpacing;
    const metrics = context.measureText('Mg');
    const ascent = metrics.fontBoundingBoxAscent ?? metrics.actualBoundingBoxAscent;
    const descent = metrics.fontBoundingBoxDescent ?? metrics.actualBoundingBoxDescent;
    let line;
    const flush = () => {
      if (line) {
        context.fillText(line.text, line.x, line.y);
        if (strokeWidth) context.strokeText(line.text, line.x, line.y);
      }
      line = null;
    };
    for (const {segment, index} of segmenter.segment(node.textContent)) {
      range.setStart(node, index); range.setEnd(node, index + segment.length);
      const rect = range.getBoundingClientRect();
      if (!rect.width || !rect.height) continue;
      const text = /^\s+$/.test(segment) ? ' ' : segment;
      const x = rect.left - bounds.left;
      const y = rect.top - bounds.top + (rect.height - ascent - descent) / 2 + ascent;
      if (!spacingSupported || (line && Math.abs(line.y - y) > .5)) flush();
      if (!line) line = {text: '', x, y};
      line.text += text;
    }
    flush();
  }
  return canvas;
}
