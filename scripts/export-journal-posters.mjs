/** Export the existing print shader's resting frame for the first HTML paint.
 * Start `pnpm dev --port 4321`, then run this with Playwright available, or pass
 * --playwright-module /path/to/playwright. No browser is needed for normal builds.
 */
import {createRequire} from 'node:module';
import {writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';

const require = createRequire(import.meta.url);
const sharp = createRequire(require.resolve('astro/package.json'))('sharp');
const output = new URL('../src/assets/profile/', import.meta.url);

export async function exportJournalPosters(browser, baseURL = 'http://localhost:4321') {
  const context = await browser.newContext({viewport:{width:1440,height:900}, deviceScaleFactor:2, reducedMotion:'reduce'});
  const page = await context.newPage();
  try {
    await page.goto(new URL('/journal/', baseURL).href, {waitUntil:'networkidle'});
    const posters = await page.evaluate(async () => {
      const {mountSharedPrint} = await import('/src/scripts/shared-print.js');
      const root = document.createElement('div');
      document.body.append(root);
      const names = ['gallery-workbench', 'gallery-interface', 'gallery-mist', 'gallery-study', 'water-field-cover'];
      for (const name of names) {
        const water = name === 'water-field-cover';
        const item = document.createElement('div');
        item.className = 'ink-ochre';
        item.dataset.sharedPrint = 'photo';
        item.dataset.printSpacing = '1.8';
        item.style.cssText = `position:fixed;left:0;top:0;width:640px;height:${water ? 512 : 360}px;pointer-events:none;opacity:0`;
        const image = document.createElement('img');
        image.dataset.printSource = '';
        image.dataset.printColor = String(water);
        image.src = `/src/assets/profile/${name}${water ? '.svg' : '.webp'}`;
        image.style.cssText = 'width:100%;height:100%;object-fit:cover';
        item.append(image); root.append(item);
      }
      const print = mountSharedPrint(root, {motion:false});
      try {
        await new Promise((resolve, reject) => {
          const deadline = setTimeout(() => reject(new Error('Print rendering timed out')), 10000);
          function check() {
            if ([...root.children].every(item => item.dataset.printReady === 'true')) {
              clearTimeout(deadline); resolve();
            } else requestAnimationFrame(check);
          }
          check();
        });
        return [...root.children].map((item, index) => ({
          name:names[index], data:item.querySelector('canvas').toDataURL('image/png'),
        }));
      } finally { print?.destroy(); root.remove(); }
    });
    for (const {name, data} of posters) {
      const bytes = await sharp(Buffer.from(data.split(',')[1], 'base64'))
        .resize({width:960}).webp({quality:82, alphaQuality:50, effort:6, smartSubsample:true}).toBuffer();
      await writeFile(new URL(`${name}-print.webp`, output), bytes);
      console.log(`${name}-print.webp: ${bytes.length} bytes`);
    }
  } finally { await context.close(); }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const {values} = parseArgs({options:{
    'playwright-module':{type:'string', default:'playwright'},
    url:{type:'string', default:'http://localhost:4321'},
  }});
  const {chromium} = require(values['playwright-module']);
  const browser = await chromium.launch({channel:'chrome', headless:true});
  try { await exportJournalPosters(browser, values.url); }
  finally { await browser.close(); }
}
