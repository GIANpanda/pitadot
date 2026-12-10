# ぴたどっと / PitaDot v1.0

スマホ・PC対応のドット絵石並べパズル。ゲーム本体はv1.0を維持し、**手動実行のGitHub Actions**でGoogle Driveの透過PNGをステージとして取り込みます。Google Driveは常時監視しません。

**現状：** `docs/index.html` に既存の仮10ステージを収録。正式なPNGを最初に取り込むと、仮ステージはまとめて置き換わります。

## GitHubリポジトリを作るとき

- Repository name: **`pitadot`**
- Description: `ぴたどっと｜ドット絵パズルゲーム・ステージ自動取込` 
- Branch: **`main`**
- Visibility: 公開してよいコードならPublic。Privateの場合はGitHub Pagesの利用条件を事前確認。
- README / .gitignore: このパックに含まれるので、GitHubの作成画面では追加しなくてOK。
- License: 未定のため、このパックでは付けていません。公開しても自動で再利用許可にはなりません。

## 初回セットアップ

1. 空のリポジトリを作り、このZIPの**中身**（`.github` など隠しフォルダを含む）をルートへアップロード。
2. **Settings → Pages → Build and deployment → Source → GitHub Actions** を選択。
3. Actionsの **「ぴたどっと / 公開とDrive手動取り込み」** を使い、`publish_only` で初回公開（通常はmainへのpushでも公開されます）。
4. Google Cloud Consoleでプロジェクトを作成し、**Google Drive API**を有効化。サービスアカウントを作成し、JSON鍵を発行。
5. Google Driveに専用の **入力用フォルダ** を作り、サービスアカウントのメールアドレスへ **編集者** として共有。組織ポリシー等で共有できない場合はOAuthによる別設計が必要です。
6. **Settings → Secrets and variables → Actions → Repository secrets** に下の2つを登録。

| Secret | 値 |
|---|---|
| `GOOGLE_SERVICE_ACCOUNT_JSON` | サービスアカウントのJSON鍵の全文（公開厳禁） |
| `GOOGLE_DRIVE_FOLDER_ID` | Driveの専用フォルダのID（URLの `/folders/` より後ろ） |

**重要：** JSON鍵はリポジトリのファイルとしてアップロードしないでください。GitHub Secretsにのみ保存してください。

## 画像をアップロードして更新する

1. 透過PNGをDriveの専用フォルダへ**何枚でも**入れる（元ファイル名は自由）。
2. GitHub → **Actions → ぴたどっと / 公開とDrive手動取り込み → Run workflow**。
3. `action = import_new` を選ぶ。最初は `dry_run = true` で検査だけ行い、問題なければ `false` で実行する。
4. PNGの検査→ステージ割当→ブラウザで解答経路検査→**Drive上を`stage001.png`形式へリネーム**→GitHubに画像・管理データ保存→サイト公開。

**定期実行（schedule）は設定していません。** GitHubで自分が実行したときだけDriveへアクセスします。通常のコード更新（push）ではサイト公開のみ行い、Driveは見ません。

- 初回: 仮10ステージを、取り込んだPNGの全ステージで置換
- 2回目以降: 新規ファイルを末尾へ追加
- 既存Driveファイルを差し替え: 同じDriveファイルIDなら同じステージ番号で更新
- ファイル名を変更: DriveのIDで追跡するため、番号は変わらない
- ステージ全件の作り直し: `replace_all`（**既存公開ステージの再割当が起こるため要注意**。Driveフォルダを事前に整理してから）
- `publish_only`: Drive処理なしで再公開
- `dry_run=true`: 画像検査のみ、改名・ファイル保存・公開なし

### PNG仕様

| 内容 | ルール |
|---|---|
| 解像度 | 幅2〜128px・高さ2〜128px（原寸） |
| 1px | ゲーム内の1マス |
| 透明度0 | 固定背景（石は生成しない） |
| 透明度255 | その色の動かせる石 |
| 半透明 | 登録エラー（誤判定防止） |
| 色 | 1ステージ最大62色（推奨4〜12色） |
| 背景 | 初期値 `#EEF4FF`。`config/stage_settings.json` で番号別に指定可能 |

**不透明な白**は白い石になります。透過にしたい余白はアルファ0で書き出してください。透明部分に固定の背景イラストを残す機能は今の形式にはありません。

### 自動検証

取り込みのたびに次を確認します。
- PNG形式・縦横サイズ・アルファ・色数・重複画像・連番の整合性
- Driveのリネーム権限
- ブラウザの実際の `stages.json` 読込
- ステージごとの石数の整合性・**自動解答ルートを生成できること**

解答検査はブラウザの解答器による**経路生成検査**です。全石の飛行アニメーションを最後まで再生するテストや、数学的な最小手数の証明ではありません。

> 注：Google DriveのリネームはPNGの静的検証とブラウザ解答経路検査の**後**に行います。GitHubへのpushや公開が後で失敗したときは、Driveの名前は変更済みのことがあります。その際は再実行でDrive IDと`stageNNN`を照合し、番号を再利用する設計です。

## ディレクトリ

```text
pitadot/
├─ .github/workflows/pages.yml      # 手動取込／GitHub Pages公開
├─ docs/
│  ├─ index.html                     # ゲーム本体 v1.0
│  ├─ stages.json                    # 初回取込時に生成
│  └─ stages/stageNNN.png            # 取込画像
├─ config/stage_settings.json        # 背景色の指定
├─ data/stage_registry.json          # Drive IDと連番の対応表
├─ scripts/import_stages.py          # 画像検証・改名・登録
├─ scripts/check_playability.py      # Chromiumで自動解答経路検査
├─ tests/test_import_stages.py
├─ requirements.txt
└─ README.md
```

## ローカルテスト

```bash
pip install -r requirements-dev.txt
pytest -q
python -m http.server 8000 --directory docs
```

`http://localhost:8000` をブラウザで開きます。ローカルでPNGを試す場合は `docs/stages.json` と `docs/stages/` に追加してください。

## 公開に関する注意

- GitHub Pages上に配置したステージ画像は、プレイヤーから取得可能な**公開データ**です。
- 使用する素材の権利を確認し、公開できない画像は取り込まないでください。
- サービスアカウントに共有するのは**専用の画像フォルダのみ**にしてください。
- Driveの編集を許可する認証は必須です。GitHub Actionsへの外部API接続は認証設定が終わるまで動きません。
- 本パックはユーザーのGitHubにまだアップロードしておらず、GitHub上での実稼働は未検証です。
