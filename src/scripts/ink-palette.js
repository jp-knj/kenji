/** The SVG, printed fallback and live liquid use the same CSS ink colors. */
export const defaultInkPalette = Object.freeze({
  blue: [47, 87, 216],
  paper: [246, 243, 234],
  coolPaper: [246, 243, 234],
  navy: [9, 29, 112],
  orange: [240, 82, 43],
  ochre: [181, 139, 75],
  ink: [9, 29, 112],
});

const tokens = { blue: '--blue', paper: '--paper', coolPaper: '--cool-paper',
  navy: '--navy', orange: '--orange', ochre: '--ochre', ink: '--ink' };

function rgb(value, fallback) {
  const hex = value.trim().match(/^#([\da-f]{3}|[\da-f]{6})$/i)?.[1];
  if (hex) {
    const expanded = hex.length === 3 ? [...hex].map(part => part + part).join('') : hex;
    return [0, 2, 4].map(offset => parseInt(expanded.slice(offset, offset + 2), 16));
  }
  const channels = value.trim().match(/^rgba?\(\s*([\d.]+)(%)?[,\s]+([\d.]+)(%)?[,\s]+([\d.]+)(%)?(?:\s*[,/].*)?\)$/i);
  if (channels) return [1, 3, 5].map(index => Math.min(255, Math.max(0,
    Number(channels[index]) * (channels[index + 1] ? 2.55 : 1))));
  return [...fallback];
}

export function readInkPalette(element) {
  const style = element && typeof getComputedStyle === 'function' ? getComputedStyle(element) : null;
  return Object.fromEntries(Object.entries(tokens).map(([name, token]) =>
    [name, rgb(style?.getPropertyValue(token) || '', defaultInkPalette[name])]));
}

export const mixInk = (from, to, amount) => from.map((channel, index) => channel + (to[index] - channel) * amount);
