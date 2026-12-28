# ポケスリ個体値チェッカー 2.0（React＋Vite）

claude.ai のチャットで作ったプロジェクトを、ここで引き継いでいます。くわしくは README.md。

## 公開
- https://yosukeohashi.github.io/pokesleep-checker/ （main に push すると GitHub Actions が作り直す。毎日 5:17 に新ポケモンも確認）

## 決まっていること
- 返事は短い日本語で。「子ども」ではなく「こども」と書く
- 保存した個体はブラウザ（localStorage）。GAS版とはCSV（同じ列）で行き来する
- 計算は GAS版と一致させる（`npm test`）。データの元は gas/コード.gs → `npm run data`
- ポケモンの公式の絵は使わない
