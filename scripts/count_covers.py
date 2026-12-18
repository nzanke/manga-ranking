# 表紙の出どころを数える：国会図書館サーチに書影がある本／ない本（ない本は Amazon の書影を表示している）
import json, glob, random, os, sys, concurrent.futures, urllib.request, collections
LIMIT = int(os.environ.get("LIMIT", "0"))
books = [b for f in sorted(glob.glob("docs/data/2026-*.json")) for b in json.load(open(f))["books"]]
if LIMIT: random.seed(7); books = random.sample(books, LIMIT)
def chk(b):
    for _ in range(3):
        try:
            r = urllib.request.urlopen(urllib.request.Request(f"https://ndlsearch.ndl.go.jp/thumbnail/{b['isbn']}.jpg", headers={"User-Agent": "Mozilla/5.0"}), timeout=20)
            return b["d"][:7], "国会図書館" if r.headers.get("content-type", "").startswith("image") and len(r.read()) > 1000 else "画像以外"
        except urllib.error.HTTPError as e:
            if e.code == 404: return b["d"][:7], "国会図書館になし"
            last = f"HTTP {e.code}"
        except Exception as e: last = type(e).__name__
    return b["d"][:7], "確かめられず " + last
with concurrent.futures.ThreadPoolExecutor(8) as ex: res = list(ex.map(chk, books))
c = collections.Counter(k for _, k in res)
print("対象", len(books), "冊:", dict(c))
by = collections.defaultdict(collections.Counter)
for m, k in res: by[m][k] += 1
for m in sorted(by): print(m, dict(by[m]))
os.makedirs("test", exist_ok=True)
json.dump({"total": len(books), "count": c, "by_month": by}, open("test/covers.json", "w"), ensure_ascii=False, indent=1)
