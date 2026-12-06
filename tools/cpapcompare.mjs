// Vergleich Spontanatmung unter CPAP (Modell, gesund) mit Canterbury-CPAP-Daten (normale Atmung)
import { Simulation } from '../src/engine.js';
const H = { id: 'h', title: 'gesund', patient: { sex: 'm', heightCm: 175, weightKg: 75, age: 30 }, initial: { o2Device: 'room' }, params: {}, events: [], progression: {}, targets: {} };
const res = {};
for (const peep of [4, 7]) {
  const s = new Simulation(H, 1, { seed: 2, access: 'pvk' });
  s.apply({ type: 'setVentilator', mode: 'NIV', nivMode: 'CPAP', peep, pinsp: 0, fio2: 0.21 });
  s.advance(180);
  const d = [];
  for (let i = 0; i < 60 / 0.005; i++) { s.advance(0.005); d.push({ t: s.t, q: s.resp.flow, p: s.resp.paw }); }
  // Atemzüge über Nulldurchgänge des Flusses (Hysterese 0,03 l/s wie in der Datenauswertung)
  const idx = []; let last = 0;
  for (let i = 1; i < d.length; i++) { const sg = Math.abs(d[i].q) < 0.03 ? 0 : Math.sign(d[i].q); if (sg > 0 && last <= 0) idx.push(i); if (sg) last = sg; }
  const br = [];
  for (let k = 0; k + 1 < idx.length; k++) {
    const seg = d.slice(idx[k], idx[k + 1]); const tot = seg.at(-1).t - seg[0].t;
    const ins = seg.filter((x) => x.q > 0); const ti = ins.length * 0.005;
    const vt = ins.reduce((a, x) => a + x.q * 0.005, 0);
    const pif = Math.max(...seg.map((x) => x.q)) * 60, pef = -Math.min(...seg.map((x) => x.q)) * 60;
    const i0 = seg.findIndex((x) => x.q > 0); const ipk = seg.reduce((m, x, i) => (x.q > seg[m].q ? i : m), 0) - i0;
    const ps = seg.map((x) => x.p); br.push({ tot, ti, vt, pif, pef, tpk: ipk * 0.005 / ti, pswing: Math.max(...ps) - Math.min(...ps), pmean: ps.reduce((a, b) => a + b, 0) / ps.length });
  }
  const med = (k) => { const v = br.map((b) => b[k]).sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; };
  res[peep] = { n: br.length, rr: +(60 / med('tot')).toFixed(1), ti: +med('ti').toFixed(2), titot: +(med('ti') / med('tot')).toFixed(2), vt: +med('vt').toFixed(2), pif: +med('pif').toFixed(1), pef: +med('pef').toFixed(1), tpk: +med('tpk').toFixed(2), pswing: +med('pswing').toFixed(2), pmean: +med('pmean').toFixed(2) };
}
console.log(JSON.stringify(res, null, 1));
