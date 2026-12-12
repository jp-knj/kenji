/** Shared font data for SVG textures containing the site typeface. */
let fontData;
export async function embeddedFont() {
  fontData ??= fetch('/assets/fonts/syne-variable.woff2').then(response => {
    if (!response.ok) throw new Error('Font unavailable');
    return response.blob();
  }).then(blob => new Promise((resolve, reject) => {
    const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(blob);
  })).catch(() => '');
  return fontData;
}
