// Invented numbers for the pictures: nothing here is read from the machine.
// usage: node demo-data.mjs <demo dir> <config dir> <display offset, minutes east of UTC> <locale>
import { writeFileSync, mkdirSync } from "node:fs";
const [out, home, offMin, locale] = process.argv.slice(2);
const off = Number(offMin) * 60; // seconds east of UTC used as the display zone
const now = Math.floor(Date.now() / 1000);
const p2 = (n) => String(n).padStart(2, "0");
const key = (t) => new Date((t + off) * 1000).toISOString().slice(0, 10);
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
mkdirSync(`${out}/power/BATD`, { recursive: true }); mkdirSync(`${home}/modules`, { recursive: true });
const mem = { MemTotal: 32614400, MemFree: 6120000, MemAvailable: 19230000, Buffers: 402000, Cached: 12100000, SwapTotal: 16777212, SwapFree: 15980000, Dirty: 21400 };
writeFileSync(`${out}/meminfo`, Object.entries(mem).map(([k, v]) => `${k}:${String(v).padStart(16)} kB`).join("\n") + "\n");
writeFileSync(`${out}/stat`, "cpu  1200 0 800 9000 0 0 0 0 0 0\n");
writeFileSync(`${out}/netdev`, "Inter-| Receive | Transmit\n face |bytes\n  eth0: 9126805504 1 0 0 0 0 0 0 1288490188 1 0 0 0 0 0 0\n");
const batt = { energy_full: 66500000, energy_full_design: 70000000, energy_now: 42560000, power_now: 7800000, voltage_now: 15400000, cycle_count: 143, present: 1 };
for (const [k, v] of Object.entries(batt)) writeFileSync(`${out}/power/BATD/${k}`, `${v}\n`);
// battery history
const raw = [];
let pct = 81;
for (let t = now - 24 * 3600; t <= now - 60; t += 300) {
  const h = (t - (now - 24 * 3600)) / 3600; // hours into the window
  const charging = h > 6.5 && h < 8.4;
  if (h > 9 && h < 17.5) { if (raw.length && h < 9.1) raw.push([t, pct, 0.6, 0]); continue; }
  const w = charging ? 38 - (h - 6.5) * 9 : 6.4 + 2.8 * Math.sin(h * 1.7) + rnd() * 1.6;
  pct += charging ? 3.05 : -w / 70 * 100 / 12 * 0.92;
  pct = Math.max(12, Math.min(100, pct));
  raw.push([t, Math.round(pct * 10) / 10, Math.round(w * 10) / 10, charging ? 1 : 0]);
}
const target = 64, last = raw.at(-1)[1];
const from = raw.findIndex((r) => r[0] > now - 6.6 * 3600), top = Math.max(...raw.slice(from).map((r) => r[1]));
for (const r of raw.slice(from)) r[1] = Math.round((target + (r[1] - last) * Math.min(1, 34 / (top - last))) * 10) / 10;
const daily = [], health = [];
const day0 = Math.floor((now + off) / 86400) * 86400 - off;
for (let i = 29; i >= 1; i--) {
  const lo = 18 + rnd() * 26, hi = 84 + rnd() * 16;
  daily.push([day0 - i * 86400, Math.round(lo), Math.round(hi), Math.round((lo + hi) / 2 + (rnd() - .5) * 10), 7.9, 5200 + Math.round(rnd() * 3000), Math.round(46 + rnd() * 34), 18000 + Math.round(rnd() * 12000)]);
}
for (let i = 80; i >= 0; i -= 4) health.push([day0 - i * 86400, Math.round((95 + i * 0.012 + (rnd() - .5) * .2) * 10) / 10, 143 - Math.round(i / 2)]);
const sessions = [];
for (let i = 7; i >= 0; i--) { const e = now - i * 31000 - 5000; sessions.push(i % 2 ? ["d", e - 9000 - Math.round(rnd() * 4000), e, 92 - i, 38 + i * 2] : ["c", e - 5200, e, 36 + i, 88 + (i % 4)]); }
const cfg = (n, o) => writeFileSync(`${home}/modules/${n}.json`, JSON.stringify(o, null, 2));
cfg("battery_trend", { showBar: true, showPercent: true, batteryName: "BATD", samplingIntervalSec: 600, histState: JSON.stringify({ v: 1, raw, hourly: [], daily, sessions, health, cur: { h: null, d: { t: day0, n: 40, mn: 58, mx: 91, sum: 40 * 74, dis: 31, disSec: 13800, chg: 0, wSum: 312, wN: 40 }, s: null } }) });
cfg("memory_center", {});
cfg("network_traffic", { updateInterval: 3600000, displayMode: "horizontal", statsPeriod: "today", appMonitoring: true, pingHost: "auto" });
cfg("osu_indicator", {});
cfg("aula_keys", { binary: "aulactl", keys: "KeyZ,KeyX", mode: "playing", showStats: true, showCounts: true, travelStyle: "fill", opacityPercent: 100 });
const apps = { firefox: 6420, code: 5130, "osu!": 3360, kitty: 2280, discord: 1740, krita: 1380, spotify: 540 };
const names = Object.keys(apps);
const hours = Array(24).fill(0); [[8, 1500], [9, 3260], [10, 3420], [11, 2980], [12, 1240], [13, 3380], [14, 5070 / 3]].forEach(([h, v]) => hours[h] = Math.round(v));
const sum = Object.values(apps).reduce((a, b) => a + b, 0); const hs = hours.reduce((a, b) => a + b, 0); for (let h = 0; h < 24; h++) hours[h] = Math.round(hours[h] * sum / hs);
const days = [];
for (let i = 29; i >= 1; i--) {
  const t = day0 - i * 86400 + 43200, wk = [0, 6].includes(new Date((t + off) * 1000).getUTCDay()) ? 1.25 : 1;
  const a = names.map((n) => ({ n, s: Math.round(apps[n] * (0.55 + rnd() * .8) * wk * 1.05) })).sort((x, y) => y.s - x.s);
  const total = a.reduce((x, y) => x + y.s, 0);
  const shape = Array.from({ length: 24 }, (_, h) => h < 8 ? 0 : (h < 13 ? 1 : h < 19 ? .8 : h < 23 ? 1.1 : .5) * (.4 + rnd()));
  const ss = shape.reduce((x, y) => x + y, 0);
  days.push({ k: key(t), total, apps: a, hours: shape.map((x) => Math.min(3600, Math.round(x * total / ss))), aiU: 0, aiS: 0, aiP: 0 });
}
cfg("screentime", { aiTracking: false, histState: JSON.stringify({ v: 1, day: { k: key(now), apps, hours, hoursComplete: true, ai: { u: 0, s: 0, p: 0 } }, days }) });
const G = 1024 ** 3, M = 1024 ** 2;
const down = [], up = [];
for (let i = 0; i < 60; i++) { const b = Math.exp(-((i - 18) ** 2) / 40) * 11 + Math.exp(-((i - 42) ** 2) / 60) * 16 + Math.exp(-((i - 60) ** 2) / 20) * 8; down.push((0.5 + b + rnd() * 1.1) * M); up.push((0.12 + Math.exp(-((i - 30) ** 2) / 90) * 1.7 + rnd() * .14 + (i > 54 ? .5 : 0)) * M); }
const app = (rx, tx) => ({ dk: key(now), drx: rx * G, dtx: tx * G, mk: key(now).slice(0, 7), mrx: rx * 9 * G, mtx: tx * 9 * G, brx: rx * G, btx: tx * G });
writeFileSync(`${out}/traffic.json`, JSON.stringify({ down, up, todayRx: 6.42 * G, todayTx: 0.71 * G, acct: { Steam: app(3.1, .04), firefox: app(1.74, .21), discord: app(.86, .33), spotify: app(.44, .01), "osu!": app(.19, .08) } }));
cfg("clock_popup_slim", { showDate: true, timeFormat: "HH:mm", dateFormat: locale === "zh_TW" ? "M 月 d 日 dddd" : "ddd, MMM d" });
cfg("animation_tuner", {});
cfg("discord_notifs", {});
const zh = locale === "zh_TW";
const msgs = zh ? [
  ["小安 (#桌面截圖, 桌布研究社)", "這組配色是自動抓的嗎？好順", 2], ["Mika", "等等上線打兩把？", 9], ["阿哲 (#一般, 週末爬山團)", "集合改七點半，記得帶水", 24], ["Mika", "新的圖我丟雲端了", 51], ["Rin (#公告, 桌布研究社)", "這週主題：海", 95],
] : [
  ["Ann (#screenshots, Wallpaper Club)", "Are those colours picked automatically? So smooth", 2], ["Mika", "Two quick games later?", 9], ["Jay (#general, Weekend Hikers)", "Meeting at 7:30 now, bring water", 24], ["Mika", "New drawings are in the cloud folder", 51], ["Rin (#news, Wallpaper Club)", "This week's theme: the sea", 95],
];
writeFileSync(`${home}/../../.cache/quickshell/notifications/notifications.json`, JSON.stringify(msgs.map(([summary, body, ago], i) => ({ notificationId: 40 - i, actions: [], appIcon: "", appName: "discord", body, image: "", summary, time: (now - ago * 60) * 1000, urgency: "1" }))));
writeFileSync(`${out}/reply.json`, JSON.stringify(zh
  ? { from: "小安", body: "晚上吃什麼？", action: "回覆", hint: "回覆小安", typed: "拉麵！老地方見" }
  : { from: "Ann", body: "What's for dinner?", action: "Reply", hint: "Reply to Ann", typed: "Ramen! Same place as always" }));
writeFileSync(`${out}/osu-state.json`, JSON.stringify({ state: "playing", since: now - 74, beatmap: "Demo Artist - Demo Song (mapper) [Insane]", updated: now, pid: 1 }));
