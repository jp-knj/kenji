# Kenji — 気づきを、かたちに。

KenjiのポートフォリオとJournal。Astro 7による静的サイトです。
元の画像・ローカルフォント・CSS・Canvasアニメーション・ページ間遷移を引き継いでいます。

## 開発

Node.js 22.23.4以上の偶数メジャー版が必要です。使用バージョンは `.node-version` に記録しています。

```sh
npm ci
npm run dev
```

表示されたローカルURLを開きます。確認と本番ビルド:

```sh
npm run check
npm run build
npm run preview
```

`dist/` はビルド出力です。編集するファイルは `src/`、`content/`、`public/` にあります。

## 構成

| 場所 | 内容 |
| --- | --- |
| `src/pages/` | ホーム、Journal、Works、書体比較、RSSのルート |
| `src/layouts/` | 共通のhead、読み物ページ、記事のレイアウト |
| `src/components/` | ホームの各セクション、最新記事、記事の図版 |
| `src/content.config.ts` | Markdownコレクションとメタデータの検証 |
| `src/lib/` | 記事の並び順、日付、読了時間、Markdownの互換処理 |
| `content/journal/`、`content/works/` | 記事のMarkdown |
| `public/` | 既存のCSS、ブラウザ用ES Modules、画像、フォントとライセンス |
| `scripts/` | フォントの再生成と図版の生成 |

CSSの読み込み順と要素のclass・idを維持し、既存のJavaScriptはそのままブラウザで実行しています。
AstroのClientRouterは使用せず、元のネイティブなクロスドキュメントView Transitionsを継続しています。

## 記事の追加

`content/journal/<slug>.md` または `content/works/<slug>.md` を追加します。
slugは半角小文字の英数字とハイフンを使います。

```md
---
title: 記事タイトル
date: 2026-11-25
category: 制作ノート
description: 記事の短い要約
visual: none
---

本文。

## 見出し

続きの本文。
```

`title`、`date`、`category`、`description` は必須です。
`visual` は `none`、`layers`、`orbit`。関連記事は `related`、`relatedTitle`、`relatedLabel` で指定します。
Astro Content Collectionsから記事ページ、Journal一覧、ホームの最新3記事、RSSが生成されます。
従来の `#section-1` 形式の見出しアンカーと外部リンクの動作も維持しています。

公開先のURLを変える場合は `astro.config.mjs` の `site` を更新してください。RSSはこの値を参照します。
ドメイン直下での配信を前提にしています。

## HTML-in-Canvas

Playgroundの「光を見つける」「かたちを探る」「余白を読む」は、実際のHTMLボタンをCanvasへ描画します。
実装は `public/study-links.js`、見た目は `public/study-links.css` です。

- `<canvas content="drawable">` の子に `drawable` 属性付きのボタンを配置。
- `requestPaint()` と `paint` イベントで `drawElementImage()` を呼び出します。
- ヒット領域はブラウザが描画位置に同期します。Tab・矢印キー・Home・Endでの操作も維持しています。
- 未対応または描画に失敗するブラウザでは、同じボタンを同じ位置のHTML表示へ切り替えます。
- アニメーションは既存のStudyの時計を共有し、非表示時や動きを減らす設定を尊重します。

`#form-study .fs-stage` の `data-link-renderer` が `html-in-canvas` ならネイティブ描画、
`dom-overlay` ならHTML表示です。`data-link-paints` で描画回数を確認できます。
APIの仕様は [Chrome公式ドキュメント](https://developer.chrome.com/docs/modern-web-guidance/guides/visual-design/expose-canvas-content-to-browser-features) を参照してください。

## 画像とフォント

画像とフォントは同梱済みです。各フォントのライセンスと出典は `public/assets/fonts/` にあります。
日本語の文章を追加したときは、必要に応じてサブセットを更新します。

```sh
python3 -m pip install fonttools brotli
python3 scripts/subset-fonts.py
npm run build
```

図版の再生成は `node scripts/build-study-illustrations.mjs`、表示用フォントの再生成は
`python3 scripts/build-display-fonts.py` です。生成先はいずれも `public/assets/` です。

元の静的サイトの設計・出典・検証履歴は [移行前の実装メモ](docs/legacy-implementation-notes.md) に保存しています。
今回の表示比較と操作確認は [Astro移行の検証記録](docs/astro-migration-checks.md) を参照してください。
