# AI エージェント向けガイド

このリポジトリはウェブサイト用テンプレートです。作業開始時に README、設定ファイル、既存コードを読み、構成と利用可能なコマンドを確認してください。判断が必要な場合は既存の規約から判断できる範囲で進め、根拠のない仕様を追加しないでください。

## 作業の進め方

1. 依頼の目的と変更範囲を確認し、`git status` で既存の作業差分を保護したうえで、関連する実装・設定・テストを先に読みます。
2. 必要な箇所だけを変更し、無関係な整形や依存追加を避けます。
3. 利用できるコマンドを `package.json` などの定義で確認し、テスト、型チェック、lint、build を実行します。実行できない検証は理由を明記します。
4. 差分を見直し、意図しないファイル変更や機密情報がないことを確認します。
5. 完了報告には変更内容と実行した検証、その結果を記載します。未実行のコマンドを成功したと報告せず、未検証事項や失敗は隠さず示します。

Cloudflare Workers 等のデプロイ設定を変更する場合は、既存設定と README、対象アカウントと Worker を確認します。ローカル検証と本番公開を混同せず、秘密情報やトークン、個人の環境設定を追加・出力しないでください。

## 構成と基本ルール

ページは `site/` に素の HTML で置きます（`index.html` は `/`、`about.html` は `/about`、`blog/index.html` は `/blog/` です）。
スタイルは `site/assets/site.css`（cascade layers: `reset, tokens, base, layout`）、応答ヘッダーは `site/_headers` です。
アイコンは `site/favicon.svg`、404 ページは `site/404.html` です。クローラー向けは `site/robots.txt`・`site/sitemap.xml`・`site/llms.txt` です。
`pnpm run build` は `site/` を `dist/` にそのまま複製します（シンボリックリンクは禁止です）。
`dist/`・`.cloudflare/`・`.site-check/`・`.lighthouseci/` は生成物であり、Git 管理しません。

リンクは最終的な URL に向けます。`/index.html` や `/about.html` は 307 で `/` や `/about` にリダイレクトされ、`check:site` で失敗になります。
外部オリジンのスクリプト・スタイル・フォント・画像・フレームを使う場合は、`site/_headers` の CSP を変更する必要があります。
インラインのスクリプトとスタイル属性は CSP で禁止されています（Speculation Rules のみ許可されます）。

ワークフローの Action はリリースタグで参照し、実行するコミットは `.github/workflows/actions.lock`（`gh actions-lock` が生成）で固定します。ワークフローや `uses:` を変更したら `gh actions-lock` を実行し、`.github/workflows/` をまとめてコミットしてください。ロックファイルは手で編集しません。

## サイト制作の手順

1. `frontend-design` スキルで題材・読者・ページの役割を決めます。配色・書体・レイアウトの計画を立て、依頼者の意図と照合します。
2. 実装は `modern-css`、`japanese-web-typography`、`web-accessibility`、`web-performance`、`site-metadata` の各スキルに従います。
3. `pnpm run check:site` を実行し、`.site-check/screenshots/` の PNG（360/768/1280px × ライト・ダーク）を実際に見て直します。
4. `pnpm run check:lighthouse` を実行します。
5. Cloudflare 関連の作業は `cloudflare-workers`、公開は `staging-deployment` スキルに従います。

## 完了の条件（Definition of Done）

次のすべてを満たしたときだけ完了と報告します。

- 各ページに `lang`、固有の `<title>`、`<meta name="description">` があります。
- `pnpm run check:site` が成功します。html-validate と axe の違反 0 件、コンソールエラー 0 件、横方向のはみ出しなしが条件です。内部リンクと資源がすべて HTTP 200 で、ページ内リンクの参照先があり、404 ページが返ることも含みます。
- スクリーンショットを 3 つの画面幅とライト・ダークで確認しました。
- `pnpm run check:lighthouse` が成功します。
- `pnpm run typecheck`、`pnpm run test`、`pnpm run lint:docs`、`pnpm run check:staging` が成功します。
- 公開前は `https://example.com` の仮の URL（`check:site` の警告）を本番の URL に置き換えます。置き換えられない場合はその旨を報告します。

## 結果の読み方

`check:site` は失敗項目を一覧で表示し、`.site-check/report.json` の `findings` に失敗、`warnings` に警告を残します。
axe の項目は `Accessibility (<rule id>, <impact>) on <page> (<画面幅>, <配色>): <説明> -> <CSS セレクター>` の形式です。
Lighthouse のレポートは `.lighthouseci/reports` に HTML と JSON で出力されます。
CI ではそれぞれ成果物 `site-check` と `lighthouse` として保存されます。

## 禁止事項

- 検査を通すために検査スクリプト・基準値・axe のタグ・html-validate の設定を緩めません。緩める場合は理由を示して依頼者の承認を得ます。
- `cloudflare.config.ts` を削除しません。Wrangler の設定ファイルを作らず、`--mode production` も追加しません。
- ユーザーの承認なしに依存関係を追加・更新しません。
- 認証情報や Cloudflare のアカウント ID をファイル・PR・チャット・ログに書きません。
- `frontend-design` スキルの本文を編集しません（上流と同期します）。
- スクリーンショットを確認せずに見た目が良いと報告しません。

## 関連文書

README は全体の入口です。`docs/staging-deployment.md` は staging と PR プレビューの手順、`docs/ci-and-security.md` は CI と検査の詳細です。
スキル一覧は README の「AI コーディング」にあります。

## コミットメッセージ

コミットメッセージは日本語で Conventional Commits 形式にします。
形式は `<type>[任意のscope]: <日本語の要約>` とします。type は以下から選びます。

- `feat`, `fix`, `chore`
- `docs`, `style`, `refactor`
- `perf`, `test`, `build`
- `ci`, `revert`

要約は変更を簡潔に表し、名詞または辞書形の動詞で終えます。
必要なら本文に変更の理由を、フッターに `BREAKING CHANGE:` や issue 参照を記載します。
例: `docs: 開発手順を追加`。

検証フックを無効化するオプションは使いません。
