"""ほんのひきだしの「コミック新刊発売日一覧」（発売日順）を、サイト内検索でたどって指定期間分取り、
data/hikidashi.csv のその期間の月を差し替える（取れなかった月は元のまま残す）。
使い方: python3 hikidashi_harvest.py 2026-11 2027-02   （引数なしなら前月〜2か月先）
"""
import csv, html, os, re, sys, time, urllib.parse, urllib.request

UA = {"User-Agent": "Mozilla/5.0 (anime-world manga volume list)"}
import datetime as dt
def _add(ym, k):
    y, m = map(int, ym.split("-")); m += k
    y += (m - 1) // 12; m = (m - 1) % 12 + 1
    return f"{y}-{m:02d}"
_now = (dt.datetime.utcnow() + dt.timedelta(hours=9)).strftime("%Y-%m")
a, b = (sys.argv[1], sys.argv[2]) if len(sys.argv) > 2 else (_add(_now, -1), _add(_now, 2))
print("取る期間", a, "〜", b, flush=True)


def get(u):
    for w in (0, 10, 30, 60):
        time.sleep(w + 2)
        try:
            return urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=60).read().decode("utf-8", "replace")
        except Exception as e:
            print("  再試行", u, e, flush=True)
    raise RuntimeError(u)


arts = {}
for word in ("コミック新刊発売日一覧", "コミック新刊ラインアップ"):
  q = urllib.parse.quote(word)
  for page in range(1, 200):
      try:
          x = get(f"https://hon-hikidashi.jp/page/{page}/?s={q}" if page > 1 else f"https://hon-hikidashi.jp/?s={q}")
      except Exception:
          break
      found = re.findall(r'href="(https://hon-hikidashi\.jp/news/\d+/)"[^>]*>\s*(?:<[^>]+>\s*)*([^<]*(?:発売日一覧|ラインアップ)[^<]*)', x)
      if "検索結果" not in x:
          break
      oldest = "9999-99"
      for y, mo in re.findall(r"(\d{4})年(\d{1,2})月\d{1,2}日：本日発売", x):
          oldest = min(oldest, f"{y}-{int(mo):02d}")
      for u, t in found:
          m = re.search(r"(\d{4})年(\d+)月発売", t)
          if not m:
              continue
          ym = f"{m.group(1)}-{int(m.group(2)):02d}"
          oldest = min(oldest, ym)
          if a <= ym <= b and "発売日順" in t and "コミック" in t:
              arts[u] = (ym, html.unescape(t).strip())
      print(f"{word} 検索{page}ページ目：いちばん古い月 {oldest}（対象の記事 累計{len(arts)}本）", flush=True)
      if oldest < a:
          break

rows = []
cl = lambda s: html.unescape(re.sub(r"<[^>]+>", "", s)).strip()
for u, (ym, t) in sorted(arts.items(), key=lambda kv: kv[1]):
    s = get(u)
    n = 0
    for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", s, re.S):
        tds = re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S)
        if len(tds) != 5 or "発売日" in tds[0]:
            continue
        isbn = re.search(r"(?:k=|isbn=)(97[89]\d{10})", tds[2])
        lab = re.search(r"<span[^>]*>(.*?)</span>", tds[2], re.S)
        title = cl(re.sub(r"<span.*?</span>", "", tds[2], flags=re.S))
        rows.append({"年月": ym, "日": cl(tds[0]), "出版社": cl(tds[1]), "レーベル": cl(lab.group(1)) if lab else "",
                     "書名": title, "著者": cl(tds[3]), "予価": cl(tds[4]), "ISBN": isbn.group(1) if isbn else "", "記事": u})
        n += 1
    print(f"{t}：{n}件", flush=True)

PATH = "data/hikidashi.csv"
got = {r["年月"] for r in rows}
old = list(csv.DictReader(open(PATH, encoding="utf-8-sig"))) if os.path.exists(PATH) else []
keep = [r for r in old if r["年月"] not in got]
print("差し替える月", sorted(got), "／元の行", len(old), "→ 残す", len(keep), "＋新しく取った", len(rows))
if not rows:
    sys.exit("1件も取れなかったので保存しません")
allr = sorted(keep + rows, key=lambda r: r["年月"])
with open(PATH, "w", encoding="utf-8-sig", newline="") as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0]))
    w.writeheader(); w.writerows(allr)
print("合計", len(allr), "件")
