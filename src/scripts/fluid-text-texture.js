/** Rasterize the existing text layout once; the WebGL mesh moves the whole text block. */
export function createFluidTextTexture(content, bounds, scale = 1) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(bounds.width * scale));
  canvas.height = Math.max(1, Math.ceil(bounds.height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Text canvas unavailable');
  context.scale(scale, scale);
  context.textBaseline = 'alphabetic';
  const spacingSupported = 'letterSpacing' in context;
  const segmenter = new Intl.Segmenter(undefined, {granularity: 'grapheme'});
  const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const style = getComputedStyle(node.parentElement);
    context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    context.fillStyle = style.color;
    if (spacingSupported) context.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
    const metrics = context.measureText('Mg');
    const ascent = metrics.fontBoundingBoxAscent ?? metrics.actualBoundingBoxAscent;
    const descent = metrics.fontBoundingBoxDescent ?? metrics.actualBoundingBoxDescent;
    let line;
    const flush = () => {
      if (line) context.fillText(line.text, line.x, line.y);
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
