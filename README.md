# ぴたどっと / PitaDot v1.0

同じ色の石をまとめて動かし、トレーを使いながらドット絵を完成させるパズルです。

[ゲームを開く](https://gianpanda.github.io/pitadot/) · [ステージを取り込む](https://github.com/GIANpanda/pitadot/actions/workflows/import_stages.yml) · [Google Cloud 連携の設定](SETUP_WIF.md)

## 遊び方と保存

- 石を選んでトレーに移し、同じ色の空きマスに戻します。盤面の拡大縮小にはピンチまたはホイールを使えます。
- 作品帳では完成数を確認し、今のステージを開けます。完成した絵は拡大して前後にめくったり、再挑戦したりできます。全クリア後にステージが追加されると、新着から遊べます。
- スタート画面とプレイ中の歯車で効果音、振動、テーマ、言語を変更できます。振動は対応端末・ブラウザで使えます。
- 途中の盤面、クリア履歴、設定は同じブラウザの localStorage に保存します。端末間の同期はありません。サイトデータを消すと記録も消えます。

## ローカルで起動する

リポジトリのルートで実行し、[localhost:8000](http://localhost:8000/) を開きます。静的サイトのためビルドは不要です。

```sh
python -m http.server 8000 --directory docs --bind 127.0.0.1
```

公開版は `main` の `/docs` を GitHub Pages で配信します。正式な盤面は [stages.json](docs/stages.json) と透過 PNG から読み込みます。HTML を直接開いた場合や読み込みに失敗した場合は仮の10面が表示されます。想定と違う盤面が出たら、開発者ツールで `window.PitadotStages.packId()` が `preview` になっていないか確認してください。

## ファイルの役割

| パス | 責務 |
| --- | --- |
| `docs/index.html` | 画面の構造、SVG、読み込み順 |
| `docs/css/game.css`、`docs/assets/icon.png` | レイアウト、テーマ、サイトとホーム画面用のアイコン |
| `docs/js/stages.js`、`preview.js` | PNG の解析、ステージ検証、必要時の仮ステージ読み込み |
| `docs/js/board.js` | 盤面生成、石の選択と移動、トレー |
| `docs/js/render.js` | Canvas 描画、飛行・着地・完成演出、効果音 |
| `docs/js/controls.js` | タッチ、マウス、ズーム、画面操作 |
| `docs/js/auto.js`、`items.js` | 解答経路、オート、アイテム |
| `docs/js/app.js` | 起動、進捗保存、作品帳、設定、検証用 API |
| `docs/stages.json`、`docs/stages/` | 取り込みで生成する公開データ |
| `config/stage_settings.json` | 背景色の既定値と番号別指定 |
| `data/stage_registry.json` | Drive ファイル ID、番号、画像ハッシュの対応表 |
| `.github/workflows/import_stages.yml` | 手動取り込みの実行順と権限 |
| `scripts/`、`tests/` | 取り込み処理、ブラウザ検証、回帰テスト |

JS は状態を共有する通常のスクリプトです。HTML の `defer` と記載順を維持し、最後に `app.js` で起動します。公開用の置換パックが正常に読めたときは `preview.js` を取得しません。

## ステージの追加・修正

1. 公開可能な透過 PNG を専用の Google Drive フォルダへ入れます。複数枚をまとめて登録できます。
2. **既存の絵を直す場合**は Drive の対象ファイルの「版を管理」から新版をアップロードし、ファイル ID を維持します。削除して新規に置くと ID が変わります。
3. Actions の **PitaDot - Drive stage import (manual)** で `main` を選び、`import_new` と `dry_run=true` で検査します。ログで予定件数と改名を確認します。
4. `dry_run=false` で再実行します。PNG 検証と Chromium での解答経路確認後に Drive 上で `stage001.png` 形式へ改名し、画像・公開一覧・台帳をまとめてコミットします。改名後に push が失敗した場合は同じファイル ID のまま再実行してください。

Drive へのアクセスは手動実行時のみです。認証には Workload Identity Federation を使います。設定は [SETUP_WIF.md](SETUP_WIF.md) を参照してください。

**全件再登録の注意**　`replace_all` は番号を振り直し、登録済みパックの ID も変えます。以前の進捗とは別の保存先になるため、通常の追加・修正には `import_new` を使います。同一パック・同一ステージ ID で絵を差し替えた場合、クリア記録は引き継ぎ、内容の異なる途中盤面は復元しません。

### PNG の仕様

- 幅・高さは各 2〜128 px、1 px が1マス、最大62色です。
- アルファ 0 は盤面外、255 は石です。不透明な白も石になります。半透明と重複画像は登録できません。
- 背景色は `#RRGGBB` 形式です。例として3面目を指定する場合は `background_by_stage` に `"3": "#EEF4FF"` を設定します。

## 検証

Python 3.12 の仮想環境で以下を実行します。通常のテストに Drive の認証は不要です。

```sh
python -m pip install -r requirements-dev.txt
python -m pytest -q
python -m playwright install chromium
python scripts/check_playability.py
```

- `tests/test_import_stages.py` は透過、重複、連番、差し替え、変更のない画像の再取得防止を確認します。
- `tests/test_site.py` は HTML の参照先、PNG と台帳のハッシュ、公開一覧の対応を確認します。
- `scripts/check_playability.py` は実際の公開ファイルをローカル配信し、開始操作、全ステージの石数と解答経路の生成を確認します。最小手数の証明やアニメーションの目視検査は含みません。

## 表示と操作

- プレイ中のマス・石・トレー・アイテムには近い色の差を広げた共通の配色を使います。クリア画面と作品帳は元のパレットを参照します。PNG、色の識別子、セーブ用ハッシュは表示補正の影響を受けません。
- 盤面の描画は画面密度と倍率に合わせます。描画領域は最大約600万画素、石の画像キャッシュは最大96枚です。高倍率では画面外の行を省きます。
- タッチ操作では指を置いた位置を優先し、少し外れても選択中の石を置ける最寄りの空きマスに補正します。範囲はマスの端から最大16 CSS px、かつ2マス分までです。トレーの全色選択にも対応します。盤面の石を選び直す操作、アイテム、マウス操作は補正しません。
- 作品帳は1ページ12面です。途中セーブを正常に復元できた場合は初期配置の生成を省き、リセット時に生成します。

## 性能を調べるとき

同じ端末・同じ面・同じ倍率で、起動、プレイ開始、石の移動を分けて計測してください。Network で初回と再訪時の転送量を確認し、Performance で盤面生成と描画を確認できます。初期配置には乱数を使うため複数回の比較を推奨します。

盤面生成時に色別のマス一覧と隣接情報を作り、配置候補の探索で再利用します。トレーは表示が変わった箇所だけ更新します。描画を変更したときは実機でピンチ操作、連続投入、最後の石の着地、クリア後の再読み込みも確認してください。
