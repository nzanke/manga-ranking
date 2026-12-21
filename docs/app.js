let D, view = "rank", sortKey = "score", sortDir = -1;
let period = null, perMode = "month", perYear = null;
let showImg = false, wrapT = false;
wrapT = true;  // タイトル全表示を標準にする（オフにした人だけオフのまま）
try { wrapT = localStorage.getItem("mg-wrap") !== "0"; } catch (e) {}
try { showImg = localStorage.getItem("mg-img") === "1"; } catch (e) {}
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const fmt = (n) => n == null ? "—" : Number(n).toLocaleString("ja-JP");
// 表紙：国立国会図書館サーチ → なければ Amazon → なければ空
const cover = (b) => `<img class="cv" loading="lazy" alt="" src="https://ndlsearch.ndl.go.jp/thumbnail/${b.isbn}.jpg" data-asin="${b.asin}" onerror="cvErr(this)">`;
function cvErr(img) {
  if (img.dataset.asin && !img.dataset.tried) { img.dataset.tried = 1; img.src = `https://images-na.ssl-images-amazon.com/images/P/${img.dataset.asin}.09.MZZZZZZZ.jpg`; }
  else img.classList.add("none");
}
// Amazonの書影は存在しないとき1×1の画像を返すので、小さすぎる画像は空扱い
document.addEventListener("load", (e) => { const t = e.target; if (t.classList && t.classList.contains("cv") && t.naturalWidth < 10) cvErr(t); }, true);

