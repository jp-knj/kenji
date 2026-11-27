# Kenji — ProfileLandscape integration

> 引き継ぎ元の記録：2026年11月26日の確認用サイト・改訂5 ZIPに含まれた資料です。以下の検証・公開・未反映という記述は、その作成時点の履歴です。現在のKenjiリポジトリへの移植内容と検証結果は [profile-landscape-checks.md](profile-landscape-checks.md) を参照してください。
> 現行の追加変更：CSSは `ProfileLandscape.astro` / `ProfileLandscapeStage.astro` など各コンポーネントのscoped CSSへ移動しています。以下の `public/profile-landscape.css` は引き継ぎ元のファイル名です。最新の余白・Hero・Journalの動作は上記の現行検証資料を参照してください。


改訂5・実装・検証版 / 2026年11月26日（日本時間）

## 目的と反映範囲

既存のAboutとPlaygroundを、一つの大きな自己紹介セクションへ統合しました。実装対象は確認用の `kenji-water-cards-example` です。Kenjiの本番リポジトリや `simplify-homepage` へ反映する作業とは区別します。READMEの名前はKenjiを維持します。

改訂5では鏡像と文字の反射を取り除き、Heroに近い点の押し分け・マウス速度への追従・ばねの戻り・広がる波を3場面へ加えます。コントローラー・共通CPU入力・両レンダラーのソースを照合済みです。改訂5のCPU入力、Canvas2Dブラウザー、GLESソフトウェア、check / buildの結果を記録し、改訂4の履歴と分けています。最終ZIPと公開の結果は完了後に追記します。

## 1. ページへの配置

`src/pages/index.astro` では、`About` と `Playground` を `ProfileLandscape` 一つへ置換します。Hero → Works → Journal → ProfileLandscape → Closing → Footerという流れです。

- 統合セクション：`id="about"` / `[data-profile-landscape]`。
- 既存URL互換：同じセクションの先頭に `id="study"`。
- ホームの初期テーマ：`letters`（わたし）。
- 単独確認ページ・オフラインデモの初期テーマ：`city`（暮らし）。
- コンポーネントの `initialScene` propで初期テーマを指定。
- 旧About・Playgroundのスクリプトを二重にマウントしない。

`app.js` の現在地監視対象は `#works,#journal,#about`。互換用 `#study` を別セクションとして数えません。両アンカーのscroll marginと、`ReadingLayout.astro` からの `/#about` を維持します。

単独ページは `src/pages/examples/profile-landscape/index.astro` です。末尾に「ソースと反映ガイドをダウンロード」を置き、`/downloads/kenji-water-landscape-handoff-20261126.zip` へリンクします。ホームにはダウンロードリンクを追加しません。

## 2. ファイルと責務

| ファイル | 役割・公開API |
| --- | --- |
| `src/data/profile.ts` | テーマ順、見出し、リード、本文、代替説明の正本 `profileScenes` |
| `src/data/hangzhou-point-cloud.json` | 元の3D点群7,850点・247,371バイト、部品分類、池の形と参照情報 |
| `src/components/home/ProfileLandscape.astro` | 3つの実HTMLパネル、button、静的図版、点群JSONの埋め込み |
| `public/profile-landscape-controller.js` | `mountProfileLandscape(root)`。選択、CPU投影、モーフ、入力、ばねと速度の余韻、時計、フォールバック |
| `public/profile-interaction-field.js` | `createProfileInteractionField(count)`。両描画経路に共通のCPUばねと入力計算 |
| `scripts/generate-profile-fallback.mjs` | kind 2 / 3を除いた静的SVGを生成。runtimeと同じフィルターを使用 |
| `public/profile-landscape.js` | `makeLandscape(width, height, projector)`。固定した山並み・基部・岸・樹木などの補助形状 |
| `public/profile-water-renderer.js` | `createProfileRenderer(canvas)`。WebGL 1のpoint spritesとシェーダー合成 |
| `public/profile-canvas-renderer.js` | `createProfileCanvasRenderer(canvas)`。同じフレーム情報で動くCanvas2Dフォールバック |
| `public/profile-landscape.css` | 共通ステージ、文字と図の配置、幅別レイアウト、HTMLフォールバック、見出し効果 |
| `public/assets/profile/hangzhou-static.svg` | 静的風景。コンパクト表示では暮らしを選んだときだけ表示 |
| `public/app.js` | ホームでのマウントと、既存Heroの `setMotion` 連携 |
| `public/text-waves.js` | `[data-profile-landscape]` 内を既存の一括文字効果から除外 |
| `src/pages/examples/profile-landscape/index.astro` | 暮らしから始まる単独確認ページとZIPリンク |

