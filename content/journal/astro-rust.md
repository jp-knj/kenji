---
title: Astroでコンパイラを試作して見直したこと
date: 2026-10-24
category: OSS・登壇
order: 2
description: AstroでMarkdownとMDXのコンパイラを提案し、試作しました。チームと話して設計を見直した経緯を、Vue Fes Japan 2026の発表とあわせて紹介します。
related: https://speakerdeck.com/knj/astro-to-rust-de-kangaeru-no-ima
relatedTitle: AstroとRustで考えるフロントエンドツールチェーンの今
relatedLabel: Vue Fes Japan 2026の発表資料
---

Astroの開発で、MarkdownとMDXのコンパイラを試作しました。Rustで高速化したいという提案から始め、既存プラグインとの互換性、言語間のデータ転送、ライブラリの担当範囲を考え直していきました。

[発表スライドを見る](https://speakerdeck.com/knj/astro-to-rust-de-kangaeru-no-ima)

## 最初の案とASTの受け渡し

2025年7月、Rust製コンパイラを実験的に選択できるようにする案をAstroに提案しました。8月の試作では、Rustで構文を解析し、ASTをJavaScriptへ渡してremark・rehypeプラグインを実行し、再びRustで出力を生成する方式を実装しました。[試作のPR](https://github.com/withastro/astro/pull/14181)と[当時の提案](https://github.com/withastro/roadmap/discussions/1195)に、変更の経緯を記録しています。

ASTは、コードの文法上のまとまりを木で表したデータです。RustとJavaScriptの間でこれを受け渡せば、既存のプラグインを利用できます。その代わり、受け渡しにも時間がかかります。

## 速度の数字を撤回した

レビューでは、プラグインが増えたときの転送時間と、メモリ使用量について質問がありました。最初に報告した速度の数字は限られた条件のもので、一般的な結果としては扱えませんでした。8月17日の返信で、その数字を撤回しています。

その後の検証案では、ビルド全体に加えて、Rust、JavaScriptのプラグイン、両者の受け渡しにかかる時間を分けることにしました。プラグインごとに往復する方式、一度の往復にまとめる方式、共通の変換をRustで実装する方式を比較する計画です。[レビューと計画の更新](https://github.com/withastro/roadmap/discussions/1195)では、測定条件も説明しています。

## ライブラリの担当範囲を相談する

8月には、markdown-rsにも拡張用フックを提案しました。構文解析、ASTの変換、出力生成という広い範囲を想定していましたが、メンテナーから、HTMLに関する変換はrehype・hastで扱うという指摘がありました。

それを受けて、Markdownの段階で扱いたい見出しIDとリンクの正規化に話を絞りました。ライブラリにフックを追加するか、利用するアプリケーションでASTを変換するかも含めた相談です。これは実装済み機能の紹介ではなく、[markdown-rsで公開した提案と議論](https://github.com/wooorm/markdown-rs/discussions/186)の記録です。

## 発表で紹介したこと

2026年10月24日のVue Fes Japanでは、こうした試作の経験を、Astroのコンパイラや開発ツールの変化とあわせて紹介しました。発表の正式名称は、AstroとRustで考えるフロントエンドツールチェーンの今、です。[登壇概要](https://vuefes.jp/2026/speaker/jp-knj)と[発表資料](https://speakerdeck.com/knj/astro-to-rust-de-kangaeru-no-ima)を公開しています。

試作によって、速度の測定方法と、どのライブラリが何を担当するかを具体的に相談できました。最初の案をそのまま完成させることより、質問に答えるために案を修正する過程が、この開発では大切でした。
