import type { ImageMetadata } from 'astro';
import mural from '../assets/profile/kenji-cat-mural.webp';
import station from '../assets/profile/kenji-station.webp';
import conference from '../assets/profile/jsnation-audience.webp';
import road from '../assets/profile/hangzhou-pinghai-road.webp';
import koi from '../assets/profile/hangzhou-west-lake-koi.webp';
import lake from '../assets/profile/hangzhou-west-lake.webp';

export const aboutBiography = [
  'Wu Kenjiです。プレイドのデザイン組織、Communication Design Teamに所属するデザインエンジニアです。サービスサイトやコーポレートサイトの制作、CMSの移行、デザインシステムの整備を担当しています。画面の見せ方と、それを実現するコードの両方に取り組んでいます。',
  '以前はマニラで、オフショアの受託開発にプロジェクトマネージャーとして携わっていました。日本の顧客とフィリピンの開発チームの間に立ち、要件整理や開発調整、実装を担当。その後、SaaSの開発を経て現在の仕事に至ります。',
  '個人では開発ツールもつくっています。TypeScriptに加えて、GoやRustも書きます。Astroのメンテナーとして開発に参加し、Astro Japan Communityを主催しています。',
] as const;

export const aboutCareer = [
  {
    company: 'プレイド',
    role: 'デザインエンジニア',
    description: 'デザイン組織のCommunication Design Teamに所属。サービスサイトやコーポレートサイトの制作、CMSの移行、デザインシステムの整備を担当しています。画面の見せ方と実装の両面から、ウェブサイトや共通のUIをつくっています。',
  },
  {
    company: 'basic',
    role: 'フロントエンド／フルスタックエンジニア',
    description: 'SaaSの機能開発を担当。既存フロントエンドの改善や共通UIの整備にも取り組みました。',
  },
  {
    company: 'YNS Philippines Inc.',
    role: 'プロジェクトマネージャー／フロントエンドエンジニア',
    description: 'マニラを拠点とするオフショアの受託開発に従事。日本の顧客との要件整理、フィリピンの開発チームとの調整、実装を担当しました。',
  },
] as const;

interface AboutPhoto {
  id: string;
  image: ImageMetadata;
  caption: string;
  note: string;
  alt: string;
  ratio: string;
  y: number;
  ink?: 'blue' | 'ochre' | 'red';
  splitPortrait?: boolean;
}

export const aboutPhotos: readonly AboutPhoto[] = [
  { id: 'mural', image: mural, ratio: '4/3', y: 0, ink: 'ochre',
    caption: '中国で見つけた壁画', note: '猫と、本と、街の文字',
    alt: '中国の街角で見つけた猫と本の壁画。縦長の部分と右上の部分をつないだ切り抜き。' },
  { id: 'portrait', image: mural, ratio: '4/3', y: 1,
    caption: '中国の街角で', note: '本の壁画と、街歩きのひと休み',
    alt: '中国の街角で、本の壁画を背景に座るKenji。' },
  { id: 'station', image: station, ratio: '4/3', y: .5, ink: 'blue', splitPortrait: true,
    caption: '旅先の駅で', note: 'ガラスと鉄骨がつくる、大きな屋根',
    alt: 'ガラスと鉄骨の大きな駅で、リュックを背負って立つKenji。' },
  { id: 'conference', image: conference, ratio: '16/9', y: .5, ink: 'red',
    caption: 'JSNationの会場', note: '同じ技術に関心がある人たちと',
    alt: 'JSNationの会場。大きなスクリーンとステージを客席から見渡す。' },
  { id: 'street', image: road, ratio: '4/5', y: .5, ink: 'ochre',
    caption: '杭州・平海路', note: '並木と街の往来',
    alt: '中国・杭州の平海路。並木の間をバスや自転車、人々が行き交う。' },
  { id: 'koi', image: koi, ratio: '1', y: .5, ink: 'red',
    caption: '西湖の鯉', note: '水面に映る木々',
    alt: '中国・杭州の西湖を泳ぐ鯉と、水面に映る木々。' },
  { id: 'lake', image: lake, ratio: '8/5', y: .5, ink: 'blue',
    caption: '杭州・西湖', note: '水面と、遠くの山並み',
    alt: '中国・杭州の西湖。水面の船と、遠くの雷峰塔と山並み。' },
];

export const aboutGallery = [
  { id: 'china', photos: aboutPhotos.slice(0, 2) },
  { id: 'station', photos: aboutPhotos.slice(2, 3) },
  { id: 'conference', photos: aboutPhotos.slice(3, 4) },
  { id: 'street', photos: aboutPhotos.slice(4, 5) },
  { id: 'koi', photos: aboutPhotos.slice(5, 6) },
  { id: 'essay', photos: [] },
  { id: 'lake', photos: aboutPhotos.slice(6) },
];
