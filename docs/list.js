// 発売日一覧（月ごとのファイルを読む）と作品ごとの最新巻（works.json を開いたときだけ読む）
const $ = id => document.getElementById(id);
const WD = ["日", "月", "火", "水", "木", "金", "土"];
const norm = s => String(s).normalize("NFKC").toLowerCase().replace(/\s+/g, "");
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]));
const PAGE = 300;
let M, tab = "list", shown = 0, R = [], HAY = [], WR = null, WHAY = null;
const cache = {};
let OTHER_PUBS = new Set();
const pubOk = (pi, p) => !p || (p === "__other" ? OTHER_PUBS.has(pi) : pi === p);
const today = new Date();
const cur = today.getFullYear() + "-" + String(today.getMonth() + 1).padStart(2, "0");

// 発売日一覧の行：[年月, 日, 出版社, レーベル, 作品名, 巻, 著者, 予価, ISBN, 特装]
async function loadMonths(ms) {
  const need = ms.filter(m => !cache[m]);
  if (need.length) $("out").innerHTML = '<p class="empty">読み込み中…</p>';
  await Promise.all(need.map(async m => cache[m] = (await (await fetch(`data/list/${m}.json?v=` + encodeURIComponent(M.updated))).json()).map(x => [m, ...x])));
  R = ms.flatMap(m => cache[m]);
  R.sort((a, b) => a[0].localeCompare(b[0]) || (a[1] > 0 ? a[1] : a[1] === 0 ? 99 : 100) - (b[1] > 0 ? b[1] : b[1] === 0 ? 99 : 100));
  HAY = R.map(r => norm(r[4] + " " + r[6] + " " + M.labs[r[3]]));
}
async function loadWorks() {
  if (WR) return;
  $("out").innerHTML = '<p class="empty">読み込み中…（全作品のデータ）</p>';
  WR = await (await fetch("data/works.json?v=" + encodeURIComponent(M.updated))).json();
  WHAY = WR.map(r => norm(r[4] + " " + r[6] + " " + M.labs[r[3]]));
}
// 出版社を選んだときは、レーベルをチェックボックスで選ぶ。外したレーベル（番号）を LABOFF に持つ
let LABOFF = new Set(), LABPUB = null;
function fillLabs() {
  const p = $("pub").value, keep = $("lab").value, c = {};
  if (p) {
    if (p !== LABPUB) { LABOFF.clear(); LABPUB = p; }
    for (const [pi, ls] of Object.entries(M.pl)) if (pubOk(pi, p)) for (const [l, n] of Object.entries(ls)) c[l] = (c[l] || 0) + n;
    const ks = Object.keys(c).sort((a, b) => c[b] - c[a]);
    $("labchk").innerHTML = `<div class="lbar">レーベル（${ks.length}）<button type="button" data-all="1">すべてオン</button><button type="button" data-all="0">すべてオフ</button></div><div class="lbox">`
      + ks.map(k => `<label><input type="checkbox" value="${k}"${LABOFF.has(k) ? "" : " checked"}>${esc(M.labs[k] || "（レーベルなし）")}<i>${c[k]}</i></label>`).join("") + "</div>";
    $("labchk").hidden = false; $("lab").hidden = true; $("lab").value = "";
    return;
  }
  $("labchk").hidden = true; $("lab").hidden = false; LABOFF.clear(); LABPUB = null;
  for (const [pi, ls] of Object.entries(M.pl)) if (pubOk(pi, p)) for (const [l, n] of Object.entries(ls)) if (M.labs[l]) c[l] = (c[l] || 0) + n;
  const ks = Object.keys(c).sort((a, b) => M.labs[a].localeCompare(M.labs[b], "ja"));
  $("lab").innerHTML = '<option value="">レーベル：すべて</option>' + ks.map(k => `<option value="${k}">${esc(M.labs[k])}（${c[k]}）</option>`).join("");
  if (ks.includes(keep)) $("lab").value = keep;
}
function dateLabel(r) {
  if (r[1] === -1) return r[0].replace("-", "年") + "月（日付不明・国会図書館の書誌より）";
  if (!r[1]) return r[0].replace("-", "年") + "月（日付未定・下旬など）";
  const [y, m] = r[0].split("-").map(Number), d = new Date(y, m - 1, r[1]);
  return `${y}年${m}月${r[1]}日（${WD[d.getDay()]}）`;
}
function item(r, extra, special, price) {
  const lab = M.labs[r[3]];
  return `<div class="it"><div><span class="t">${esc(r[4])}</span>${r[5] ? `<span class="v">${esc(r[5])}${/^\d+$/.test(r[5]) ? "巻" : ""}</span>` : ""}${special ? '<span class="sp">特装版など</span>' : ""}</div>` +
    `<div class="s"><b>${esc(M.pubs[r[2]])}</b>${lab ? esc(lab) + "　" : ""}${esc(r[6])}${price && /^\d+$/.test(price) ? `　<span class="num">${price}円</span>` : ""}${extra || ""}</div></div>`;
}
function more(h, rest, unit) { return h + (rest > 0 ? `<button class="lmore">続きを表示（残り${rest}${unit}）</button>` : ""); }
function renderList(reset) {
  const L = $("lab").value, p = $("pub").value, q = norm($("q").value), first = $("first").checked, nosp = $("nosp").checked;
  const ids = [];
  for (let i = 0; i < R.length; i++) {
    const r = R[i];
    if (!pubOk(String(r[2]), p)) continue;
    if (L && String(r[3]) !== L) continue;
    if (LABOFF.size && LABOFF.has(String(r[3]))) continue;
    if (nosp && r[9]) continue;
    if (first && r[5] !== "1" && r[5] !== "上") continue;
    if (q && !HAY[i].includes(q)) continue;
    ids.push(i);
  }
  if (reset) shown = 0;
  const end = Math.min(ids.length, shown + PAGE);
  let h = reset ? "" : $("out").innerHTML.replace(/<button class="lmore"[^]*$/, "");
  let last = reset || !shown ? null : R[ids[shown - 1]][0] + "/" + R[ids[shown - 1]][1];
  const cnt = {}; ids.forEach(i => { const k = R[i][0] + "/" + R[i][1]; cnt[k] = (cnt[k] || 0) + 1; });
  for (let j = shown; j < end; j++) {
    const r = R[ids[j]], k = r[0] + "/" + r[1];
    if (k !== last) { h += `<h2 class="day">${dateLabel(r)}<span>${cnt[k]}冊</span></h2>`; last = k; }
    h += item(r, "", r[9], r[7]);
  }
  shown = end;
  $("out").innerHTML = ids.length ? more(h, ids.length - shown, "冊") : '<p class="empty">該当する本はありません</p>';
  $("meta").innerHTML = `<b>${ids.length.toLocaleString()}</b>冊`;
}
function renderWorks(reset) {
  const L = $("lab").value, p = $("pub").value, q = norm($("q").value), cont = $("cont").checked, m = $("month").value;
  const vn = v => /^\d+$/.test(v) ? +v : ({"上": 1, "中": 2, "下": 3}[v] || 0);
  let ws = [];
  for (let i = 0; i < WR.length; i++) {
    const r = WR[i];
    if (cont && r[7] < 2 && vn(r[5]) < 2) continue;
    if (!pubOk(String(r[2]), p)) continue;
    if (L && String(r[3]) !== L) continue;
    if (LABOFF.size && LABOFF.has(String(r[3]))) continue;
    if (m && r[0] !== m) continue;
    if (q && !WHAY[i].includes(q)) continue;
    ws.push(r);
  }
  const dk = r => r[0] + String(Math.max(r[1], 0)).padStart(2, "0");
  const sort = $("sort").value;
  if (sort === "vol") ws.sort((a, b) => vn(b[5]) - vn(a[5]) || dk(b).localeCompare(dk(a)));
  else if (sort === "name") ws.sort((a, b) => a[4].localeCompare(b[4], "ja"));
  else ws.sort((a, b) => dk(b).localeCompare(dk(a)));
  if (reset) shown = 0;
  const end = Math.min(ws.length, shown + PAGE);
  let h = reset ? "" : $("out").innerHTML.replace(/<button class="lmore"[^]*$/, "");
  for (let j = shown; j < end; j++) {
    const r = ws[j];
    h += item(r, `<br>最新巻の発売：<span class="num">${r[1] > 0 ? r[0].replace("-", "/") + "/" + String(r[1]).padStart(2, "0") : r[0].replace("-", "/") + (r[1] < 0 ? "（日付不明）" : "（日付未定）")}</span>${r[7] ? `　2024年以降に<span class="num">${r[7]}</span>冊` : ""}`);
  }
  shown = end;
  $("out").innerHTML = ws.length ? more(h, ws.length - shown, "作品") : '<p class="empty">該当する作品はありません</p>';
  $("meta").innerHTML = `<b>${ws.length.toLocaleString()}</b>作品`;
}
async function render(reset = true) {
  if (tab === "list") {
    const m = $("month").value;
    await loadMonths(m ? [m] : Object.keys(M.months));
    renderList(reset);
  } else { await loadWorks(); renderWorks(reset); }
}
function setTab(t) {
  tab = t;
  document.querySelectorAll("#nav a[data-t]").forEach(a => a.classList.toggle("on", a.dataset.t === t));
  $("lb-cont").hidden = t !== "works"; $("sort").hidden = t !== "works";
  $("first").parentElement.hidden = t !== "list"; $("nosp").parentElement.hidden = t !== "list";
  const mo = $("month");
  mo.options[0].textContent = t === "list" ? "発売月：すべて（重い）" : "最新巻の発売月：すべて";
  if (t === "works" && mo.value === cur) mo.value = "";
  if (t === "list" && !mo.value) mo.value = M.months[cur] ? cur : Object.keys(M.months)[0];
  render();
}
$("out").addEventListener("click", e => { if (e.target.classList.contains("lmore")) render(false); });
["month", "lab", "first", "nosp", "cont", "sort"].forEach(id => $(id).addEventListener("change", () => render()));
$("pub").addEventListener("change", () => { fillLabs(); render(); });
$("labchk").addEventListener("change", e => { if (e.target.type === "checkbox") { e.target.checked ? LABOFF.delete(e.target.value) : LABOFF.add(e.target.value); render(); } });
$("labchk").addEventListener("click", e => {
  const a = e.target.dataset.all; if (a == null) return;
  $("labchk").querySelectorAll("input").forEach(i => { i.checked = a === "1"; a === "1" ? LABOFF.delete(i.value) : LABOFF.add(i.value); });
  render();
});
let tm; $("q").addEventListener("input", () => { clearTimeout(tm); tm = setTimeout(render, 200); });
window.onhashchange = () => setTab(location.hash === "#works" ? "works" : "list");

