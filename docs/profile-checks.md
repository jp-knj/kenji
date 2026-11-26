# Aboutプロフィールの実装・検証記録

2026-11-26。`origin/main` の `ef02e37`（PR #1マージ済み）から作成した `feat/drifting-profile`。
`simplify-homepage` は変更していません。マージ・本番公開は行っていません。

## 参照と反映内容

承認済み計画と `kenji-profile-handoff-20261126.zip` の3原稿・点描を使用。
ZIPの即時実行スクリプトやGoogle Fontsの読み込みは追加していません。

- Hero → About → Works → Journal → Closing。ヘッダーはAboutへ統合し、`#about` と内部の `#study` を維持。
- 3原稿と図の意味を初期HTMLに含め、JavaScriptなしでは全状態を読める構成。
- 通常のHTMLボタンを非対称に配置。44px以上の操作領域、下線、`aria-pressed`、Tab・逆Tab・循環する左右矢印に対応。タッチのホバーとスクロールでは切り替えない。
- 同じ1,600点を約1.8秒で補間。hello.と街の反射を維持し、Visual・Software・Languagesは独立した図に。図幅520px以下は縦3段。図の名称と補足は静止HTML。
- 点描・入口・見出しの漂いを一つの30fps時計で管理。入口は8・10・12秒の周期で左右2px・上下4pxまで。ホバー・フォーカス中の入口はその場で停止。
- 既存 `mountReflectionStudy` の `setMotion`・`getState`・`destroy` と、新しい状態・動作コールバックを使用。Aboutの操作もサイト全体の設定へ反映。
- 追加の希望に合わせ、「Always curious.」はマウスのホバー中だけ、横14秒・縦18秒の周期で左右3px・上下5pxまで静かに漂う表現に変更。離れるとその位置で止まり、再ホバーで続きから動く。状態切り替えで動きを再開・リセットせず、回転・ぼかし・文字の屈折効果は加えない。
- OSのreduced-motionを優先し、動作オフでも本文・静止図の切り替えは可能。
- DPR上限2、画面外・タブ非表示・View Transition中は停止。BFCacheでは選択・時計・同寸法の補間状態を保持し、復帰時に寸法と可視性を更新。破棄後はイベント・Observer・RAFから再起動しない。
- Canvasの初期化・描画・コンテキスト喪失時はローカルSVGへ復帰し、入口と本文を維持。
- 既存ローカルSyneから点を生成し、日本語フォントのサブセットを新原稿に合わせて再生成。背景 `#edf4f8`、本文 `#2f5d75`、ことばの点 `#416a9a`。セクション全体の高さは本文に追従。
- Water Fieldと制作ノートの現行体験説明を更新。作品・発信の順序とリンク、Hero・共通ヘッダー幅・View Transitionsの実装は維持。

## 実施済み

| 検証 | 結果 |
| --- | --- |
| `mise exec -- pnpm check` | エラー0・警告0。既存のヒント2件 |
| `mise exec -- pnpm build` | HTML 7ページとRSS生成 |
| `mise exec -- node --experimental-vm-modules --test scripts/tests/*.test.mjs` | 49件成功 |
| `python3 scripts/verify-profile-build.py` | 全7ページ・184件のローカル参照、セクション順、初期HTMLの3本文と図の意味、既存アンカー、Heroのみの雲画像を確認 |
| ローカルフォントの文字収録 | 新原稿を含む日本語文字の収録を確認 |
| `git diff --check` / 変更JSの構文確認 | 問題なし |
| ローカルプレビュー | `http://127.0.0.1:4322/` がHTTP 200を返すことを確認 |
| ネイティブChrome | デスクトップでhello.と独立した3図、静止HTMLラベル、本文、クリックと左右矢印による切り替え、選択下線・フォーカス枠を確認 |

自動テストはテスト用DOM・Canvasを使用しています。状態切り替えと通知の条件、個別の入口の停止、見出しのホバー中の漂い・離脱時の停止・再ホバーでの再開、30fps・DPR制限、補間時間、動作設定とOS設定、Canvas失敗、画面外・非表示・遷移中の停止、BFCache保存と復帰、破棄後に遅延コールバックが届いても再起動しないことを検証しました。
320・390・768・1440pxのCanvas寸法と、図幅520px前後の独立した図の領域も検証しています。これは実ブラウザでのレイアウト検証とは別です。

## 未実施・再確認できなかった範囲

ブラウザ接続ホストは `The browser access host is unavailable`。
ネイティブChromeの操作は途中まで成功しましたが、レスポンシブ幅の入力中に状態競合が発生し、その後は `cgWindowNotFound`。再接続と別ブラウザも同じエラーでした。

以下を実施済みとして扱っていません。

- 正確な320・390・768・1440px幅での目視確認。入口・図・ラベルの重なり、本文の切れ、横はみ出し、文字のチカつきの最終確認。
- 静止SVGのレスポンシブ配置調整と見出しのFloating変更後の実ブラウザ再確認。
- 実ブラウザでのTab・逆Tabの連続操作、ホバー中の停止の継続観察、実際の読み上げ。
- 実機タッチ、JavaScript無効、Canvas失敗、OSのreduced-motion、タブ切り替え、戻る・進む、ネイティブView Transitions。
- Safari・Firefoxでの表示と操作。

上記の制御や初期HTMLの到達性は自動テストで確認していますが、実機・実ブラウザでの検証を代替するものではありません。

## 静止図の再生成

`mise exec -- node scripts/build-profile-illustrations.mjs` で、実描画と同じ点データからSVGを生成します。
Syne自体を変更した場合は、先に `fonttools` と `brotli` のあるPython環境で `python scripts/build-profile-letters.py` を実行します。
プロフィールの通常動作にこれらのPython依存やフォントの追加取得は不要です。
