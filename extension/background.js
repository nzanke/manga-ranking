// 6時間おきに見て、毎月3日以降で今月まだ取っていなければ全件（直近3か月の取り直し＋未取得）、
// 今月の分が済んでいれば、最後の取得から7日たったら新しく加わった本だけを、裏のタブで取得する
chrome.runtime.onInstalled.addListener(() => chrome.alarms.create("check", {periodInMinutes: 360}));
chrome.runtime.onStartup.addListener(() => chrome.alarms.create("check", {periodInMinutes: 360}));
chrome.alarms.onAlarm.addListener(async (a) => {
  if (a.name !== "check") return;
  const {token, lastMonth, lastNew, running} = await chrome.storage.local.get(["token", "lastMonth", "lastNew", "running"]);
  if (!token || (running && Date.now() - running < 3 * 3600e3)) return;
  const jst = new Date(Date.now() + 9 * 3600e3).toISOString();  // 日本時間
  const ym = jst.slice(0, 7);
  let mode = null;
  if (lastMonth !== ym && +jst.slice(8, 10) >= 3) mode = "auto";
  else if (lastMonth === ym && Date.now() - (lastNew || 0) > 7 * 86400e3) mode = "autonew";
  if (mode) chrome.tabs.create({url: chrome.runtime.getURL("run.html?mode=" + mode), active: false});
});
