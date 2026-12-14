import { defineConfig } from 'astro/config';
import { satteri } from '@astrojs/markdown-satteri';
import { portfolioMarkdown } from './src/lib/portfolio-markdown.mjs';

export default defineConfig({
  site: 'https://form-shift-knj.fueledcove1.chatgpt.site',
  output: 'static',
  trailingSlash: 'always',
  redirects: {
    '/works/water-field/': '/journal/water-field/',
    '/works/astro-rust/': '/journal/astro-rust/',
    '/journal/next-chapter/': '/journal/pujiang-life/',
  },
  // Preserve the whitespace of the existing typography and inline elements.
  compressHTML: false,
  // Warm internal destinations on hover/focus while keeping native navigation.
  prefetch: { prefetchAll: true, defaultStrategy: 'hover' },
  image: {
    service: {
      entrypoint: 'astro/assets/services/sharp',
      config: { webp: { lossless: true, effort: 6 } },
    },
  },
  markdown: {
    processor: satteri({
      features: { smartPunctuation: false },
      hastPlugins: [portfolioMarkdown],
    }),
  },
  devToolbar: { enabled: false },
});
