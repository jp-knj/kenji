/** Hand-edited homepage order; article titles and dates resolve from content. */
export interface HomeImage {
  src: string;
  width: number;
  height: number;
}

export type HomeVisual =
  | { kind: 'image'; image: HomeImage }
  | { kind: 'diagnostics' };

interface ContentItem {
  kind: 'journal' | 'work';
  id: string;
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
};

export const thingsMade = [
  { kind: 'work', id: 'water-field' },
  {
    kind: 'external',
    id: 'astro-diagnostics',
    title: 'astro-diagnostics',
    href: 'https://github.com/jp-knj/astro-diagnostics',
    source: 'GitHub',
    description: 'Astroのサイト構造を確かめる道具。ファイルをまたぐ問題と、変更による差分を見つける。',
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
      image: { src: '/assets/home/toolchain-modules.svg', width: 600, height: 400 },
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
      image: { src: '/assets/home/transition-windows.svg', width: 600, height: 400 },
    },
  },
  {
    kind: 'journal',
    id: 'clouds-and-dots',
    visual: {
      kind: 'image',
      image: { src: '/assets/home/clouds-and-dots.svg', width: 600, height: 400 },
    },
  },
] as const satisfies readonly HomeItem[];
