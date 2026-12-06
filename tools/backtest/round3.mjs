// Runde 3: Nur in Richtung des langfristigen Trends (EMA 800 auf 15m ≈ EMA 200 auf 4h) – statt fest „nur Short“.
// Gleiche Daten und Setup-Logik wie run.mjs, aber mit Überschreibungen der Daytrade-Werte.
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..'), OUT = path.join(ROOT, 'tools/backtest/out'), TMP = '/tmp/bt';
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(TMP, { recursive: true });
const COINS = (process.env.COINS || 'BTCUSDT,ETHUSDT,SOLUSDT,XRPUSDT,DOGEUSDT,ONDOUSDT,LINKUSDT,AVAXUSDT,SUIUSDT,ADAUSDT,1000PEPEUSDT').split(',');
const MONTHS = (process.env.MONTHS || '2026-05,2026-06,2026-07,2026-08,2026-09,2026-10,2026-11').split(',');
const splitMs = Date.parse((process.env.SPLIT || '2026-10') + '-01T00:00:00Z');
const IVS = { '15m': 15 * 60e3, '1h': 60 * 60e3 };
async function month(sym, tf, m) {
  if (process.env.FAKE) { let x = sym.length * 7 + m.length, c = 1 + sym.length / 10; const r = () => (x = (x * 9301 + 49297) % 233280) / 233280, t0 = Date.parse(m + '-01T00:00:00Z'), out = [];
    for (let t = t0; t < t0 + 30 * 864e5; t += IVS[tf]) { const o = c; c *= 1 + (r() - .5) * .01; out.push({ ms: t, o, h: Math.max(o, c) * (1 + r() * .003), l: Math.min(o, c) * (1 - r() * .003), c, v: 100 + r() * 900 }); } return out; }
  const f = path.join(TMP, `${sym}-${tf}-${m}.csv`);
  if (!fs.existsSync(f)) { const r = await fetch(`https://data.binance.vision/data/futures/um/monthly/klines/${sym}/${tf}/${sym}-${tf}-${m}.zip`); if (!r.ok) return [];
    const zip = f.replace('.csv', '.zip'); fs.writeFileSync(zip, Buffer.from(await r.arrayBuffer())); fs.writeFileSync(f, execFileSync('unzip', ['-p', zip])); }
  return fs.readFileSync(f, 'utf8').split('\n').filter(l => /^\d/.test(l)).map(l => { const k = l.split(','); return { ms: +k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] }; });
}
const srv = http.createServer((q, s) => { const p = path.join(ROOT, 'web', decodeURIComponent(q.url.split('?')[0]).replace(/^\/$/, '/index.html')); if (!fs.existsSync(p)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'Content-Type': p.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' }); fs.createReadStream(p).pipe(s); }).listen(8812);
const br = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {}); const pg = await br.newPage();
await pg.route('**/*', r => /127\.0\.0\.1:8812/.test(r.request().url()) ? r.continue() : r.abort());
await pg.goto('http://127.0.0.1:8812/index.html'); await pg.waitForFunction(() => window.AMD_TEST, null, { timeout: 30000 });
const hourOf = ms => +new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', hourCycle: 'h23' }).format(new Date(ms));
// Stop-Varianten (Werte wie in STYLES: lb = Kerzen für den Stop, smin/smax = Stop-Abstand in ATR)
const STOPS = { eng: { lb: 4, pad: .2, smin: .5, smax: 3 }, mittel: { lb: 8, pad: .3, smin: 1, smax: 4 }, weit: { lb: 12, pad: .5, smin: 1.5, smax: 5 } };
const emaArr = (b, n) => { const k = 2 / (n + 1), e = []; let x = null; for (const q of b) { x = x === null ? q.c : q.c * k + x * (1 - k); e.push(x); } return e; };
const TFS = { '15m': { hz: 40, cd: 4 } };
const FEES = { 'Gebühr 0,06 %': .0006, 'OKX-Mix 0,035 %': .00035, 'ohne Gebühr': 0 };
function sim(bars, sigs, v, hz, E) { const out = []; let busy = -1;
  for (const g of sigs) { if (g.score < v.minS || g.i <= busy) continue;
    if (v.trend && !g.reasons.includes(g.dir > 0 ? 'Über EMA 200' : 'Unter EMA 200')) continue;
    if (v.side && g.dir !== v.side) continue;
    if (v.lt && (g.i < 800 || (g.dir > 0 ? bars[g.i].c <= E[g.i] : bars[g.i].c >= E[g.i]))) continue;
    if (v.warm && g.i < 800) continue;
    const d = Math.abs(g.entry - g.stop), tgt = g.entry + g.dir * v.tR * d; let r = null, k = g.i + 1;
    for (; k < bars.length && k <= g.i + hz; k++) { const q = bars[k]; if (g.dir > 0 ? q.l <= g.stop : q.h >= g.stop) { r = -1; break; } if (g.dir > 0 ? q.h >= tgt : q.l <= tgt) { r = v.tR; break; } }
    if (r === null) { if (k > g.i + hz) { k = g.i + hz; r = g.dir * (bars[k].c - g.entry) / d; } else break; }
    out.push({ ms: bars[g.i].ms, r, feeU: (g.entry + (g.entry + r * g.dir * d)) / d, dir: g.dir, hour: hourOf(bars[g.i].ms) }); busy = k; }
  return out; }
const st = T => { if (!T.length) return { n: 0 }; const w = T.filter(t => t.r > 0).length, s = T.reduce((a, t) => a + t.r, 0), pos = T.reduce((a, t) => a + Math.max(0, t.r), 0), neg = -T.reduce((a, t) => a + Math.min(0, t.r), 0);
  let eq = 0, pk = 0, dd = 0; for (const t of [...T].sort((a, b) => a.ms - b.ms)) { eq += t.r; pk = Math.max(pk, eq); dd = Math.max(dd, pk - eq); } return { n: T.length, q: w / T.length * 100, ar: s / T.length, sum: s, pf: neg ? pos / neg : null, dd }; };
const RES = [];
for (const [tf, tfo] of Object.entries(TFS)) {
  const DATA = {}; for (const sym of COINS) { let b = []; for (const m of MONTHS) b = b.concat(await month(sym, tf, m)); b.sort((a, c) => a.ms - c.ms); if (b.length > 1000) DATA[sym] = b; }
  for (const [sn, so] of Object.entries(STOPS)) for (const minS of [5, 6, 7]) {
    const EM = {}; for (const sym of Object.keys(DATA)) EM[sym] = emaArr(DATA[sym], 800);
    const SIG = {}; for (const sym of Object.keys(DATA)) SIG[sym] = await pg.evaluate(([b, m, o]) => AMD_TEST.scan(b, m, 'day', o), [DATA[sym], minS, { ...so, ...tfo }]);
    for (const tR of [1.5, 2, 3]) for (const trend of [false, true]) for (const [side, lt] of [[0, false], [-1, false], [1, false], [0, true]]) {
      const raw = []; for (const sym of Object.keys(DATA)) for (const t of sim(DATA[sym], SIG[sym], { minS, tR, trend, side, lt, warm: true }, tfo.hz, EM[sym])) raw.push(t);
      for (const [fn, fee] of Object.entries(FEES)) { const T = raw.map(t => ({ ...t, r: t.r - fee * t.feeU }));
        RES.push({ tf, stop: sn, minS, tR, trend, side, lt, fee: fn, is: st(T.filter(t => t.ms < splitMs)), oos: st(T.filter(t => t.ms >= splitMs)), tot: st(T), longShare: T.length ? Math.round(T.filter(t => t.dir > 0).length / T.length * 100) + ' %' : '–',
          hours: fn === 'OKX-Mix 0,035 %' ? Object.fromEntries([0, 4, 8, 12, 16, 20].map(h => [h, st(T.filter(t => Math.floor(t.hour / 4) * 4 === h))])) : undefined }); } }
    console.log(tf, sn, minS, 'fertig');
  }
}
await br.close(); srv.close();
const f = (x, d = 2) => x == null ? '–' : (x < 0 ? '−' : '') + Math.abs(x).toFixed(d).replace('.', ',');
const name = x => `${x.tf} · Stop ${x.stop} · ab ${x.minS} P · Ziel ${x.tR} R${x.trend ? ' · Trend' : ''}${x.side ? (x.side > 0 ? ' · nur Long' : ' · nur Short') : ''}${x.lt ? ' · Langfrist-Trend' : ''} · ${x.fee}`;
let md = '# Backtest Runde 3\n\n## Bruttovorteil (ohne Gebühr) und Gebührenanteil – je Zeitrahmen und Stop, ab 5 P, Ziel 2 R, beide Richtungen\n\n| Variante | Trades | Ø R ohne Gebühr | Ø R OKX-Mix | Ø R 0,06 % |\n|---|---|---|---|---|\n';
for (const tf of Object.keys(TFS)) for (const sn of Object.keys(STOPS)) { const g = fn => RES.find(x => x.tf === tf && x.stop === sn && x.minS === 5 && x.tR === 2 && !x.trend && !x.side && !x.lt && x.fee === fn);
  md += `| ${tf} · Stop ${sn} | ${g('ohne Gebühr').tot.n} | ${f(g('ohne Gebühr').tot.ar)} | ${f(g('OKX-Mix 0,035 %').tot.ar)} | ${f(g('Gebühr 0,06 %').tot.ar)} |\n`; }
const okx = RES.filter(x => x.fee === 'OKX-Mix 0,035 %' && x.is.n >= 150 && x.oos.n >= 50);
const top = [...okx].sort((a, b) => b.is.ar - a.is.ar).slice(0, 15);
md += '\n## Top 15 nach Lern-Zeitraum (OKX-Gebühren, mind. 150/50 Trades) – mit Ergebnis im Test-Zeitraum\n\n| Variante | Lern n | Lern Ø R | Test n | Test Ø R | Test Treffer | Test Gewinnfaktor | Test Rückgang R |\n|---|---|---|---|---|---|---|---|\n';
for (const x of top) md += `| ${name(x)} | ${x.is.n} | ${f(x.is.ar)} | ${x.oos.n} | ${f(x.oos.ar)} | ${f(x.oos.q, 0)} % | ${f(x.oos.pf)} | ${f(x.oos.dd, 1)} |\n`;
const both = okx.filter(x => x.is.ar > 0 && x.oos.ar > 0).sort((a, b) => Math.min(b.is.ar, b.oos.ar) - Math.min(a.is.ar, a.oos.ar));
md += `\n## Varianten mit Plus in BEIDEN Zeiträumen (OKX-Gebühren): ${both.length}\n\n| Variante | Lern n | Lern Ø R | Test n | Test Ø R | Gesamt Gewinnfaktor | Gesamt Rückgang R |\n|---|---|---|---|---|---|---|\n`;
for (const x of both.slice(0, 20)) md += `| ${name(x)} | ${x.is.n} | ${f(x.is.ar)} | ${x.oos.n} | ${f(x.oos.ar)} | ${f(x.tot.pf)} | ${f(x.tot.dd, 1)} |\n`;
const ref = RES.find(x => x.tf === '15m' && x.stop === 'eng' && x.minS === 5 && x.tR === 2 && !x.trend && !x.side && !x.lt && x.fee === 'OKX-Mix 0,035 %');
md += '\n## Uhrzeit (Berlin), 15m · Stop eng · ab 5 P · Ziel 2 R · OKX-Gebühren\n\n| Uhrzeit | Trades | Treffer | Ø R |\n|---|---|---|---|\n' + Object.entries(ref.hours).map(([h, s]) => `| ${String(h).padStart(2, '0')}–${String(+h + 4).padStart(2, '0')} Uhr | ${s.n} | ${s.n ? f(s.q, 0) + ' %' : '–'} | ${f(s.ar)} |`).join('\n') + '\n';
md += '\n## Direktvergleich: Richtungsfilter (15m · Stop weit · Trend · OKX-Gebühren)\n\n| ab P | Ziel | Filter | Lern n | Lern Ø R | Test n | Test Ø R | Gesamt Gewinnfaktor | Gesamt Rückgang R | Long-Anteil |\n|---|---|---|---|---|---|---|---|---|---|\n';
for (const minS of [6, 7]) for (const tR of [2, 3]) for (const [lab, side, lt] of [['keiner', 0, false], ['nur Short', -1, false], ['Langfrist-Trend', 0, true]]) { const x = RES.find(y => y.stop === 'weit' && y.minS === minS && y.tR === tR && y.trend && y.side === side && y.lt === lt && y.fee === 'OKX-Mix 0,035 %');
  if (x) md += `| ${minS} | ${tR} R | ${lab} | ${x.is.n} | ${f(x.is.ar)} | ${x.oos.n} | ${f(x.oos.ar)} | ${f(x.tot.pf)} | ${f(x.tot.dd, 1)} | ${x.longShare ?? '–'} |\n`; }
fs.writeFileSync(path.join(OUT, 'runde3.md'), md); fs.writeFileSync(path.join(OUT, 'runde3.json'), JSON.stringify(RES)); console.log(md);
