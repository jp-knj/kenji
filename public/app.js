import { mountStudy } from './study.js';
import { mountClothField } from './cloth-field.js';
import { createImageSurface } from './image-surface.js';
import { mountTextWaves } from './text-waves.js';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const root = document.documentElement;
root.classList.add('js');
const textWaves = mountTextWaves();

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
document.querySelectorAll('#works,#journal,#about,#study').forEach(section=>sectionObserver.observe(section));

// One clock feeds separate idle fields for the dots and background image mesh.
// Interactive waves are shared, with a softer response in the photograph.
// Real headings and links stay in the document above the moving surface.
const hero = document.querySelector('.hero');
const heroCanvas = document.querySelector('#hero-cloth');
const heroMotion = document.querySelector('#hero-motion');
const heroImage = document.querySelector('#hero-background-image');
const imageSurface = createImageSurface(document.querySelector('#hero-image-surface'), heroImage, {
  sourceElement: heroCanvas,
});
const cloth = mountClothField(heroCanvas, {
  interactionElement: hero,
  color: '#6288a3',
  density: 76,
  coverage: 'hero',
  getAppearance: frame => imageSurface.getDotAppearance(frame),
  onFrame: frame => imageSurface.render(frame),
});
heroImage.addEventListener('load', () => { imageSurface.resize(); cloth.redraw(); }, {once: true});
if (heroImage.complete && heroImage.naturalWidth) cloth.redraw();
function syncHeroMotion() {
  const motion = cloth.getState().motion;
  heroMotion.setAttribute('aria-pressed', String(motion));
  heroMotion.setAttribute('aria-label', motion ? '揺らぎを止める' : '揺らぎを再開する');
  heroMotion.querySelector('span').textContent = motion ? 'Pause' : 'Play';
  hero.dataset.motion = motion ? 'on' : 'off';
  textWaves.setHeroMotion(motion);
}
heroMotion.addEventListener('click', () => {
  cloth.setMotion(!cloth.getState().motion);
  syncHeroMotion();
});
heroCanvas.addEventListener('clothmotionchange', syncHeroMotion);
reducedMotion.addEventListener('change', () => requestAnimationFrame(syncHeroMotion));
syncHeroMotion();
mountStudy(document.querySelector('#form-study'));
