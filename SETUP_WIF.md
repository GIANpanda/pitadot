# ぴたどっとの Google Drive 連携

## 1. 公開と取り込み

GitHub Pages は `main` の `/docs` から公開します。Drive の読み込みには [手動ワークフロー](.github/workflows/import_stages.yml) を使います。日常の操作は [README](README.md) を参照してください。

## 2. GitHub Variablesを3件追加

https://github.com/GIANpanda/pitadot/settings/variables/actions

| Variable | 値 |
| --- | --- |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | `projects/数字のプロジェクト番号/locations/global/workloadIdentityPools/プールID/providers/プロバイダID` |
| `GCP_SERVICE_ACCOUNT_EMAIL` | `pitadot-drive-importer@プロジェクトID.iam.gserviceaccount.com`（実際のメール） |
| `GOOGLE_DRIVE_FOLDER_ID` | 専用フォルダの URL の `/folders/` に続く ID |

これらは秘密鍵ではありません。**JSONキーを作成・登録する必要はありません。**

## 3. Google Cloud / Google Driveでアクセス権を確認

1. 作成したOIDCプロバイダの発行元は `https://token.actions.githubusercontent.com`。
2. プロバイダ属性には `google.subject=assertion.sub`、`attribute.repository=assertion.repository`、`attribute.ref=assertion.ref`。
3. 属性条件は `assertion.repository == 'GIANpanda/pitadot' && assertion.ref == 'refs/heads/main'`。
4. サービスアカウントには、上記リポジトリからの `roles/iam.workloadIdentityUser` を付与。
5. Google Driveの `stage` フォルダを **サービスアカウントのメールアドレスへ編集者共有**。Google Cloudプロジェクト全体の編集者権限は不要です。

## 4. GitHub Actionsで確認

https://github.com/GIANpanda/pitadot/actions

`PitaDot - Drive stage import (manual)` → `Run workflow` を選択します。

- action: `import_new`
- dry_run: `true`（最初はこちら。画像変更・名前変更・GitHub書込なし）

ログの `TOTAL ...` を確認し、認証とPNG検証が通ってから `dry_run: false` で本取込します。

本取込時はPNG検証→Chromiumで自動解答経路の生成確認→Google Drive上で `stage001.png` 形式へ改名→ `docs/stages.json` / PNG / 台帳をmainにコミットします。**GitHub Pagesはブランチから自動で再公開**します。

## 注意事項

- ステージの画像はGitHub Pagesで一般公開されます。
- GitHub Settings → Actions → General → Workflow permissions で `Read and write permissions` の許可が必要になる場合があります。まずは取り込みの実行結果を確認してください。
- `dry_run: true` はリポジトリ・Driveを変更しません。GitHub Actionsの実行枠は消費します。
- `replace_all` は公開済みステージ番号を再割り当てし得るため、初回や必要時以外は `import_new` を使ってください。

