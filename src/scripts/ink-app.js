import { mountWorkSwitch } from './work-switch.js';
import { mountTypeMotion } from './type-motion.js';
import { mountEditorialMotion } from './editorial-motion.js';
import { mountPrintEffects } from './print-effects.js';
import { mountPaperGrain } from './paper-grain.js';
import { mountAboutSticky } from './about-sticky.js';
import { mountLogoHover, mountImageHover } from './logo-hover.js';
import { prepareLoadingScreen } from './loading-readiness.js';
import { mountHeroTopics } from './hero-topics.js';

const sharedPrint = mountPrintEffects(document);
// Keep the native link boxes still during title and artwork transitions.
mountEditorialMotion(document);
mountLogoHover(document);
mountHeroTopics(document);
mountTypeMotion(document.querySelector('main'));
mountWorkSwitch(document.querySelector('[data-work-switch]'));
for (const image of document.querySelectorAll('[data-image-hover]:not(.work-art)')) mountImageHover(image);
mountPaperGrain(document);
mountAboutSticky(document);
prepareLoadingScreen(document, sharedPrint);
