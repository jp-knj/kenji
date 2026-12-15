# Kenji

## Cloudflare Workers

このサイトはAstroで静的HTMLを生成し、Workers Static Assetsで公開します。

| 設定 | 値 |
|---|---|
| Worker名 | `kenji` |
| 本番ブランチ | `main` |
| Root directory | `/` |
| Build command | `pnpm run build` |
| Deploy command | `npx wrangler deploy` |

`wrangler.jsonc`の`assets.directory`で、ビルド成果物の`dist`を指定しています。Wranglerは開発依存としてバージョンを固定しています。

ローカルで公開せずに確認する場合:

```sh
pnpm install --frozen-lockfile
pnpm run build
pnpm exec wrangler deploy --dry-run
```
