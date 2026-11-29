import water from '../assets/profile/gallery-water.webp';
import workbench from '../assets/profile/gallery-workbench.webp';
import forest from '../assets/profile/gallery-forest.webp';
import study from '../assets/profile/gallery-study.webp';
import mist from '../assets/profile/gallery-mist.webp';
import computer from '../assets/profile/gallery-interface.webp';
import type {ImageMetadata} from 'astro';
import type {profileScenes} from './profile';

export interface ProfilePhoto {
  image: ImageMetadata;
  scene: (typeof profileScenes)[number]['id'];
  alt: string;
  /** Normalized object-position; omitted axes default to the centre. */
  objectX?: number;
  objectY?: number;
}

// Replace the image import and alt text here; animation and colours are derived automatically.
export const profilePhotos: readonly ProfilePhoto[] = [
  {image: water, scene: 'letters', alt: '木漏れ日を映す青緑の湖面。'},
  {image: workbench, scene: 'letters', alt: 'ノートパソコンとスケッチのある制作机。'},
  {image: forest, scene: 'city', alt: '水辺に広がる緑の木立。'},
  {image: study, scene: 'city', alt: '画面設計を描いた紙と鉛筆。'},
  {image: mist, scene: 'language', alt: '霧に包まれた湖と山並み。'},
  {image: computer, scene: 'language', alt: '画面デザインとコードを並べた制作環境。'},
] as const;
