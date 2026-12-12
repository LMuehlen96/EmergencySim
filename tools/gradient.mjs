// PaCO2 − etCO2 im Modell vs. VitalDB (OP, kontrolliert beatmet, ohne Thoraxchirurgie: Median 6, IQR 4–9, P95 14 mmHg).
// Aufruf: node tools/gradient.mjs
import { Simulation } from '../src/engine.js';
import { SCENARIOS } from '../src/scenarios.js';
const rows = [];
for (const id of Object.keys(SCENARIOS)) for (const lv of [1, 3]) {
  const s = new Simulation(id, lv, { seed: 3, access: 'pvk' });
  if (s.arrest?.active) continue;
  s.apply({ type: 'setVentilator', mode: 'NIV', peep: 5, pinsp: 6, fio2: 1 }); s.advance(120);
  s.apply({ type: 'drug', id: 'propofol', doseMgPerKg: 1.5 }); s.advance(30); s.apply({ type: 'drug', id: 'rocuronium', doseMgPerKg: 1.2 }); s.advance(60);
  s.difficulty = { ...s.difficulty, intubation: { ...s.difficulty.intubation, failProbability: 0 } };
  for (let i = 0; i < 3 && s.airway !== 'tube'; i++) { s.apply({ type: 'intubate' }); s.advance(70); }
  s.apply({ type: 'infusion', id: 'norepinephrine', rate: 0.1, unit: 'ugKgMin' });
  s.apply({ type: 'setVentilator', mode: 'VC', vtMl: Math.round(7 * s.pbw), rr: 14, peep: 5, fio2: 0.4, ti: 1.1 });
  s.advance(300);
  if (s.arrest?.active || s.airway !== 'tube') continue;
  const pa = s.gas.paco2, et = s._etco2();
  rows.push({ id, lv, pa: pa.toFixed(0), et: et.toFixed(0), grad: (pa - et).toFixed(1), co: s.circ.co.toFixed(1), vdA: s._vdAlvFrac().toFixed(2) });
}
console.table(rows);
const g = rows.map((r) => +r.grad).sort((a, b) => a - b);
console.log('Median', g[Math.floor(g.length / 2)], 'min', g[0], 'max', g.at(-1));
// Lungengesunde Referenz: Sepsis Stufe 1 mit Basis-Totraum (vdAlvFrac 0.05), Herzzeitvolumen normal
{
  const s = new Simulation('sepsis_ards', 1, { seed: 3, access: 'pvk' });
  s.p.vdAlvFrac = 0.05; s.p.o2VdSensitivity = 0;
  s.apply({ type: 'drug', id: 'propofol', doseMgPerKg: 1.5 }); s.advance(30); s.apply({ type: 'drug', id: 'rocuronium', doseMgPerKg: 1.2 }); s.advance(60);
  s.difficulty = { ...s.difficulty, intubation: { ...s.difficulty.intubation, failProbability: 0 } };
  for (let i = 0; i < 3 && s.airway !== 'tube'; i++) { s.apply({ type: 'intubate' }); s.advance(70); }
  s.apply({ type: 'infusion', id: 'norepinephrine', rate: 0.1, unit: 'ugKgMin' });
  for (const vt of [6, 7, 8]) {
    s.apply({ type: 'setVentilator', mode: 'VC', vtMl: Math.round(vt * s.pbw), rr: 14, peep: 5, fio2: 0.4, ti: 1.1 }); s.advance(240);
    console.log(`lungengesund, VT ${vt} ml/kg: PaCO2 ${s.gas.paco2.toFixed(0)}, etCO2 ${s._etco2().toFixed(0)}, Gradient ${(s.gas.paco2 - s._etco2()).toFixed(1)} mmHg, HZV ${s.circ.co.toFixed(1)}`);
  }
}
