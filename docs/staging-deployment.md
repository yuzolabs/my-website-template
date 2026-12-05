# Cloudflare Workers staging

staging は本番と別の Cloudflare Worker へ静的アセット（Workers Static Assets）を配信します。Git 連携による自動公開は使いません。ワークフローは `main` ブランチからの手動実行だけを受け付けます。

本構成は Wrangler およびレガシー Pages Direct Upload から移行しました。`cf` CLI ではレガシー Pages へのアップロードに対応していません（`cf pages deploy` は非対応エラーとなります）。そのため Workers Static Assets への移行を採用しました。`cf migrate` は使用せず、新しい設定を手動で作成しています。既存の Pages リソースや URL はリモートで変更や削除、移行されません。独自ドメインや本番環境へのデプロイは本テンプレートの対象外です。

本テンプレートの `cf` と `@cloudflare/vite-plugin` は 1.0 のリリース候補（RC）版であり、具体的な版番号は `package.json` で固定しています。Wrangler への依存はありません。動作環境として `package.json` の `packageManager` で指定したバージョンの Bun に加えて、`.nvmrc` で指定したバージョンの Node.js が必要です。`cf` は公式に Bun ランタイムをサポートしていないため、Bun は依存の導入とスクリプト実行、テストに使います。スクリプトから呼び出される `cf` 自体は実行ファイルの `#!/usr/bin/env node` により Node.js で動作します。

## ビルドと配信の構成

ソース `site/` は `bun run build` により `dist/` へ出力されます。Vite の `publicDir` に `dist` を設定しており、`cf build` を通じて Build Output である `.cloudflare/output/v1/` を生成します。`cf` 自身は package のビルドスクリプトを実行しません。

`bun run dev` は `site/` を一度ビルドした後に `cf dev --mode development` を起動します。ソース `site/` の編集時には再ビルドと再起動が必要です（ソースの HMR は提供されません）。`dist/` や `.cloudflare/` は Git 管理しません。

`cloudflare.config.ts` は `--mode development` または `--mode staging` のみを許可し、暗黙のモードや本番モードは拒否します。ローカル開発用の成果物は staging にデプロイできず、staging 用の再ビルドが必要です。事前ビルド済みデプロイ（`deploy:staging`）では、成果物のモードと実行モードが完全に一致している必要があります。

## 初回設定

1. 対象 Cloudflare アカウントと workers.dev サブドメインを確認します。公開前に意図したアカウントとサブドメインを明示的に確認してください。
2. staging 用の Worker 名を決定します。本番用 Worker 名と重複しない名前を選びます。初回デプロイ時に Worker が自動作成されるため、事前の作成コマンドは不要です。
3. staging の固定 URL を確認します。URL は `https://<staging>.<account-subdomain>.workers.dev` の形式（末尾スラッシュなし）と完全に一致する必要があります。
4. 対象アカウントの Workers に書き込みできる API トークンを発行します。アカウントを限定した「Workers Scripts Write」権限を選びます。従来の Pages Write 権限や古い `CLOUDFLARE_PAGES_PROJECT_*` 変数は利用しません。
5. GitHub Settings → Environments に `staging` を作成し、Deployment branches and tags で `main` のみ許可します。必要な場合は承認ルールを追加します。
6. `staging` の Environment variables に次を設定します。いずれか 1 つを設定した場合はすべて必須となります。

   | 名前 | 内容 |
   | --- | --- |
   | `CLOUDFLARE_WORKER_STAGING` | 手順2の staging 用 Worker 名 |
   | `CLOUDFLARE_WORKER_PRODUCTION` | 異なる本番 Worker 名（誤公開を防ぐガード名であり、デプロイ先ではありません） |
   | `CLOUDFLARE_WORKERS_SUBDOMAIN` | アカウントの workers.dev サブドメイン |
   | `STAGING_URL` | `https://<staging>.<account-subdomain>.workers.dev`（末尾の `/` なし） |

7. `staging` の Environment secrets に `CLOUDFLARE_API_TOKEN` と `CLOUDFLARE_ACCOUNT_ID` を登録します。実際の値をリポジトリ、Issue、チャット、ログに書かないでください。
8. ワークフローをデフォルトブランチ `main` に反映します。

staging は公開 URL です。`X-Robots-Tag: noindex, nofollow` は検索エンジン向けの指示であり、アクセス制限にはなりません。限定公開が必要な場合は別途アクセス制御を設計してください。

## ローカルで確認

```bash
bun install --frozen-lockfile
bun run typecheck
bun run lint:docs
bun run test
bun run build
bun run check:staging
```

`bun run dry-run` は `cf deploy --dry-run --mode development` を実行し、アップロードなしでデプロイを検証します。

通常の `bun run build` には staging 用の `_headers` と `deployment.json` は含まれません。`bun run check:staging` は staging 向け生成物を用意してビルドします。`site/_headers` の規則を残したまま staging 用の `X-Robots-Tag: noindex, nofollow` と `Cache-Control: no-store` を追加します。`/*` の規則が既にある場合は、新しい規則を増やさずその規則の中へ追記します。同じヘッダー名がある場合は値がカンマで連結されるため、staging では `no-store` が含まれキャッシュされません。なお、Workers Static Assets の既定値は `public, max-age=0, must-revalidate` で、ETag で再検証されます。環境変数の有無に応じて次の動作になります。

