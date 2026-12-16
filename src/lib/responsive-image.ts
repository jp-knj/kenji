import { getImage } from 'astro:assets';
import type { ImageMetadata } from 'astro';

const presets = {
  photo: { widths: [480, 800, 1200], maxWidth: 1600, webp: 85, avif: 60 },
  thumbnail: { widths: [320, 640], maxWidth: 960, webp: 80, avif: 55 },
} as const;

export async function responsiveImage(src: ImageMetadata, preset: keyof typeof presets) {
  const settings = presets[preset];
  const width = Math.min(src.width, settings.maxWidth);
  const widths = [...new Set([...settings.widths, width].filter(candidate => candidate <= width))];
  const options = { src, width, widths };
  const [webp, avif] = await Promise.all([
    getImage({ ...options, format: 'webp', quality: settings.webp }),
    getImage({ ...options, format: 'avif', quality: settings.avif }),
  ]);
  return { webp, avif };
}
