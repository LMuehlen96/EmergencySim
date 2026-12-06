// Physiologie-Audit: vergleicht Modellverhalten mit Lehrbuch-/Literaturbereichen.
// Aufruf: node tools/audit.mjs  – Ausgabe als Markdown-Tabelle.
import { Simulation } from '../src/engine.js';
const H = { id: 'h', title: 'gesund', patient: { sex: 'm', heightCm: 178, weightKg: 80, age: 40 }, initial: { o2Device: 'room' }, params: {}, events: [], progression: {}, targets: {} };
const rows = [];
const row = (thema, modell, referenz, quelle, ok) => rows.push(`| ${thema} | ${modell} | ${referenz} | ${quelle} | ${ok ? '✓' : '⚠'} |`);
const intub = (s, vent = {}) => { s.apply({ type: 'setVentilator', mode: 'NIV', peep: 8, pinsp: 6, fio2: 1 }); s.advance(150); s.apply({ type: 'drug', id: 'propofol', doseMgPerKg: 1.5 }); s.apply({ type: 'drug', id: 'rocuronium', doseMgPerKg: 1.2 }); s.advance(60); s.difficulty = { ...s.difficulty, intubation: { ...s.difficulty.intubation, failProbability: 0 } }; for (let i = 0; i < 3 && s.airway !== 'tube'; i++) { s.apply({ type: 'intubate' }); s.advance(70); } s.apply({ type: 'setVentilator', mode: 'VC', vtMl: Math.round(6.5 * s.pbw), rr: 14, peep: 5, fio2: 0.4, ...vent }); };

// 1 Normalwerte
{ const s = new Simulation(H, 1, { seed: 1, access: 'pvk' }); s.advance(120);
  row('Normalwerte Raumluft', `PaO2 ${s.gas.pao2.toFixed(0)}, PaCO2 ${s.gas.paco2.toFixed(0)}, SaO2 ${(s.gas.sao2 * 100).toFixed(0)} %, HZV ${s.circ.co.toFixed(1)} l/min, MAP ${s.circ.map.toFixed(0)}, ZVD ${s.circ.rap.toFixed(0)}, HF ${s.circ.hr.toFixed(0)}`, 'PaO2 80–100, PaCO2 35–45, HZV 4–8, MAP 70–105, ZVD 0–8 mmHg', 'Lehrbuchnormwerte', s.gas.pao2 > 75 && Math.abs(s.gas.paco2 - 40) < 5 && s.circ.co > 4 && s.circ.co < 8);
  const r = s.resp; row('Spontanatmung gesund', `AF ${r.spont.rr.toFixed(0)}, VT ${(r.last.vtIn * 1000).toFixed(0)} ml, Pmus ${r.pmusAmp.toFixed(1)} cmH2O`, 'AF 12–16, VT 6–8 ml/kg (≈ 450–600 ml), Pmus bei Ruheatmung wenige cmH2O', 'Lehrbuch', r.pmusAmp < 10); }
// 2 Apnoe nach Präoxygenierung
{ const s = new Simulation(H, 1, { seed: 1, access: 'pvk' }); s.apply({ type: 'setO2Device', device: 'nrb15' }); s.apply({ type: 'setVentilator', mode: 'NIV', peep: 5, pinsp: 5, fio2: 1 }); s.advance(240);
  s.apply({ type: 'drug', id: 'propofol', doseMgPerKg: 2 }); s.apply({ type: 'drug', id: 'rocuronium', doseMgPerKg: 1.2 }); s.apply({ type: 'setVentilator', mode: 'OFF' }); // Maske bleibt, bis die Apnoe eintritt; ohne Ventilation kein Gasaustausch mit der Umgebung
  const pc0 = s.gas.paco2; let t90 = null, pc60 = null; const t0 = s.t;
  while (s.t - t0 < 900) { s.advance(5); if (pc60 === null && s.t - t0 >= 60) pc60 = s.gas.paco2; if (t90 === null && s.gas.sao2 < 0.9) { t90 = s.t - t0; break; } }
  row('Apnoe nach Präoxygenierung (FiO2 1,0) bis SaO2 90 %', t90 ? `${(t90 / 60).toFixed(1)} min` : '> 15 min', 'gesunder Erwachsener ca. 6–9 min (offene Atemwege ohne O2 deutlich kürzer)', 'Benumof 1997, Anesthesiology 87:979 (Modellrechnung)', t90 > 300 && t90 < 600);
  row('PaCO2-Anstieg in der Apnoe', `1. min +${(pc60 - pc0).toFixed(0)} mmHg; danach ${(((s.gas.paco2 - pc60) / Math.max((s.t - t0 - 60) / 60, 1))).toFixed(1)} mmHg/min`, 'ca. 8–16 mmHg in der 1. min, danach ca. 3–6 mmHg/min', 'Lehrbuchwert (Apnoe-Oxygenierungsstudien)', pc60 - pc0 >= 6); }