fetch("data/meta.json?v=" + Date.now()).then(r => r.json()).then(meta => {
  M = meta;
  const ms = Object.keys(M.months);
  $("month").innerHTML = '<option value="">発売月：すべて</option>' + ms.map(m => `<option value="${m}">${m.replace("-", "年")}月（${M.months[m]}冊）</option>`).join("");
  $("month").value = M.months[cur] ? cur : ms[0];
  const pc = {}; for (const [p, ls] of Object.entries(M.pl)) pc[p] = Object.values(ls).reduce((a, b) => a + b, 0);
  const order = Object.keys(pc).sort((a, b) => pc[b] - pc[a]);
  // 冊数の21位以下の出版社は「その他の出版社」でまとめて選べる。20位の出版社のすぐ下に置く（出版社ごとの選択肢も残す）
  OTHER_PUBS = new Set(order.slice(20));
  const opt = p => `<option value="${p}">${esc(M.pubs[p])}（${pc[p]}）</option>`;
  $("pub").innerHTML += order.slice(0, 20).map(opt).join("")
    + `<option value="__other">その他の出版社（21位以下・${OTHER_PUBS.size}社 ${order.slice(20).reduce((a, p) => a + pc[p], 0)}）</option>`
    + order.slice(20).map(opt).join("");
  fillLabs();
  $("foot").innerHTML = `全${M.total.toLocaleString()}冊・更新 ${esc(M.updated)}。国立国会図書館の全国書誌データ（分類 NDC 726.1、ISBNのあるもの、2024年以降）を土台に、<a href="https://hon-hikidashi.jp/">ほんのひきだし</a>「コミック新刊発売日一覧」で発売日（日まで）・予価を補い、国会図書館にまだない本（発売前の新刊、国会図書館では特装版だけが載っている巻の通常版など。成人向けは除く）を足しています。「日付不明」の本は国会図書館の書誌だけにあるもので、発売日は年月までです。「最新巻」は2024年以降に出た巻のうち最も大きい巻数（特装版も含めて数える）で、それより前に出た巻は数えていません。`;
  setTab(location.hash === "#works" ? "works" : "list");
});
