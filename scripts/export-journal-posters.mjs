/** Export the existing print shader's resting frame for the first HTML paint.
 * Start `pnpm dev --port 4321`, then run this with Playwright available, or pass
 * --playwright-module /path/to/playwright. No browser is needed for normal builds.
 * Use --thumbnails-only to refresh the 5:4 list crops without rewriting covers.
 * Use --journal-kit to refresh the five geometric covers shared by every view.
 */
import {createRequire} from 'node:module';
import {writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';

const require = createRequire(import.meta.url);
const sharp = createRequire(require.resolve('astro/package.json'))('sharp');

export async function exportJournalPosters(browser, baseURL = 'http://localhost:4321', { thumbnailsOnly = false, journalKit = false } = {}) {
  const output = new URL(`../src/assets/${journalKit ? 'journal' : 'profile'}/`, import.meta.url);
  const context = await browser.newContext({viewport:{width:1440,height:900}, deviceScaleFactor:2, reducedMotion:'reduce'});
  const page = await context.newPage();
  try {
    await page.goto(new URL('/journal/', baseURL).href, {waitUntil:'networkidle'});
    const posters = await page.evaluate(async ({ thumbnailsOnly, journalKit }) => {
      const {mountSharedPrint} = await import('/src/scripts/shared-print.js');
      const root = document.createElement('div');
      document.body.append(root);
      const names = journalKit ? ['why-yohaku', 'astro-rust', 'logo-motion', 'view-transition', 'next-chapter']
        : ['gallery-workbench', 'gallery-interface', 'gallery-mist', 'gallery-study', 'water-field-cover'];
      // Render the original photograph at each target ratio. Cropping a 16:9
      // poster afterwards would not match the live shader's centered 5:4 crop.
      const outputs = names.flatMap(name => journalKit ? [{ name, thumbnail:false }] : [
        ...(!thumbnailsOnly ? [{ name, thumbnail:false }] : []),
        ...(name !== 'water-field-cover' ? [{ name, thumbnail:true }] : []),
      ]);
      for (const { name, thumbnail } of outputs) {
        const water = name === 'water-field-cover';
        const item = document.createElement('div');
        item.className = 'ink-ochre';
        item.dataset.sharedPrint = 'photo';
        item.dataset.printSpacing = '1.8';
        item.style.cssText = `position:fixed;left:0;top:0;width:640px;height:${journalKit || water || thumbnail ? 512 : 360}px;pointer-events:none;opacity:0`;
        const image = document.createElement('img');
        image.dataset.printSource = '';
        image.dataset.printColor = String(journalKit || water);
        image.src = `/src/assets/${journalKit ? 'journal' : 'profile'}/${name}${journalKit || water ? '.svg' : '.webp'}`;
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
          name:`${outputs[index].name}-${outputs[index].thumbnail ? 'thumbnail' : 'print'}`, data:item.querySelector('canvas').toDataURL('image/png'),
        }));
      } finally { print?.destroy(); root.remove(); }
    }, { thumbnailsOnly, journalKit });
    for (const {name, data} of posters) {
      const bytes = await sharp(Buffer.from(data.split(',')[1], 'base64'))
        .resize({width:960}).webp({quality:82, alphaQuality:50, effort:6, smartSubsample:true}).toBuffer();
      await writeFile(new URL(`${name}.webp`, output), bytes);
      console.log(`${name}.webp: ${bytes.length} bytes`);
    }
  } finally { await context.close(); }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const {values} = parseArgs({options:{
    'playwright-module':{type:'string', default:'playwright'},
    url:{type:'string', default:'http://localhost:4321'},
    'thumbnails-only':{type:'boolean', default:false},
    'journal-kit':{type:'boolean', default:false},
  }});
  const {chromium} = require(values['playwright-module']);
  const browser = await chromium.launch({channel:'chrome', headless:true});
  try { await exportJournalPosters(browser, values.url, { thumbnailsOnly:values['thumbnails-only'], journalKit:values['journal-kit'] }); }
  finally { await browser.close(); }
}