// 月の一覧を読み、選んだ月のファイルだけを読む
let IDX;
fetch("data/index.json?v=" + Date.now()).then(r => r.json()).then(idx => {
  IDX = idx;
  perYear = +idx.months[0].slice(0, 4);
  view = (location.hash || "#rank").slice(1);
  if (!["rank", "new", "early"].includes(view)) view = "rank";
  // 最初は前月（今月はまだ途中で、評価も取れていないため）
  const now = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 7);
  const first = idx.months[0] === now && idx.months[1] ? idx.months[1] : idx.months[0];
  setPeriod(first, first);
});
const monthCache = {};
const ymAdd = (m, k) => { let [y, mo] = m.split("-").map(Number); mo += k; y += Math.floor((mo - 1) / 12); mo = (mo - 1) % 12 + 1; return `${y}-${String(mo).padStart(2, "0")}`; };
const ymLabel = (m) => `${m.slice(0, 4)}年${+m.slice(5)}月`;
function perLabel() {
  if (!period) return "期間";
  const {from, to} = period;
  if (from === to) return `${from.slice(2, 4)}年${+from.slice(5)}月`;  // 期間ボタンは幅を取らないよう年を2桁にする
  if (from.slice(5) === "01" && to.slice(5) === "12" && from.slice(0, 4) === to.slice(0, 4)) return `${from.slice(2, 4)}年`;
  return from.slice(0, 4) === to.slice(0, 4)
    ? `${from.slice(2, 4)}年${+from.slice(5)}〜${+to.slice(5)}月`
    : `${from.slice(2, 4)}年${+from.slice(5)}月〜${to.slice(2, 4)}年${+to.slice(5)}月`;
}
async function setPeriod(from, to) {
  if (from > to) [from, to] = [to, from];
  period = {from, to};
  $("perlabel").textContent = perLabel();
  const months = IDX.months.filter(m => m >= from && m <= to);
  const need = months.filter(m => !monthCache[m]);
  if (need.length) $("list").innerHTML = '<tr><td colspan="10" class="empty">読み込み中…</td></tr>';
  await Promise.all(need.map(async m => monthCache[m] = await (await fetch(`data/${m}.json?v=` + encodeURIComponent(IDX.updated))).json()));
  const books = [], series = {};
  for (const m of months) { books.push(...monthCache[m].books); Object.assign(series, monthCache[m].series); }
  D = {books, series, updated: IDX.updated};
  // 出版社・レーベルの選択肢はその期間の本から作る（選んでいたものは残す）
  const keepP = $("pub").value;
  const pubs = Object.entries(D.books.reduce((a, b) => (a[b.p] = (a[b.p] || 0) + 1, a), {})).sort((a, b) => b[1] - a[1]);
  // 冊数の21位以下の出版社は「その他の出版社」でまとめて選べる。20位の出版社のすぐ下に置く（出版社ごとの選択肢も残す）
  OTHER_PUBS = new Set(pubs.slice(20).map(([p]) => p));
  const nOther = pubs.slice(20).reduce((a, [, n]) => a + n, 0);
  const opt = ([p, n]) => `<option value="${esc(p)}">${esc(p)}（${n}）</option>`;
  $("pub").innerHTML = '<option value="">すべての出版社</option>' + pubs.slice(0, 20).map(opt).join("")
    + (OTHER_PUBS.size ? `<option value="__other">その他の出版社（21位以下・${OTHER_PUBS.size}社 ${nOther}）</option>` : "")
    + pubs.slice(20).map(opt).join("");
  if (pubs.some(([p]) => p === keepP) || (keepP === "__other" && OTHER_PUBS.size)) $("pub").value = keepP;
  fillLabels();
  render();
}
let OTHER_PUBS = new Set();
const pubMatch = (bp, p) => !p || (p === "__other" ? OTHER_PUBS.has(bp) : bp === p);
// 出版社を選んだときは、レーベルをチェックボックスで選ぶ。外したレーベルを LABOFF に持つ
let LABOFF = new Set(), LABPUB = null;
function labChecks(p) {
  const box = $("labchk");
  if (!p) { box.hidden = true; $("label").hidden = false; LABOFF.clear(); LABPUB = null; return false; }
  if (p !== LABPUB) { LABOFF.clear(); LABPUB = p; }
  const c = {};
  D.books.filter(b => pubMatch(b.p, p)).forEach(b => c[b.l || ""] = (c[b.l || ""] || 0) + 1);
  const ks = Object.keys(c).sort((a, b) => c[b] - c[a]);
  box.innerHTML = `<div class="lbar">レーベル（${ks.length}）<button type="button" data-all="1">すべてオン</button><button type="button" data-all="0">すべてオフ</button></div><div class="lbox">`
    + ks.map(k => `<label><input type="checkbox" value="${esc(k)}"${LABOFF.has(k) ? "" : " checked"}>${esc(k || "（レーベルなし）")}<i>${c[k]}</i></label>`).join("") + "</div>";
  box.hidden = false; $("label").hidden = true; $("label").value = "";
  return true;
}
$("labchk").addEventListener("change", e => { if (e.target.type === "checkbox") { e.target.checked ? LABOFF.delete(e.target.value) : LABOFF.add(e.target.value); render(); } });
$("labchk").addEventListener("click", e => {
  const a = e.target.dataset.all; if (a == null) return;
  $("labchk").querySelectorAll("input").forEach(i => { i.checked = a === "1"; a === "1" ? LABOFF.delete(i.value) : LABOFF.add(i.value); });
  render();
});
function fillLabels() {
  if (labChecks($("pub").value)) return;
  const keep = $("label").value, p = $("pub").value;
  const labels = Object.entries(D.books.filter(b => b.l && pubMatch(b.p, p)).reduce((a, b) => (a[b.l] = (a[b.l] || 0) + 1, a), {})).sort((a, b) => b[1] - a[1]);
  $("label").innerHTML = '<option value="">すべてのレーベル</option>' + labels.map(([l, n]) => `<option value="${esc(l)}">${esc(l)}（${n}）</option>`).join("");
  if (labels.some(([l]) => l === keep)) $("label").value = keep;
}
document.querySelectorAll("#nav a").forEach(a => a.onclick = (e) => { view = a.dataset.v; });
window.onhashchange = () => { view = (location.hash || "#rank").slice(1); render(); };
const TEXTKEYS = ["t", "a", "p"];
document.querySelectorAll("th.so").forEach(th => {
  th.insertAdjacentHTML("beforeend", '<i class="sic">⇅</i>');
  th.onclick = () => {
    const k = th.dataset.k;
    if (sortKey === k) sortDir = -sortDir; else { sortKey = k; sortDir = TEXTKEYS.includes(k) ? 1 : -1; }
    render();
  };
});
["label", "rated"].forEach(id => $(id).onchange = render);
$("pub").onchange = () => { fillLabels(); render(); };

