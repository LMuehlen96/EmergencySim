// Expertenstrategien je Fall: prüft, ob die Zielkriterien je Stufe mit leitliniengerechter Therapie erreichbar sind.
// Ausgabe je Fall × Stufe × Seed: Ergebnis und bestes erreichtes Niveau je Kriterium in den letzten 10 min.
// Aufruf: node tools/expert.mjs [fall]
import { Simulation } from '../src/engine.js';
import { SCENARIOS } from '../src/scenarios.js';

const preoxRsi = (s, hyp = 'ketamine', dose = 1, peep = 5) => {
  s.apply({ type: 'setVentilator', mode: 'NIV', nivMode: 'ST', peep, pinsp: 8, fio2: 1, backupRate: 12 }); s.advance(180);
  s.apply({ type: 'drug', id: hyp, doseMgPerKg: dose }); s.apply({ type: 'drug', id: 'rocuronium', doseMgPerKg: 1.2 }); s.advance(50);
  for (let attempt = 0; attempt < 3 && s.airway !== 'tube'; attempt++) {
    if (attempt > 0) { s.apply({ type: 'setVentilator', mode: 'BVM', peep, pinsp: 15, rr: 10, fio2: 1 }); s.advance(75); for (let k = 0; k < 7 && s.gas.sao2 < 0.9; k++) s.advance(15); }
    s.apply({ type: 'intubate' }); s.advance(s.difficulty.intubation.durationSec + 2);
  }
  if (s.airway !== 'tube') s.apply({ type: 'setVentilator', mode: 'BVM', peep, pinsp: 15, rr: 10, fio2: 1 });
};
const titrateFio2 = (s, lo, hi, min = 0.21) => {
  const sp = s.gas.sao2 * 100, f = s.settings.mode !== 'OFF' || s.airway === 'tube' ? s.settings.fio2 : null;
  if (f === null) return;
  if (sp < lo) s.apply({ type: 'setVentilator', fio2: Math.min(1, +(f + 0.05).toFixed(2)) });
  else if (sp > hi && f > min) s.apply({ type: 'setVentilator', fio2: Math.max(min, +(f - 0.05).toFixed(2)) });
};

// Gerinnungsmanagement nach Europäischer Leitlinie 2023, gesteuert über Labor (Quick, Fibrinogen, Thrombozyten) und BGA (iCa)
const coagState = new WeakMap();
function coagExpert(s) {
  const st = coagState.get(s) ?? { nextLab: 1200, seen: 0, caAt: -1e9 };
  coagState.set(s, st);
  if (s.t >= st.nextLab && !s.labs.pending.some((l) => l.kind === 'coag')) { s.apply({ type: 'coagLab' }); st.nextLab = s.t + 1200; }
  if (!s.labs.pending.some((l) => l.kind === 'abg') && s.t % 300 < 1) s.apply({ type: 'abg' });
  const coag = s.labs.results.filter((l) => l.kind === 'coag'), abg = s.labs.results.filter((l) => l.kind !== 'coag');
  const c = coag[coag.length - 1]?.values, a = abg[abg.length - 1];
  if (c && coag.length > st.seen) {
    st.seen = coag.length;
    if (c.fib <= 1.5) s.apply({ type: 'med', id: 'fibrinogen_iv', dose: 4 });
    else if (c.quick < 50) s.apply({ type: 'med', id: 'pcc_iv', dose: 2000 });
    if (c.plt < 60) s.apply({ type: 'fluid', fluid: 'plt', volumeMl: 250, rateMlH: 1000 });
  }
  if (a?.values.ica !== undefined && a.values.ica < 1.12 && s.t - st.caAt > 600 && a.readyAt > st.caAt) { s.apply({ type: 'med', id: 'cacl_iv', dose: 10 }); st.caAt = s.t; }
}

