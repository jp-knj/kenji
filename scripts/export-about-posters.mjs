/** Bake the About photographs with the same resting point print used at runtime.
 * Start `pnpm dev --port 4321`, then run with Playwright available, or pass
 * --playwright-module /path/to/playwright. Normal builds use the committed WebPs.
 */
import { createRequire } from 'node:module';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const require = createRequire(import.meta.url);
const sharp = createRequire(require.resolve('astro/package.json'))('sharp');

export async function exportAboutPosters(browser, baseURL = 'http://localhost:4321') {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, reducedMotion: 'reduce',
  });
  try {
    const page = await context.newPage();
    await page.goto(baseURL, { waitUntil: 'networkidle' });
    const posters = await page.evaluate(async () => {
      const { mountSharedPrint } = await import('/src/scripts/shared-print.js');
      const root = document.createElement('div');
      const names = [];
      for (const card of document.querySelectorAll('.about-photo-card')) {
        const content = card.querySelector('.about-photo-content');
        if (!content.dataset.sharedPrint) continue;
        names.push([...card.classList].find(name => name.startsWith('about-photo-') && name !== 'about-photo-card').slice('about-photo-'.length));
        const [width, height = 1] = getComputedStyle(card.querySelector('.about-material')).aspectRatio.split('/').map(Number);
        const item = document.createElement('div');
        item.className = [...content.classList].filter(name => name.startsWith('ink-')).join(' ');
        item.dataset.sharedPrint = 'photo';
        item.dataset.printSpacing = content.dataset.printSpacing;
        item.style.cssText = `position:fixed;left:0;top:0;width:640px;height:${640 * height / width}px;pointer-events:none;opacity:0`;
        const source = content.querySelector('img');
        const image = source.cloneNode();
        image.removeAttribute('srcset');
        image.removeAttribute('sizes');
        image.src = source.dataset.printOriginal || source.currentSrc || source.src;
        image.loading = 'eager';
        image.style.cssText = 'width:100%;height:100%;object-fit:cover';
        item.append(image); root.append(item);
      }
      document.body.append(root);
      const print = mountSharedPrint(root, { motion: false });
      try {
        if (!print || !names.length) throw new Error('About print renderer unavailable');
        await new Promise((resolve, reject) => {
          const deadline = setTimeout(() => reject(new Error('About print rendering timed out')), 10000);
          function check() {
            if ([...root.children].every(item => item.dataset.printReady === 'true')) {
              clearTimeout(deadline); resolve();
            } else requestAnimationFrame(check);
          }
          check();
        });
        return [...root.children].map((item, index) => ({
          name: names[index], data: item.querySelector('canvas').toDataURL('image/png'),
        }));
      } finally { print?.destroy(); root.remove(); }
    });
    for (const { name, data } of posters) {
      const bytes = await sharp(Buffer.from(data.split(',')[1], 'base64'))
        .flatten({ background: '#f6f3ea' }).webp({ quality: 88, effort: 6, smartSubsample: true }).toBuffer();
      await writeFile(new URL(`../src/assets/profile/about-${name}-print.webp`, import.meta.url), bytes);
      console.log(`about-${name}-print.webp: ${bytes.length} bytes`);
    }
  } finally { await context.close(); }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { values } = parseArgs({ options: {
    'playwright-module': { type: 'string', default: 'playwright' },
    url: { type: 'string', default: 'http://localhost:4321' },
  } });
  const { chromium } = require(values['playwright-module']);
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try { await exportAboutPosters(browser, values.url); }
  finally { await browser.close(); }
}
