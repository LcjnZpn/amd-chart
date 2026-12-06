// Backtest „3 Valley → Bruch → Rücklauf zum Start A → Long, Ziel AB=CD“ (Video vom 06.12.2026)
// Regeln (Long; Short gespiegelt):
//  1. Drei steigende Schübe: Tiefs A < L1 < L2 und Hochs H1 < H2 < H3 (Swing-Punkte mit P Kerzen links/rechts)
//  2. Unterstützungslinie durch L1 und L2
//  3. Bruch: Schlusskurs unter der Linie, nachdem H3 bestätigt ist (spätestens W Kerzen nach H3)
//  4. Einstieg: Limit-Kauf bei C = Kurs von A, sobald der Kurs dorthin zurückfällt
//     (abgebrochen, wenn vorher ein neues Hoch über H3 kommt oder es zu lange dauert)
//  5. Stop unter C, Ziel D = C + Anteil × (B − A)   (B = H3; Video: 100 %)
// Daten: Binance-Futures-Monatsdateien (Krypto) und Yahoo Finance (S&P 500, falls erreichbar)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..'), OUT = path.join(ROOT, 'tools/backtest/out'), TMP = '/tmp/bt';
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(TMP, { recursive: true });
const COINS = (process.env.COINS || 'BTCUSDT,ETHUSDT,SOLUSDT,XRPUSDT,DOGEUSDT,ONDOUSDT,LINKUSDT,AVAXUSDT,SUIUSDT,ADAUSDT,1000PEPEUSDT').split(',');
const MONTHS = (process.env.MONTHS || '2026-05,2026-06,2026-07,2026-08,2026-09,2026-10,2026-11').split(',');
const splitMs = Date.parse((process.env.SPLIT || '2026-10') + '-01T00:00:00Z');
const IVS = { '15m': 15 * 60e3, '1h': 60 * 60e3, '4h': 4 * 60 * 60e3 };