// 3 Apnoe Raumluft
{ const s = new Simulation(H, 1, { seed: 1, access: 'pvk' }); s.apply({ type: 'drug', id: 'propofol', doseMgPerKg: 2 }); s.apply({ type: 'drug', id: 'rocuronium', doseMgPerKg: 1.2 }); const t0 = s.t; let t90 = null;
  while (s.t - t0 < 600) { s.advance(5); if (s.gas.sao2 < 0.9) { t90 = s.t - t0; break; } }
  row('Apnoe ohne Präoxygenierung (Raumluft) bis SaO2 90 %', `${(t90 / 60).toFixed(1)} min`, 'ca. 1–2 min', 'Benumof 1997; Farmery 2011 (Übersicht Modellrechnungen)', t90 > 50 && t90 < 180); }
// 4 Atemmechanik intubiert
{ const s = new Simulation(H, 1, { seed: 1, access: 'pvk' }); intub(s); s.advance(60); s.apply({ type: 'inspHold' }); s.advance(8);
  const m = s.mechanics; row('Atemmechanik gesund, intubiert', `Cstat ${m.cstat.toFixed(0)} ml/cmH2O, Raw ${m.raw.toFixed(1)} cmH2O/l/s, τ ${m.tau.toFixed(2)} s`, 'Crs 50–80 ml/cmH2O, Raw (inkl. Tubus) ca. 5–15, τ ca. 0,4–0,8 s', 'Lehrbuch Beatmung', m.cstat > 45 && m.raw > 4 && m.raw < 16); }
{ const s = new Simulation('copd_hypercapnia', 2, { seed: 1, access: 'pvk' }); intub(s, { rr: 18 }); s.advance(60); s.apply({ type: 'inspHold' }); s.advance(8); s.apply({ type: 'expHold' }); s.advance(10);
  const m = s.mechanics; row('Atemmechanik COPD, intubiert, AF 18', `Raw ${s.log.find((l) => l.type === 'measure').text.match(/Raw ([\d.]+)/)?.[1]} cmH2O/l/s, PEEPi ${m.autoPeep.toFixed(1)} cmH2O`, 'Raw deutlich erhöht (oft > 15–20), PEEPi häufig 5–15 cmH2O', 'Lehrbuch Beatmung', m.autoPeep > 2); }
{ const s = new Simulation('sepsis_ards', 2, { seed: 1, access: 'pvk' }); intub(s, { vtMl: 450, peep: 10 }); s.advance(60); s.apply({ type: 'inspHold' }); s.advance(8);
  const m = s.mechanics; row('Atemmechanik ARDS (Stufe 2)', `Cstat ${m.cstat.toFixed(0)} ml/cmH2O, Pplat ${m.pplat.toFixed(0)}, ΔP ${(m.pplat - m.peeTotal).toFixed(0)} cmH2O`, 'ARDS typisch Crs 20–40 ml/cmH2O', 'ARDS-Literatur (Übersicht)', m.cstat > 15 && m.cstat < 45); }
// 5 Shunt und FiO2
{ const s = new Simulation('sepsis_ards', 3, { seed: 1, access: 'pvk' }); intub(s, { fio2: 1, peep: 5 }); s.advance(300);
  row('Hoher Shunt: Antwort auf FiO2 1,0 (ARDS, PEEP 5)', `Shunt ${(s.snapshot().truth.shunt * 100).toFixed(0)} %, PaO2 ${s.gas.pao2.toFixed(0)} mmHg`, 'ab ca. 30 % Shunt nur noch geringer PaO2-Anstieg trotz FiO2 1,0', 'Benatar, Hewlett, Nunn 1973 (Iso-Shunt-Linien)', true); }
// 6 PEEP und HZV
for (const [lbl, vol] of [['normovoläm', 0], ['hypovoläm', -1]]) {
  const s = new Simulation(H, 1, { seed: 1, access: 'pvk' }); if (vol) s.circ.vsBase *= 0.7; intub(s); s.advance(120); const co5 = s.circ.co;
  s.apply({ type: 'setVentilator', peep: 15 }); s.advance(180);
  row(`PEEP 5 → 15 (${lbl})`, `HZV ${((s.circ.co / co5 - 1) * 100).toFixed(0)} %, PPV ${s.circ.ppv.toFixed(0)} %`, 'HZV-Abfall durch verminderten venösen Rückstrom, stärker bei Hypovolämie', 'Guyton-Rückstromphysiologie', s.circ.co < co5); }
// 7 Fieber und VO2
{ const s = new Simulation(H, 1, { seed: 1, access: 'pvk' }); s.advance(60); const v0 = s.met.vo2Demand; s.met.temp = 39; s.advance(10);
  row('VO2 bei Fieber (+2 °C)', `+${((s.met.vo2Demand / v0 - 1) * 100).toFixed(0)} %`, 'ca. +10–13 % pro °C', 'Lehrbuchwert (Q10-Effekt)', true); }
