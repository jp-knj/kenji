import { defineConfig } from 'astro/config';
import { satteri } from '@astrojs/markdown-satteri';
import { portfolioMarkdown } from './src/lib/portfolio-markdown.mjs';

export default defineConfig({
  site: 'https://form-shift-knj.fueledcove1.chatgpt.site',
  output: 'static',
  trailingSlash: 'always',
  // Preserve the whitespace of the existing typography and inline elements.
  compressHTML: false,
  markdown: {
    processor: satteri({
      features: { smartPunctuation: false },
      hastPlugins: [portfolioMarkdown],
    }),
  },
  devToolbar: { enabled: false },
});
