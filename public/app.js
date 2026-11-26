import { mountReflectionStudy } from './reflection-study.js';
import { mountFloatingCollection } from './floating-collection.js';
import { mountClothField } from './cloth-field.js';
import { createImageSurface } from './image-surface.js';
import { mountTextWaves } from './text-waves.js';
import { readInteractionChoice, rememberInteractionChoice, mountInteractionNotice } from './interaction-notice.js';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const root = document.documentElement;
root.classList.add('js');
let interactionChoice = readInteractionChoice();
let globalMotion = interactionChoice === 'on' && !reducedMotion.matches;
let explicitHeroMotion = false, textWaves = null;
const floatingCollections = [...document.querySelectorAll('[data-floating-collection]')]
  .flatMap(collection => {
    try {
      const instance = mountFloatingCollection(collection);
      instance.setMotion(globalMotion, true);
      return [instance];
    }
    catch (error) { console.warn('Floating collection is using its HTML list.', error); return []; }
  });
let reflectionStudy;
try {
  reflectionStudy = mountReflectionStudy(document.querySelector('[data-reflection-study]'), {
    motion: globalMotion,
    onStateChange: ({heading, motion}) => {
      if (motion) textWaves?.play(heading);
      else textWaves?.stop(heading);
    },
    onMotionChange: (enabled, {source, running}) => {
      if (!running) textWaves?.stop(document.querySelector('[data-profile-heading]'));
      if (source === 'local') chooseInteractions(enabled, true);
    },
  });
  reflectionStudy?.setMotion(globalMotion, true);
}
catch (error) { console.warn('Profile is using its HTML and static diagrams.', error); }

const menu = document.querySelector('.menu-toggle');
const navigation = document.querySelector('#navigation');
function closeMenu() { menu.setAttribute('aria-expanded','false'); menu.setAttribute('aria-label','メニューを開く'); navigation.classList.remove('is-open'); }
menu.addEventListener('click', () => {
  const open = menu.getAttribute('aria-expanded') !== 'true';
  menu.setAttribute('aria-expanded',String(open)); menu.setAttribute('aria-label',open?'メニューを閉じる':'メニューを開く'); navigation.classList.toggle('is-open',open);
});
navigation.querySelectorAll('a').forEach(link => link.addEventListener('click',closeMenu));
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&menu.getAttribute('aria-expanded')==='true'){closeMenu();menu.focus();}});

const progress = document.querySelector('.reading-progress');
let scrollFrame = 0;
function updateScroll() { scrollFrame=0;document.body.classList.toggle('has-scrolled',scrollY>50);const range=root.scrollHeight-innerHeight;progress.style.width=`${range>0?scrollY/range*100:0}%`; }
addEventListener('scroll',()=>{if(!scrollFrame)scrollFrame=requestAnimationFrame(updateScroll);},{passive:true});
addEventListener('resize',updateScroll,{passive:true}); updateScroll();
const sectionObserver = new IntersectionObserver(entries=>{
  for(const entry of entries)if(entry.isIntersecting){navigation.querySelectorAll('a').forEach(link=>{if(link.dataset.section===entry.target.id||link.hash===`#${entry.target.id}`)link.setAttribute('aria-current','location');else link.removeAttribute('aria-current');});}
},{rootMargin:'-15% 0px -65% 0px',threshold:0});
document.querySelectorAll('#works,#journal,#about').forEach(section=>sectionObserver.observe(section));

// One clock feeds separate idle fields for the dots and background image mesh.
// Interactive waves are shared, with a softer response in the photograph.
// Real headings and links stay in the document above the moving surface.
const hero = document.querySelector('.hero');
const heroCanvas = document.querySelector('#hero-cloth');
const heroMotion = document.querySelector('#hero-motion');
const heroHeading = document.querySelector('#hero-heading');
const heroImage = document.querySelector('#hero-background-image');
let imageSurface, cloth;
try {
  imageSurface = createImageSurface(document.querySelector('#hero-image-surface'), heroImage, {
    sourceElement: heroCanvas,
  });
  cloth = mountClothField(heroCanvas, {
    interactionElement: hero, color: '#6288a3', density: 76, coverage: 'hero',
    getAppearance: frame => imageSurface.getDotAppearance(frame),
    onFrame: frame => imageSurface.render(frame),
  });
  cloth.setMotion(globalMotion, true);
  heroImage.addEventListener('load', () => { imageSurface.resize(); cloth.invalidate(); }, {once: true});
  if (heroImage.complete && heroImage.naturalWidth) cloth.invalidate();
} catch (error) {
  imageSurface?.destroy();
  console.warn('Hero is using its still image.', error);
}
function syncHeroMotion() {
  const motion = globalMotion;
  // The page owns the preference, so a media-query callback cannot enable a
  // surface while the visitor is still deciding or has chosen a quiet visit.
  cloth?.setMotion(motion, true);
  heroMotion.setAttribute('aria-pressed', String(motion));
  heroMotion.setAttribute('aria-label', motion ? '揺らぎを止める' : '揺らぎを再開する');
  heroMotion.hidden = false;
  hero.dataset.motion = motion ? 'on' : 'off';
  root.dataset.interactions = interactionChoice ?? 'pending';
  heroHeading?.setAttribute('tabindex', motion ? '0' : '-1');
  if (motion) heroHeading?.setAttribute('aria-describedby', 'hero-letter-help');
  else heroHeading?.removeAttribute('aria-describedby');
  if (motion && !textWaves) textWaves = mountTextWaves();
  textWaves?.setHeroMotion(motion);
  for (const collection of floatingCollections) collection.setMotion(motion, true);
  reflectionStudy?.setMotion(motion, true);
}
function chooseInteractions(enabled, explicit = false) {
  interactionChoice = enabled ? 'on' : 'off';
  rememberInteractionChoice(enabled);
  explicitHeroMotion = explicit;
  globalMotion = Boolean(enabled && (explicit || !reducedMotion.matches));
  syncHeroMotion();
}
heroMotion.addEventListener('click', () => {
  chooseInteractions(!globalMotion, true);
});
reducedMotion.addEventListener('change', () => {
  if (!explicitHeroMotion) globalMotion = interactionChoice === 'on' && !reducedMotion.matches;
  syncHeroMotion();
});
syncHeroMotion();
if (interactionChoice === null) mountInteractionNotice({onChoose: enabled => chooseInteractions(enabled)});
