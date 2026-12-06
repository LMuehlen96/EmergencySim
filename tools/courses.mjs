// Verlaufsübersicht: alle Fälle × Stufen, unbehandelt und mit Standardtherapie – Zeit bis Stillstand, Ursache, Endwerte, Ergebnis.
import { Simulation } from '../src/engine.js';
const RSI = (s) => { s.apply({ type: 'setVentilator', mode: 'NIV', peep: 5, pinsp: 5, fio2: 1 }); s.advance(150); s.apply({ type: 'drug', id: 'ketamine', doseMgPerKg: 1.5 }); s.apply({ type: 'drug', id: 'rocuronium', doseMgPerKg: 1 }); s.advance(60); s.apply({ type: 'intubate' }); s.advance(s.difficulty.intubation.durationSec + 2); };
const T = {
  sepsis_ards: { std: (s) => { s.apply({ type: 'fluid', fluid: 'crystalloid', volumeMl: 1000, durationMin: 15 }); s.apply({ type: 'infusion', id: 'norepinephrine', rate: 0.1, unit: 'ugKgMin' }); RSI(s); s.apply({ type: 'setVentilator', mode: 'VC', vtMl: 6 * s.pbw, rr: 22, peep: 12, fio2: 0.8, ti: 0.9 }); } },
  copd_hypercapnia: { std: (s) => { s.apply({ type: 'nebulize', id: 'salbutamol' }); s.apply({ type: 'setVentilator', mode: 'NIV', nivMode: 'ST', peep: 6, pinsp: 12, fio2: 0.3, backupRate: 14 }); },
    'std+Intubation bei Versagen': (s) => { s.apply({ type: 'nebulize', id: 'salbutamol' }); s.apply({ type: 'setVentilator', mode: 'NIV', nivMode: 'ST', peep: 6, pinsp: 12, fio2: 0.3, backupRate: 14 }); s._hook = () => { if (s.airway !== 'tube' && (s.met.ph < 7.2 || s._vigilance().gcs <= 10)) { RSI(s); s.apply({ type: 'setVentilator', mode: 'VC', vtMl: 6 * s.pbw, rr: 12, peep: 5, fio2: 0.35, ti: 0.9 }); } }; } },
  polytrauma_shock: { std: (s) => { s.apply({ type: 'bleedingControl' }); s.apply({ type: 'fluid', fluid: 'prbc', volumeMl: 1000, durationMin: 10 }); s._hook = () => { if (s.ptx.active && s.t - s.ptx.since > 60) s.apply({ type: 'decompress' }); }; } },
  vf_acs: { std: () => {} },
};
for (const [sc, strat] of Object.entries(T)) for (const [name, fn] of [['unbehandelt', () => {}], ...Object.entries(strat)]) {
  const row = [];
  for (const lv of [1, 2, 3, 4]) {
    const s = new Simulation(sc, lv, { seed: 3, access: 'pvk' }); fn(s);
    while (s.t < 2400 && !s.arrest.active && s.outcome.status === 'running') { s.advance(10); s._hook?.(); }
    const v = s._vigilance();
    row.push(`L${lv}: ${s.arrest.active ? `STILLSTAND ${Math.round(s.t / 60)}′ (${s.arrest.cause})` : s.outcome.status === 'running' ? 'läuft' : s.outcome.status + ' ' + Math.round(s.outcome.at / 60) + '′'} pH ${s.met.ph.toFixed(2)} PaCO2 ${s.gas.paco2.toFixed(0)} SaO2 ${(s.gas.sao2 * 100).toFixed(0)} MAP ${s.circ.map.toFixed(0)} GCS ${v.gcs}`);
  }
  console.log(`\n${sc} – ${name}\n  ` + row.join('\n  '));
}
