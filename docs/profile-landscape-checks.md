# ProfileLandscape 改訂5 — Kenjiへの移植と検証

2026年11月27日（日本時間）。作業先は `jp-knj/kenji`。PR用ブランチは `feat/profile-landscape-layout`。
実装とローカル検証の記録です。確認用Sitesの更新・本番公開・マージは行っていません。`simplify-homepage` は変更していません。

## 引き継いだソース

参照：[改訂5の単独確認ページ](https://kenji-water-cards-example.fueledcove1.chatgpt.site/examples/profile-landscape/)。
同サイトの `/downloads/kenji-water-landscape-handoff-20261126.zip` を取得しました。

- 元ZIP：34ファイル、3,077,897バイト。
- SHA-256：`9774aa1115440a47a869f6f139e9f72b783ac0a7638635bf3518bea6eaa8b0f2`。ユーザー提供の記録と一致。
- ユーザー提供の公開記録：2026-11-26 23:36 JST、version 9、コミット `7291e8067c5469f14a2db856b725fc4f69669a6d`。
- その公開結果、Cloud Chrome / Canvas2D、GLESの検証は引き継ぎ元の履歴です。本移植で再実施した結果とは扱いません。
- 元ZIPを `public/downloads/` にそのまま保存。Blender / GLB・生成Python・元JSON・オフラインの `demo/index.html` もZIP内にあります。このZIPは確認用サイトの改訂5ソースであり、下記の本番統合に合わせた追加修正はこのリポジトリのソースを参照してください。
- 元ガイド：[profile-landscape-handoff.md](profile-landscape-handoff.md)、[profile-landscape-integration.md](profile-landscape-integration.md)。

## このリポジトリでの接続

追加指示に合わせ、ホームは **Hero → Works（Things made.）→ ProfileLandscape（About）→ Journal → Closing → Footer** の順に配置。
ホームは「わたし」、単独デモは「暮らし」から開始。Looking closer / Live in Hangzhou / Communicate with themを大きく縦に並べた3つのbuttonで、同じ領域の見出し・本文・点群を切り替えます。
ホームと単独デモは `ProfileLandscape.astro` を直接使います。未使用の互換コンポーネントと旧描画モジュールは削除済みです。
Headerと共通幅の追加変更は [profile-v9-checks.md](profile-v9-checks.md) を参照してください。

- `profile.ts` の承認済み3本文を維持し、見出し・リード・代替説明・図の名称と補足を一元管理。
- 実HTMLの3本文と別タブの説明を維持。通常button・`aria-pressed` / `aria-controls`・ライブ通知を使用し、JavaScriptなしでは3本文を全表示します。
- `#about` / `#study`、Astro Japan / Talks、Hero、作品・記事リンクを維持。現在地監視は `#works,#journal,#about` のみ。
- WebGL 1 → Canvas2D → 選択可能なコンパクトHTML。JavaScriptなしでは3パネルを通常フローで出力。
- CPUでモーフ・風・押し分け・速度追従・減衰ばね・伝播する波を計算。描画側は確定済みの座標を使用。
- 鏡像kind 2、元水面kind 3、下部kind 4を点描から除外。`headingTexture` は追加していません。
- 元JSONは7,850点。除外後5,840点と補助地形288点で6,128スロット。わたし2,800点、ことば2,100点を可視化。塔・岸・幹の入力による変位は0。
- ステージは見出しリストの実寸、共通の間隔、本文・オブジェクト領域の合計から高さを決定。同じ幅では全テーマで高さを共有。30fps・DPR上限2とGPU / Canvas2Dのピクセル容量制限を維持。
- Heroの既存の選択ダイアログ・停止操作から初期motionと `setMotion()` を渡し、独自のMotion / Resetは追加しない。
- 日本語WOFF2を手動で再生成し、新規原稿と代替説明の欠字を補完。通常のcheck / buildは外部フォント取得を行わない。
- 現在の体験を説明するWater Field・制作ノートの旧表現を更新。READMEは `# Kenji` のまま。

### 元ソースから補強した点

`mountProfileLandscape(root, {motion})` でサイトの初期設定を尊重。同じrootの再マウントは同じAPIを返します。
`setMotion` / `getState` / `destroy` を公開し、`getState().running` で描画の稼働を確認できます。

WebGLの描画失敗からCanvas2Dへ切り替える途中でもRAFを二重に起動しません。
差し替え後のCanvasもコンテキスト喪失を監視し、HTMLまでのフォールバックで選択とフォーカスを維持します。

`siteviewtransitionstatechange` の entering / active / leavingで描画時計を停止。見出しは後述の追加指示で静止に変更しました。
`pagehide.persisted` では時計を停止して復帰可能なインスタンスを保持し、`pageshow` で時間の飛びを避けて再開。
非persistedの最終退出と `destroy()` ではイベント、Observer、RAF、GPUリソースを解放し、HTMLの通常表示へ戻します。
`[data-profile-heading]` は既存 `mountTextWaves()` の一括監視から除外しています。

## 追加指示：HTML-in-Canvasと静止見出し

ユーザーの追加指示に従い、当初の「HTML-in-Canvasではない」「見出しを約2秒動かす」という改訂5の仕様を、このリポジトリでは次のように変更しました。引き継ぎ元ZIPは当時の原本のままです。

- `public/profile-html-surface.js` を追加。背景のWebGL / Canvas2Dは維持し、前面の透過2D Canvasで `content="drawable"` / `drawable` / `drawElementImage()` / `requestPaint()` を使います。
- `.kp-content` に元の見出し・紹介文・リンク・図ラベル・テーマbuttonをまとめ、同じノードをCanvasへ移します。Canvasを `aria-hidden` にしません。文字列への変換、HTML複製、画像化ライブラリは使いません。
- 2D APIの自動geometry同期を使用。CSS位置と実際の描画サイズにDPRを反映し、意味・リンク先・操作ハンドラーをそのまま保ちます。
- 内容・フォーカス・CSS状態の変更時だけ再描画し、最大30fps。風景が動いても変化しない本文を毎フレーム描き直しません。独立したRAFや物理時計は追加しません。
- 未対応、初回の空描画、`paint`不発、描画例外、コンテキスト喪失時は同じHTMLを戻し、フォーカスを保持します。文字を低解像度へ縮小せず、過大なバッファが必要な場合もDOMへ戻します。
- Aboutの見出しは全テーマで静止。傾き・屈折・再入場のCSSアニメーションと見出しObserverを削除。テーマ変更時は文言だけを切り替え、水面と点群の入力応答・約2秒のモーフを維持します。
- 「気づきを、かたちに。」はHero、ホームのtitle / description、同文を表示する制作ノートから削除しました。承認済み3本文は維持しています。
- HeroのSNSリンクと空の下部行を削除し、名前だけの表示へ整理。名前の動作範囲の計算も下部行がない構造へ対応しました。

APIの参照：[Chrome公式2Dガイド](https://developer.chrome.com/docs/web-platform/html-in-canvas/2d)、[geometry・アクセシビリティ・フォールバック](https://developer.chrome.com/docs/web-platform/html-in-canvas/concepts)。API契約のテストは実ブラウザーでの表示・クリック位置・読み上げの検証とは区別します。

## 大きな縦リストとコンテンツの置き換え

「A FEW SIDES OF ME」を削除し、Looking closer / Live in Hangzhou / Communicate with themを大きな縦リストとして表示。3つの見出しbuttonをクリック・フォーカスすると、その下の共通エリアの本文・点描を切り替えます。追加指示に従いホバーによるテーマ変更を削除し、点の押し分けと波の入力応答は維持しています。上下左右の矢印・Home / Endでも選択できます。表示中の本文は1つで、非選択の実HTMLパネルはhiddenにします。スクロール進行では切り替えません。

`ProfileLandscapeStage.astro` にHTMLと描画ステージをまとめています。モデルJSONはセクションへ1回だけ埋め込み、読み込み結果をキャッシュ。1つのコントローラーが選択・モーフ・入力応答・停止を管理します。

共通の `.page-width` を `public/styles.css` へ移し、Works / About / Journalで同じ左右余白と最大1,200pxを使用。Aboutのセクションと文字はその幅に揃え、描画ステージだけをスクロールバーを除くビューポート幅へ拡張します。図のラベルと本文は共通幅を基準に配置し、点描が横へ広がる構成です。番号とkickerを削除し、大きな見出しリストの下へ、本文を左・オブジェクトを右に配置。狭幅では本文とオブジェクトを上下に並べます。各図の投影・配置は実際のオブジェクト領域の寸法を基準に計算します。

HTML-in-Canvas / WebGL → Canvas2D → HTML、画面外停止、Heroの共通停止・再開を維持。共有JSON、狭い文字幅と広い描画幅、選択とフォーカスの同期、非選択パネルが隠れることもテストしています。

余白の基準は共通の `--section-space`（64〜96px）へ統一。最新の追加指示に合わせ、3セクションの上余白とWorksの下余白はその2倍にしています。Works / Journalの見出しと内容の間は `--section-content-gap`（24〜36px）を使用します。Heroの高さ、カード内の余白、一覧の行間、ClosingからFooterへの間隔も調整しました。

### 小さめの文字と広い行間、背面の点描

追加指示により、リスト文字はコンテナ600px超で44〜52px、各行最低120pxへ変更。600px以下は28〜34px、各行最低96pxです。選択の下線は文字幅に合わせ、行の罫線は淡く維持します。PCでは点描領域を共通コンテナの左20%〜右110%、リスト上端〜本文領域下端へ広げます。本文は左36%に残し、3図は上限265pxで本文より右に配置。スマホはリスト・本文・点描の上下配置を維持します。ステージのビューポート端でクリップし、装飾だけのはみ出しが横スクロールを生まないようにしています。

リスト文字・選択中の本文とリンク・図ラベルの行ごとの矩形を計測し、点の不透明度を直下で元の12%、外側24pxで滑らかに通常へ戻します。重なる矩形は最も低い係数を1回だけ適用し、空白の行全体を消しません。計測はリサイズ・フォント確定・テーマ変更時に行い、毎フレームのDOM計測は追加していません。CPUで両描画経路へ渡す直前に適用するため、塔・岸・幹の座標と入力計算は変わりません。公開API・stride 8のフレーム契約も変更しません。

### PC・スマホの余白と杭州の配置

当初の「上下均等」を基準に、後続の「共通の上余白を2倍」「Things made.の下も2倍」を反映。Worksは上下128〜192px、About / Journalは上128〜192px・下64〜96pxです。Aboutは最初のbutton内の中央寄せ分を補正し、最初の見出し行の上を基準にします。フォーカス可能な行高120 / 96pxは維持。Journalの各行の上下paddingもPC48px、767px以下40pxへ拡大し、先頭行だけ上0で見出しと揃えています。

本文は3テーマの実寸の最大値を使用し、PCは最小280px、スマホはその実寸と点描320pxを合算。同じ幅では全テーマで共通の高さを保ちます。非選択パネルは同じノードのまま同期的に計測・復元し、フォーカスや選択状態は変更しません。About内のリストと本文・本文と点描の間隔は20〜28pxです。

暮らし専用の投影領域を設け、PCでは共通幅の右42%から始まる低めのパノラマへ配置。塔が本文を避け、屋根から基部まで収まるよう縦方向も含めて縮尺を決めます。スマホでは本文の下の320pxへ全景を収めます。モデルの元座標と塔・岸・幹の固定という契約は変更していません。

追加指示により、塔の台座と木の根元には手前の淡い水面レイヤーを重ねています。3つの接地位置から浅いカーブを生成し、点描Canvasより手前・実HTMLより奥へSVGを配置。両レンダラーで同じレイヤーを使用し、cityMixに合わせてモーフとともに出入りします。CSSは `ProfileLandscapeStage.astro` 内でscoped。停止・reduced motionでも表示し、最終HTML経路では再生成した静的SVGに同じ水面を含めます。新しい時計や点群の変形は追加していません。SafariのPC・390px fixtureで根元の隠れ方と本文の表示を確認しました。

### Heroのドラッグ削除と全領域での移動

`hero-letters.js` のドラッグ・Pointer Capture・投げる処理を削除。クリック／タップ、ホバー、Enter / Space / 矢印、スクロールへの応答は残します。文字の周囲だけに設けていた変位制限と名前全体の小さな移動制限を外し、Hero全体の端（内側12〜20px）で制限します。回転した文字もその範囲に収め、タッチの縦スクロール、停止・reduced motion・破棄を維持します。操作説明と書体比較ページもクリックの案内へ更新しました。

### scoped CSSとJournalの滑らかな揺れ

ホームのHero / Header / Works / Journal / About / Closing / Footer、ProfileLinks、FloatingCollection、操作案内を、それぞれのAstroコンポーネント内の通常の `<style>` へ移行。旧 `hero.css` / `portfolio.css` / `floating-collection.css` / `water-list.css` / `social-links.css` / `profile-landscape.css` / `interaction-notice.css` は削除しました。`styles.css` は共有のリセット・フォント・基本文字・共通幅・テキスト効果、`display-fonts.css` は書体選択、`header-layout.css` は読書ページとの共有変数に限定しています。

動的に生成する `.hero-letter` / `.fc-html-canvas` / `.kp-html-canvas` は、対応する見出し・コレクション・ステージのscopedな祖先に限定して `:global()` を使います。親コンポーネントが持つAboutの状態クラスも祖先だけを参照し、子のセレクターはscopedのままです。元のHTMLをCanvasへ移す際もAstroのscope属性を維持します。

Journalの移動は従来の1.5倍（全体6→9px、縦4→6px）へ拡大。緩やかな波と減衰ばねで追従し、DOMとHTML-in-Canvasの両方で同じ小数の位置を使用。行は回転させず、停止・フォーカス・reduced motion・単一の描画時計を維持しています。作品カードの移動処理は従来どおりです。

初回の操作案内を閉じた際にスクロールバーが復帰しても、画面いっぱいのAboutが古い幅を保持しないよう、documentの幅もResizeObserverで監視します。

## 今回実施した検証

| コマンド / 対象 | 結果 |
| --- | --- |
| `mise exec -- pnpm check` | 0 errors / 0 warnings / 既存の2 hints |
| `mise exec -- pnpm build` | 8ページとRSSを生成 |
| `mise exec -- pnpm test` | 82件成功。既存のHero・一覧・View Transitions・旧描画の回帰も含む |
| `mise exec -- pnpm profile:verify` | 全8ページ・167ローカル参照、生成されたscoped CSSと動的要素への限定セレクター、3本文・見出し・操作・既存アンカー・初期テーマ・モデル・元ZIPを検証 |
| `mise exec -- pnpm profile:fallback` | 6,128点・鏡像なしのSVGを再生成。現行版は根元を覆う水面レイヤーを追加。元ZIPは原本を維持 |
| 共通入力のテスト | kind 0 / 4の変位0、葉18px・図38px・文字54pxの上限、ポインターを離して4秒後の復元、波の伝播・4.2秒の失効・reset |
| コントローラーのテスト | 実JSONと実CPUモジュールを使用し、描画バックエンドを隔離。マウス／タッチ由来ホバーで選択を維持・focus・矢印・Home / End・クリック、静止中の即時切替、最大6波、リンクとbuttonのfocus波、固定座標、Canvas2D / HTMLへの復帰、停止と再開、単一RAF、BFCacheイベント、最終破棄 |
| HeroとJournalの回帰 | ドラッグで入力を捕捉しないこと、クリック・全Heroでの移動と境界・停止・破棄、Journalが従来6pxを超えて9px以内で移動し、30fpsでの変化が1px未満・リンク領域が重ならないことを検証 |
| 杭州・画面幅の回帰 | 1440 / 768 / 390 / 320pxの投影で塔の屋根と基部が表示領域内かつ本文の右へ収まること、スクロールバー復帰時の幅更新とフォーカス保持 |
| 見出しの回帰 | 静止したAbout見出しが共有テキスト効果の監視・ページ再入場で変更されないことをテスト |
| 重なりの回帰 | リスト帯へ入る大きな描画領域、文字行の直下と24pxのフェザー、重複矩形の非累積、空白の点と固定座標を維持し、両描画経路へ同じ点を渡すことをテスト |
| 本文高さの回帰 | 非選択パネルも計測し、幅変更で共通の高さが伸縮すること、計測後に選択・hidden・フォーカス・visibilityが保たれることをテスト |
| HTML-in-Canvas | 実DOMの同一性、DPRの座標、変更時だけの再描画、focus保持、API未対応・空描画・描画例外・contextlost・paint不発からの復帰、画面外・破棄後の停止を7件のAPI契約テストで検証 |
| ZIP / JavaScript | ZIP整合性、追加・変更JSの `node --check`、`git diff --check` |
| ローカルHTTP | 単独デモがHTTP 200。配信ZIPをcurlで取得し、SHA-256と元ZIPの一致を確認（ブラウザーでのダウンロード操作ではない） |

この環境にはmiseが存在し、上記は実際にmise経由で実行しました。元資料の「miseがない」という制約は本作業には当てはまりません。

Safariのローカルプレビューで、大きな見出しの縦リスト、本文左・点描右の配置、鏡像のないhello.と杭州、次のJournalとの間隔を目視確認。クリック後に選択状態と実HTML本文が同期し、点描が選択した形へ移ることも確認しました。描画エンジンの診断は取得していないため、WebGL / Canvas2Dのどちらの経路で表示されたかは判定していません。
小さめの文字と背面への拡張後は、Safariの幅別fixtureで52px / 行120px、文字の背後で薄くなるhello.、本文と離れた3図とHTMLラベルを目視確認。この時の診断はengine webgl / html domでした。これはSafariでのWebGL描画の確認であり、GPUの機種や性能、ほかのブラウザーまで検証したものではありません。

幅別fixtureではHeroの共通停止を使い、描画停止中に3つのbuttonへclickイベントを送り、幅変更後に実際の寸法を測定しました。全幅で選択中の1パネルだけを表示し、横はみ出しがなく、同じ幅では3テーマの高さが一致しました。320 / 390pxでは点描が本文の下、768 / 1440pxではリスト帯の背面に入ることも座標で確認しています。ネイティブのタップ操作や全幅のスクリーンショット検査とは区別します。

上余白の倍増とscoped CSSへの移行後も再測定。Works / Journalはpadding、Aboutは最初の見出し行から上端と共通コンテンツ領域から下端の距離を測定しました。停止中の4幅で横はみ出しなし、各幅で3テーマの高さが一致。PCの本文左・塔右、390pxで本文下に全景が収まる配置を目視確認しました。

| fixture指定幅 | 実client幅 / scroll幅 | Worksの上 / 下 | About・Journalの上 / 下 | Journalの行padding | Aboutの共通ステージ高さ |
| --- | --- | --- | --- | --- | --- |
| 320px | 303 / 303px | 128 / 128px | 128 / 64px | 40px | 1,117px |
| 390px | 373 / 373px | 128 / 128px | 128 / 64px | 40px | 1,047px |
| 768px | 751 / 751px | 128 / 128px | 128 / 64px | 40px | 904px |
| 1440px | 1423 / 1423px | 173 / 173px | 173 / 86px | 48px | 898px |

SafariのJournalではmotion onで位置が変化し、fixtureから3回の入力を与えた標本で8.08pxの移動を記録。描画はengine webgl / html dom、動的なHero文字はinline-block・touch-action pan-yでした。8.08pxは特定の操作の標本で、常に同じ振幅になる保証や実機の性能測定ではありません。

実client幅はiframe内の縦スクロールバー17pxを除いた幅です。ブラウザー接続ホストは利用できず、ネイティブChrome操作もユーザー操作との競合・タイムアウトで完了しませんでした。ネイティブHTML-in-Canvasの表示・クリック位置、今回のホバー切り替え削除後のネイティブ操作は未検証です。
テスト用DOM / 隔離した描画モジュールでの成功を、ブラウザーやハードウェアGPUでの表示成功と扱いません。
OS設定のreduced motion、物理タッチ端末、スクリーンリーダー、実BFCacheの採用、本番環境の回帰も未検証です。

## 再実行

```sh
mise exec -- pnpm check
mise exec -- pnpm test
mise exec -- pnpm build
mise exec -- pnpm profile:verify
```

形を変更した場合は `mise exec -- pnpm profile:fallback` で静的図も再生成してください。
ローカル表示は `mise exec -- pnpm dev` で起動し、ホームの `/#about` と `/examples/profile-landscape/` を確認できます。