- target 環境変数が未指定の場合: development モードとしてローカルで検証します。
- target 環境変数を指定した場合: 4 つの変数がすべて必須となり、staging モードで実行します。

検証処理は Vite preview によるローカル Workers ランタイムを起動します。`index.html`、`noindex` ヘッダー、コミット情報、404 ページ（`text/html` と `<main`）を検証します。ローカル検証や dry-run ではリモートへのアップロードは行いません。

## 手動公開

GitHub Actions → **Deploy staging** → **Run workflow** を開き、`main` を選びます。ジョブは Worker 名が本番と異なり、設定 URL が固定 URL と一致することを確認します。型検査、lint、テスト、ローカル Workers 検査が通るまで公開しません。

`CLOUDFLARE_API_TOKEN` と `CLOUDFLARE_ACCOUNT_ID` はアップロードのステップにだけ渡します。`bun run deploy:staging` は `check:staging-target` で Build Output の mode、Worker 名、`noindex`、コミットを検証します。検証に合格した場合のみ `cf deploy --prebuilt --mode staging` で成果物をアップロードします。

アップロード後にサイト、`deployment.json` のコミット、404 ページを検証します。検証に失敗した場合、公開先は既に更新されている可能性があります。問題を直して新しいコミットで再実行してください。

ローカル検証の成功は Cloudflare アカウント設定やリモート公開の成功を保証しません。認証情報のない環境でワークフローのデプロイを試みないでください。

## PR プレビュー

`.github/workflows/preview.yml`（ワークフロー名 `Preview`、ジョブ名 `Deploy preview`）は、`main` 宛ての `pull_request` で動作します。`pull_request_target` は使用しません。

実行条件は 2 つあります。PR のブランチが同じリポジトリにあることと、リポジトリ変数 `ENABLE_PREVIEW_DEPLOYMENTS` が `true` であることです。fork の PR には secrets が渡らないため対象外です。既定では動作しません。

GitHub の Environment `preview` を使用します。`staging` と同じ 4 つの Environment variables と 2 つの secrets を設定してください。PR のブランチから使うため、`staging` のように `main` だけに制限しないでください。必要であれば承認ルール（Required reviewers）を付けられます。

プレビューは staging Worker の Worker Preview です。本番 Worker は対象になりません。Worker Preview は既存の Worker の下に作られるため、先に **Deploy staging** で staging Worker を作成しておく必要があります。

プレビュー名は `pr-<PR 番号>` です。URL は `https://pr-<番号>-<staging Worker 名>.<アカウントのサブドメイン>.workers.dev` となります。プレビュー名と Worker 名を合わせて 63 文字以内である必要があります。

ジョブは型検査、テスト、`bun run check:staging`（`EXPECTED_COMMIT` に PR のマージコミット）を通した後、`bun run deploy:preview` を実行します。`scripts/deploy-preview.mjs` は `dist/` が今のコミットの staging ビルドで `noindex` を含むことを確認します。その後 `cf previews deploy --mode staging --preview-name pr-<番号>` を実行します。出力の JSON から workers.dev の Preview URL を取り出し、staging Worker のものか検証します。

公開後に Preview URL の HTTP 応答、`X-Robots-Tag` の `noindex`、`<main`、404 ページ、`deployment.json` のコミットを確認します。URL はジョブの概要（Step Summary）と Environment の URL として PR に表示します。

workers.dev の Preview URL には Cloudflare が `X-Robots-Tag: noindex` を付けます。Preview URL は公開されており、アクセス制限が必要なら Cloudflare Access を設定します。プレビュー数には上限があり、上限に達すると Cloudflare が最も古いプレビューを自動で削除します。

PR のコードは Cloudflare のトークンを持つジョブで実行されます。同じリポジトリにブランチを作れる（書き込み権限を持つ）人だけが対象です。

`cloudflare.config.ts` は `cf previews deploy` で `isPreview: true` を受け取りますが、staging と同じ Worker 名と設定を返します。`previewUrls: false` は Version URLs の設定で、Worker Previews とは別の機能です。

## 参考

- [Cloudflare cf CLI](https://developers.cloudflare.com/cf/)
- [cf projects](https://developers.cloudflare.com/cf/projects/)
- [cf でプレビューをデプロイする](https://developers.cloudflare.com/cf/projects/#deploy-a-preview)
- [cf 設定](https://developers.cloudflare.com/cf/projects/cloudflare-config/)
- [Workers Previews](https://developers.cloudflare.com/workers/previews/)
- [CI からの cf デプロイ](https://developers.cloudflare.com/cf/ci/)
- [Pages から Workers Static Assets への移行](https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/)
- [Cloudflare の新 CLI「cf」を使ってみた](https://zenn.dev/sora_kumo/articles/cloudflare-to-cf)
- 運用の着想: [元リポジトリの staging 手順](https://github.com/yuzolabs/gakumas-produce-memory-deck/blob/main/docs/staging-deployment.md)
