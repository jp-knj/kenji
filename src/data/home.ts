import type { ImageMetadata } from 'astro';
import nextChapterPrint from '../assets/journal/next-chapter-print.webp';
import viewTransitionPrint from '../assets/journal/view-transition-print.webp';
import logoMotionPrint from '../assets/journal/logo-motion-print.webp';
import astroRustPrint from '../assets/journal/astro-rust-print.webp';
import whyYohakuPrint from '../assets/journal/why-yohaku-print.webp';
import whyYohaku from '../assets/journal/why-yohaku.svg';
import astroRust from '../assets/journal/astro-rust.svg';
import logoMotion from '../assets/journal/logo-motion.svg';
import viewTransition from '../assets/journal/view-transition.svg';
import nextChapter from '../assets/journal/next-chapter.svg';
import mist from '../assets/profile/gallery-mist.webp';
import study from '../assets/profile/gallery-study.webp';
import mistThumbnail from '../assets/profile/gallery-mist-thumbnail.webp';
import studyThumbnail from '../assets/profile/gallery-study-thumbnail.webp';
import water from '../assets/profile/water-field-cover.svg';
import waterPrint from '../assets/profile/water-field-cover-print.webp';
import diagnosticsArtwork from '../assets/journal/astro-diagnostics.svg';

/** Hand-edited homepage order; article titles and dates resolve from content. */
export type HomeImage = ImageMetadata | {
  src: string;
  width: number;
  height: number;
  format?: never;
};

export type HomeVisual =
  | { kind: 'image'; image: HomeImage; poster?: HomeImage; thumbnail?: HomeImage; aspectRatio: '5/4'; color?: boolean }
  | { kind: 'diagnostics' };

interface ContentItem {
  kind: 'journal' | 'work';
  id: string;
  title?: string;
  description?: string;
  visual?: HomeVisual;
}

interface ExternalItem {
  kind: 'external';
  id: string;
  title: string;
  href: string;
  source: 'GitHub' | '登壇' | 'Zenn';
  description?: string;
  visual?: HomeVisual;
}

export type HomeItem = ContentItem | ExternalItem;

export const pointFieldVisual: HomeVisual = {
  kind: 'image',
  image: { src: '/assets/water-field-points.svg', width: 800, height: 600 },
  aspectRatio: '5/4',
};

const cover = (image: HomeImage, poster: HomeImage): HomeVisual => ({ kind: 'image', image, poster, aspectRatio: '5/4', color: true });

const journalVisuals: Record<string, HomeVisual> = {
  'why-yohaku': cover(whyYohaku, whyYohakuPrint),
  'astro-rust': cover(astroRust, astroRustPrint),
  'logo-motion': cover(logoMotion, logoMotionPrint),
  'view-transition': cover(viewTransition, viewTransitionPrint),
  'pujiang-life': cover(nextChapter, nextChapterPrint),
  'clouds-and-dots': { kind: 'image', image: mist, poster: mistThumbnail, aspectRatio: '5/4' },
  'beyond-a-title': { kind: 'image', image: study, poster: studyThumbnail, aspectRatio: '5/4' },
  'water-field': { kind: 'image', image: water, poster: waterPrint, aspectRatio: '5/4', color: true },
};

export function journalVisual(id: string): HomeVisual {
  return journalVisuals[id] ?? pointFieldVisual;
}

export const thingsMade = [
  { kind: 'work', id: 'why-yohaku' },
  { kind: 'work', id: 'pujiang-life' },
] as const satisfies readonly HomeItem[];

const astroDiagnostics = {
  kind: 'external',
  id: 'astro-diagnostics',
  title: 'astro-diagnostics',
  href: 'https://github.com/jp-knj/astro-diagnostics',
  source: 'GitHub',
  description: 'Astroのサイトを検査する開発ツール。ファイルをまたぐ問題や、変更による差分を確認できます。',
  visual: { kind: 'image', image: diagnosticsArtwork, aspectRatio: '5/4', color: true },
} as const satisfies HomeItem;

export const viewTransitionArticle = {
  kind: 'external',
  id: 'view-transition-architecture',
  title: 'View TransitionでわかるNext.jsとAstroの設計思想',
  href: 'https://zenn.dev/ignorant_kenji/articles/6f501784ee2812',
  source: 'Zenn',
  description: 'ページを移動するとき、前の画面のどこが引き継がれ、どこが入れ替わるのか。View Transitionを例に、Next.jsとAstroの違いを紹介します。',
  visual: journalVisual('view-transition'),
} as const satisfies HomeItem;

export const inTheMaking = [
  { kind: 'journal', id: 'astro-rust' },
  { kind: 'journal', id: 'logo-motion' },
  viewTransitionArticle,
  astroDiagnostics,
] as const satisfies readonly HomeItem[];