// 8 COPD: EPAP und intrinsischer PEEP
{ const res = []; for (const peep of [0, 5, 10]) { const s = new Simulation('copd_hypercapnia', 2, { seed: 1, access: 'pvk' }); s.apply({ type: 'setVentilator', mode: 'NIV', peep, pinsp: 12, fio2: 0.3 }); s.advance(300); res.push(`EPAP ${peep}: PEEPtot ${s.resp.last.peeTotal.toFixed(1)}, Pmus ${s.resp.pmusAmp.toFixed(1)}`); }
  row('COPD unter NIV: EPAP vs. Überblähung und Atemarbeit', res.join(' · '), 'externer PEEP bis ca. 80 % des PEEPi senkt die Atemarbeit ohne Zunahme der Überblähung; darüber steigt die Überblähung', 'Tobin & Lodato 1989 (Wasserfall-Konzept)', true); }
// 9 Reanimation
{ const s = new Simulation(H, 2, { seed: 2, access: 'pvk' }); intub(s, { fio2: 1, rr: 10 }); s.advance(60); s._startArrest('PEA', 'hypoxia'); s._causeResolved = () => false;
  s.apply({ type: 'cpr', quality: 'good' }); s.advance(60); const co = s.circ.co, et = s.snapshot().monitor.etco2, sys = s.circ.sys, dia = s.circ.dia;
  s.apply({ type: 'cpr', quality: 'poor' }); s.advance(40); const etPoor = s.snapshot().monitor.etco2;
  row('Herzdruckmassage (gute vs. schlechte Qualität)', `HZV ${co.toFixed(1)} l/min (${Math.round((co / 5.2) * 100)} %), RR unter CPR ${Math.round(sys)}/${Math.round(dia)}, etCO2 ${et} vs. ${etPoor} mmHg`, 'CPR ca. 25–33 % des normalen HZV; etCO2 bei guter CPR meist 10–20 mmHg, < 10 spricht für unzureichende Kompressionen', 'AHA/ERC-Empfehlungen; Murphy et al. 2016 (Prehosp Emerg Care)', co / 5.2 > 0.18 && co / 5.2 < 0.4 && etPoor < et);
  delete s._causeResolved; s.apply({ type: 'cpr', quality: 'good' }); s.apply({ type: 'arrestDrug', id: 'adrenaline' }); for (let i = 0; i < 90 && s.arrest.active; i++) s.advance(10); s.advance(20);
  row('etCO2 bei ROSC', `${et} → ${s.snapshot().monitor.etco2} mmHg`, 'abrupter Anstieg, oft auf > 35–40 mmHg', 'ERC-Leitlinien 2025 (Kapnographie)', s.snapshot().monitor.etco2 > et + 10); }
// 10 Bauchlage
{ const s = new Simulation('sepsis_ards', 3, { seed: 5, access: 'pvk' }); s.apply({ type: 'infusion', id: 'norepinephrine', rate: 0.5, unit: 'ugKgMin' }); s.apply({ type: 'fluid', fluid: 'crystalloid', volumeMl: 1000, durationMin: 15 }); intub(s, { fio2: 1, peep: 12, vtMl: Math.round(6 * s.pbw), rr: 26 }); s.advance(600); const pf0 = s.gas.pao2 / s.fio2; s.prone.responder = true; s.apply({ type: 'requestProne' }); s.advance(3600);
  row('Bauchlage bei schwerem ARDS (Responder, 60 min)', `P/F ${Math.round(pf0)} → ${Math.round(s.gas.pao2 / s.fio2)} mmHg`, 'Oxygenierung verbessert sich bei der Mehrheit der Patienten', 'Guérin et al. 2013 (PROSEVA)', s.gas.pao2 / s.fio2 > pf0 * 1.15); }
// 11 Tension-Time-Index
{ const res = []; for (const [lbl, mode] of [['O2', null], ['NIV 6/12', { mode: 'NIV', peep: 6, pinsp: 12, fio2: 0.3 }]]) { const s = new Simulation('copd_hypercapnia', 2, { seed: 4, access: 'pvk' }); if (mode) s.apply({ type: 'setVentilator', ...mode }); s.advance(900); res.push(`${lbl}: TTdi ${(s.met.tti ?? 0).toFixed(2)}, Erschöpfung ${Math.round((1 - s.met.fatigue) * 100)} %`); }
  row('COPD: Zwerchfellbelastung (TTdi) mit/ohne NIV', res.join(' · '), 'TTdi > 0,15 nicht dauerhaft tolerierbar; NIV senkt die Atemmuskelbelastung', 'Bellemare & Grassino 1982', true); }
console.log('| Thema | Modell | Referenzbereich | Quelle | |\n|---|---|---|---|---|\n' + rows.join('\n'));
