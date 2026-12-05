# Website template

AI エージェント向けの作業手順と、Cloudflare Workers Static Assets の staging 環境を備えた静的サイトのテンプレートです。
サイト固有のアプリ・素材・リリース処理は含めていません。

公開プラットフォームには Workers Static Assets を利用します。独自ドメインや本番デプロイは本テンプレートの対象外です。
本設定の `cf` と `@cloudflare/vite-plugin` は 1.0 のリリース候補（RC）版であり、具体的な版番号は `package.json` で固定しています。Wrangler への依存はありません。

## 始める

動作環境として `.nvmrc` で指定したバージョンの Node.js と、`package.json` の `packageManager` で指定したバージョンの pnpm が必要です。依存関係の導入とスクリプトの呼び出しには pnpm を使い、ビルド・検証スクリプト・テスト・`cf` は Node.js 上で動作します。

1. このリポジトリの **Use this template** から新しいリポジトリを作成します。
2. `site/index.html` の仮の文言とメタ情報を置き換え、`site/assets/site.css` のトークンとレイアウトをサイトのデザインに置き換えます。必要な画像なども `site/` に配置します。
3. 次のコマンドで依存関係を導入し、検証とローカル配信を確認します。

   ```bash
   pnpm install --frozen-lockfile
   node_modules/.bin/playwright install chromium
   pnpm run lint:docs
   pnpm run typecheck
   pnpm run test
   pnpm run build
   pnpm run check:site
   pnpm run check:staging
   ```

### サイト雛形

- `site/index.html` は `lang="ja"` で、skip link・`<header>`・`<main id="main">`・`<footer>` を備えます。仮の文言やメタ情報、Speculation Rules を含みます。
- `og:url` と `og:image` は絶対 URL が必要なため含めていません。公開先に合わせて追加してください。
- `site/assets/site.css` は中立の基本スタイルです。`light-dark()` による色のトークン、`clamp()` による文字サイズ、`:focus-visible` や `prefers-reduced-motion` への対応を含みます。
- 日本語組版（行間・禁則・自動調整）や 40em 程度の行長、ページ間遷移も設定しています。未対応のブラウザでは一部が無視されるだけで表示は崩れません。
- `site/favicon.svg` はダークモードで色が変わる仮のアイコンです。デザインはサイトごとに置き換え、アクセシビリティと組版の規則は必要に応じて残してください。
- `site/404.html` は雛形と同じ構造の 404 ページで、`<meta name="robots" content="noindex">` とホームへのリンクを含みます。
- `site/_headers` は Workers Static Assets が全ページに付ける既定の応答ヘッダーです。自サイト資源と Speculation Rules のみを許可する CSP や、COOP・Referrer-Policy・Permissions-Policy・nosniff を設定しています。外部オリジンの資源を使う場合は CSP を広げる必要があり、`pnpm run check:staging` で応答への適用を検証します。
- `site/robots.txt` は全クローラーを許可し、`Content-Signal: search=yes, ai-train=no` で検索可・AI 学習不可を示します。利用方針に合わせて値を変えてください。
- `site/sitemap.xml` は仮の URL 1 件のみを含み、`site/llms.txt` は AI エージェント向けにサイト概要とページ一覧を示す雛形です。3 ファイルとも公開前に `https://example.com` を本番 URL へ置き換えてください（staging は `X-Robots-Tag: noindex` で検索対象外です）。

### ビルドと配信の構成

ソース `site/` は `pnpm run build` により `dist/` へ出力されます。
Vite の `publicDir` に `dist` を設定しており、`cf build` を通じて Build Output である `.cloudflare/output/v1/` を生成します。`cf` 自身は package のビルドスクリプトを実行しません。
`pnpm run dev` は `site/` を一度ビルドした後に `cf dev --mode development` を起動します。ソース `site/` の編集時には再ビルドと再起動が必要です（ソースの HMR は提供されません）。`dist/` や `.cloudflare/` は Git 管理しません。`site/_headers` に書いた規則は staging でも維持されます。staging 向けビルドでは、既存の規則を残したまま `noindex` と `no-store` のヘッダーが追加されます。

### 利用可能なスクリプト

