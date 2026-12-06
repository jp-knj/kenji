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
  caption: string;
  href?: string;
  note?: string;
  alt: string;
  ratio: string;
  y: number;
  ink?: 'blue' | 'ochre' | 'red';
  splitPortrait?: boolean;
}

export const aboutPhotos: readonly AboutPhoto[] = [
  { id: 'mural', image: mural, ratio: '4/3', y: 0, ink: 'ochre',
    caption: '上海 安福路', note: '映画書店で見つけた、猫と本の壁画。',
    href: 'https://www.google.com/maps/search/?api=1&query=Anfu+Road+Shanghai+China',
    alt: '上海の安福路にある映画書店の、猫と本の壁画。縦長の部分と右上の部分をつないだ切り抜き。' },
  { id: 'portrait', image: mural, ratio: '4/3', y: 1,
    caption: '上海 安福路', note: '本の壁画を背に、街歩きのひと休み。',
    alt: '上海の安福路で、本の壁画を背景に座るWu Kenji。' },
  { id: 'station', image: station, ratio: '4/3', y: .5, ink: 'blue', splitPortrait: true,
    caption: 'ベルギー アントワープ中央駅', note: 'カンファレンスやOSSを通じて知り合った方からランチに招かれ、ベルギーに。',
    href: 'https://www.google.com/maps/search/?api=1&query=Antwerpen-Centraal+Belgium',
    alt: 'ベルギーのアントワープ中央駅で、リュックを背負って立つWu Kenji。' },
  { id: 'conference', image: conference, ratio: '16/9', y: .5, ink: 'red',
    caption: 'JSNation', note: 'カンファレンスの会場で。',
    href: 'https://jsnation.com/',
    alt: 'JSNationの会場。大きなスクリーンとステージを客席から見渡す。' },
  { id: 'street', image: road, ratio: '4/5', y: .5, ink: 'ochre',
    caption: '浙江省 杭州 平海路', note: '並木の下を、バスや自転車が行き交う。',
    href: 'https://www.google.com/maps/search/?api=1&query=Pinghai+Road+Hangzhou+Zhejiang+China',
    alt: '中国の浙江省杭州市にある平海路。並木の間をバスや自転車、人々が行き交う。' },
  { id: 'koi', image: koi, ratio: '1', y: .5, ink: 'red',
    caption: '浙江省 杭州 西湖', note: '西湖の鯉と、水面に映る木々。',
    alt: '中国の浙江省杭州市にある西湖を泳ぐ鯉と、水面に映る木々。' },
  { id: 'lake', image: lake, ratio: '8/5', y: .5, ink: 'blue',
    caption: '浙江省 杭州 西湖', note: '船の向こうに、雷峰塔と山並み。',
    href: 'https://www.google.com/maps/search/?api=1&query=West+Lake+Hangzhou+Zhejiang+China',
    alt: '中国の浙江省杭州市にある西湖。水面の船と、遠くの雷峰塔と山並み。' },
];

export const aboutGallery = [
  { id: 'china', photos: aboutPhotos.slice(0, 2) },
  { id: 'conference', photos: aboutPhotos.slice(3, 4) },
  { id: 'station', photos: aboutPhotos.slice(2, 3) },
  { id: 'lake', photos: aboutPhotos.slice(6) },
  { id: 'street', photos: aboutPhotos.slice(4, 5) },
  { id: 'koi', photos: aboutPhotos.slice(5, 6) },
];
