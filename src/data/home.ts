import workbench from '../assets/profile/gallery-workbench.webp';
import interfaceImage from '../assets/profile/gallery-interface.webp';
import mist from '../assets/profile/gallery-mist.webp';
import study from '../assets/profile/gallery-study.webp';
import water from '../assets/profile/water-field-cover.svg';
import workbenchPrint from '../assets/profile/gallery-workbench-print.webp';
import interfacePrint from '../assets/profile/gallery-interface-print.webp';
import mistPrint from '../assets/profile/gallery-mist-print.webp';
import studyPrint from '../assets/profile/gallery-study-print.webp';
import waterPrint from '../assets/profile/water-field-cover-print.webp';

/** Hand-edited homepage order; article titles and dates resolve from content. */
export interface HomeImage {
  src: string;
  width: number;
  height: number;
}

export type HomeVisual =
  | { kind: 'image'; image: HomeImage; poster?: HomeImage; aspectRatio: '16/9' | '5/4' }
  | { kind: 'diagnostics' };

interface ContentItem {
  kind: 'journal' | 'work';
  id: string;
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

const journalVisuals: Record<string, HomeVisual> = {
  'astro-rust': { kind: 'image', image: workbench, poster: workbenchPrint, aspectRatio: '16/9' },
  'clouds-and-dots': { kind: 'image', image: mist, poster: mistPrint, aspectRatio: '16/9' },
  'beyond-a-title': { kind: 'image', image: study, poster: studyPrint, aspectRatio: '16/9' },
  'water-field': { kind: 'image', image: water, poster: waterPrint, aspectRatio: '5/4' },
};

export function journalVisual(id: string): HomeVisual {
  return journalVisuals[id] ?? pointFieldVisual;
}

export const thingsMade = [
  { kind: 'work', id: 'water-field', description: '雲の反射、漂うカード、自己紹介の点描。以前のポートフォリオで試した、ウェブの小さな実験。' },
  {
    kind: 'external',
    id: 'astro-diagnostics',
    title: 'astro-diagnostics',
    href: 'https://github.com/jp-knj/astro-diagnostics',
    source: 'GitHub',
    description: 'Astroのサイト構造を確かめる開発ツール。ファイルをまたぐ問題や、変更による差分を見つけます。',
    visual: { kind: 'diagnostics' },
  },
] as const satisfies readonly HomeItem[];

export const inTheMaking = [
  {
    kind: 'external',
    id: 'astro-rust-talk',
    title: 'AstroとRustで考えるフロントエンドツールチェーンの今',
    href: 'https://speakerdeck.com/knj/astro-to-rust-de-kangaeru-no-ima',
    source: '登壇',
    visual: {
      kind: 'image',
      image: workbench,
      poster: workbenchPrint,
      aspectRatio: '16/9',
    },
  },
  {
    kind: 'external',
    id: 'view-transition-architecture',
    title: 'View TransitionでわかるNext.jsとAstroの設計思想',
    href: 'https://zenn.dev/ignorant_kenji/articles/6f501784ee2812',
    source: 'Zenn',
    visual: {
      kind: 'image',
      image: interfaceImage,
      poster: interfacePrint,
      aspectRatio: '16/9',
    },
  },
  {
    kind: 'journal',
    id: 'clouds-and-dots',
  },
  { kind: 'journal', id: 'beyond-a-title' },
  { kind: 'journal', id: 'water-field' },
] as const satisfies readonly HomeItem[];
