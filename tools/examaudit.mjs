// Plausibilitätsaudit: Untersuchungsbefunde (B–E) und Monitor gegen den Modellzustand, alle Fälle × Stufen × Strategien.
// Aufruf: node tools/examaudit.mjs [--verbose]
import { Simulation } from '../src/engine.js';
import { SCENARIOS } from '../src/scenarios.js';

const verbose = process.argv.includes('--verbose');
const RSI = (s, hyp = 'ketamine') => {
  s.apply({ type: 'setVentilator', mode: 'NIV', peep: 5, pinsp: 5, fio2: 1 }); s.advance(150);
  s.apply({ type: 'drug', id: hyp, doseMgPerKg: hyp === 'ketamine' ? 1.5 : 1.5 }); s.apply({ type: 'drug', id: 'rocuronium', doseMgPerKg: 1 }); s.advance(60);
  s.apply({ type: 'intubate' }); s.advance(s.difficulty.intubation.durationSec + 2);
};
const STRATS = {
  unbehandelt: () => {},
  copd_niv: (s) => s.apply({ type: 'setVentilator', mode: 'NIV', nivMode: 'ST', peep: 5, pinsp: 10, fio2: 0.4, backupRate: 14 }),
  copd_o2hoch: (s) => s.apply({ type: 'setO2Device', device: 'nrb15' }),
  rsi_lungenschutz: (s) => { RSI(s); s.apply({ type: 'setVentilator', mode: 'VC', vtMl: 6 * s.pbw, rr: 18, peep: 10, fio2: 0.8, ti: 1 }); },
  rsi_copd_gut: (s) => { RSI(s); s.apply({ type: 'setVentilator', mode: 'VC', vtMl: 6 * s.pbw, rr: 12, peep: 5, fio2: 0.35, ti: 0.9 }); },
  rsi_copd_af30: (s) => { RSI(s); s.apply({ type: 'setVentilator', mode: 'VC', vtMl: 450, rr: 30, peep: 5, fio2: 0.4, ti: 1.2 }); },
  trauma_volumen: (s) => { s.apply({ type: 'fluid', id: 'blood', ml: 500 }); s.apply({ type: 'bleedingControl' }); },
};
const PLAN = {
  sepsis_ards: ['unbehandelt', 'rsi_lungenschutz'],
  copd_hypercapnia: ['unbehandelt', 'copd_niv', 'copd_o2hoch', 'rsi_copd_gut', 'rsi_copd_af30'],
  polytrauma_shock: ['unbehandelt', 'trauma_volumen'],
  vf_acs: ['unbehandelt'],
};

const issues = [];
const flag = (ctx, rule, msg) => issues.push({ ...ctx, rule, msg });
const gcsOf = (d) => { const m = d.join(' ').match(/GCS ca\. (\d+)/); return m ? +m[1] : null; };

