# Website template

AI エージェント向けの作業手順と、Cloudflare Workers Static Assets の staging 環境を備えた静的サイトのテンプレートです。
[gakumas-produce-memory-deck](https://github.com/yuzolabs/gakumas-produce-memory-deck) の運用から再利用できる部分を取り出しました。
サイト固有のアプリ・素材・リリース処理は含めていません。

公開プラットフォームには Workers Static Assets を利用します。既存の Pages リソースや URL はリモートで変更・削除・移行されません。独自ドメインや本番デプロイは本テンプレートの対象外です。
本設定の `cf` と `@cloudflare/vite-plugin` は 1.0 のリリース候補（RC）版であり、具体的な版番号は `package.json` で固定しています。Wrangler への依存はありません。レガシー Pages からの移行に `cf migrate` は使用せず、新しい設定を手動で作成しています。

## 始める

初めて GitHub でテンプレートとして公開するときは、変更を `main` に反映してください。
次に Settings → General → **Template repository** を有効にしてください。
現時点のリモート設定ではまだ無効です。

動作環境として `package.json` の `packageManager` で指定したバージョンの Bun に加えて、`.nvmrc` で指定したバージョンの Node.js が必要です。`cf` は公式に Bun ランタイムをサポートしていないため、Bun は依存の導入とスクリプト実行、テストに使います。スクリプトから呼び出される `cf` 自体は実行ファイルの `#!/usr/bin/env node` により Node.js で動作します。

1. テンプレート設定を有効にした GitHub リポジトリの **Use this template** から新しいリポジトリを作成します。
2. `site/index.html` の仮の文言とメタ情報を置き換え、`site/assets/site.css` のトークンとレイアウトをサイトのデザインに置き換えます。必要な画像なども `site/` に配置します。
3. 次のコマンドで依存関係を導入し、検証とローカル配信を確認します。

   ```bash
   bun install --frozen-lockfile
   node_modules/.bin/playwright install chromium
   bun run lint:docs
   bun run typecheck
   bun run test
   bun run build
   bun run check:site
   bun run check:staging
   ```

### サイト雛形

- `site/index.html` は `lang="ja"` で、skip link・`<header>`・`<main id="main">`・`<footer>` を備えます。仮の文言やメタ情報、Speculation Rules を含みます。
- `og:url` と `og:image` は絶対 URL が必要なため含めていません。公開先に合わせて追加してください。
- `site/assets/site.css` は中立の基本スタイルです。`light-dark()` による色のトークン、`clamp()` による文字サイズ、`:focus-visible` や `prefers-reduced-motion` への対応を含みます。
- 日本語組版（行間・禁則・自動調整）や 40em 程度の行長、ページ間遷移も設定しています。未対応のブラウザでは一部が無視されるだけで表示は崩れません。
- `site/favicon.svg` はダークモードで色が変わる仮のアイコンです。デザインはサイトごとに置き換え、アクセシビリティと組版の規則は必要に応じて残してください。
- `site/404.html` は雛形と同じ構造の 404 ページで、`<meta name="robots" content="noindex">` とホームへのリンクを含みます。
- `site/_headers` は Workers Static Assets が全ページに付ける既定の応答ヘッダーです。自サイト資源と Speculation Rules のみを許可する CSP や、COOP・Referrer-Policy・Permissions-Policy・nosniff を設定しています。外部オリジンの資源を使う場合は CSP を広げる必要があり、`bun run check:staging` で応答への適用を検証します。
- `site/robots.txt` は全クローラーを許可し、`Content-Signal: search=yes, ai-train=no` で検索可・AI 学習不可を示します。利用方針に合わせて値を変えてください。
- `site/sitemap.xml` は仮の URL 1 件のみを含み、`site/llms.txt` は AI エージェント向けにサイト概要とページ一覧を示す雛形です。3 ファイルとも公開前に `https://example.com` を本番 URL へ置き換えてください（staging は `X-Robots-Tag: noindex` で検索対象外です）。

### ビルドと配信の構成

ソース `site/` は `bun run build` により `dist/` へ出力されます。
Vite の `publicDir` に `dist` を設定しており、`cf build` を通じて Build Output である `.cloudflare/output/v1/` を生成します。`cf` 自身は package のビルドスクリプトを実行しません。
`bun run dev` は `site/` を一度ビルドした後に `cf dev --mode development` を起動します。ソース `site/` の編集時には再ビルドと再起動が必要です（ソースの HMR は提供されません）。`dist/` や `.cloudflare/` は Git 管理しません。`site/_headers` に書いた規則は staging でも維持されます。staging 向けビルドでは、既存の規則を残したまま `noindex` と `no-store` のヘッダーが追加されます。

### 利用可能なスクリプト

- `bun run build`: `site/` を `dist/` に出力します。
- `bun run dev`: `site/` をビルドし、開発モードの Workers ローカル環境を起動します。
- `bun run build:cloudflare`: `site/` をビルドし、`cf build --mode development` で `.cloudflare/output/v1/` を生成します。
- `bun run dry-run`: `site/` をビルドし、`cf deploy --dry-run --mode development` でアップロードなしでデプロイを検証します。
- `bun run check:site`: `scripts/check-site.mjs` を Node.js で実行し、サイト品質を検査します。`site/` をビルドし、`cf build --mode development` の後にローカル Workers ランタイム（Vite preview）を起動します。認証情報は不要で、リモートへのアップロードは行いません。初回は `node_modules/.bin/playwright install chromium` でブラウザを導入します。Linux で依存ライブラリも入れる場合は `--with-deps` を付けます。`html-validate`（`.htmlvalidate.json`、`html-validate:recommended`）で `dist/` の全 HTML の重複 ID や不正な入れ子などを検証します。Playwright の Chromium で全ページと 404 ページを開きます。3 つの画面幅（360px・768px・1280px）×ライト／ダークで表示します。axe-core によるアクセシビリティ検査（WCAG 2.0/2.1/2.2 の A・AA と best-practice）を行います。コンソールエラー、スクリプトエラー、失敗したリクエスト、400 以上のサブリソース、横方向のはみ出しを検査します。内部リンクと参照資源が HTTP 200 を返すこと（404 や 307 リダイレクトは失敗）を確認します。ページ内リンク（`#id`）の参照先が存在することも確認します。リダイレクトする URL ではなく最終的な URL にリンクする必要があります。失敗項目は一覧で表示し、終了コード 1 で終わります。`https://example.com` の仮の URL が残るファイルは警告として表示し、失敗にはしません。結果は `.site-check/`（`report.json` と `screenshots/` 以下の PNG）に出力し、Git 管理しません。AI エージェントや人がスクリーンショットで見た目を確認できます。
- `bun run check:lighthouse`: `scripts/check-lighthouse.mjs` を実行します。`site/` を `dist/` にビルドし、Lighthouse CI（`@lhci/cli`、設定は `lighthouserc.json`）で計測します。対象は `dist/` の HTML（`404.html` を除く）で、各ページを 3 回ずつ計測します。ブラウザは Playwright が導入した Chromium を使います（環境変数 `CHROME_PATH` があればそちらを優先）。基準は Performance 0.9 以上、Accessibility 1.0、Best Practices 0.95 以上、SEO 0.9 以上です。満たさない場合は終了コード 1 になります。計測は Lighthouse CI 内蔵の静的サーバーで行うため、Workers Static Assets の `_headers` は適用されません。ヘッダーの検証は `check:staging` と `check:site` が担います。計測値は実行環境で変動するため、基準は余裕を持たせています。レポートは `.lighthouseci/reports` に出力し、`.lighthouseci/` は Git 管理しません。
- `bun run check:staging`: staging 向け生成物を用意してビルドします。ローカル Workers 環境で HTTP 応答、`noindex`、コミット、404 ページ（`text/html` と `<main`）を検証します。リモートへのアップロードは行いません。
- `bun run check:staging-target`: staging 向け Build Output の mode、Worker 名、`noindex`、コミット SHA を事前検証します。
- `bun run deploy:staging`: target を検証した上で、`cf deploy --prebuilt --mode staging` により検証済み成果物をアップロードします。
- `bun run deploy:preview`: staging 向けビルドを検証し、Worker Preview を公開します。認証情報と 5 つの環境変数（staging の 4 変数と `PREVIEW_NAME`）が必要で、通常は CI から実行します。
- `bun run typecheck`: TypeScript の型を検査します。
- `bun run test`: 単体テストを実行します。
- `bun run lint:docs`: textlint でドキュメントを検査します。

## AI コーディング

`AGENTS.md` がリポジトリの基本方針です。用途に応じて次の Agent Skills を参照できます。

- [Frontend design](.agents/skills/frontend-design/SKILL.md): サイトの内容に合わせた画面デザインと文章の設計。

  Frontend design は `anthropics/skills` の `skills/frontend-design/` を変更せず取り込んだものです。
  取り込み元は `41bbe19d1a1a7eaab5e7bb9050a417e5c6cffc8f`（2026-09-03）です。
  この版は AI 生成デザインに多い 5 つの典型や組版の癖、1 行 80 文字未満の目安、操作応答中心の動きの方針を示しています。
  時点情報を含むため四半期ごとを目安に同期し、上流の最新コミットから `SKILL.md` と `LICENSE.txt` を取得して上書きします。
  同期時は本文を編集せず（pre-commit の修正対象外）、README の取り込み元コミットのみ更新します。
- [PR description](.agents/skills/pr-description/SKILL.md): 差分から日本語の PR タイトル・本文を作成。
- [Cloudflare Workers](.agents/skills/cloudflare-workers/SKILL.md): Cloudflare Workers（`cf` CLI）の構成と Workers Static Assets の扱い。
- [Staging deployment](.agents/skills/staging-deployment/SKILL.md): staging への安全な公開と検証。
- [Modern CSS](.agents/skills/modern-css/SKILL.md): Baseline（web-features）に基づく CSS 機能の使い分け、JavaScript より CSS と HTML を優先する方針、動きの扱い。
- [Japanese web typography](.agents/skills/japanese-web-typography/SKILL.md): `lang`、フォント指定、行間と行長、改行と約物の扱いなど日本語の組版。
- [Web accessibility](.agents/skills/web-accessibility/SKILL.md): WCAG 2.2 AA を基準とした構造、キーボード操作、コントラスト、手動確認の手順。
- [Web performance](.agents/skills/web-performance/SKILL.md): Core Web Vitals、画像とフォント、Speculation Rules、Workers Static Assets のキャッシュ。
- [Site metadata](.agents/skills/site-metadata/SKILL.md): head のメタ情報、OGP、アイコン、robots.txt、sitemap.xml、llms.txt、構造化データ。

英語のスキルはいずれも `bun run check:site` と `bun run check:lighthouse` の結果で確認する前提です。

## 文書とコミット前の検証

`bun run lint:docs` は README、AGENTS.md、`docs/` の日本語 Markdown を textlint で検査します。英語の Skills とサイトの HTML は対象外です。

[prek](https://github.com/j178/prek) をインストールした後、`prek install` で Git フックを設定します。

コミット前に YAML、JSON、TOML、行末空白、末尾改行、秘密鍵を検査します。
`no-commit-to-branch` により、pre-commit 時に `main` ブランチへの直接コミットを禁止します（CI や manual 段階では対象外です）。
さらに Gitleaks（シークレット検出）、Semgrep（SAST）、zizmor（GitHub Actions 等の静的解析）を実行します。
通常のコミット前フックにおける Gitleaks はステージ済み差分を検査します。
各ツールは初回の hook 環境構築で取得され、Semgrep の auto ルール取得にはネットワーク接続が必要です。
また、zizmor はデフォルトでオフライン実行されるため、一部の監査項目は対象外です。

手動でファイル全体を確認するには `prek run --all-files` を実行してください。
ローカルの全履歴を検査する場合は `prek run --all-files --hook-stage manual` を実行します。これは CI の再現コマンドではなく、ローカル全履歴の検査です。
新設した `gitleaks-history` エイリアス（`gitleaks git --redact --log-opts=--all`）は、ローカルに取得済みの全 ref 履歴に限って検査します。

`.gitattributes` ではテキストを `text=auto eol=lf`、Windows コマンドスクリプト（`.cmd`、`.bat`）を `crlf` に指定しています。
なお、`no-commit-to-branch` フックはローカル環境向けであり、GitHub 側のブランチ保護ではありません。
必須チェックには Quality checks、Workers smoke test、Site checks、Lighthouse、Gitleaks、Semgrep、zizmor を推奨します。ブランチ保護の設定は、リポジトリ管理者が別途 GitHub 上で行います。
自動マージや GitHub 側の保護設定は本テンプレートに含まれていません。

## CI と依存関係の更新

`.github/workflows/ci.yml` は、`main` 宛 PR や `main` push、手動実行を契機に動作します。
旧来の Security checks（prek-action）を廃止し、スモークテストを独立ジョブへ分離します。Quality checks、Workers smoke test、Site checks、Lighthouse、Gitleaks、Semgrep、zizmor の 7 つの独立ジョブを実行します。
Quality checks、Workers smoke test、Site checks、Lighthouse は独立して並列に実行されます。
CI は追加のリポジトリ secrets や GitHub Environment を必要としません。GitHub が自動発行するトークンを利用し、Cloudflare の認証情報は使用しません。

- Quality checks: `bun install --frozen-lockfile` を実行します。続けて `typecheck`、`lint:docs`、`test`、`build` を実行します。権限は `contents: read` のみです。
- Workers smoke test: `.nvmrc` の Node.js と `package.json` の `packageManager` の Bun の環境で動作します。`bun install --frozen-lockfile` と `bun run check:staging` を実行します。Quality checks とは独立して並列に動作します。権限は `contents: read` のみで secrets は不要であり、ローカル Workers 環境での検証のみを行います。起動判定は Vite のログ文字列ではなく、ループバック HTTP 応答で行います。起動、各リクエスト、終了待機のそれぞれにタイムアウトを設定します。失敗時には末尾の標準出力・標準エラー出力の診断ログを含めます。HTTP 200 応答、メインコンテンツ、`noindex`、`deployment.json` のコミット、404 ページ（`text/html` と `<main`）の検証を維持します。また、`CF_SEND_TELEMETRY: 'false'` を設定し、`cf` の匿名テレメトリ送信を無効にしています。
- Site checks: ジョブ `site` として Quality checks などと独立して並列に動きます。権限は `contents: read` のみで secrets は不要です。`playwright install --with-deps chromium` の後に `bun run check:site` を実行します。成功・失敗にかかわらず `.site-check/` を成果物 `site-check` として 14 日間保存します。
- Lighthouse: ジョブ `lighthouse` として他のジョブと独立して並列に動きます。権限は `contents: read` のみで secrets は不要です。`playwright install --with-deps chromium` の後に `bun run check:lighthouse` を実行します。成功・失敗にかかわらず `.lighthouseci/` を成果物 `lighthouse` として 14 日間保存します。
- Gitleaks: `gitleaks/gitleaks-action` v3 を使用します。`actions/checkout` で `fetch-depth: 0` を指定します。PR 実行時は Action が判定したコミット範囲などを検査します。自動発行の `github.token` を利用し、権限は `contents: read` と `pull-requests: read` を付与します。PR コメントや成果物のアップロードは無効化しています。個人所有（本リポジトリの `owner.type` は `User` と確認済み）ではライセンス不要です。Organization で再利用する場合は、公式 README に基づき別途 `GITLEAKS_LICENSE` の設定が必要です。`GITLEAKS_VERSION` は `.pre-commit-config.yaml` と同じ版を指定しています。
- Semgrep: pre-commit と同じ版の公式コンテナ（digest 固定）で `semgrep scan --config=auto --error` を実行します。権限は `contents: read` のみです。
- zizmor: 公式 Action で pre-commit と同じ版の zizmor を実行します。`pedantic`、`annotations: true`、`advanced-security: false` を指定します。権限は `contents: read` および `actions: read` を付与し、オンライン監査を有効化しています。

`scripts/repository-safety.test.mjs` が、CI の 3 つの版と `.pre-commit-config.yaml` の一致を検査します。Dependabot が pre-commit 側だけを更新した場合はテストが失敗するため、CI 側（Semgrep はコンテナの digest も）を同じ版に合わせます。

依存関係の更新には Dependabot と Bun の遅延設定を利用します。

- Dependabot: `.github/dependabot.yml` で `bun`、`github-actions`、`pre-commit` の 3 つのエコシステムを対象に週次で更新を確認します。7 日間のクールダウン（`default-days: 7`）を設定しています。`.pre-commit-config.yaml` の `# frozen: vX.Y.Z` コメントは公式ドキュメントに従いリリースタグ対応を指定したものです。`cf` と `@cloudflare/vite-plugin` は対応する版が必要なため、`bun` に `groups`（`cloudflare-cli`）を設定し、更新を 1 つの PR にまとめます。片方だけ更新されると Workers smoke test が失敗するためです。
- Bun: `bunfig.toml` で `minimumReleaseAge = 604800`（7日）を設定しています。これは新しいバージョン解決時のフィルターであり、既存の `bun.lock` を再審査するものではありません。詳細は [Bun 公式ドキュメント](https://bun.sh/docs/pm/cli/install) を参照してください。

## Cloudflare staging

公開には **本番と別の** Cloudflare Worker と、GitHub の `staging` Environment が必要です。初回デプロイ時に Worker が自動作成されるため、事前の作成コマンドは不要です。本番 Worker と重複しない名前を選択してください。

Environment variables には次の 4 つを設定します。いずれか 1 つを設定した場合はすべて必須となります。
- `CLOUDFLARE_WORKER_STAGING`: staging 用の Worker 名
- `CLOUDFLARE_WORKER_PRODUCTION`: 異なる本番 Worker 名（誤公開を防ぐガード名であり、デプロイ先ではありません）
- `CLOUDFLARE_WORKERS_SUBDOMAIN`: 対象アカウントの workers.dev サブドメイン
- `STAGING_URL`: `https://<staging>.<account-subdomain>.workers.dev`（末尾のスラッシュなし）

Environment secrets には次を設定します。
- `CLOUDFLARE_API_TOKEN`: 対象アカウント向けの Workers Scripts Write 権限を持つトークン（旧 Pages Write 権限や旧変数から置き換えます）
- `CLOUDFLARE_ACCOUNT_ID`: Cloudflare アカウント ID

公開前に対象アカウントおよび workers.dev サブドメインを明示的に確認してください。トークンや認証情報はリポジトリやチャットに保存しません。

`cloudflare.config.ts` は `--mode development` または `--mode staging` のみを許可し、暗黙のモードや本番モードは拒否します。ローカル開発用の成果物は staging にデプロイできず、staging 用の再ビルドが必要です。

[staging 初期設定と公開手順](docs/staging-deployment.md) に従ってから、`main` の Actions → **Deploy staging** を手動実行してください。自動公開は行いません。
Actions は型検査・lint・テスト・`bun run check:staging` の成功後に事前ビルド済み成果物をアップロードします。
アップロード後に公開先の HTTP 応答・`noindex`・コミット・404 ページを確認します。
`X-Robots-Tag: noindex, nofollow` は検索避けであり、アクセス制限にはなりません。
ローカル検証の成功は認証権限やリモート公開の成功を保証しません。

このテンプレートは staging の公開のみを自動化します。本番へのデプロイ手順や独自ドメインは、作成したサイトの要件に合わせて別途決めてください。

また、同一リポジトリ内の PR ごとに staging Worker の Worker Preview（`pr-<PR 番号>`）を公開する機能も備えています。既定では無効であり、リポジトリ変数 `ENABLE_PREVIEW_DEPLOYMENTS` を `true` に設定し、`preview` Environment を用意すると動作します。詳細は [PR プレビューの手順](docs/staging-deployment.md#pr-プレビュー) を参照してください。