描画ライブラリは追加していません。Three.jsに依存せず、WebGL 1を直接使用します。利用できない環境ではCanvas2Dへ切り替え、両描画が使えなくても実HTMLによるプロフィール操作を残します。

## 3. コピーとHTML

テーマ順は `letters` → `city` → `language`。コンポーネントは `profileScenes` から3パネルを生成し、コントローラーがその表示状態を切り替えます。本文をJavaScriptへ重複して手入力しません。

| ID / 名称 | 見出しの配列 | リード |
| --- | --- | --- |
| `letters` / わたし | `['Looking', 'closer.']` | 気になるものを、つくりながら確かめていく。 |
| `city` / 暮らし | `['A city,', 'reflected.']` | 場所が変わると、いつもの見方も変わる。 |
| `language` / ことば | `['In other', 'words.']` | 見た目、仕組み、ことば。伝えるかたちは、ひとつじゃない。 |

3つの本文は改訂3と完全一致する原稿を保持します。全文は実装ガイドに記載しています。本人名はKenji、日本語表記は「ウェブ」。言語能力や私生活の新たな推測を加えません。

Astro Japan (`https://astrojp.connpass.com/`) とTalks (`https://speakerdeck.com/knj`) を、わたしパネルの実HTMLリンクとして維持します。新しいタブで開くことを、装飾矢印とは別の読み上げテキストへ含めます。

### 操作と意味

- 各パネルは実際の `article.kp-panel`。見出しを `aria-labelledby` で参照。
- 入口は自然なTab順のbutton。`aria-pressed` と `aria-controls` を持つ。
- 表示番号は装飾。読み上げ名は「わたし」「暮らし」「ことば」。
- 装飾Canvasは `aria-hidden`。図の代替説明はHTMLに保持。反射文字を追加しない。
- focus / clickで状態通知を行い、毎フレームの通知は行わない。
- 本文・リンクをCanvasの唯一の描画内容へ置き換えない。

## 4. HTML見出しと直接の入力応答

見出しは実際の `h2[data-profile-heading]`、本文とリンクもHTMLです。**HTML-in-Canvasは使用しません。** 改訂4の `headingTexture`、その生成・更新・転送、鏡像点群kind 2の描画を除いています。Canvas2Dへ文字を複製する反射用の作業面も不要です。承認済みの見出し `A city, reflected.` は、今回変更しません。

見出しの約2秒の屈折・傾きはローカル処理が担当します。`text-waves.js` は `[data-profile-landscape]` 内を対象から外し、SVGフィルターとの二重適用を防ぎます。見出し用IntersectionObserverが初回表示・再入場を、セクション用Observerが描画時計の停止・再開を扱います。reduced motionと既存の動作停止を見出し効果にも反映します。

点群の反応は3場面に共通です。

- ポインター近傍の柔らかい点を押し分け、マウス速度に追従する余韻を付け、ばねで元の形へ戻す。
- 塔・岸・幹のkind 0 / 4は位置固定。入力は明度と点径にだけ反映する。
- 葉・hello.・Visual / Software / Languagesの図は変位できる。
- ホバー、本文リンクへのフォーカス、ネイティブテーマbuttonへのフォーカスなどから、波が周囲へ広がる。
- 波は同時に最大6つ、描画時計で約4.2秒後に消える。
- 淡い水面と光は残す。風景や文字の鏡像は生成しない。

## 5. 描画データと共有フレーム契約

### モデルと投影

元JSONは `[x,y,z,alpha,kind,flex]` の3次元座標を持ちます。CPUがカメラ投影と約2秒のテーマ補間、待機中の風・漂い、入力による変位を計算します。最終的なCSS座標・alpha・点径・部品の種類・奥行きをレンダラーへ渡します。

共通の描画配列容量は **6,128点**です。`buildCity()` は元モデルからkind 2 / 3と下部kind 4を除き、残る5,840点に補助形状288点を加えます。元JSONには旧版の鏡像kind 2の1,100点を残しますが、runtimeは使用しません。静的SVGも同じ条件で再生成しています。わたしは2,800点、ことばは2,100点を可視対象とし、余剰点は透明にします。元JSONの7,850点と配列容量を混同しません。

`makeLandscape` は決定的な静的形状で、時間を受け取らず、再サイズ時に作り直します。塔・幹・岸・地形を固定し、枝葉の風と水面の波を分けます。**淡い水面・光・直接の入力応答は3場面共通**。`cityMix` は杭州の遠景を調整します。

### 両レンダラーの契約

