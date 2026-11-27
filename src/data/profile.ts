/** Approved profile copy and diagram descriptions. Keep every scene in HTML. */
export const profileDiagrams = [
  { name: 'Visual', caption: '見え方をつくる' },
  { name: 'Software', caption: '仕組みをつくる' },
  { name: 'Languages', caption: '人と伝え合う' },
] as const;

export const profileScenes = [
  {
    id: 'letters', label: 'わたし', menuLabel: 'Looking closer',
    title: ['Looking closer'],
    thought: '気になるものを、つくりながら確かめていく。',
    body: 'Kenjiです。気になることを見つけたら、手を動かして確かめてみる。プレイドではデザインエンジニアとして、デザインと実装のあいだを行き来しています。つくることを通して、ものの見方を広げています。',
    detail: '気になることの、その先へ。',
    alternative: 'hello. の文字を形づくる青い点。触れると点がほどけ、周りへ波が広がります。',
  },
  {
    id: 'city', label: '暮らし', menuLabel: 'Live in Hangzhou',
    title: ['Live in Hangzhou'],
    thought: '場所が変わると、いつもの見方も変わる。',
    body: '山口県出身。マニラで働いていたこともあり、いまは中国・杭州で暮らしています。場所が変わると、当たり前だと思っていたことにも違う見え方が生まれる。そんな日々の気づきを、つくることにつなげています。',
    detail: '杭州の日々から。',
    alternative: '淡い山並みの手前に立つ雷峰塔を思わせる点描の塔。左に柳、手前に広い水面。触れると葉先が揺れ、塔や岸の点に光が広がります。建築と岸の形は保ちます。',
  },
  {
    id: 'language', label: 'ことば', menuLabel: 'Communicate with them',
    title: ['Communicate with them'],
    thought: '見た目、仕組み、ことば。伝えるかたちは、ひとつじゃない。',
    body: '見た目で伝えること。ソフトウェアとして動かすこと。人とことばを交わすこと。プレイドでのデザインと実装、Astroでの国や言語を越えた交流。そのあいだを行き来しながら、気づきをかたちにしています。',
    detail: '見えるものと、見えないもの。',
    alternative: 'Visualは円と矩形を配置した画面、Softwareはコード記号、Languagesは向き合う吹き出し。独立した3つの点描は、触れると点が押し分けられ、ゆっくり形へ戻ります。',
  },
] as const;