const EXPERT_RAW = {
  copd_hypercapnia(s) {
    s.apply({ type: 'abg' }); s.apply({ type: 'nebulize', id: 'combo' }); s.apply({ type: 'setO2Device', device: 'nasal2' });
    s.apply({ type: 'setVentilator', mode: 'NIV', nivMode: 'ST', peep: 6, pinsp: 12, fio2: 0.3, backupRate: 14 });
    let lastNeb = 0, rr = 10;
    return () => {
      if (s.t - lastNeb > 1200) { s.apply({ type: 'nebulize', id: 'combo' }); lastNeb = s.t; }
      if (s.airway !== 'tube') {
        titrateFio2(s, 88, 92, 0.21);
        const gcs = s._vigilance().gcs;
        if (gcs <= 9 || s.met.ph < 7.15 || (s.t > 1200 && s.met.ph < 7.22)) {
          preoxRsi(s, 'ketamine', 1);
          s.apply({ type: 'setVentilator', mode: 'VC', vtMl: Math.round(6 * s.pbw), rr, peep: 5, fio2: 0.4, ti: 0.8 });
        }
      } else {
        titrateFio2(s, 88, 92, 0.21);
        const ap = s.resp.last?.autoPeep ?? 0, pp = s.resp.last?.palvMax ?? 0;
        // obstruktive Beatmung: VT 6–8 ml/kg, AF 10–20, Auto-PEEP ≤ 8, Pplat ≤ 30
        let vt = Math.round(s.settings.vt * 1000);
        if (ap > 8 && rr > 8) rr--;
        else if (ap < 6 && pp < 28 && s.met.ph < 7.25) { if (vt < 8 * s.pbw - 20) vt += 30; else if (rr < 20) rr++; }
        if (rr !== s.settings.rr || vt !== Math.round(s.settings.vt * 1000)) s.apply({ type: 'setVentilator', rr, vtMl: vt });
      }
    };
  },
  sepsis_ards(s) {
    s.apply({ type: 'abg' }); s.apply({ type: 'arterialLine' });
    s.apply({ type: 'fluid', fluid: 'crystalloid', volumeMl: 2000, durationMin: 30 });
    let ne = 0.1; s.apply({ type: 'infusion', id: 'norepinephrine', rate: ne, unit: 'ugKgMin' });
    s.apply({ type: 'setVentilator', mode: 'NIV', peep: 10, pinsp: 6, fio2: 0.6, cycle: 10, rise: 0.25 });
    let rr = 22, peep = 10, proned = false, epi = 0; let extraFluid = 0, lastFluid = 0;
    // ARDSnet lower PEEP/FiO2-Tabelle (Ausschnitt)
    const table = [[0.3, 5], [0.4, 8], [0.5, 10], [0.6, 10], [0.7, 12], [0.8, 14], [0.9, 16], [1, 18]];
    return () => {
      if (s.circ.map < 67 && ne < 1.0) { ne = +(ne + 0.05).toFixed(2); s.apply({ type: 'infusion', id: 'norepinephrine', rate: ne, unit: 'ugKgMin' }); }
      else if (s.circ.map < 65 && epi < 0.5) { epi = +(epi + 0.02).toFixed(2); s.apply({ type: 'infusion', id: 'epinephrine', rate: epi, unit: 'ugKgMin' }); }
      else if (s.circ.map > 80 && ne > 0.05) { ne = +(ne - 0.03).toFixed(2); s.apply({ type: 'infusion', id: 'norepinephrine', rate: ne, unit: 'ugKgMin' }); }
      if (s.circ.map < 65 && extraFluid < 2000 && s.t - lastFluid > 600 && s.circ.rap < 12) { s.apply({ type: 'fluid', fluid: 'crystalloid', volumeMl: 500, durationMin: 10 }); extraFluid += 500; lastFluid = s.t; }
      if (s.airway !== 'tube' && s.intubation.intubatedAt >= 0) {
        // Tubusdislokation: sofort Beutel-Maske, dann Reintubation
        s.apply({ type: 'setVentilator', mode: 'BVM', peep: 10, pinsp: 15, rr: 12, fio2: 1 }); s.advance(90);
        s.apply({ type: 'drug', id: 'ketamine', doseMgPerKg: 0.5 }); s.apply({ type: 'drug', id: 'rocuronium', doseMgPerKg: 0.6 });
        s.apply({ type: 'intubate' }); s.advance(s.difficulty.intubation.durationSec + 2);
        if (s.airway === 'tube') s.apply({ type: 'setVentilator', mode: 'VC', vtMl: Math.round(6 * s.pbw), rr, peep, fio2: 1, ti: 0.9 });
        else s.apply({ type: 'setVentilator', mode: 'BVM', peep: 10, pinsp: 15, rr: 12, fio2: 1 });
      } else if (s.airway !== 'tube') {
        titrateFio2(s, 90, 96, 0.4);
        const sb = s.resp.spont;
        if ((s.gas.sao2 < 0.88 && s.settings.fio2 >= 0.6 && s.t > 150) || s.met.fatigue < 0.45 || (sb && (sb.vt * 1000) / s.pbw > 9.5 && s.gas.pao2 / s.fio2 < 200) || s._vigilance().gcs < 12) {
          if (s.circ.map < 70) { ne = Math.min(1.5, ne + 0.1); s.apply({ type: 'infusion', id: 'norepinephrine', rate: ne, unit: 'ugKgMin' }); }
          preoxRsi(s, 'ketamine', 1, 10);
          peep = 14; s.apply({ type: 'setVentilator', mode: 'VC', vtMl: Math.round(6 * s.pbw), rr, peep, fio2: 1, ti: 0.9 });
        }
      } else {
        if (s.resp.rAdd > 0) s.apply({ type: 'suction', closed: true });
        titrateFio2(s, 90, 95, 0.3);
        const f = s.settings.fio2, want = table.find(([ff]) => f <= ff + 1e-6)?.[1] ?? 18;
        const l = s.resp.last;
        // PEEP nach Tabelle, aber nicht auf Kosten eines VT < 5,5 ml/kg (Pplat-Grenze)
        if (want < peep || (want > peep && (l?.palvMax ?? 0) < 27)) { peep = want; s.apply({ type: 'setVentilator', peep }); }
        const dp = l ? l.palvMax - (l.peeTotal ?? peep) : 0;
        if (l && dp > 15 && s.settings.vt > 4.5 * s.pbw / 1000) s.apply({ type: 'setVentilator', vtMl: Math.round(s.settings.vt * 1000 - 0.25 * s.pbw) });
        if (l && l.palvMax > 30) {
          if (s.settings.vt > 5.6 * s.pbw / 1000) s.apply({ type: 'setVentilator', vtMl: Math.round(s.settings.vt * 1000 - 0.5 * s.pbw) });
          else if (peep > 8) { peep -= 2; s.apply({ type: 'setVentilator', peep }); }
        }
        if (s.met.ph < 7.25 && rr < 35 && (l?.autoPeep ?? 0) < 3) { rr += 2; s.apply({ type: 'setVentilator', rr }); }
        if (!proned && s.gas.pao2 / s.fio2 < 150 && s.fio2 >= 0.6 && s.t - s.intubation.intubatedAt > 300 && s.circ.map >= 65) { s.apply({ type: 'requestProne' }); proned = true; }
      }
    };
  },
  polytrauma_shock(s) {
    if (s.coag) { s.apply({ type: 'med', id: 'txa_iv' }); s.apply({ type: 'warming' }); s.apply({ type: 'warming', mode: 'active' }); s.apply({ type: 'coagLab' }); }
    s.apply({ type: 'abg' }); s.apply({ type: 'sono', protocol: 'efast' }); s.apply({ type: 'arterialLine' }); s.apply({ type: 'bleedingControl' }); s.apply({ type: 'setO2Device', device: 'nrb15' });
    s.apply({ type: 'fluid', fluid: 'prbc', volumeMl: 600, durationMin: 10 });
    let given = 600;
    return () => {
      if (s.ptx.active && s.t - s.ptx.since > 45) s.apply({ type: 'decompress' });
      // Oxygenierung: bei SpO2 < 94 % unter Reservoirmaske nach Entlastung CPAP mit titrierter FiO2
      if (!s.ptx.active && s.gas.sao2 < 0.94 && s.settings.mode === 'OFF' && s.t > 600) s.apply({ type: 'setVentilator', mode: 'NIV', nivMode: 'CPAP', peep: 8, fio2: 0.8 });
      if (s.niv) titrateFio2(s, 95, 98, 0.4);
      if (s.circ.sys < 85 && given < 3000 && !s.drugs.fluids.length) { s.apply({ type: 'fluid', fluid: 'prbc', volumeMl: 300, durationMin: 5 }); given += 300; }
      if (s.coag) coagExpert(s);
    };
  },
  vf_acs(s) {
    let next = 0;
    return () => {
      if (s.arrest.active) {
        if (!s.als.cpr || s.t >= (s.als.pauseUntil ?? 0) && !s.als.cpr) { s.apply({ type: 'cpr', quality: 'good' }); s.apply({ type: 'setVentilator', mode: 'BVM', peep: 5, pinsp: 15, rr: 10, fio2: 1 }); next = s.t + 5; }
        if (s.t >= next) { if (['VF', 'pVT'].includes(s.arrest.rhythm)) s.apply({ type: 'defibrillate', joules: 150 }); else s.apply({ type: 'arrestDrug', id: 'adrenaline' }); next = s.t + 120; }
      } else if (s.als.episodes > 0) {
        if (s.airway !== 'tube' && s.t - (s.als.rosc.at?.(-1) ?? s.t) > 60) { preoxRsi(s, 'ketamine', 1); s.apply({ type: 'setVentilator', mode: 'VC', vtMl: Math.round(6 * s.pbw), rr: 14, peep: 5, fio2: 0.5, ti: 1 }); s.apply({ type: 'abg' }); }
        if (s.airway === 'tube') {
          titrateFio2(s, 94, 97, 0.21);
          if (s.gas.paco2 > 44) s.apply({ type: 'setVentilator', rr: Math.min(24, s.settings.rr + 1) }); else if (s.gas.paco2 < 36) s.apply({ type: 'setVentilator', rr: Math.max(8, s.settings.rr - 1) });
          if (s.circ.map < 65) s.apply({ type: 'infusion', id: 'norepinephrine', rate: Math.min(0.5, (s.drugs.norepinephrine.rate || 0) + 0.05), unit: 'ugKgMin' });
        }
      }
    };
  },
};


