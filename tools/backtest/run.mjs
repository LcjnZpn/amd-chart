// Backtest der Daytrade-Setups (15m) mit der Setup-Logik der App.
// Kursdaten: öffentliche Monatsdateien von data.binance.vision (Binance USDT-Perps).
// Läuft auf GitHub (Workflow „Backtest“); Ergebnis: tools/backtest/out/bericht.md + ergebnisse.json
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const OUT = path.join(ROOT, 'tools/backtest/out');
const TMP = '/tmp/bt';
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(TMP, { recursive: true });

const COINS = (process.env.COINS || 'BTCUSDT,ETHUSDT,SOLUSDT,XRPUSDT,DOGEUSDT,ONDOUSDT,TOKENUSDT,LINKUSDT,AVAXUSDT,SUIUSDT,ADAUSDT,1000PEPEUSDT').split(',');
const MONTHS = (process.env.MONTHS || '2026-05,2026-06,2026-07,2026-08,2026-09,2026-10,2026-11').split(',');
const SPLIT = process.env.SPLIT || '2026-10';      // ab hier: Test-Zeitraum (nicht zum Einstellen benutzt)
const TF = '15m', FEE = 0.0006;                    // 0,06 % je Seite wie in der App
const IV = 15 * 60e3;

// ---------- Kursdaten laden ----------
async function month(sym, m) {
  if (process.env.FAKE) { // nur zum Testen ohne Netz: Zufallskurse
    let x = sym.length * 7 + m.length, c = 1 + sym.length / 10; const r = () => (x = (x * 9301 + 49297) % 233280) / 233280, t0 = Date.parse(m + '-01T00:00:00Z'), out = [];
    for (let t = t0; t < t0 + 30 * 864e5; t += IV) { const o = c; c *= 1 + (r() - .5) * .01; out.push({ ms: t, o, h: Math.max(o, c) * (1 + r() * .003), l: Math.min(o, c) * (1 - r() * .003), c, v: 100 + r() * 900 }); }
    return out;
  }
  const f = path.join(TMP, `${sym}-${TF}-${m}.csv`);
  if (!fs.existsSync(f)) {
    const url = `https://data.binance.vision/data/futures/um/monthly/klines/${sym}/${TF}/${sym}-${TF}-${m}.zip`;
    const r = await fetch(url);
    if (!r.ok) return [];
    const zip = f.replace('.csv', '.zip');
    fs.writeFileSync(zip, Buffer.from(await r.arrayBuffer()));
    fs.writeFileSync(f, execFileSync('unzip', ['-p', zip]));
  }
  return fs.readFileSync(f, 'utf8').split('\n').filter(l => /^\d/.test(l)).map(l => {
    const k = l.split(',');
    return { ms: +k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] };
  });
}