両レンダラーは `engine`、`resize`、`render`、`destroy`、`diagnostics` を提供します。独自の描画時計やネットワーク処理を持たず、コントローラーの時計を共有します。

`render(frame)` の主な入力：

| 入力 | 内容 |
| --- | --- |
| `points` / `count` | Float32Arrayと配列容量。stride 8は `[xCSS,yCSS,depth,alpha,radiusCSS,kind,flex,seed]` |
| `time` / `morph` | 描画時計とテーマ遷移の進行度 |
| `scene` / `cityMix` | 選択中のテーマと、杭州の風景が混ざる割合 |
| `reducedMotion` | OS設定と共通の動作停止を反映した、動きを抑える指示 |
| `ripples` / `waterline` | 波紋と水面の位置 |
| `landscapeTexture` | Canvas2Dで準備した遠景。文字の反射用テクスチャは渡さない |
| `textureVersion` | テクスチャを更新したことを識別する番号 |

kind 0 / 4は位置固定、kind 1 / 5は風と入力による変位が可能です。わたし・ことばのkind 6 / 7にも静かな漂いと入力への応答を持たせます。旧モデルのkind 2を反射として描かず、kind 3の点列で水面を再現しません。水面は共通の色と光として描きます。両レンダラーは渡された最終位置・alpha・点径を直接描き、風やばねを独自に加えません。レンダラーのフレーム契約に生のポインターや速度は追加しません。

### 共通CPU入力の契約

`createProfileInteractionField(count)` は `sample` と `reset` を返します。

- `sample(index, x, y, kind, flex, dt, pointer, ripples, time, reach)` は、その点の変位 `x / y` と明度応答 `light` を返す。
- `pointer` はステージ内のCSS座標と速度。コントローラーで位置を追従させ、速度を減衰させる。
- `ripples` は生成時刻 `t` を保持し、点への波の影響を共通CPU側で計算する。レンダラーへは `age` を付けた同じ波を渡す。
- `reset()` はばねの位置と速度を0にする。Hero共通停止・reduced motionへの変更時に呼ぶ。
- ばね72、減衰9.5。`dt` を最大1/60秒の刻みに分け、点の変位を葉18px・図38px・hello. 54pxに制限する。
- 作用半径は105〜160 CSS px。波の速度175 CSS px/秒、最大6波、寿命約4.2秒。

kind 0 / 4は共通CPU処理で変位0を保証し、`light` からalphaと半径だけを更新します。描画側は固定物と動く点を同じ座標契約で扱います。

描画間隔は30fpsを上限とし、DPR上限は2。レンダラーは描画面の上限にも合わせて実DPRを下げます。30fpsは制御上の上限であり、全端末での性能実測値ではありません。

## 6. コントローラーと既存アプリの接続

| API | 契約 |
| --- | --- |
| `mountProfileLandscape(root)` | rootを初期化し、次のコントローラーを返す |
| `setMotion(enabled)` | 共通の動作停止／再開。停止時はモーフを完了させ、波紋とポインター状態を整理 |
| `getState()` | `scene, engine, motion, visible, morph, time, renders, fixedSignature, points, reflections, maxOffset, maxLight` |
| `destroy()` | RAF、イベント、Observer、現在のレンダラーを解放 |

`engine` は `webgl` / `canvas2d` / `html`。`data-engine` も実際のレンダラーから設定し、Canvas2D動作をGPU動作と記録しません。描画の状態・時刻・回数を診断属性に残します。改訂5では `reflections: false`、入力による最大変位 `maxOffset`、最大明度応答 `maxLight` も取得できます。`data-reflections="none"` / `data-interaction-offset` / `data-interaction-light` / `data-last-input` はQA用です。

`app.js` の `syncHeroMotion()` から新コントローラーの `setMotion` を呼びます。独自の可視Motion / Resetボタンは追加しません。ホバー・focus・click、左右矢印・Home・Endで選択し、停止中は新テーマへ即時に切り替えます。スクロール進行度による選択は行いません。

画面外・ページ非表示では時計を停止し、再開時は前回時刻をリセットします。`pagehide` / `pageshow` を扱い、ネイティブMPA View Transitionsを維持します。Astro ClientRouterを前提に変更しません。最終破棄は一時停止と分け、GPUバッファ・テクスチャ・プログラム等やCanvas2Dの作業面を解放します。

## 7. WebGL → Canvas2D → HTML

