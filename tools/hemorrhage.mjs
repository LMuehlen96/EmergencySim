// Blutverlust beim gesunden Erwachsenen (ohne Therapie): HF/MAP-Verlauf über den Volumenverlust
// Vergleich mit dem Muster der LBNP-Daten (Mayo, Murphy et al. 2024): MAP lange stabil, HF steigt, dann rasche Dekompensation
import { Simulation } from '../src/engine.js';
const H = { id: 'h', title: 'gesund', patient: { sex: 'm', heightCm: 178, weightKg: 80, age: 30 }, initial: { o2Device: 'room' }, params: {}, events: [], progression: {}, targets: {} };
const lv = +(process.argv[2] ?? 1);
const s = new Simulation(H, lv, { seed: 1, access: 'pvk' });
s.advance(120);
const bv0 = s.circ.bloodVolume; const out = [];
s.p.bleeding = 0.05; // l/min
for (let m = 0; m <= 50; m += 2.5) {
  const c = s.circ; out.push({ min: m, lossMl: Math.round((bv0 - c.bloodVolume) * 1000), lossPct: +(((bv0 - c.bloodVolume) / bv0) * 100).toFixed(1), hr: Math.round(c.hr), map: Math.round(c.map), pp: Math.round(c.sys - c.dia), co: +c.co.toFixed(2), arrest: !!s.arrest?.active });
  s.advance(150);
}
console.log(`BV0 ${bv0.toFixed(2)} l, Stufe ${lv}`); console.table(out);