// ---------- App im Browser öffnen (ohne Netz) ----------
const srv = http.createServer((q, s) => {
  const p = path.join(ROOT, 'web', decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/, '/index.html'));
  if (!p.startsWith(path.join(ROOT, 'web')) || !fs.existsSync(p)) { s.writeHead(404); return s.end(); }
  s.writeHead(200, { 'Content-Type': p.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' });
  fs.createReadStream(p).pipe(s);
}).listen(8811);
const br = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const pg = await br.newPage();
await pg.route('**/*', r => /127\.0\.0\.1:8811/.test(r.request().url()) ? r.continue() : r.abort());
await pg.goto('http://127.0.0.1:8811/index.html');
await pg.waitForFunction(() => window.AMD_TEST, null, { timeout: 30000 });
const ST = await pg.evaluate(() => AMD_TEST.style('day'));
console.log('Daytrade-Einstellungen der App:', JSON.stringify(ST));

// ---------- Trades simulieren ----------
const berlinHour = ms => +new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', hourCycle: 'h23' }).format(new Date(ms));
function simulate(bars, sigs, v) {
  const out = []; let busyUntil = -1;
  for (const g of sigs) {
    if (g.score < v.minS || g.i <= busyUntil) continue;               // eine Setup-Position je Coin wie in der App
    if (v.trend && !g.reasons.includes(g.dir > 0 ? 'Über EMA 200' : 'Unter EMA 200')) continue;
    if (v.trend2 && !g.reasons.includes(g.dir > 0 ? 'EMA 21 über EMA 50' : 'EMA 21 unter EMA 50')) continue;
    if (v.hours && !v.hours.includes(Math.floor(berlinHour(bars[g.i].ms) / 4) * 4)) continue;
    if (v.only && !v.only(g)) continue;
    const d = Math.abs(g.entry - g.stop), tgt = g.entry + g.dir * v.tR * d;
    let r = null, why = 'Zeit', k = g.i + 1;
    for (; k < bars.length && k <= g.i + ST.hz; k++) {
      const q = bars[k];
      if (g.dir > 0 ? q.l <= g.stop : q.h >= g.stop) { r = -1; why = 'Stop'; break; }
      if (g.dir > 0 ? q.h >= tgt : q.l <= tgt) { r = v.tR; why = 'Ziel'; break; }
    }
    if (r === null) { if (k > g.i + ST.hz) { k = g.i + ST.hz; r = g.dir * (bars[k].c - g.entry) / d; } else break; } // Daten zu Ende
    const fee = FEE * (g.entry + (g.entry + r * g.dir * d)) / d;        // Gebühren in R
    out.push({ ms: bars[g.i].ms, dir: g.dir, score: g.score, reasons: g.reasons, r: r - fee, why, hour: berlinHour(bars[g.i].ms) });
    busyUntil = k;
  }
  return out;
}
function stats(T) {
  if (!T.length) return { n: 0 };
  const w = T.filter(t => t.r > 0).length, sum = T.reduce((s, t) => s + t.r, 0);
  const pos = T.reduce((s, t) => s + Math.max(0, t.r), 0), neg = -T.reduce((s, t) => s + Math.min(0, t.r), 0);
  let eq = 0, peak = 0, dd = 0;
  for (const t of [...T].sort((a, b) => a.ms - b.ms)) { eq += t.r; peak = Math.max(peak, eq); dd = Math.max(dd, peak - eq); }
  return { n: T.length, q: w / T.length * 100, ar: sum / T.length, sum, pf: neg ? pos / neg : null, dd };
}

// ---------- Daten holen und Signale rechnen ----------
const DATA = {}, SIGS = {};
for (const sym of COINS) {
  let bars = [];
  for (const m of MONTHS) bars = bars.concat(await month(sym, m));
  bars.sort((a, b) => a.ms - b.ms);
  if (bars.length < 2000) { console.log(sym, 'übersprungen (zu wenig Daten:', bars.length, ')'); continue; }
  DATA[sym] = bars; SIGS[sym] = {};
  for (const minS of [4, 5, 6, 7]) SIGS[sym][minS] = await pg.evaluate(([b, m]) => AMD_TEST.scan(b, m, 'day'), [bars, minS]);
  console.log(sym, bars.length, 'Kerzen,', SIGS[sym][5].length, 'Setups ab 5 Punkten');
}
await br.close(); srv.close();

const splitMs = Date.parse(SPLIT + '-01T00:00:00Z');
function run(v) {
  const all = [];
  for (const sym of Object.keys(DATA)) for (const t of simulate(DATA[sym], SIGS[sym][Math.min(7, Math.max(4, v.scan ?? v.minS))], v)) all.push({ ...t, sym });
  return { all, is: stats(all.filter(t => t.ms < splitMs)), oos: stats(all.filter(t => t.ms >= splitMs)), tot: stats(all) };
}

// ---------- Varianten ----------
const VARS = [];
for (const minS of [5, 6, 7]) for (const tR of [1.5, 2, 2.5, 3]) for (const trend of [false, true]) for (const trend2 of [false, true])
  VARS.push({ name: `ab ${minS} P · Ziel ${tR} R${trend ? ' · nur mit EMA200-Trend' : ''}${trend2 ? ' · nur mit EMA21/50-Trend' : ''}`, minS, tR, trend, trend2, scan: minS });
const res = VARS.map(v => ({ v, ...run(v) }));
const cur = res.find(x => x.v.minS === ST.minS && x.v.tR === ST.tR && !x.v.trend && !x.v.trend2);
// beste Variante NUR nach dem Lern-Zeitraum auswählen (mind. 60 Trades), dann im Test-Zeitraum prüfen
const best = (res.filter(x => x.is.n >= 60).length ? res.filter(x => x.is.n >= 60) : res).sort((a, b) => (b.is.ar ?? -9) - (a.is.ar ?? -9))[0];

// Aufschlüsselung für die aktuelle Einstellung (gesamter Zeitraum)
const by = (T, key) => { const m = new Map(); for (const t of T) for (const k of [].concat(key(t))) { if (!m.has(k)) m.set(k, []); m.get(k).push(t); } return [...m.entries()].map(([k, a]) => [k, stats(a)]).sort((a, b) => b[1].n - a[1].n); };
const C = cur.all;
const breakdown = {
  grund: by(C, t => t.reasons), punkte: by(C, t => t.score >= 8 ? '8+' : String(t.score)).sort((a, b) => a[0].localeCompare(b[0])),
  richtung: by(C, t => t.dir > 0 ? 'Long' : 'Short'), stunde: by(C, t => String(Math.floor(t.hour / 4) * 4).padStart(2, '0') + '–' + String(Math.floor(t.hour / 4) * 4 + 4).padStart(2, '0') + ' Uhr').sort((a, b) => a[0].localeCompare(b[0])),
  coin: by(C, t => t.sym), ausgang: by(C, t => t.why),
};

// ---------- Bericht ----------
const f = (x, d = 2) => x == null ? '–' : (x < 0 ? '−' : '') + Math.abs(x).toFixed(d).replace('.', ',');
const row = (name, s) => `| ${name} | ${s.n} | ${s.n ? f(s.q, 0) + ' %' : '–'} | ${f(s.ar)} | ${f(s.sum, 1)} | ${f(s.pf)} | ${f(s.dd, 1)} |`;
const H = '| | Trades | Treffer | Ø R | Summe R | Gewinnfaktor | größter Rückgang R |\n|---|---|---|---|---|---|---|';
let md = `# Backtest Daytrade 15m\n\nCoins: ${Object.keys(DATA).join(', ')}\nZeitraum: ${MONTHS[0]} bis ${MONTHS[MONTHS.length - 1]} · Lernen bis ${SPLIT}, Test ab ${SPLIT}\nGebühr: ${FEE * 100} % je Seite (in R eingerechnet). Eine Setup-Position je Coin gleichzeitig.\n\n`;
md += `## Aktuelle Einstellung (ab ${ST.minS} Punkten, Ziel ${ST.tR} R)\n\n${H}\n${row('Lern-Zeitraum', cur.is)}\n${row('Test-Zeitraum', cur.oos)}\n${row('Gesamt', cur.tot)}\n\n`;
md += `## Beste Variante im Lern-Zeitraum: ${best.v.name}\n\n${H}\n${row('Lern-Zeitraum', best.is)}\n${row('Test-Zeitraum', best.oos)}\n${row('Gesamt', best.tot)}\n\n`;
md += `## Alle Varianten (sortiert nach Ø R im Test-Zeitraum)\n\n| Variante | Lern n | Lern Ø R | Test n | Test Ø R | Test Treffer | Test Gewinnfaktor |\n|---|---|---|---|---|---|---|\n`;
for (const x of [...res].sort((a, b) => (b.oos.ar ?? -9) - (a.oos.ar ?? -9))) md += `| ${x.v.name} | ${x.is.n} | ${f(x.is.ar)} | ${x.oos.n} | ${f(x.oos.ar)} | ${x.oos.n ? f(x.oos.q, 0) + ' %' : '–'} | ${f(x.oos.pf)} |\n`;
for (const [k, title] of [['punkte', 'Nach Punktzahl'], ['grund', 'Nach Grund'], ['richtung', 'Long / Short'], ['stunde', 'Nach Uhrzeit (Berlin)'], ['coin', 'Nach Coin'], ['ausgang', 'Nach Ausgang']]) {
  md += `\n## ${title} (aktuelle Einstellung, gesamt)\n\n${H}\n` + breakdown[k].map(([n, s]) => row(n, s)).join('\n') + '\n';
}
fs.writeFileSync(path.join(OUT, 'bericht.md'), md);
fs.writeFileSync(path.join(OUT, 'ergebnisse.json'), JSON.stringify({ st: ST, coins: Object.keys(DATA), months: MONTHS, split: SPLIT, cur: { is: cur.is, oos: cur.oos, tot: cur.tot }, best: { v: best.v, is: best.is, oos: best.oos, tot: best.tot }, vars: res.map(x => ({ v: x.v, is: x.is, oos: x.oos, tot: x.tot })), breakdown }, null, 1));
console.log(md);
