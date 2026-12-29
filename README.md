# ポケスリ個体値チェッカー 2.0（React＋Vite版）

GAS版（コード.gs＋Index.html）を、React＋Vite のサイトに作り直したものです。機能はGAS版と同じで、計算結果も一致します（`npm test` で確認）。

- 土台：Vite 8（Rolldown）＋ React 19 ＋ React Compiler（再描画のむだを自動で減らす）
- 言語：TypeScript（strict）。型のまちがいはビルド前に止まる
- テスト：Vitest
- PWA：ホーム画面に追加するとアプリのように開き、電波がなくても判定できる

## iPhoneでアプリのように使う

1. Safariで https://yosukeohashi.github.io/pokesleep-checker/ を開く
2. 共有ボタン（□↑）→「ホーム画面に追加」
3. ホーム画面の「ポケスリ判定」から開く

一度開くと、電波がなくても判定・図鑑・料理・育成が使えます（AIのスクショ読み取り、新ポケモンの確認、端末どうしの同期はネットが必要）。新しい版が出ると「新しいバージョンがあります」と出るので、「更新する」を押してください。

## 使い方（パソコン）

```bash
npm install      # 最初の1回だけ
npm run dev      # 開発用サーバー（http://localhost:5173）
npm run build    # dist/ に公開用のファイルを作る
npm test         # 計算エンジンの確認（GAS版と同じ点数になるか・Vitest）
npm run typecheck # 型の確認（build のときも自動で行う）
```

## 公開（GitHub Pages）

1. このフォルダをGitHubのリポジトリにpushする
2. リポジトリの Settings → Pages → Source を「GitHub Actions」にする
3. main に push すると自動で公開されます（`.github/workflows/deploy.yml`）

毎日1回（日本時間 5:17）、Neroli's Lab に新しいポケモンが出ていないか確認し、あれば `src/data/added.json` に追加して公開し直します。GAS版の「毎日自動で確認する」の代わりです。

## GAS版からの引っこし

保存した個体はスプレッドシートではなく、ブラウザ（localStorage）に保存します。

1. GAS版で「手持ち」→「バックアップ（CSV）」→「CSVを書き出す」→「コピー」
2. 新しいサイトで「手持ち」→「バックアップ・引っこし」→「CSVを読み込む」に貼り付け

列はGAS版と同じなので、どちらにも戻せます。別の端末で使うときも、CSVで移してください。

## 端末どうしの同期（Mac・iPhone など）

保存した個体・チーム編成・目標・週の記録・ホームの並び（イベント補正・1週間の予測の設定も）を、自分の Google スプレッドシート経由でそろえます（`gas-sync/同期.gs`）。AIのAPIキーと同期キーは送りません。

1. 新しいスプレッドシート →「拡張機能」→「Apps Script」に `gas-sync/同期.gs` を貼り付けて保存
2. 関数 `setup` を実行 → ログの「同期キー」を控える
3. 「デプロイ」→「新しいデプロイ」→ ウェブアプリ（実行：自分／アクセス：全員）→ URLを控える
4. 各端末の「設定」→「端末どうしの同期」に URL と同期キーを入れる

同じ個体を両方で変えたときは、あとから変えたほうが残ります。消した個体は、ほかの端末からも消えます（消した直後なら「元に戻す」でもどせます）。

`同期.gs` を更新したときは、コードを貼り直して保存し、「デプロイを管理」→ 鉛筆 → バージョン「新バージョン」→「デプロイ」。URLは変わりません。

## データの更新

| やりたいこと | 方法 |
|---|---|
| 新しいポケモンを取り込む | `npm run sync`（GitHub Actions が毎日自動で実行） |
| 重み・料理・フィールドなどを直す | `gas/コード.gs` の getMaster() などを書きかえて `npm run data` |

## スクショから入力（AI）

設定タブで Gemini か Claude のAPIキーを入れると使えます。キーはその端末のブラウザにだけ保存し、画像は読み取りのときだけ選んだAIのサービスに送られます。

## フォルダ

```
src/
  lib/types.ts        データ・計算・保存の型
  lib/engine.ts       計算エンジン（重み付け・期待値・理想個体・上位％・判定）
  lib/extras.ts       図鑑・チーム・料理・育成などの計算
  lib/judge.worker.ts 判定の重い計算を別スレッドで実行
  lib/store.ts        アプリの状態と保存
  lib/storage.ts      ブラウザへの保存・CSV
  lib/sync.ts         Neroli's Lab からの取り込み
  lib/cloud.ts        端末どうしの同期
  lib/ai.ts           スクショ読み取り
  components/         画面の部品・グラフ・アイコン
  pages/              各タブの画面
  data/               master.json（gas/コード.gs から生成）など
scripts/              データ生成・取り込み
tests/                Vitest のテスト
icons-src/            アプリのアイコンの元（SVG）
gas/コード.gs          データの元（GAS版と同じファイル）
```

期待値の計算式と基礎データは Neroli's Lab（旧Sleep API、Apache License 2.0）にもとづきます。ポケモンの公式の絵は使っていません。
