import type { ImageMetadata } from 'astro';
import mural from '../assets/profile/kenji-cat-mural.webp';
import station from '../assets/profile/kenji-station.webp';
import conference from '../assets/profile/jsnation-audience.webp';
import road from '../assets/profile/hangzhou-pinghai-road.webp';
import koi from '../assets/profile/hangzhou-west-lake-koi.webp';
import lake from '../assets/profile/hangzhou-west-lake.webp';
import fosdem from '../assets/profile/fosdem.webp';
import muralPrint from '../assets/profile/about-portrait-print.webp';
import stationPrint from '../assets/profile/about-station-print.webp';
import conferencePrint from '../assets/profile/about-conference-print.webp';
import roadPrint from '../assets/profile/about-street-print.webp';
import koiPrint from '../assets/profile/about-koi-print.webp';
import lakePrint from '../assets/profile/about-lake-print.webp';
import fosdemPrint from '../assets/profile/about-fosdem-print.webp';

export interface AboutPhoto {
  id: string;
  image: ImageMetadata;
  poster?: ImageMetadata;
  caption: string;
  href?: string;
  note?: string;
  alt: string;
  ratio: string;
  x?: number;
  y: number;
  ink?: 'blue' | 'ochre' | 'red';
  processed?: boolean;
  /** Person silhouette in a normalized 100 × 100 image viewport. */
  personMask?: string;
}

export const aboutPhotos: readonly AboutPhoto[] = [
  { id: 'fosdem', image: fosdem, poster: fosdemPrint, ratio: '16/9', y: .6, ink: 'ochre',
    caption: 'FOSDEM', note: '会場に集まった参加者たち。',
    alt: 'カンファレンス会場の客席に集まった参加者たち。' },
  { id: 'portrait', image: mural, poster: muralPrint, ratio: '4/5', x: .5, y: 1, ink: 'blue', processed: true,
    personMask: '44,57 46,55 50,55 53.5,57 54.5,61 54.5,64 53.2,67 55,69 58,74 60.5,82 61.7,89 61.7,100 36.7,100 37,94 38.5,84 40,74 44.2,67 44,64 43.8,61',
    caption: '上海 安福路', note: '本の壁画を背に、街歩きのひと休み。',
    href: 'https://www.google.com/maps/search/?api=1&query=Anfu+Road+Shanghai+China',
    alt: '上海の安福路で、本の壁画を背景に座るKenji Wu。' },
  { id: 'station', image: station, poster: stationPrint, ratio: '4/5', x: .77, y: .5, ink: 'blue', processed: true,
    personMask: '56.5,60 57.5,57.5 60,56 62.5,57.5 63.8,61 63.8,64 62.8,65.5 65,67 67.2,69 67.5,73 68.7,76 68.7,82 68,85 66,85 65.8,89 64.5,94.5 64.5,100 58.2,100 58,96 57.8,92 55.5,86 56,77 56.8,69 58,65 56.7,63',
    caption: 'ベルギー アントワープ中央駅', note: 'カンファレンスやOSSを通じて、ベルギーに。',
    href: 'https://www.google.com/maps/search/?api=1&query=Antwerpen-Centraal+Belgium',
    alt: 'ベルギーのアントワープ中央駅で、リュックを背負って立つKenji Wu。' },
  { id: 'conference', image: conference, poster: conferencePrint, ratio: '16/9', y: .5, ink: 'red',
    caption: 'JSNation', note: 'カンファレンスの会場で。',
    href: 'https://jsnation.com/',
    alt: 'JSNationの会場。大きなスクリーンとステージを客席から見渡す。' },
  { id: 'street', image: road, poster: roadPrint, ratio: '4/5', y: .5, ink: 'ochre',
    caption: '浙江省 杭州 平海路', note: '並木の下を、バスや自転車が行き交う。',
    href: 'https://www.google.com/maps/search/?api=1&query=Pinghai+Road+Hangzhou+Zhejiang+China',
    alt: '中国の浙江省杭州市にある平海路。並木の間をバスや自転車、人々が行き交う。' },
  { id: 'koi', image: koi, poster: koiPrint, ratio: '1', y: .5, ink: 'red',
    caption: '浙江省 杭州 西湖', note: '西湖の鯉と、水面に映る木々。',
    alt: '中国の浙江省杭州市にある西湖を泳ぐ鯉と、水面に映る木々。' },
  { id: 'lake', image: lake, poster: lakePrint, ratio: '8/5', y: .5, ink: 'blue',
    caption: '浙江省 杭州 西湖', note: '船の向こうに、雷峰塔と山並み。',
    href: 'https://www.google.com/maps/search/?api=1&query=West+Lake+Hangzhou+Zhejiang+China',
    alt: '中国の浙江省杭州市にある西湖。水面の船と、遠くの雷峰塔と山並み。' },
];
