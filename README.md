# 給油記録
車とバイクの給油を記録し、燃費を分析するWebアプリ。記録は端末のブラウザ内だけに保存し、外部には送らない。

- `docs/` 公開する画面（素のJavaScript）。`js/fuel.js` 燃費の計算、`js/pack.js` 書き出しと統合、`js/store.js` 保存、`js/charts.js` グラフ、`js/app.js` 画面
- `build.py` 画面のファイルを変えたら実行し、`docs/sw.js` を作り直す
- `tests/` `npm test`（計算と統合）、`python3 tests/e2e.py`（ブラウザでの通し確認。playwright が必要）

燃費は満タン法。満タンでない給油は次の満タンに合算し、記録漏れをはさむ区間は計算しない。
家計簿アプリと同じ場所に公開すると、保存場所がブラウザ内で共有されるため、データベース名は `carlife`、画面の保存分の名前は `carlife-` で始める。