$("q").oninput = render;
// タイトルを折り返して全部見せるか（表・画像表示とも）。ページを開き直しても覚えておく
function applyWrap() { document.body.classList.toggle("wrapt", wrapT); $("wbtn").classList.toggle("act", wrapT); $("wbtn").setAttribute("aria-pressed", wrapT); markV(); }
// 「表示方法」ボタン：押すと選択肢の窓を開く。どちらかがオンのときはボタンを黒くする
function markV() { $("vbtn").classList.toggle("act", showImg || !wrapT); }  // 標準（全表示オン・ギャラリーオフ）から変えたときだけ黒くする
function closeV() { $("vpanel").hidden = true; $("vbtn").setAttribute("aria-expanded", "false"); }
$("vbtn").onclick = e => { e.stopPropagation(); const open = $("vpanel").hidden; $("vpanel").hidden = !open; $("vbtn").setAttribute("aria-expanded", open); };
$("vpanel").onclick = e => e.stopPropagation();
document.addEventListener("click", closeV);
document.addEventListener("keydown", e => { if (e.key === "Escape") closeV(); });
$("wbtn").onclick = () => { wrapT = !wrapT; try { localStorage.setItem("mg-wrap", wrapT ? "1" : "0"); } catch (e) {} applyWrap(); };
applyWrap();
$("ibtn").onclick = () => { showImg = !showImg; try { localStorage.setItem("mg-img", showImg ? "1" : "0"); } catch (e) {} closeV(); render(); };
$("fbtn").onclick = () => { const f = $("filters"); f.hidden = !f.hidden; $("fbtn").setAttribute("aria-expanded", !f.hidden); };
$("freset").onclick = () => { $("q").value = ""; $("pub").value = ""; fillLabels(); $("label").value = ""; $("rated").checked = false; render(); };
$("prev").onclick = () => stepPeriod(-1); $("next").onclick = () => stepPeriod(1);
function stepPeriod(d) {
  if (!period) return;
  const len = (period.to.slice(0, 4) - period.from.slice(0, 4)) * 12 + (period.to.slice(5) - period.from.slice(5)) + 1;
  const from = ymAdd(period.from, d * len), to = ymAdd(period.to, d * len);
  const lo = IDX.months[IDX.months.length - 1], hi = IDX.months[0];
  if (to < lo || from > hi) return;
  setPeriod(from < lo ? lo : from, to > hi ? hi : to);
}
// ── 期間パネル ──
$("pbtn2").onclick = (e) => { e.stopPropagation(); const p = $("perpanel"); p.hidden = !p.hidden; $("pbtn2").setAttribute("aria-expanded", !p.hidden); if (!p.hidden) drawPerPanel(); };
document.addEventListener("click", (e) => { if (!$("perpanel").hidden && !e.target.closest(".dctl")) { $("perpanel").hidden = true; $("pbtn2").setAttribute("aria-expanded", "false"); } });
document.querySelectorAll(".perseg button").forEach(b => b.onclick = () => { perMode = b.dataset.mode; drawPerPanel(); });
function closePer() { $("perpanel").hidden = true; $("pbtn2").setAttribute("aria-expanded", "false"); }
function drawPerPanel() {
  document.querySelectorAll(".perseg button").forEach(b => b.classList.toggle("on", b.dataset.mode === perMode));
  const hi = IDX.months[0], lo = IDX.months[IDX.months.length - 1], y = +hi.slice(0, 4);
  const presets = [["最新月", hi, hi], ["直近3か月", ymAdd(hi, -2), hi], ["直近6か月", ymAdd(hi, -5), hi], ["今年", `${y}-01`, hi], ["昨年", `${y - 1}-01`, `${y - 1}-12`], ["全期間", lo, hi]];
  $("perpresets").innerHTML = presets.map(([n, f, t], i) => `<button data-i="${i}" class="${period && period.from === f && period.to === t ? "on" : ""}">${n}</button>`).join("");
  $("perpresets").querySelectorAll("button").forEach(b => b.onclick = () => { const [, f, t] = presets[b.dataset.i]; closePer(); setPeriod(f < lo ? lo : f, t > hi ? hi : t); });
  const body = $("perbody");
  if (perMode === "month") {
    const years = [...new Set(IDX.months.map(m => +m.slice(0, 4)))];
    body.innerHTML = `<div class="peryear"><button id="pyPrev" ${perYear <= Math.min(...years) ? "disabled" : ""}>‹</button><b>${perYear}年</b><button id="pyNext" ${perYear >= Math.max(...years) ? "disabled" : ""}>›</button></div>
      <div class="permonths">${Array.from({length: 12}, (_, i) => { const m = `${perYear}-${String(i + 1).padStart(2, "0")}`; const ok = IDX.months.includes(m);
        return `<button data-m="${m}" ${ok ? "" : "disabled"} class="${period && period.from === m && period.to === m ? "on" : ""}">${i + 1}月</button>`; }).join("")}</div>`;
    $("pyPrev").onclick = () => { perYear--; drawPerPanel(); };
    $("pyNext").onclick = () => { perYear++; drawPerPanel(); };
    body.querySelectorAll(".permonths button").forEach(b => b.onclick = () => { closePer(); setPeriod(b.dataset.m, b.dataset.m); });
  } else if (perMode === "year") {
    const years = [...new Set(IDX.months.map(m => +m.slice(0, 4)))];
    body.innerHTML = `<div class="peryears">${years.map(yy => `<button data-y="${yy}" class="${period && period.from === `${yy}-01` && period.to === `${yy}-12` ? "on" : ""}">${yy}年</button>`).join("")}</div>`;
    body.querySelectorAll("button").forEach(b => b.onclick = () => { const yy = b.dataset.y; closePer(); setPeriod(`${yy}-01` < lo ? lo : `${yy}-01`, `${yy}-12` > hi ? hi : `${yy}-12`); });
  } else {
    const opts = (sel) => IDX.months.map(m => `<option value="${m}" ${m === sel ? "selected" : ""}>${ymLabel(m)}</option>`).join("");
    body.innerHTML = `<div class="perrange"><select id="perFrom">${opts(period.from)}</select><span>〜</span><select id="perTo">${opts(period.to)}</select></div>
      <button id="perApply" class="perapply">この期間で表示</button>`;
    $("perApply").onclick = () => { closePer(); setPeriod($("perFrom").value, $("perTo").value); };
  }
}
$("close").onclick = () => $("series").close();
$("series").onclick = (e) => { if (e.target === $("series")) $("series").close(); };