for (const [sc, strats] of Object.entries(PLAN)) for (const lv of [1, 2, 3, 4]) for (const st of strats) {
  const s = new Simulation(sc, lv, { seed: 7, access: 'pvk' });
  STRATS[st](s);
  let prev = null;
  for (let k = 0; k < 80 && !(s.arrest.active && s.t - s.arrest.since > 120); k++) {
    s.advance(30);
    const ctx = { sc, lv, st, t: Math.round(s.t) };
    const B = s.examine('B'), C = s.examine('C'), D = s.examine('D'), E = s.examine('E');
    const b = B.join(' | '), c = C.join(' | '), d = D.join(' | ');
    const snap = s.snapshot(), mon = snap.monitor;
    const g = s.gas, ci = s.circ;
    const gcs = gcsOf(D), sed = s.drugs.propofol.ce + s.drugs.ketamine.ce + s.opioid;
    // Zyanose ↔ Sättigung
    if ((g.sao2 < 0.8) !== /Zyanose/.test(b) && !(g.sao2 >= 0.8 && g.sao2 < 0.85)) flag(ctx, 'Zyanose', `SaO2 ${(g.sao2 * 100).toFixed(0)} %, Befund: ${/Zyanose/.test(b) ? 'Zyanose' : 'keine'}`);
    // GCS gegen pH-Verlauf
    if (prev && gcs !== null && prev.gcs !== null && !s.paralyzed && Math.abs(sed - prev.sed) < 0.05 && s.airway !== 'tube') {
      if (s.met.ph < prev.ph - 0.02 && gcs > prev.gcs && g.sao2 >= prev.sao2 - 0.02) flag(ctx, 'GCS↑ bei pH↓', `pH ${prev.ph.toFixed(2)}→${s.met.ph.toFixed(2)}, GCS ${prev.gcs}→${gcs}`);
      if (s.met.ph > prev.ph + 0.02 && gcs < prev.gcs - 1 && g.sao2 >= prev.sao2 - 0.02 && ci.map >= prev.map - 5) flag(ctx, 'GCS↓ bei pH↑', `pH ${prev.ph.toFixed(2)}→${s.met.ph.toFixed(2)}, GCS ${prev.gcs}→${gcs}`);
    }
    // Koma ohne gesicherten Atemweg
    if (gcs !== null && gcs <= 8 && s.airway !== 'tube' && !/Schnarch|verlegt|Apnoe|Keine suffiziente|Beutel|Backup|Aspirationsgefahr/.test(b) && !s.airwayAdjunct) flag(ctx, 'Koma ohne Atemwegszeichen', `GCS ${gcs}: ${b.slice(0, 90)}`);
    // Atemmuster gegen Zustand
    if (/ruhige Atmung/.test(b) && (s.met.ph < 7.25 || g.sao2 < 0.88)) flag(ctx, 'ruhige Atmung trotz Entgleisung', `pH ${s.met.ph.toFixed(2)}, SaO2 ${(g.sao2 * 100).toFixed(0)}`);
    if (/Apnoe/.test(b) && (s.ventilated || (s.niv && ['ST', 'T'].includes(s.settings.nivMode)))) flag(ctx, 'Apnoe trotz Beatmung', b.slice(0, 80));
    const rrTxt = b.match(/Atemfrequenz ca\. (\d+)/);
    if (rrTxt && mon.rr && Math.abs(+rrTxt[1] - mon.rr) > 6 && !s.niv) flag(ctx, 'AF Befund≠Monitor', `Befund ${rrTxt[1]}, Monitor ${mon.rr}`);
    if (s.arrest.active && /Atemfrequenz|Puls \d/.test(b + c)) flag(ctx, 'Stillstand mit Vitalzeichen', b + ' / ' + c);
    // Kreislauf
    if (/gut tastbar/.test(c) && ci.map < 60) flag(ctx, 'Puls gut tastbar bei MAP<60', `MAP ${ci.map.toFixed(0)}`);
    if (/unter 2 s/.test(c) && (ci.map < 60 || s.met.lactate > 4)) flag(ctx, 'Rekap normal im Schock', `MAP ${ci.map.toFixed(0)}, Laktat ${s.met.lactate.toFixed(1)}`);
    if (/Halsvenen gestaut/.test(c) && !s.ptx.active && ci.rap <= 12) flag(ctx, 'Halsvenen gestaut ohne Ursache', `RAP ${ci.rap.toFixed(0)}`);
    if (s.ptx.active && s._ptxProg() > 0.3 && !/Seitendifferenz/.test(b)) flag(ctx, 'Pneu ohne Befund', b.slice(0, 80));
    if (/rosig und warm/.test(c) && g.sao2 < 0.8) flag(ctx, 'rosig bei Zyanose', `SaO2 ${(g.sao2 * 100).toFixed(0)}`);
    // Neurologie
    if (/Unruhig/.test(d) && gcs !== null && gcs < 13) flag(ctx, 'Unruhe bei GCS<13', d);
    if (/Asterixis/.test(d) && s.met.ph > 7.32) flag(ctx, 'Asterixis ohne Azidose', `pH ${s.met.ph.toFixed(2)}`);
    // Monitor
    if (!s.arrest.active && mon.spo2 !== null && g.sao2 > 0.45 && Math.abs(mon.spo2 - g.sao2 * 100) > 12) flag(ctx, 'SpO2-Anzeige weit ab', `Monitor ${mon.spo2}, SaO2 ${(g.sao2 * 100).toFixed(0)}`);
    if (verbose && k % 4 === 0) console.log(`${sc} L${lv} ${st} ${Math.round(s.t / 60)}′ pH ${s.met.ph.toFixed(2)} PaCO2 ${g.paco2.toFixed(0)} SaO2 ${(g.sao2 * 100).toFixed(0)} MAP ${ci.map.toFixed(0)} GCS ${gcs} | ${b.slice(0, 70)}`);
    prev = { gcs, ph: s.met.ph, sed, sao2: g.sao2, map: ci.map };
  }
}
const byRule = {};
for (const i of issues) (byRule[i.rule] ??= []).push(i);
for (const [r, list] of Object.entries(byRule)) {
  console.log(`✗ ${r}: ${list.length}×`);
  for (const i of list.slice(0, 4)) console.log(`   ${i.sc} L${i.lv} ${i.st} ${Math.floor(i.t / 60)}:${String(i.t % 60).padStart(2, '0')} – ${i.msg}`);
}
if (!issues.length) console.log('✓ keine Befund-Widersprüche gefunden');