- `pnpm run build`: `site/` を `dist/` に出力します。
- `pnpm run dev`: `site/` をビルドし、開発モードの Workers ローカル環境を起動します。
- `pnpm run build:cloudflare`: `site/` をビルドし、`cf build --mode development` で `.cloudflare/output/v1/` を生成します。
- `pnpm run dry-run`: `site/` をビルドし、`cf deploy --dry-run --mode development` でアップロードなしでデプロイを検証します。
- `pnpm run check:site`: `scripts/check-site.mjs` を Node.js で実行し、サイト品質を検査します。`site/` をビルドし、`cf build --mode development` の後にローカル Workers ランタイム（Vite preview）を起動します。認証情報は不要で、リモートへのアップロードは行いません。初回は `node_modules/.bin/playwright install chromium` でブラウザを導入します。Linux で依存ライブラリも入れる場合は `--with-deps` を付けます。`html-validate`（`.htmlvalidate.json`、`html-validate:recommended`）で `dist/` の全 HTML の重複 ID や不正な入れ子などを検証します。Playwright の Chromium で全ページと 404 ページを開きます。3 つの画面幅（360px・768px・1280px）×ライト／ダークで表示します。axe-core によるアクセシビリティ検査（WCAG 2.0/2.1/2.2 の A・AA と best-practice）を行います。コンソールエラー、スクリプトエラー、失敗したリクエスト、400 以上のサブリソース、横方向のはみ出しを検査します。内部リンクと参照資源が HTTP 200 を返すこと（404 や 307 リダイレクトは失敗）を確認します。ページ内リンク（`#id`）の参照先が存在することも確認します。リダイレクトする URL ではなく最終的な URL にリンクする必要があります。失敗項目は一覧で表示し、終了コード 1 で終わります。`https://example.com` の仮の URL が残るファイルは警告として表示し、失敗にはしません。結果は `.site-check/`（`report.json` と `screenshots/` 以下の PNG）に出力し、Git 管理しません。AI エージェントや人がスクリーンショットで見た目を確認できます。
- `pnpm run check:lighthouse`: `scripts/check-lighthouse.mjs` を実行します。`site/` を `dist/` にビルドし、Lighthouse CI（`@lhci/cli`、設定は `lighthouserc.json`）で計測します。対象は `dist/` の HTML（`404.html` を除く）で、各ページを 3 回ずつ計測します。ブラウザは Playwright が導入した Chromium を使います（環境変数 `CHROME_PATH` があればそちらを優先）。基準は Performance 0.9 以上、Accessibility 1.0、Best Practices 0.95 以上、SEO 0.9 以上です。満たさない場合は終了コード 1 になります。計測は Lighthouse CI 内蔵の静的サーバーで行うため、Workers Static Assets の `_headers` は適用されません。ヘッダーの検証は `check:staging` と `check:site` が担います。計測値は実行環境で変動するため、基準は余裕を持たせています。レポートは `.lighthouseci/reports` に出力し、`.lighthouseci/` は Git 管理しません。
- `pnpm run check:staging`: staging 向け生成物を用意してビルドします。ローカル Workers 環境で HTTP 応答、`noindex`、コミット、404 ページ（`text/html` と `<main`）を検証します。リモートへのアップロードは行いません。
- `pnpm run check:staging-target`: staging 向け Build Output の mode、Worker 名、`noindex`、コミット SHA を事前検証します。
- `pnpm run deploy:staging`: target を検証した上で、`cf deploy --prebuilt --mode staging` により検証済み成果物をアップロードします。
- `pnpm run deploy:preview`: staging 向けビルドを検証し、Worker Preview を公開します。認証情報と 5 つの環境変数（staging の 4 変数と `PREVIEW_NAME`）が必要で、通常は CI から実行します。
- `pnpm run typecheck`: TypeScript の型を検査します。
- `pnpm run test`: 単体テストを実行します。
- `pnpm run lint:docs`: textlint でドキュメントを検査します。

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

英語のスキルはいずれも `pnpm run check:site` と `pnpm run check:lighthouse` の結果で確認する前提です。

## 検査と CI

- `pnpm run lint:docs` は、README、AGENTS.md、`docs/` の日本語 Markdown を textlint で検査します。
- [prek](https://github.com/j178/prek) で、YAML・JSON・TOML、空白、秘密鍵、`main` への直接コミット禁止の pre-commit フックを設定できます。Gitleaks、Semgrep、zizmor も実行できます。
- GitHub Actions の CI は 8 つの独立ジョブを実行します。対象は Quality checks、Workers smoke test、Site checks、Lighthouse、Gitleaks、Semgrep、zizmor、Lockfile です。
- ワークフローの Action はリリースタグで参照し、実行するコミットは `.github/workflows/actions.lock`（`gh actions-lock` が生成）で固定します。`uses:` を追加・変更したら `gh actions-lock` で更新します。Dependabot は Action の更新 PR でロックファイルのエントリを再生成します。CI の `Lockfile` ジョブがワークフローとの一致と上流コミットの有効性を検証します。
- CI は GitHub が自動発行するトークンを利用し、Cloudflare の認証情報は使いません。
- Dependabot は 7 日間のクールダウンを設定しており、`cf` と `@cloudflare/vite-plugin` の更新は 1 つの PR にまとめます。
- セキュリティツールの版は `.pre-commit-config.yaml` を正とし、`scripts/repository-safety.test.mjs` が CI との一致を検査します。

詳しい運用と各ジョブの仕様は [検査と CI](docs/ci-and-security.md) を参照してください。

## Cloudflare staging

公開には、本番と別の Cloudflare Worker と GitHub の `staging` Environment（4 つの変数と 2 つの secrets）が必要です。
設定と公開の手順は [staging 初期設定と公開手順](docs/staging-deployment.md) を参照してください。
ワークフローは `main` からの手動実行のみで動作し、自動公開は行いません。
`X-Robots-Tag: noindex, nofollow` は検索避けであり、アクセス制限にはなりません。
ローカル検証の成功は、認証権限やリモート公開の成功を保証しません。
本テンプレートは staging の公開のみを対象としており、本番デプロイと独自ドメインは対象外です。
PR プレビューは既定で無効であり、有効化の方法と条件は [PR プレビューの手順](docs/staging-deployment.md#pr-プレビュー) を参照してください。