function val(b, k) {
  if (k === "v") return b.v ?? 0;
  if (k === "t") return b.t; if (k === "a") return b.a; if (k === "p") return b.p;
  return b[k] ?? -1;
}
function cmp(a, b) {
  const x = val(a, sortKey), y = val(b, sortKey);
  const d = typeof x === "string" ? x.localeCompare(y, "ja") : x - y;
  return d * sortDir || ((b.score || 0) - (a.score || 0));
}
let wasMobile = matchMedia("(max-width:520px)").matches;
addEventListener("resize", () => { const m = matchMedia("(max-width:520px)").matches; if (m !== wasMobile) { wasMobile = m; if (D) render(); } });
function render() {
  const mobile = matchMedia("(max-width:520px)").matches;
  document.querySelector('th[data-k="bv"]').style.display = mobile ? "none" : "";
  document.querySelector("col.c-bv").style.display = mobile ? "none" : "";
  $("bmhead").colSpan = mobile ? 1 : 2;
  document.querySelectorAll("#nav a").forEach(a => a.classList.toggle("on", a.dataset.v === view));
  document.querySelectorAll("th.so").forEach(th => {
    const on = th.dataset.k === sortKey; th.classList.toggle("on", on);
    th.querySelector(".sic").textContent = on ? (sortDir < 0 ? "↓" : "↑") : "⇅";
  });
  const lo = IDX.months[IDX.months.length - 1], hi = IDX.months[0];
  $("prev").disabled = !period || period.from <= lo; $("next").disabled = !period || period.to >= hi;

  const all = D.books;
  let xs = all;
  if (view === "new") xs = xs.filter(b => b.new);
  if (view === "early") xs = xs.filter(b => b.v != null && b.v <= 3);
  const q = $("q").value.normalize("NFKC").trim().toLowerCase();
  if (q) xs = xs.filter(b => (b.t + " " + b.a + " " + b.l).normalize("NFKC").toLowerCase().includes(q));
  if ($("pub").value) xs = xs.filter(b => pubMatch(b.p, $("pub").value));
  if ($("label").value) xs = xs.filter(b => b.l === $("label").value);
  if ($("pub").value && LABOFF.size) xs = xs.filter(b => !LABOFF.has(b.l || ""));
  if ($("rated").checked) xs = xs.filter(b => b.ac != null || b.br != null);
  const nf = [q, $("pub").value, $("label").value, $("pub").value && LABOFF.size, $("rated").checked].filter(Boolean).length;
  $("fcount").textContent = nf ? nf : ""; $("fbtn").classList.toggle("act", nf > 0);
  xs = [...xs].sort(cmp);
  const maxPt = Math.max(1, ...xs.map(b => b.score || 0));
  heatTable = mkHeat(all);
  $("ibtn").classList.toggle("act", showImg); $("ibtn").setAttribute("aria-pressed", showImg); markV();
  document.body.classList.toggle("noimg", !showImg);
  document.querySelector(".gwrap").hidden = showImg; $("gal").hidden = !showImg;
  curXs = xs; curMaxPt = maxPt; shown = 0;
  $("list").innerHTML = ""; $("gal").innerHTML = "";
  if (!xs.length) { const e = '<p class="empty">該当する本がありません</p>';
    if (showImg) $("gal").innerHTML = e; else $("list").innerHTML = `<tr><td colspan="10" class="empty">該当する本がありません</td></tr>`; }
  drawMore();
  $("dday").innerHTML = `<i class="dstat">刊行 <b>${D.books.length}</b>冊・1巻 <b>${D.books.filter(b => b.new).length}</b>冊・現在 <b>${xs.length}</b>冊を表示</i>`;
  const rated = all.filter(b => b.ac != null).length, bm = all.filter(b => b.br != null).length;
  $("count").textContent = `この期間の評価取得：Amazon ${rated}冊・読書メーター ${bm}冊／${all.length}冊　更新 ${D.updated}`;
}
let heatTable = {}, curXs = [], curMaxPt = 1, shown = 0;
function drawMore() {
  const next = curXs.slice(shown, shown + 100);
  if (!next.length) { $("more").textContent = ""; return; }
  const html = next.map((b, i) => showImg ? card(b, shown + i + 1) : row(b, shown + i + 1, curMaxPt)).join("");
  (showImg ? $("gal") : $("list")).insertAdjacentHTML("beforeend", html);
  shown += next.length;
  $("more").textContent = shown < curXs.length ? `残り${curXs.length - shown}冊（スクロールで表示）` : "";
}
new IntersectionObserver(es => { if (es[0].isIntersecting) drawMore(); }, {rootMargin: "600px"}).observe($("more"));
function mkHeat(all) {
  const h = {};
  for (const k of ["score", "ac", "br"]) {
    const v = all.map(b => b[k] || 0).filter(x => x > 0).sort((a, b) => b - a);
    const at = (p) => v[Math.max(0, Math.ceil(v.length * p) - 1)] ?? Infinity;
    h[k] = [at(.03), at(.10), at(.25)];
  }
  return h;
}
function heat(k, x) { const t = heatTable[k]; if (!x || !t) return 0; return x >= t[0] ? 1 : x >= t[1] ? 2 : x >= t[2] ? 3 : 0; }
const AMZ = b => `https://www.amazon.co.jp/dp/${b.asin}`, BM = b => b.bid ? `https://bookmeter.com/books/${b.bid}` : `https://bookmeter.com/b/${b.bam || b.asin}`;
const lk = (u, t) => `<a class="nl" href="${u}" target="_blank" rel="noopener" onclick="event.stopPropagation()">${t}</a>`;
// 表示は元の巻数の書き方（「上」「下」は数字に置き換えない）。b.v は並べ替え用
const volTxt = (b) => b.vs || (b.v != null ? String(b.v) : "—");
const isNum = (v) => /^\d+$/.test(String(v));
const auShort = (a) => (a || "").split(/[\s　]*[／,，、]/)[0];
function row(b, n, maxPt) {
  const ha = heat("ac", b.ac), hb = heat("br", b.br), hp = heat("score", b.score);
  const amz = b.ac != null ? `<td class="g-c${ha && ha < 3 ? " h" + ha : ""}">${lk(AMZ(b), fmt(b.ac))}</td><td class="g-s">${lk(AMZ(b), b.ar != null ? b.ar.toFixed(1) : "—")}</td>` : `<td class="g-c na">—</td><td class="g-s na">—</td>`;
  const bv = matchMedia("(max-width:520px)").matches ? "" : (b.br != null ? `<td class="g-c bv">${lk(BM(b), fmt(b.bv ?? 0))}</td>` : '<td class="g-c bv na">—</td>');
  const bmt = bv + (b.br != null ? `<td class="g-c${hb && hb < 3 ? " h" + hb : ""}">${lk(BM(b), fmt(b.br))}</td>` : '<td class="g-c na">—</td>');
  return `<tr><td class="g-n">${n}</td>
  <td class="g-t" onclick="openSeries('${esc(b.s)}')"><div class="row">${cover(b)}<b>${esc(b.t)}</b></div></td><td class="g-v">${esc(volTxt(b))}</td><td class="g-a" title="${esc(b.a)}">${esc(auShort(b.a))}</td>
  ${amz}${bmt}<td class="g-p"><span class="pt${hp ? " h" + hp : ""}">${b.score || "—"}</span></td><td class="g-f" title="${esc(b.p)}　${esc(b.l)}">${esc(b.p)}</td></tr>`;
}
// ギャラリーのカード。評価は Amazon・読書メーターの2つの枠に分け、枠ごとそのサイトへのリンクにする
function card(b, n) {
  const hp = heat("score", b.score), vt = volTxt(b);
  const stop = 'onclick="event.stopPropagation()" target="_blank" rel="noopener"';
  const amz = b.ac != null
    ? `<a class="gs" href="${AMZ(b)}" ${stop}><span class="gs-k">Amazon</span><span class="gs-v">★${b.ar != null ? b.ar.toFixed(1) : "—"}</span><span class="gs-s">${fmt(b.ac)}<i class="u">件</i></span></a>`
    : `<span class="gs na"><span class="gs-k">Amazon</span><span class="gs-v">—</span><span class="gs-s">評価なし</span></span>`;
  const bm = b.br != null
    ? `<a class="gs" href="${BM(b)}" ${stop}><span class="gs-k"><span class="lg">読書メーター</span><span class="sh">読メ</span></span><span class="gs-v">${fmt(b.br)}<i>登録</i></span><span class="gs-s bv">感想 ${fmt(b.bv ?? 0)}</span></a>`
    : `<span class="gs na"><span class="gs-k"><span class="lg">読書メーター</span><span class="sh">読メ</span></span><span class="gs-v">—</span><span class="gs-s bv">登録なし</span></span>`;
  return `<div class="gc" onclick="openSeries('${esc(b.s)}')">
  <div class="gimg">${cover(b)}<span class="grk">${n}</span><span class="pt${hp ? " h" + hp : ""}">${b.score || "—"}</span></div>
  <div class="gtx"><b class="gt">${esc(b.t)}${vt !== "—" ? `<em class="vol">${esc(vt)}${isNum(vt) ? "巻" : ""}</em>` : ""}</b>
  <small class="ga">${esc(auShort(b.a))}</small><small class="gp">${esc(b.p)}</small>
  <div class="gstat">${amz}${bm}</div></div></div>`;
}
function openSeries(k) {
  if (!k) return;
  const s = D.series[k], vs = D.books.filter(b => b.s === k).sort((a, b) => (a.v || 0) - (b.v || 0) || a.d.localeCompare(b.d));
  const f = vs[vs.length - 1];
  // 最新巻は表に入れる。表に最新巻の行があれば「最新巻」と添え、なければ（期間の外なら）先頭に1行足す
  const isLatest = (b) => s.max && volTxt(b) === String(s.max);
  const latestRow = s.max && !vs.some(isLatest)
    ? `<tr><td class="g-n">${esc(s.max)}</td><td class="g-t" style="cursor:default"><div class="tx"><b>最新巻<em class="lt">最新巻</em></b><small>表示中の期間より後、または前に刊行</small></div></td><td class="g-c na">—</td><td class="g-c na">—</td></tr>` : "";
  $("sbody").innerHTML = `<div class="w-hero">${cover(f)}<div class="w-name"><h2>${esc(s.n)}</h2><span>${esc(s.a)}</span><span>${esc(s.p)}　${esc(s.l)}</span></div></div>
  <div class="gwrap"><table class="g w-tbl"><thead><tr><th class="g-n">巻</th><th class="g-t">タイトル</th><th class="g-c">Amazon</th><th class="g-c">読メ</th></tr></thead><tbody>
  ${latestRow}${vs.map(b => `<tr><td class="g-n">${esc(volTxt(b))}</td><td class="g-t" style="cursor:default"><div class="tx"><b>${esc(b.t)}${isLatest(b) ? '<em class="lt">最新巻</em>' : ""}</b><small>${b.d.replace(/-/g, ".")}　<a href="${AMZ(b)}" target="_blank" rel="noopener">Amazon</a>　<a href="${BM(b)}" target="_blank" rel="noopener">読書メーター</a></small></div></td>
  ${b.ac != null ? `<td class="g-c">${lk(AMZ(b), fmt(b.ac))}<small>★${b.ar ?? "—"}</small></td>` : '<td class="g-c na">—</td>'}
  ${b.br != null ? `<td class="g-c">${lk(BM(b), fmt(b.br))}<small>${b.bp ?? "—"}%</small></td>` : '<td class="g-c na">—</td>'}</tr>`).join("")}
  </tbody></table></div>
  <p class="note" style="margin:8px 16px 0">最新巻は2024年以降の刊行の記録から数えています。</p>`;
  $("series").showModal();
}
