# Kenji

## Cloudflare Workers

このサイトはAstroで静的HTMLを生成し、Workers Static Assetsで公開します。

| 設定 | 値 |
|---|---|
| Worker名 | `kenji` |
| 本番ブランチ | `main` |
| Root directory | `/` |
| Build command | `pnpm run build` |
| 本番のDeploy command | `npx wrangler deploy` |
| Preview command | `npx wrangler preview` |

`wrangler.jsonc`の`assets.directory`で、ビルド成果物の`dist`を指定しています。Wranglerは開発依存としてバージョンを固定しています。

PRのプレビュー公開には`previews`設定が必要です。このサイトでは`"previews": {}`を指定し、`assets`と`compatibility_date`はトップレベルで共用しています。[Cloudflareの設定ドキュメント](https://developers.cloudflare.com/workers/previews/configuration/#wrangler-configuration-file)

ローカルで公開せずに確認する場合:

```sh
pnpm install --frozen-lockfile
pnpm run build
pnpm exec wrangler deploy --dry-run
```