| 経路 | 表示と操作 |
| --- | --- |
| WebGL利用可能 | GPUの点描・水面合成で大きな領域を表示 |
| WebGL初期化・描画が失敗 | Canvas2Dへ切り替え、同じ点群・水面・直接操作の応答を継続 |
| Canvas2Dも利用できない | 3つのbuttonと選択中の実HTML本文をコンパクト表示。選択状態・フォーカスを保持 |
| JavaScriptなし／モジュールを読み込めない | 3つのHTMLパネルを通常フローで全表示 |

WebGLが確保したCanvasはコンテキスト種別を変更できないため、Canvas2Dへ移るときは装飾Canvasのみを新しい要素へ置換します。パネルやフォーカス中のbuttonは破棄しません。

最終HTML経路では `kp-enhanced` を外し、高い空白を残しません。静的な杭州のSVGは、選択が暮らしの場合にだけ表示します。JavaScriptなしの全パネル表示と、コントローラーが生きているHTML経路を区別します。

## 8. 確定した寸法

| 条件 | ステージ高 |
| --- | --- |
| 通常のWebGL / Canvas2D表示 | 1,080px |
| コンテナ幅600px以下 | 1,180px |
| 同じ幅での3テーマ | 共通の高さ |
| JavaScriptなし／最終HTML経路 | 内容に合わせた通常フロー |

改訂5の幅別fixtureでも横はみ出しがないことを確認しています。指定幅320 / 390 / 768 / 1440pxに対する実client幅は305 / 375 / 768 / 1440pxです。狭幅の15px差はiframe内の縦スクロールバーです。本文とリンクは実HTMLの操作対象に残します。

## 9. 検証と限界

### 改訂5 — ソースと共通CPU入力

コントローラー、共通入力モジュール、両レンダラー、静的SVG生成、コピーを照合しました。反射用文字テクスチャは存在せず、runtime・静的SVGともkind 2を描きません。共通配列は6,128点です。待機中の動きと直接入力はCPUに集約し、両レンダラーは最終値を描く契約です。

共通入力モジュールの検証では、固定kind 0 / 4の変位0、文字の最大変位46.004px→ポインター離脱4秒後約0.000000206px、伝播する波による2.56pxの変位、reset後の変位0を確認しています。ブラウザー表示・WebGL互換性の検証とは分けて扱います。

### 改訂5 — Cloud Chrome / Canvas2D

現行レンダラーの再読み込み後に確認しました。

| 項目 | 結果 |
| --- | --- |
| 反射除去 | hello.、杭州の風景、3つの図の鏡像が表示されない |
| ホバー | クリックなしで押し分けが生じ、`data-last-input=hover`。わたし17.41px、ことば14.49px、柳12.70pxの最大変位を標本として記録 |
| 固定部 | 塔の明度応答0.750、固定座標診断値1284997276は前後不変 |
| キーボード | End / Homeのフォーカスと実HTML見出し・選択状態が同期 |
| 狭幅 | 320 / 390 / 768 / 1440px fixtureの実client幅305 / 375 / 768 / 1440pxがscrollWidthと一致。305pxの暮らしを実視 |
| reduced motion | matchMediaシミュレーションでcity時刻0・2描画。End後はlanguage / morph 1 / 時刻0 / 変位0 / running false / 3描画 |
| HTML経路 | 全Canvas-null fixtureでengine html。Homeでlettersへ切り替え、フォーカス保持、選択中1パネル |
| JSなし | scripts-disabledで3パネル全表示、tabs hidden、375pxで横はみ出しなし |
| Hero共通停止 | motion off / running false / offset 0 / ripples 0。再開後Aboutを画面内に戻すとrunning true / 時刻24.179秒 |

入力の数値は標本であり、すべての操作で固定の値ではありません。幅320 / 390pxのfixtureは縦スクロールバー15pxを含むため内容幅305 / 375pxです。OSの設定変更や物理タッチ端末での確認は、この試験に含みません。

### 改訂5 — native EGL / Mesa llvmpipe

反射除去後の実シェーダーをGLESソフトウェア環境で実行し、point / screen × highp / mediumpの全4構成がコンパイル・リンクに成功しました。kind 0 / 4は入力座標どおり描画し、kind 2・alpha 0・radius 0は描画しません。遠景1テクスチャの背景は時刻と波で変化し、GL errorは0です。鏡像用Framebufferと旧4テクスチャ合成は使用しません。

これは実ブラウザーWebGLやハードウェアGPUの確認ではありません。JavaScriptレンダラーのライフサイクルとブラウザー固有のテクスチャ転送は、このnative検証の範囲外です。kind 3はコントローラーで除外し、シェーダーへ明示的に渡せば描画されます。

### 改訂5 — check / build

