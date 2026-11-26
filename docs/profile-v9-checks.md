# AboutとHeaderのv9対応

2026-11-27。`origin/main` の `a403db4` から作成した `feat/profile-landscape-v9`。

## 参照元

[Water Cards Example](https://kenji-water-cards-example.fueledcove1.chatgpt.site) のバージョン9。
Sitesに記録されたソースコミットは `7291e8067c5469f14a2db856b725fc4f69669a6d`。
公開HTML、CSS、描画モジュール、モデル、静止SVGを参照した。ZIPと実装ガイドは取得していない。
実行時の資産はすべてこのリポジトリから配信する。

## 変更内容

- Aboutは3テーマのタブ、見出し、本文、縦書きの短文、hello.・杭州・3つのことばの図をv9に合わせた。表示順はHero、Things made.、About、Journal。
- 点はカーソルの位置と速度に反応し、離れた後は減衰して復帰する。塔・幹・岸の座標を固定し、濃淡と大きさで反応する。反射用の点をモデルから削除した。
- 描画はWebGL、Canvas2D、HTMLと静止SVGの順に代替する。描画に失敗してもテーマ選択と本文を利用できる。JavaScriptなしでは3テーマの本文と図の説明を初期HTMLで提供する。
- 初期状態は保存済みの動作設定に従う。未選択なら停止し、Heroボタンと同期する。OSの動作低減設定を優先する。
- 画面外、タブ非表示、View Transition中は描画時計と見出し演出を停止する。BFCacheでは同寸法のテーマ・時刻・補間状態を維持する。破棄後のイベントで再開しない。
- ホームのHeaderにWorks・Journal・Aboutと680px以下の開閉メニューを追加した。Escape、リンク選択、PC幅への変更、履歴復帰で閉じる。JavaScriptなしでもリンクを表示する。
- 記事・一覧ページにも3リンクを追加した。Heroの背景、作品・記事本文、ページURL、既存アンカーは維持した。
- Header・Hero・Works・About・Journal・Footerと記事ページの外枠は、共通の最大幅1200pxと左右余白を使用する。680px以下の左右余白は24px。
- 日本語フォントのサブセットを再生成し、旧About専用のJS・CSS・図・生成スクリプトを削除した。

## 検証結果

初回はNode.js 24.22.2、幅の統一後は24.22.3で確認。pnpmは12.23.0を使用。ロックファイルと依存定義の変更なし。

| 項目 | 結果 |
| --- | --- |
| `pnpm install --frozen-lockfile` | 成功 |
| `pnpm check` | エラー0、警告0、既存のヒント2件 |
| `pnpm build` | HTML 7ページとRSSを生成 |
| `node --experimental-vm-modules --test scripts/tests/*.test.mjs` | 55件成功 |
| `python3 scripts/verify-profile-build.py` | 7ページ、180件のローカル参照、初期HTMLとアンカーを確認 |
| `python3 scripts/subset-fonts.py` | 日本語文字の収録を確認 |
| `git diff --check` | 成功 |

追加テストでは、ホバー速度、移動量の上限、復帰、固定物の座標、波の減衰、30fpsの時計、停止設定、テーマ選択、タッチのフォーカス、メニュー、描画方式の代替、コンテキスト喪失、BFCacheを検証した。
320・390・768・1440pxでの点の座標計算も確認した。1920pxから2560pxに広げても、Aboutの図の大きさと中央からの位置が変わらないことを検証した。

## 未確認項目

ブラウザ機能が利用できなかったため、画面の目視確認、比較画像、実GPUのWebGL描画、実ブラウザのCanvas2D描画は未確認。
自動テストのDOM・Canvas・WebGLの代替実装は、実際のレイアウトやGPU描画の保証にはならない。
実機でのタッチ操作とフレームレートも未確認。
