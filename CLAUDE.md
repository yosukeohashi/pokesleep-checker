# ポケスリ個体値チェッカー 2.0（React＋Vite）

claude.ai のチャットで作ったプロジェクトを、ここで引き継いでいます。くわしくは README.md。

## 今やること：GitHub Pages で公開する（未完了）

1. `npm install` → `npm test`（3件OK）→ `npm run build` が通ることを確認
2. `git init -b main`、全部コミット（メッセージ例：「React＋Vite版の最初の版」）
3. `gh repo create yosukeohashi/pokesleep-checker --public --source=. --push`
   （gh がなければ `brew install gh` → `gh auth login`。リポジトリ名がすでにあれば、それにpush）
4. Pages を GitHub Actions で公開する設定にする：
   `gh api -X POST repos/yosukeohashi/pokesleep-checker/pages -f build_type=workflow`
   （すでに有効なら `-X PUT` で build_type=workflow）
5. `gh run watch` で deploy ワークフローの完了を待つ
6. 公開URL（https://yosukeohashi.github.io/pokesleep-checker/）を開いて表示されるか確認し、ユーザーにURLを伝える

## 決まっていること
- 返事は短い日本語で。「子ども」ではなく「こども」と書く
- 保存した個体はブラウザ（localStorage）。GAS版とはCSV（同じ列）で行き来する
- 計算は GAS版と一致させる（`npm test`）。データの元は gas/コード.gs → `npm run data`
- ポケモンの公式の絵は使わない
