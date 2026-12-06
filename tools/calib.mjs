// Vergleich der Modell-Atemmechanik mit publizierten Kohortenwerten. Aufruf: node tools/calib.mjs
import { Simulation } from '../src/engine.js';
function intub(sc, lv, vent) {
  const s = new Simulation(sc, lv, { seed: 3, access: 'pvk' });
  s.apply({ type: 'setVentilator', mode: 'NIV', peep: 6, pinsp: 6, fio2: 1 }); s.advance(150);
  s.apply({ type: 'drug', id: 'propofol', doseMgPerKg: 1.5 }); s.apply({ type: 'drug', id: 'rocuronium', doseMgPerKg: 1.2 }); s.advance(60);
  s.difficulty = { ...s.difficulty, intubation: { ...s.difficulty.intubation, failProbability: 0 } };
  for (let i = 0; i < 3 && s.airway !== 'tube'; i++) { s.apply({ type: 'intubate' }); s.advance(70); }
  s.apply({ type: 'infusion', id: 'norepinephrine', rate: 0.3, unit: 'ugKgMin' });
  s.apply({ type: 'setVentilator', ...vent }); s.advance(240);
  s.apply({ type: 'inspHold' }); s.advance(8); const m1 = { ...s.mechanics };
  s.apply({ type: 'expHold' }); s.advance(10); const m2 = { ...s.mechanics };
  return { s, m1, m2 };
}
const out = [];
for (const lv of [1, 2, 3, 4]) {
  const pbwVt = (s) => Math.round(6 * s.pbw);
  const tmp = new Simulation('sepsis_ards', lv, { seed: 3, access: 'pvk' });
  const { m1 } = intub('sepsis_ards', lv, { mode: 'VC', vtMl: Math.round(6 * tmp.pbw), rr: 24, peep: 10, fio2: 0.8, ti: 0.9 });
  out.push(`| ARDS Stufe ${lv} (VT 6 ml/kg, PEEP 10) | Cstat ${m1.cstat.toFixed(0)} ml/cmH2O, ΔP ${(m1.pplat - m1.peeTotal).toFixed(0)} cmH2O, Pplat ${m1.pplat.toFixed(0)} |`);
}
for (const lv of [1, 2, 3, 4]) {
  const { m1, m2 } = intub('copd_hypercapnia', lv, { mode: 'VC', vtMl: 550, rr: 14, peep: 0, fio2: 0.4, ti: 1.0 });
  const tmp = new Simulation('copd_hypercapnia', lv, { seed: 3, access: 'pvk' });
  out.push(`| COPD Stufe ${lv} (VT 550, AF 14, ZEEP) | Raw insp ${m1.raw.toFixed(0)} / exsp ${(tmp._rExp() + 4).toFixed(0)} cmH2O/l/s, PEEPi ${m2.autoPeep.toFixed(1)} cmH2O, Cstat ${m1.cstat.toFixed(0)} ml/cmH2O |`);
}
console.log(out.join('\n'));
