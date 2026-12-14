# マンガ注目度ランキング

https://nzanke.github.io/manga-ranking/

- 書誌：国立国会図書館の全国書誌データ（NDC 726.1）＋毎日の新着（OAI-PMH、`ndl_daily.yml`）、ほんのひきだしのコミック新刊発売日一覧（毎週、`hikidashi.yml`）
- 評価：Amazon・読書メーター（`extension/` の自作Chrome拡張機能が `data/amazon.json`・`data/bookmeter.json` に保存）
- 作り直し：`scripts/build.py`（`scripts/books_core.py` で書誌をまとめる）→ `docs/data/`
- 画面：`docs/index.html`（注目度ランキング）、`docs/list.html`（発売日一覧・最新巻）
