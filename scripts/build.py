# 書誌（国会図書館＋ほんのひきだし）と評価（Amazon・読書メーター）から、サイトが読むデータを作る
#   docs/data/books.json      … 発売日一覧・作品ごとの最新巻（2024年以降の全冊）
#   docs/data/index.json      … ランキングの月の一覧
#   docs/data/YYYY-MM.json    … ランキングの月ごとのデータ（2026年1月以降、発売済みの本）
#   docs/targets.json         … 拡張機能が評価を取りに行く ISBN
#   data/rank_meta.json       … 読書メーターの書名検索が使う書名・著者
import json, os, re, runpy, shutil, datetime, hashlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
JST = datetime.timezone(datetime.timedelta(hours=9))
NOW = datetime.datetime.now(JST)
TODAY = NOW.date()
THIS_MONTH = TODAY.strftime("%Y-%m")
FIRST_MONTH = "2026-01"  # 評価を取る・ランキングに出す最初の月


def month_add(ym, k):
    y, m = map(int, ym.split("-")); m += k
    while m < 1: y -= 1; m += 12
    while m > 12: y += 1; m -= 12
    return f"{y}-{m:02d}"


# 毎月取り直す発売月：前月から3か月分（12月なら9〜11月）。それより前の本は、まだ取っていない本だけ1回取る
RECENT = [month_add(THIS_MONTH, -k) for k in (1, 2, 3)]


def load(p):
    p = ROOT / p
    return json.load(open(p, encoding="utf-8")) if p.exists() else {}


def isbn10(i13):
    if len(i13) != 13 or not i13.isdigit() or not i13.startswith("978"): return ""
    b = i13[3:12]; s = sum((10 - k) * int(c) for k, c in enumerate(b)); c = (11 - s % 11) % 11
    return b + ("X" if c == 10 else str(c))


def main():
    C = runpy.run_path(str(ROOT / "scripts/books_core.py"))
    rows, pubs, labs, works, W = C["rows"], list(C["pubs"]), list(C["labs"]), C["works"], C["W"]
    vnum = C["vnum"]
    out = ROOT / "docs/data"
    if out.exists(): shutil.rmtree(out)
    out.mkdir(parents=True)
    updated = NOW.strftime("%Y-%m-%d %H:%M")

    # ── 発売日一覧・最新巻（いままでのページと同じ形） ──
    # 発売日一覧は月ごとのファイル（選んだ月だけ読む）。行は [日, 出版社, レーベル, 作品名, 巻, 著者, 予価, ISBN, 特装]
    (out / "list").mkdir()
    lm = {}
    for x in rows: lm.setdefault(x[0], []).append(x[1:])
    for ym, xs in lm.items():
        json.dump(xs, open(out / f"list/{ym}.json", "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    # 最新巻は作品ごとに1行：[年月, 日, 出版社, レーベル, 作品名, 最新巻, 著者, 冊数]
    wrows = [[rows[i][0], rows[i][1], rows[i][2], rows[i][3], rows[i][4], rows[i][5], rows[i][6], n] for i, n in W]
    json.dump(wrows, open(out / "works.json", "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    # 出版社ごとのレーベルの冊数（選択肢を作るため）
    pl = {}
    for x in rows: pl.setdefault(x[2], {}).setdefault(x[3], 0); pl[x[2]][x[3]] += 1
    json.dump({"pubs": pubs, "labs": labs, "pl": pl, "months": {ym: len(xs) for ym, xs in sorted(lm.items(), reverse=True)}, "updated": updated, "total": len(rows)},
              open(out / "meta.json", "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))

    # ── ランキング ──
    # 行の番号 → 作品の番号。作品の既刊（2024年以降のデータで数えた最大巻数）
    # 作品の番号は、作品のまとめ方の鍵（作品名・出版社・レーベル）から決める固定の番号。
    # 連番にすると、本が1冊増えるだけで番号がずれ、作り直しの前後の月のデータが混ざったときに別の作品がまとまってしまう
    wid, wmax = {}, {}
    for n, (k, idx) in enumerate(works.items()):
        sid = "w" + hashlib.md5(repr(k).encode()).hexdigest()[:10]
        for i in idx: wid[i] = sid
        rv = rows[W[n][0]][5]
        wmax[sid] = int(rv) if rv.isdigit() else (rv or 0)  # 「上」「下」などは数字に置き換えず、そのまま表示する
    amz, bm = load("data/amazon.json"), load("data/bookmeter.json")

    def released(x):
        ym, day = x[0], x[1]
        if ym < THIS_MONTH: return True
        if ym > THIS_MONTH: return False
        return day == -1 or (day > 0 and day <= TODAY.day)  # 国会図書館に載っている本（-1）は発売済み

    out_books, series, meta = [], {}, {}
    for i, x in enumerate(rows):
        ym, day, p, l, name, vol, auth, price, isbn, sp = x
        if ym < FIRST_MONTH or not released(x) or sp or not re.fullmatch(r"978\d{10}", isbn or ""):
            continue  # 特装版などは評価を取らず、ランキングにも出さない（同じ巻の通常版で数える）
        v = vnum(vol) if vol and not vol.startswith("No.") else None
        a, r = amz.get(isbn, {}), bm.get(isbn, {})
        s = wid[i]
        series.setdefault(s, {"n": name, "a": auth, "l": labs[l], "p": pubs[p], "max": wmax.get(s, 0)})
        b = {"d": f"{ym}-{day:02d}" if day > 0 else ym, "p": pubs[p], "l": labs[l], "t": name, "vs": vol, "a": auth, "isbn": isbn,
             "asin": r.get("asin") or a.get("asin") or isbn10(isbn), "v": v, "new": v == 1, "s": s,
             "ar": a.get("rating"), "ac": a.get("count"), "br": r.get("reg"), "bv": r.get("rev"), "bp": r.get("pct"), "bid": r.get("id"), "bam": r.get("asin")}
        b["score"] = (b["ac"] or 0) + (b["br"] or 0)  # 注目度＝Amazonの評価の数＋読書メーターの登録数
        out_books.append(b)
        meta[isbn] = {"title": name + (f" {vol}" if vol else ""), "author": auth}
    by_month = {}
    for b in out_books: by_month.setdefault(b["d"][:7], []).append(b)
    for ym, bs in by_month.items():
        sids = {b["s"] for b in bs}
        json.dump({"books": bs, "series": {k: v for k, v in series.items() if k in sids}},
                  open(out / f"{ym}.json", "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    json.dump({"updated": updated, "months": sorted(by_month, reverse=True)},
              open(out / "index.json", "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    json.dump(meta, open(ROOT / "data/rank_meta.json", "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    # 評価を取りに行く対象（拡張機能が読む）
    # 新しい本から先に取る（初回の全件取得でも、直近の月から順に埋まる）
    targets = [b["isbn"] for b in sorted(out_books, key=lambda b: b["d"], reverse=True) if b["d"][:7] in RECENT or b["isbn"] not in amz or b["isbn"] not in bm]
    json.dump(targets, open(ROOT / "docs/targets.json", "w"))
    print(f"全体 {len(rows)}冊・{len(W)}作品／ランキング対象 {len(out_books)}冊（{min(by_month)}〜{max(by_month)}）"
          f"／評価を取りに行く本 {len(targets)}冊（取り直す月 {RECENT}）")
    for ym in sorted(by_month): print(" ", ym, len(by_month[ym]), "冊")


if __name__ == "__main__":
    main()