- `pnpm check`：成功、0 errors / 0 warnings / 既存2 hints。
- `pnpm build`：2026年11月26日23:31 JST成功。
- miseがないという環境前提を維持し、mise経由の成功とは記載しない。
- 最終ZIPの再生成と公開結果は、この資料の確定後に追記する。

以下は **改訂4の履歴**であり、今回変更したシェーダー・入力応答の合格結果ではありません。

### 改訂4履歴 — Cloud Chromeで確認

WebGLコンテキストを取得できなかったため、動く表示の検証はCanvas2D経路です。

- 320 / 390 / 768 / 1440pxで横はみ出しなし。
- ArrowRight / Home / Endで選択でき、buttonのフォーカスを保持。
- 水面の波紋、画面外の停止・再開を確認。
- Hero共通停止・再開に連動。暮らしの時計は停止時24.219秒、再開後28.135秒へ進行。
- 描画が使えないHTML経路と、そのコンパクト表示を確認。
- scripts-disabled sandboxで3本文の通常表示を確認。
- 専用fixtureによる`matchMedia`シミュレーションで、reduced motionの静止と即時切り替えを確認。
- `/#about` → `/journal/` → ブラウザーBack → `/#about` で表示・描画が復帰。root1個・Canvas1個で重複なし。復帰後は初期のわたし、engineはcanvas2d、renderingはtrue。

OSの設定を実際に変更した検証、物理タッチ端末での確認、実ブラウザーのGPU描画は、この結果には含みません。

### 改訂4履歴 — native EGL / Mesa llvmpipeで確認

GLESのソフトウェア実行環境で実装のシェーダーを使い、highp / mediumpの4構成でコンパイル・リンクに成功しました。時刻を変えてkind 0 / 4が固定、kind 1の葉が動き、4テクスチャ合成が変化することを確認。GL errorは0です。

これはブラウザーのWebGL・実GPU・実ドライバー・DOM由来テクスチャの転送まで通した検証ではありません。GPU経路を「ブラウザーで確認済み」とは記載しません。

### 改訂4履歴 — check / build

| コマンド | 結果 |
| --- | --- |
| `mise exec -- pnpm check` | 終了127。miseが環境に存在しない |
| `mise exec -- pnpm build` | 終了127。同上 |
| `pnpm check` | 成功。0 errors / 0 warnings / 既存2 hints。最終再実行も同じ |
| `pnpm build` | 成功。最終ビルドは2026年11月26日23:14 JST |
| 単体デモbundle | 生成と `node --check` に成功 |

本番へ移す際の実GPUブラウザー、実機タッチ、OS設定、スクリーンリーダーは別途確認します。Journalへの遷移とBackによる復帰は確認済みですが、BFCacheの採用は未計測です。View Transitionsの視覚効果とBFCacheの採用を含む回帰は、この復帰結果と分けて扱います。旧版Canvas2D試作の結果を、新GPU経路の検証に流用しません。

## 10. 配布物と公開後の記録

ZIP名は `kenji-water-landscape-handoff-20261126.zip`。同じ名前を改訂5の最新ソースで更新します。オフラインで開ける `demo/index.html`、新規ソース、モデルのBlender / GLB / 元JSON、資料を同梱します。既存5統合ファイルの現行コピー（app.js / text-waves.js / Header.astro / index.astro / package.json）と `integration.patch` も含めます。

公開先として用意したURL：

- ホーム： https://kenji-water-cards-example.fueledcove1.chatgpt.site/
- 単独確認ページ： https://kenji-water-cards-example.fueledcove1.chatgpt.site/examples/profile-landscape/
- ZIPのパス： `/downloads/kenji-water-landscape-handoff-20261126.zip`

### 改訂4の公開履歴

**改訂4は確認用サイトのバージョン8として公開済みです。** Sitesの公開結果はsucceeded。既存の本人のみの閲覧設定を維持しています。Cloud Chromeでは公開ページがChatGPTログイン画面となったため、公開ページとZIPの取得はログイン後に再検証していません。ローカルプレビューでの表示・操作と、リンクからのZIP取得は確認済みです。

| 公開記録 | 結果 |
| --- | --- |
| 最終コミット | `f978038975b0d92f90b173f163097edd89f2aa5c` |
| 公開確認日時・結果 | 2026-11-26 23:14 JST / version 8 / succeeded |
| 単独ページからのZIP取得 | ローカルプレビューで実際のダウンロード完了を確認 |

### 改訂5の公開記録

最終ビルド・ZIP・公開結果の確定後に追記します。改訂4のコミットや公開バージョンを、改訂5の公開結果として扱いません。

Kenjiの本番リポジトリ、`simplify-homepage` へ反映していないことを、公開記録でも区別します。
