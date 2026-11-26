# Astroへの移行

元の静的サイトのソースコミット: `b30c3d4e7c94db02d715b3575a0101069ba5d635`

Astro 7.4.13へ移行しました。ホームをAstroコンポーネントに分割し、読み物ページは共通レイアウトと
Astro Content Collectionsから生成します。旧 `scripts/build-content.mjs` はAstroのルート生成に置き換えました。

| 移行前 | 移行後 |
| --- | --- |
| `dist/index.html` | `src/pages/index.astro` と `src/components/home/` |
| 生成済みJournal／WorksのHTML | `src/pages/{journal,works}/[slug].astro` と `src/layouts/ArticleLayout.astro` |
| `dist/type-study/index.html` | `src/pages/type-study/index.astro` |
| 手動生成の `dist/feed.xml` | `src/pages/feed.xml.ts` |
| `dist/` 内のCSS・JS・画像・フォント | `public/` 内の同名ファイル |
| `content/` のMarkdown | 同じ場所。`src/content.config.ts` で検証 |

CSSの内容と順序、画像、フォント、Canvasの処理、ページURLと見出しアンカーを維持しています。
HTML-in-CanvasはPlaygroundの浮遊ボタンに引き続き使用し、未対応ブラウザでは同じHTMLボタンを表示します。

`mise install` でNode.jsとpnpmを揃え、`pnpm install --frozen-lockfile` で依存をインストールします。
`pnpm dev` で開発、`pnpm check` で型チェック、`pnpm build` で静的サイトを生成します。
`dist/` は生成物なので直接編集しません。配信先にはビルド後の `dist/` を指定します。
Node.jsとpnpmのバージョンは `mise.toml`、依存パッケージのバージョンは `pnpm-lock.yaml` で管理します。

公開先のURLは `astro.config.mjs` の `site` で変更できます。
元ZIPは削除済みです。サイトの公開先の切り替えは行っていません。