async function month(sym, tf, m) {
  if (process.env.FAKE) { let x = sym.length * 7 + m.length + tf.length, c = 1 + sym.length / 10; const r = () => (x = (x * 9301 + 49297) % 233280) / 233280, t0 = Date.parse(m + '-01T00:00:00Z'), out = [];
    for (let t = t0; t < t0 + 30 * 864e5; t += IVS[tf]) { const o = c; c *= 1 + (r() - .5) * .012; out.push({ ms: t, o, h: Math.max(o, c) * (1 + r() * .003), l: Math.min(o, c) * (1 - r() * .003), c }); } return out; }
  const f = path.join(TMP, `${sym}-${tf}-${m}.csv`);
  if (!fs.existsSync(f)) { const r = await fetch(`https://data.binance.vision/data/futures/um/monthly/klines/${sym}/${tf}/${sym}-${tf}-${m}.zip`); if (!r.ok) return [];
    const zip = f.replace('.csv', '.zip'); fs.writeFileSync(zip, Buffer.from(await r.arrayBuffer())); fs.writeFileSync(f, execFileSync('unzip', ['-p', zip])); }
  return fs.readFileSync(f, 'utf8').split('\n').filter(l => /^\d/.test(l)).map(l => { const k = l.split(','); return { ms: +k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4] }; });
}
async function yahoo(sym, interval, range) {
  if (process.env.FAKE) return [];
  try {
    const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=${interval}&range=${range}`, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!r.ok) { console.log('Yahoo', sym, interval, 'HTTP', r.status); return []; }
    const j = await r.json(), q = j.chart.result[0], t = q.timestamp, o = q.indicators.quote[0], out = [];
    for (let i = 0; i < t.length; i++) if (o.open[i] != null && o.high[i] != null && o.low[i] != null && o.close[i] != null) out.push({ ms: t[i] * 1000, o: o.open[i], h: o.high[i], l: o.low[i], c: o.close[i] });
    return out;
  } catch (e) { console.log('Yahoo', sym, interval, 'Fehler', e.message); return []; }
}

const atrArr = (b, n = 14) => { const a = []; let x = null; for (let i = 0; i < b.length; i++) { const tr = i ? Math.max(b[i].h - b[i].l, Math.abs(b[i].h - b[i - 1].c), Math.abs(b[i].l - b[i - 1].c)) : b[i].h - b[i].l; x = x === null ? tr : (x * (n - 1) + tr) / n; a.push(x); } return a; };
// Swing-Punkte: Hoch/Tief mit P Kerzen links und rechts; bekannt erst P Kerzen später (keine Vorschau)
function pivots(b, P) { const out = []; for (let j = P; j < b.length - P; j++) { let hi = true, lo = true;
  for (let k = j - P; k <= j + P; k++) { if (k === j) continue; if (b[k].h >= b[j].h) hi = false; if (b[k].l <= b[j].l) lo = false; }
  if (hi) out.push({ j, t: 'H', p: b[j].h, known: j + P }); if (lo) out.push({ j, t: 'L', p: b[j].l, known: j + P }); }
  // abwechselnd H/L: bei zwei gleichen hintereinander das extremere behalten
  const z = []; for (const q of out.sort((a, c) => a.j - c.j || (a.t === 'H' ? -1 : 1))) { const l = z[z.length - 1];
    if (l && l.t === q.t) { if (q.t === 'H' ? q.p > l.p : q.p < l.p) z[z.length - 1] = q; } else z.push(q); }
  return z; }

// Muster finden und Trades simulieren
function run(b, v) {
  const piv = pivots(b, v.P), atr = atrArr(b), trades = []; let busy = -1;
  for (let s = 0; s + 5 < piv.length; s++) {
    for (const dir of v.dirs) {
      const want = dir > 0 ? ['L', 'H', 'L', 'H', 'L', 'H'] : ['H', 'L', 'H', 'L', 'H', 'L'];
      const q = piv.slice(s, s + 6); if (!q.every((x, i) => x.t === want[i])) continue;
      const [A, X1, Y1, X2, Y2, B] = q;                        // Long: A=Tief, X=Hochs, Y=Tiefs, B=H3
      const up = dir > 0 ? (a, c) => c > a : (a, c) => c < a;
      if (!(up(A.p, Y1.p) && up(Y1.p, Y2.p) && up(X1.p, X2.p) && up(X2.p, B.p))) continue;
      const AB = Math.abs(B.p - A.p); if (AB < v.minAtr * atr[B.j]) continue;   // Mindestgröße des Musters
      const slope = (Y2.p - Y1.p) / (Y2.j - Y1.j), line = i => Y1.p + slope * (i - Y1.j);
      // Bruch der Linie nach Bestätigung von B
      let brk = -1; for (let i = B.known; i < Math.min(b.length, B.known + v.W); i++) {
        if (dir > 0 ? b[i].h > B.p : b[i].l < B.p) break;                       // neues Extrem → kein Muster
        if (dir > 0 ? b[i].c < line(i) : b[i].c > line(i)) { brk = i; break; } }
      if (brk < 0 || brk <= busy) continue;
      // Rücklauf zu C = A
      const C = A.p, len = B.j - A.j; let ent = -1;
      for (let i = brk + 1; i < Math.min(b.length, brk + v.M * len); i++) {
        if (dir > 0 ? b[i].h > B.p : b[i].l < B.p) break;
        if (dir > 0 ? b[i].l <= C : b[i].h >= C) { ent = i; break; } }
      if (ent < 0) continue;
      const risk = v.stopMode === 'atr' ? v.stopK * atr[brk] : v.stopK * AB;
      const stop = C - dir * risk, tgt = C + dir * v.tgt * AB;
      // Ausgang; am Einstiegsbalken zählt nur der Stop (vorsichtig)
      let r = null, why = 'Zeit', k = ent; const hz = Math.max(20, Math.round(v.H * len));
      for (; k < b.length && k <= ent + hz; k++) {
        if (dir > 0 ? b[k].l <= stop : b[k].h >= stop) { r = -1; why = 'Stop'; break; }
        if (k > ent && (dir > 0 ? b[k].h >= tgt : b[k].l <= tgt)) { r = v.tgt * AB / risk; why = 'Ziel'; break; } }
      if (r === null) { if (k > ent + hz) { k = ent + hz; r = dir * (b[k].c - C) / risk; } else continue; }
      const exitPx = C + dir * r * risk;
      trades.push({ ms: b[ent].ms, dir, r, why, rr: v.tgt * AB / risk, feeU: { entry: C / risk, exit: exitPx / risk }, stopPct: risk / C * 100 });
      busy = k; break;
    }
  }
  return trades;
}
// Gebühren: Einstieg als Limit-Order (Maker), Ziel als Limit (Maker), Stop/Zeit als Market (Taker)
const FEES = { 'OKX (Maker 0,02 % / Taker 0,05 %)': [.0002, .0005], 'vorsichtig 0,06 % je Seite': [.0006, .0006], 'ohne Gebühr': [0, 0] };
const withFee = (T, [mk, tk]) => T.map(t => ({ ...t, r: t.r - mk * t.feeU.entry - (t.why === 'Ziel' ? mk : tk) * t.feeU.exit }));
const st = T => { if (!T.length) return { n: 0 }; const w = T.filter(t => t.r > 0).length, s = T.reduce((a, t) => a + t.r, 0), pos = T.reduce((a, t) => a + Math.max(0, t.r), 0), neg = -T.reduce((a, t) => a + Math.min(0, t.r), 0);
  let eq = 0, pk = 0, dd = 0; for (const t of [...T].sort((a, c) => a.ms - c.ms)) { eq += t.r; pk = Math.max(pk, eq); dd = Math.max(dd, pk - eq); }
  return { n: T.length, q: w / T.length * 100, ar: s / T.length, sum: s, pf: neg ? pos / neg : null, dd, rr: T.reduce((a, t) => a + t.rr, 0) / T.length, sp: T.reduce((a, t) => a + t.stopPct, 0) / T.length }; };

// ---------- Daten ----------
const SETS = [];
for (const tf of ['15m', '1h']) { const D = {}; for (const sym of COINS) { let b = []; for (const m of MONTHS) b = b.concat(await month(sym, tf, m)); b.sort((a, c) => a.ms - c.ms); if (b.length > 500) D[sym] = b; } SETS.push({ name: 'Krypto ' + tf, tf, D, split: splitMs }); }
const spx = { '1h (2 Jahre)': await yahoo('^GSPC', '1h', '730d'), '15m (60 Tage)': await yahoo('^GSPC', '15m', '60d') };
for (const [k, b] of Object.entries(spx)) if (b.length > 300) { const t0 = b[0].ms, t1 = b[b.length - 1].ms; SETS.push({ name: 'S&P 500 ' + k, D: { SPX: b }, split: t0 + (t1 - t0) * 0.65 }); }
console.log('Datensätze:', SETS.map(s => s.name + ' (' + Object.keys(s.D).length + ')').join(', '));

// ---------- Varianten ----------
const VARS = [];
for (const P of [3, 5, 8]) for (const [stopMode, stopK] of [['ab', .1], ['ab', .2], ['atr', 1], ['atr', 2]]) for (const tgt of [1, .618, .5]) for (const dirs of [[1], [-1]])
  VARS.push({ P, stopMode, stopK, tgt, dirs, W: 10 * P, M: 3, H: 3, minAtr: 3 });
const vname = v => `Swing ${v.P} · Stop ${v.stopMode === 'ab' ? Math.round(v.stopK * 100) + ' % von AB' : v.stopK + '× ATR'} · Ziel ${Math.round(v.tgt * 100)} % von AB · ${v.dirs[0] > 0 ? 'Long' : 'Short'}`;
const RES = [];
for (const S of SETS) for (const v of VARS) { const raw = []; for (const [sym, b] of Object.entries(S.D)) for (const t of run(b, v)) raw.push({ ...t, sym });
  for (const [fn, fe] of Object.entries(FEES)) { const T = withFee(raw, fe); RES.push({ set: S.name, v, name: vname(v), fee: fn, is: st(T.filter(t => t.ms < S.split)), oos: st(T.filter(t => t.ms >= S.split)), tot: st(T),
    why: fn.startsWith('OKX') ? Object.fromEntries(['Ziel', 'Stop', 'Zeit'].map(w => [w, T.filter(t => t.why === w).length])) : undefined }); } }

// ---------- Bericht ----------
const f = (x, d = 2) => x == null ? '–' : (x < 0 ? '−' : '') + Math.abs(x).toFixed(d).replace('.', ',');
const FEE0 = Object.keys(FEES)[0];
let md = `# Backtest „3 Valley“ (Video)\n\nKrypto: ${COINS.join(', ')} · ${MONTHS[0]} bis ${MONTHS[MONTHS.length - 1]} · Lernen bis ${process.env.SPLIT || '2026-10'}, Test danach\nS&P 500 (Yahoo): ${Object.entries(spx).map(([k, b]) => k + ': ' + b.length + ' Kerzen').join(', ')} · Lernen erste 65 %, Test Rest\n\n`;
md += '## Wie im Video (Ziel 100 % von AB, enger Stop 10 % von AB), Long, OKX-Gebühren\n\n| Daten | Swing | Trades | Treffer | Ø Chance:Risiko | Ø Stop % | Ø R | Gewinnfaktor | Rückgang R | Ziel/Stop/Zeit |\n|---|---|---|---|---|---|---|---|---|---|\n';
for (const x of RES.filter(x => x.fee === FEE0 && x.v.stopMode === 'ab' && x.v.stopK === .1 && x.v.tgt === 1 && x.v.dirs[0] > 0))
  md += `| ${x.set} | ${x.v.P} | ${x.tot.n} | ${x.tot.n ? f(x.tot.q, 0) + ' %' : '–'} | ${x.tot.n ? f(x.tot.rr, 1) + ' : 1' : '–'} | ${x.tot.n ? f(x.tot.sp, 2) : '–'} | ${f(x.tot.ar)} | ${f(x.tot.pf)} | ${f(x.tot.dd, 1)} | ${x.why ? x.why.Ziel + '/' + x.why.Stop + '/' + x.why.Zeit : ''} |\n`;
for (const S of SETS) {
  const L = RES.filter(x => x.set === S.name && x.fee === FEE0 && x.is.n >= 30 && x.oos.n >= 10);
  md += `\n## ${S.name}: Top 10 nach Lern-Zeitraum (OKX-Gebühren, mind. 30/10 Trades)\n\n| Variante | Lern n | Lern Ø R | Test n | Test Ø R | Test Treffer | Gesamt Gewinnfaktor | Gesamt Rückgang R |\n|---|---|---|---|---|---|---|---|\n`;
  for (const x of [...L].sort((a, b) => b.is.ar - a.is.ar).slice(0, 10)) md += `| ${x.name} | ${x.is.n} | ${f(x.is.ar)} | ${x.oos.n} | ${f(x.oos.ar)} | ${f(x.oos.q, 0)} % | ${f(x.tot.pf)} | ${f(x.tot.dd, 1)} |\n`;
  const both = L.filter(x => x.is.ar > 0 && x.oos.ar > 0);
  md += `\nVarianten mit Plus in beiden Zeiträumen: **${both.length} von ${RES.filter(x => x.set === S.name && x.fee === FEE0).length}** (davon mit ≥ 30/10 Trades geprüft: ${L.length})\n`;
  const all = RES.filter(x => x.set === S.name && x.fee === 'ohne Gebühr' && x.tot.n >= 30);
  md += `Ø aller Varianten ohne Gebühr: ${f(all.reduce((a, x) => a + x.tot.ar, 0) / (all.length || 1))} R pro Trade\n`;
}
fs.writeFileSync(path.join(OUT, 'valleys.md'), md); fs.writeFileSync(path.join(OUT, 'valleys.json'), JSON.stringify(RES));
console.log(md);
