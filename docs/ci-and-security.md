# 検査と CI

この文書では、ドキュメント検証、コミット前フック（prek）、GitHub Actions の CI、および依存関係の更新方針を説明します。

## 文書とコミット前の検証

`pnpm run lint:docs` は README、AGENTS.md、`docs/` の日本語 Markdown を textlint で検査します。英語の Skills とサイトの HTML は対象外です。

[prek](https://github.com/j178/prek) をインストールした後、`prek install` で Git フックを設定します。

コミット前に YAML、JSON、TOML、行末空白、末尾改行、秘密鍵を検査します。
`no-commit-to-branch` により、pre-commit 時に `main` ブランチへの直接コミットを禁止します（CI や manual 段階では対象外です）。
さらに Gitleaks（シークレット検出）、Semgrep（SAST）、zizmor（GitHub Actions 等の静的解析）を実行します。
通常のコミット前フックにおける Gitleaks はステージ済み差分を検査します。
各ツールは初回の hook 環境構築で取得され、Semgrep の auto ルール取得にはネットワーク接続が必要です。
また、zizmor はデフォルトでオフライン実行されるため、一部の監査項目は対象外です。

手動でファイル全体を確認するには `prek run --all-files` を実行してください。
ローカルの全履歴を検査する場合は `prek run --all-files --hook-stage manual` を実行します。これは CI の再現コマンドではなく、ローカル全履歴の検査です。
`gitleaks-history` エイリアス（`gitleaks git --redact --log-opts=--all`）は、ローカルに取得済みの全 ref 履歴に限って検査します。

`.gitattributes` ではテキストを `text=auto eol=lf`、Windows コマンドスクリプト（`.cmd`、`.bat`）を `crlf` に指定しています。
なお、`no-commit-to-branch` フックはローカル環境向けであり、GitHub 側のブランチ保護ではありません。
必須チェックには Quality checks、Workers smoke test、Site checks、Lighthouse を推奨します。あわせて Gitleaks、Semgrep、zizmor、Lockfile も推奨します。ブランチ保護の設定は、リポジトリ管理者が別途 GitHub 上で行います。
自動マージや GitHub 側の保護設定は本テンプレートに含まれていません。

## CI（GitHub Actions）

`.github/workflows/ci.yml` は、`main` 宛 PR や `main` push、手動実行を契機に動作します。
Quality checks、Workers smoke test、Site checks、Lighthouse と、Gitleaks、Semgrep、zizmor、Lockfile を実行します。計 8 つの独立ジョブです。
Quality checks、Workers smoke test、Site checks、Lighthouse は独立して並列に実行されます。
CI は追加のリポジトリ secrets や GitHub Environment を必要としません。GitHub が自動発行するトークンを利用し、Cloudflare の認証情報は使用しません。

- Quality checks: `pnpm install --frozen-lockfile` を実行します。続けて `typecheck`、`lint:docs`、`test`、`build` を実行します。権限は `contents: read` のみです。
- Workers smoke test: `.nvmrc` の Node.js と `package.json` の `packageManager` の pnpm の環境で動作します。`pnpm install --frozen-lockfile` と `pnpm run check:staging` を実行します。Quality checks とは独立して並列に動作します。権限は `contents: read` のみで secrets は不要です。ローカル Workers 環境での検証のみを行います。起動判定は Vite のログ文字列ではなく、ループバック HTTP 応答で行います。起動、各リクエスト、終了待機のそれぞれにタイムアウトを設定します。失敗時には末尾の標準出力・標準エラー出力の診断ログを含めます。HTTP 200 応答、メインコンテンツ、`noindex`、`deployment.json` のコミット、404 ページ（`text/html` と `<main`）を検証します。また、`CF_SEND_TELEMETRY: 'false'` を設定し、`cf` の匿名テレメトリ送信を無効にしています。
- Site checks: ジョブ `site` として Quality checks などと独立して並列に動きます。権限は `contents: read` のみで secrets は不要です。`playwright install --with-deps chromium` の後に `pnpm run check:site` を実行します。成功・失敗にかかわらず `.site-check/` を成果物 `site-check` として 14 日間保存します。
- Lighthouse: ジョブ `lighthouse` として他のジョブと独立して並列に動きます。権限は `contents: read` のみで secrets は不要です。`playwright install --with-deps chromium` の後に `pnpm run check:lighthouse` を実行します。成功・失敗にかかわらず `.lighthouseci/` を成果物 `lighthouse` として 14 日間保存します。
- Gitleaks: `gitleaks/gitleaks-action` を使用します。`actions/checkout` で `fetch-depth: 0` を指定します。PR 実行時は Action が判定したコミット範囲などを検査します。自動発行の `github.token` を利用し、権限は `contents: read` と `pull-requests: read` を付与します。PR コメントや成果物のアップロードは無効化しています。個人アカウント所有のリポジトリではライセンス不要です。Organization で再利用する場合は、公式 README に基づき別途 `GITLEAKS_LICENSE` の設定が必要です。`GITLEAKS_VERSION` は `.pre-commit-config.yaml` と同じ版を指定しています。
- Semgrep: pre-commit と同じ版の公式コンテナ（digest 固定）で `semgrep scan --config=auto --error` を実行します。Community ルール `github-actions-mutable-action-tag` だけは `--exclude-rule` で除外します（理由は「依存関係の更新」を参照）。権限は `contents: read` のみです。
- zizmor: 公式 Action で pre-commit と同じ版の zizmor を実行します。`pedantic`、`annotations: true`、`advanced-security: false` を指定します。権限は `contents: read` および `actions: read` を付与し、オンライン監査を有効化しています。
- Lockfile: verify action（`github/gh-actions-lock@verify/vX.Y.Z` で固定）が `gh actions-lock --verify` を実行します。`.github/workflows/actions.lock` がワークフローと一致していること、およびロックされたコミットが上流で有効であることを検証します。タグの移動、到達不能なコミット、リポジトリの差し替えがないことも確認します。不一致があればジョブが失敗します。権限は `contents: read` のみで、既定の `github.token` を使います。

`scripts/repository-safety.test.mjs` が、CI の 3 つの版と `.pre-commit-config.yaml` の一致を検査します。Dependabot が pre-commit 側だけを更新した場合はテストが失敗するため、CI 側（Semgrep はコンテナの digest も）を同じ版に合わせます。また、同じテストが `.github/workflows/actions.lock` の被覆をオフラインで検査します。各ワークフローの `uses:` がロックファイルに記録されていることと、各依存にフルコミットとリポジトリ ID があることを確認します。他リポジトリの reusable workflow 呼び出し（`jobs.<id>.uses`）がフルコミット SHA で参照されていることも検査します。あわせて、CI と pre-commit の Semgrep の引数が一致することも検査します。

## 依存関係の更新

依存関係の更新には Dependabot と pnpm の設定を利用します。

- Dependabot: `.github/dependabot.yml` で `npm`、`github-actions`、`pre-commit` の 3 つのエコシステムを週次で更新します。`npm` エコシステムは `pnpm-lock.yaml` を自動検出します。7 日間のクールダウン（`default-days: 7`）を設定しています。`.pre-commit-config.yaml` の `# frozen: vX.Y.Z` コメントは公式ドキュメントに従いリリースタグ対応を指定したものです。`cf` と `@cloudflare/vite-plugin` は対応する版が必要なため、`npm` に `groups`（`cloudflare-cli`）を設定し、更新を 1 つの PR にまとめます。片方だけ更新されると Workers smoke test が失敗するためです。
- pnpm: `pnpm-workspace.yaml` で `minimumReleaseAge: 10080`（7日、分単位）と `allowBuilds` を設定しています。公開から 7 日未満の版を除外し、既存の `pnpm-lock.yaml` も検証します。また、未承認の依存スクリプト実行を防ぎます。詳細は [pnpm 公式ドキュメント](https://pnpm.io/supply-chain-security) を参照してください。
- actions.lock: ワークフローの Action はリリースタグで参照し、実行するコミットは `.github/workflows/actions.lock` で固定します。詳細は [Workflow dependency lockfiles](https://docs.github.com/en/actions/concepts/security/workflow-dependency-lockfiles) を参照してください。ロックファイルは GitHub CLI 拡張機能 `gh-actions-lock` の `gh actions-lock` で生成し、手で編集しません。拡張機能は `gh extension install github/gh-actions-lock` で導入します。`ref`、`commit`、`owner_id` と `repo_id`、間接依存を記録します。`uses:` を追加・変更したときは `gh actions-lock` を実行し、`.github/workflows/` 以下をまとめてコミットします。Dependabot は Action の更新 PR で対応するロックファイルのエントリも再生成します。差分では `commit` の変化をコードの変更として確認します。`owner_id` や `repo_id` の変更は別リポジトリへの差し替えの可能性があるため、マージ前に調査します。タグが上流で移動した場合の再解決には `gh actions-lock --relock` を使います。履歴の書き換えなどでコミットが到達不能になった場合の `--accept-moved` は、人が上流の履歴を確認した場合に限り使用し、CI やスケジュール実行などの自動化では使いません。なお、Action の利用を許可リストで制限している環境では、許可リストはロックされたコミット SHA に対して評価されます。タグ単位の許可項目は一致しなくなるため、ワイルドカードか完全な SHA を指定します。他リポジトリの reusable workflow 呼び出しとコンテナイメージはロックファイルの対象外です。Semgrep ジョブのコンテナイメージは引き続き digest で固定します。
- Semgrep と zizmor の扱い: Semgrep の Community ルール `github-actions-mutable-action-tag` はロックファイルを読めません。上流 issue は [semgrep-rules#4132](https://github.com/semgrep/semgrep-rules/issues/4132) です。そのため、ロックファイルで固定済みのタグ参照も可変タグとして報告します。CI と pre-commit の Semgrep では、このルールだけを `--exclude-rule` で除外しています。タグ参照の固定は、ランナーによるロックコミットの強制と Lockfile ジョブ（`gh actions-lock --verify`）で担保します。さらに `scripts/repository-safety.test.mjs` の被覆検査でも担保します。ロックファイルの対象外である他リポジトリの reusable workflow 呼び出し（`jobs.<id>.uses`）はフルコミット SHA で参照します。この点はテストと zizmor の `unpinned-uses` が検査します。zizmor はロックファイルを認識し、ロック済みワークフローのステップには `unpinned-uses` を報告しません。
