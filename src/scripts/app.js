import { mountProfileGallery } from './profile-gallery.js';
import { mountSiteNavigation } from './site-navigation.js';
import { mountFloatingCollection } from './floating-collection.js';
import { mountClothField } from './cloth-field.js';
import { createImageSurface } from './image-surface.js';
import { createHeroStippleSurface } from './hero-stipple.js';
import { mountClosingStipples } from './closing-stipple.js';
import { mountTextWaves } from './text-waves.js';
import { readInteractionChoice, rememberInteractionChoice, mountInteractionNotice } from './interaction-notice.js';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const root = document.documentElement;
root.classList.add('js');
let interactionChoice = readInteractionChoice();
let globalMotion = interactionChoice === 'on' && !reducedMotion.matches;
let explicitHeroMotion = false, textWaves = null;
const closingStipples = mountClosingStipples();
const floatingCollections = [...document.querySelectorAll('[data-floating-collection]')]
  .flatMap(collection => {
    try {
      const instance = mountFloatingCollection(collection);
      instance.setMotion(globalMotion, true);
      return [instance];
    }
    catch (error) { console.warn('Floating collection is using its HTML list.', error); return []; }
  });
const profileGalleries = [...document.querySelectorAll('[data-profile-gallery]')].flatMap(section => {
  try {
    const instance = mountProfileGallery(section, {motion: globalMotion});
    return instance ? [instance] : [];
  } catch (error) {
    console.warn('Profile is using its HTML content.', error); return [];
  }
});

mountSiteNavigation(document.querySelector('[data-site-header]'));
const navigation = document.querySelector('#navigation');

const progress = document.querySelector('.reading-progress');
let scrollFrame = 0;
function updateScroll() { scrollFrame=0;const range=root.scrollHeight-innerHeight;progress.style.width=`${range>0?scrollY/range*100:0}%`; }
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
const heroStage = document.querySelector('.hero-stage') || hero;
const heroCanvas = document.querySelector('#hero-cloth');
const heroMotion = document.querySelector('#hero-motion');
const heroHeading = document.querySelector('#hero-heading');
const heroImage = document.querySelector('#hero-background-image');
let imageSurface, cloth, heroStipple;
try {
  heroStipple = createHeroStippleSurface(heroCanvas);
  imageSurface = createImageSurface(document.querySelector('#hero-image-surface'), heroImage, {
    sourceElement: heroCanvas,
    skyImage: document.querySelector('#hero-sky-source'),
    foregroundImage: document.querySelector('#hero-branch-source'),
  });
  cloth = mountClothField(heroCanvas, {
    interactionElement: heroStage, color: '#6288a3', density: 76, coverage: 'hero', fineWater: true,
    drawPoints: false,
    onFrame: frame => {
      imageSurface.render(frame);
      heroStipple.render(frame, imageSurface.getDotAppearance(frame));
    },
  });
  cloth.setMotion(globalMotion, true);
  heroImage.addEventListener('load', () => { imageSurface.resize(); cloth.invalidate(); }, {once: true});
  if (heroImage.complete && heroImage.naturalWidth) cloth.invalidate();
} catch (error) {
  imageSurface?.destroy();
  heroStipple?.destroy();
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
  for (const profile of profileGalleries) profile.setMotion(motion);
  for (const closing of closingStipples) closing.setMotion(motion);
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
