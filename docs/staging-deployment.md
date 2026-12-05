# Cloudflare Workers staging

staging は本番と別の Cloudflare Worker へ静的アセット（Workers Static Assets）を配信します。Git 連携による自動公開は使いません。ワークフローは `main` ブランチからの手動実行だけを受け付けます。

独自ドメインや本番環境へのデプロイは本テンプレートの対象外です。

動作環境とビルドの構成は [README](../README.md) を参照してください。

## モードと成果物

ビルドと配信の構成は [README の「ビルドと配信の構成」](../README.md#ビルドと配信の構成) を参照してください。

`cloudflare.config.ts` は `--mode development` または `--mode staging` のみを許可し、暗黙のモードや本番モードは拒否します。ローカル開発用の成果物は staging にデプロイできず、staging 用の再ビルドが必要です。事前ビルド済みデプロイ（`deploy:staging`）では、成果物のモードと実行モードが完全に一致している必要があります。

## 初回設定

1. 対象 Cloudflare アカウントと workers.dev サブドメインを確認します。公開前に意図したアカウントとサブドメインを明示的に確認してください。
2. staging 用の Worker 名を決定します。本番用 Worker 名と重複しない名前を選びます。初回デプロイ時に Worker が自動作成されるため、事前の作成コマンドは不要です。
3. staging の固定 URL を確認します。URL は `https://<staging>.<account-subdomain>.workers.dev` の形式（末尾スラッシュなし）と完全に一致する必要があります。
4. 対象アカウントの Workers に書き込みできる API トークンを発行します。アカウントを限定した「Workers Scripts Write」権限を選びます。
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

全体のコマンド一覧は [README の「始める」](../README.md#始める) を参照してください。staging に関係する検証は次のコマンドで行います。

```bash
pnpm run check:staging
pnpm run dry-run
```

`pnpm run dry-run` は `cf deploy --dry-run --mode development` を実行し、アップロードなしでデプロイを検証します。

通常の `pnpm run build` には staging 用の `_headers` と `deployment.json` は含まれません。`pnpm run check:staging` は staging 向け生成物を用意してビルドします。`site/_headers` の規則を残したまま staging 用の `X-Robots-Tag: noindex, nofollow` と `Cache-Control: no-store` を追加します。`/*` の規則が既にある場合は、新しい規則を増やさずその規則の中へ追記します。同じヘッダー名がある場合は値がカンマで連結されるため、staging では `no-store` が含まれキャッシュされません。なお、Workers Static Assets の既定値は `public, max-age=0, must-revalidate` で、ETag で再検証されます。環境変数の有無に応じて次の動作になります。

- target 環境変数が未指定の場合: development モードとしてローカルで検証します。
- target 環境変数を指定した場合: 4 つの変数がすべて必須となり、staging モードで実行します。

検証処理は Vite preview によるローカル Workers ランタイムを起動します。`index.html`、`noindex` ヘッダー、コミット情報、404 ページ（`text/html` と `<main`）を検証します。ローカル検証や dry-run ではリモートへのアップロードは行いません。

## 手動公開

GitHub Actions → **Deploy staging** → **Run workflow** を開き、`main` を選びます。ジョブは Worker 名が本番と異なり、設定 URL が固定 URL と一致することを確認します。型検査、lint、テスト、ローカル Workers 検査が通るまで公開しません。

`CLOUDFLARE_API_TOKEN` と `CLOUDFLARE_ACCOUNT_ID` はアップロードのステップにだけ渡します。`pnpm run deploy:staging` は `check:staging-target` で Build Output の mode、Worker 名、`noindex`、コミットを検証します。検証に合格した場合のみ `cf deploy --prebuilt --mode staging` で成果物をアップロードします。

アップロード後にサイト、`deployment.json` のコミット、404 ページを検証します。検証に失敗した場合、公開先は既に更新されている可能性があります。問題を直して新しいコミットで再実行してください。

ローカル検証の成功は Cloudflare アカウント設定やリモート公開の成功を保証しません。認証情報のない環境でワークフローのデプロイを試みないでください。

## PR プレビュー

`.github/workflows/preview.yml`（ワークフロー名 `Preview`、ジョブ名 `Deploy preview`）は、`main` 宛ての `pull_request` で動作します。`pull_request_target` は使用しません。

実行条件は 2 つあります。PR のブランチが同じリポジトリにあることと、リポジトリ変数 `ENABLE_PREVIEW_DEPLOYMENTS` が `true` であることです。fork の PR には secrets が渡らないため対象外です。既定では動作しません。

GitHub の Environment `preview` を使用します。`staging` と同じ 4 つの Environment variables と 2 つの secrets を設定してください。PR のブランチから使うため、`staging` のように `main` だけに制限しないでください。必要であれば承認ルール（Required reviewers）を付けられます。

プレビューは staging Worker の Worker Preview です。本番 Worker は対象になりません。Worker Preview は既存の Worker の下に作られるため、先に **Deploy staging** で staging Worker を作成しておく必要があります。

プレビュー名は `pr-<PR 番号>` です。URL は `https://pr-<番号>-<staging Worker 名>.<アカウントのサブドメイン>.workers.dev` となります。プレビュー名と Worker 名を合わせて 63 文字以内である必要があります。

ジョブは型検査とテストに加え、`EXPECTED_COMMIT` に PR のマージコミットを指定して `pnpm run check:staging` を実行します。これらを通過した後、`pnpm run deploy:preview` を実行します。`scripts/deploy-preview.mjs` は `dist/` が今のコミットの staging ビルドで `noindex` を含むことを確認します。その後 `cf previews deploy --mode staging --preview-name pr-<番号>` を実行します。出力の JSON から workers.dev の Preview URL を取り出し、staging Worker のものか検証します。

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
