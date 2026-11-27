# AboutとHeaderの統合・検証記録

2026-11-27。`feat/profile-landscape-v9` に `main` の `0cb40c1`（PR #4）を取り込み、競合を解消した。

## 参照元と現在の実装

当初は [Water Cards Example](https://kenji-water-cards-example.fueledcove1.chatgpt.site) のバージョン9を参照した。Sitesのソースコミットは `7291e8067c5469f14a2db856b725fc4f69669a6d`。
統合後のAboutはmainの `ProfileLandscape.astro` と `ProfileLandscapeStage.astro` を使用する。大きな縦リスト、静止した見出し、HTML-in-Canvas、本文と図の配置、根元を覆う水面はPR #4の実装を維持した。詳細は [profile-landscape-checks.md](profile-landscape-checks.md) を参照。

## 統合後の変更

- 表示順はHero、Things made.、About、Journal、Closing。
- HeaderにWorks・Journal・Aboutを表示。スマートフォンでは開閉メニューを使用し、Escape、リンク選択、PC幅への変更、履歴復帰で閉じる。JavaScriptなしでも3リンクを表示する。
- 記事・一覧にも3リンクを追加。HeaderからFooter、記事・一覧の外枠は共通の最大幅1200pxを使用する。680px以下の左右余白は24px。
- 幅と左右余白は `public/styles.css` の共通変数で指定。Headerのメニューとスクロール時の背景はAstroコンポーネント内のCSSに移した。
- Aboutの文字と図はコンテンツ領域を基準に配置し、背景は画面全体に描画する。元モデルはmainのJSONを使い、反射用の点を描画時に除外する。
- HeroとJournalの動作、セクションの余白、各コンポーネントのCSS、単独デモと配布ZIPはmainの内容を維持した。
- 日本語フォントを統合後の原稿で再生成。旧About専用の描画モジュール・静止図・生成スクリプト・テストを削除した。重複するモデルJSONと旧CSSも削除した。

## 検証結果

Node.js 24.22.3、pnpm 12.23.0を使用。コマンドは `mise exec --` 経由で実行した。依存定義とロックファイルの変更なし。

| 項目 | 結果 |
| --- | --- |
| `pnpm check` | エラー0、警告0、既存のヒント2件 |
| `pnpm test` | 74件成功 |
| `pnpm build` | HTML 8ページとRSSを生成 |
| `pnpm profile:verify` | 8ページ、171件のローカル参照、各コンポーネントのCSS、本文・操作・アンカー・モデル・元ZIPを確認 |
| `python3 scripts/subset-fonts.py` | 59ファイルの日本語文字を収録 |
| `git diff --check` | 成功 |

mainの描画・操作テストに加え、モバイルメニュー、初回描画への停止設定の引き渡し、入力速度と移動量、Canvas2Dの座標を確認した。1920pxと2560pxでもAboutの図の大きさと中央からの位置が変わらないことを検証した。

## 未確認項目

競合解消後のブラウザーでの目視確認と実GPU描画は未実施。PR #4の画面確認記録とは区別する。
自動テストのDOM・Canvas・WebGLの代替実装は、実際のレイアウトやGPU描画の保証にはならない。
