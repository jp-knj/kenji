import type { ImageMetadata } from 'astro';
import mural from '../assets/profile/kenji-cat-mural.webp';
import station from '../assets/profile/kenji-station.webp';
import conference from '../assets/profile/jsnation-audience.webp';
import road from '../assets/profile/hangzhou-pinghai-road.webp';
import koi from '../assets/profile/hangzhou-west-lake-koi.webp';
import lake from '../assets/profile/hangzhou-west-lake.webp';

interface AboutPhoto {
  id: string;
  image: ImageMetadata;
  palette: 'blue' | 'ochre' | 'red';
  caption: string;
  note: string;
  alt: string;
  ratio: string;
  y: number;
  softPrint?: boolean;
  coverPerson?: boolean;
}

export const aboutPhotos: readonly AboutPhoto[] = [
  { id: 'mural', image: mural, palette: 'ochre', ratio: '4/3', y: 0,
    caption: '中国で見つけた壁画', note: '猫と、本と、街の文字',
    alt: '中国の街角で見つけた猫と本の壁画。縦長の部分と右上の部分をつないだ切り抜き。' },
  { id: 'portrait', image: mural, palette: 'ochre', ratio: '4/3', y: 1, softPrint: true,
    caption: '中国の街角で', note: '本の壁画と、街歩きのひと休み',
    alt: '中国の街角で、本の壁画を背景に座るKenjiを、粗い点描で表した写真。' },
  { id: 'station', image: station, palette: 'blue', ratio: '4/3', y: .5, coverPerson: true,
    caption: '旅先の駅で', note: 'ガラスと鉄骨がつくる、大きな屋根',
    alt: 'ガラスと鉄骨の大きな駅。人物の部分を青い四角で覆った写真。' },
  { id: 'conference', image: conference, palette: 'red', ratio: '16/9', y: .5,
    caption: 'JSNationの会場', note: '同じ技術に関心がある人たちと',
    alt: 'JSNationの会場。大きなスクリーンとステージを客席から見渡す。' },
  { id: 'street', image: road, palette: 'ochre', ratio: '4/5', y: .5,
    caption: '杭州・平海路', note: '並木と街の往来',
    alt: '中国・杭州の平海路。並木の間をバスや自転車、人々が行き交う。' },
  { id: 'koi', image: koi, palette: 'red', ratio: '1', y: .5,
    caption: '西湖の鯉', note: '水面に映る木々',
    alt: '中国・杭州の西湖を泳ぐ鯉と、水面に映る木々。' },
  { id: 'lake', image: lake, palette: 'blue', ratio: '8/5', y: .5,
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