// Gefäßzugang ab Stufe 3: zuerst peripher; nach einem Fehlversuch intraossär. Nicht-i.v.-Maßnahmen laufen sofort;
// i.v.-Maßnahmen, die mangels Zugang abgelehnt werden, werden gesammelt und nach Anlage des Zugangs nachgeholt.
export const EXPERT = Object.fromEntries(Object.entries(EXPERT_RAW).map(([k, mk]) => [k, (s) => {
  const queue = [], orig = s.apply.bind(s);
  s.apply = (a) => { const r = orig(a); if (!r.ok && /^Kein Gefäßzugang/.test(r.message)) queue.push(a); return r; };
  const tryAccess = () => {
    if (s.access.lines.length || s.access.pending) return;
    // Im Schock direkt intraossär (PVK gelingt dort nur in 50 %), sonst zuerst peripher
    const failed = s.access.attempts.filter((x) => !x.ok).length;
    orig({ type: 'vascularAccess', kind: failed || s._inShock() ? 'io' : 'pvk' });
  };
  const origAdv = s.advance.bind(s);
  if (!s.access.lines.length) s.advance = (sec) => { let left = sec; while (left > 0) { const d = Math.min(10, left); origAdv(d); left -= d; tryAccess(); if (s.access.lines.length) { while (queue.length) orig(queue.shift()); if (left > 0) origAdv(left); s.advance = origAdv; break; } } return s; };
  tryAccess();
  const step = mk(s);
  // Beatmungsnotfall (DOPES): Vorgehen nach HANDS – Hand (Beutel, FiO2 1,0), Absaugen/Magensonde, Gerät prüfen, Sedierung; danach zurück an den Respirator
  let saved = null;
  const hands = () => {
    const v = s.ventEmerg;
    if (!v || v.resolvedAt !== null || s.airway !== 'tube') {
      if (saved && s.airway === 'tube' && !s.arrest.active) orig({ type: 'setVentilator', ...saved });
      saved = null; return false;
    }
    if (!saved) { const st = s.settings; saved = { mode: st.mode === 'BVM' ? 'VC' : st.mode, vtMl: Math.round((st.vt ?? 0.4) * 1000), pinsp: st.pinsp, rr: st.rr, peep: st.peep, fio2: st.fio2, ti: st.ti }; orig({ type: 'handBag' }); }
    if (s.resp.rAdd > 0) orig({ type: 'suction', system: 'closed' });
    if (s.ventFault?.kind === 'stomach') orig({ type: 'gastricTube' });
    if (s.ventFault?.kind === 'equipment') orig({ type: 'ventCheck' });
    if (s.ventFault?.kind === 'pressing') orig({ type: 'drug', id: 'propofol', doseMgPerKg: 0.5 });
    return s.ventEmerg.resolvedAt === null && !['patient', 'dislocation'].includes(v.kind);
  };
  return () => {
    if (hands()) return;
    tryAccess();
    if (s.access.lines.length) while (queue.length) orig(queue.shift());
    step();
  };
}]));
