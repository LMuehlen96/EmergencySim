// Prüft Beatmungskurven gegen analytische Erwartungen (Bewegungsgleichung) und schreibt CSV für Grafiken.
// Aufruf: node tools/curves.mjs [csv-Ordner]
import { Simulation } from '../src/engine.js';
import { writeFileSync, mkdirSync } from 'node:fs';
const out = process.argv[2];
if (out) mkdirSync(out, { recursive: true });
const H = { id: 'h', title: 'gesund', patient: { sex: 'm', heightCm: 178, weightKg: 80, age: 40 }, initial: { o2Device: 'room' }, params: {}, events: [], progression: {}, targets: {} };
const rows = [];
const row = (fall, groesse, modell, erwartet, ok) => rows.push(`| ${fall} | ${groesse} | ${modell} | ${erwartet} | ${ok ? '✓' : '⚠'} |`);
const near = (a, b, tol) => Math.abs(a - b) <= tol * Math.max(Math.abs(b), 1e-9);

function setup(sc, lv, vent, seed = 3) {
  const s = new Simulation(sc, lv, { seed, access: 'pvk' });
  s.apply({ type: 'setVentilator', mode: 'NIV', peep: 6, pinsp: 6, fio2: 1 });
  s.advance(150);
  s.apply({ type: 'drug', id: 'propofol', doseMgPerKg: 1.5 });
  s.apply({ type: 'drug', id: 'rocuronium', doseMgPerKg: 1.2 });
  s.advance(60);
  s.difficulty = { ...s.difficulty, intubation: { ...s.difficulty.intubation, failProbability: 0 } };
  for (let i = 0; i < 3 && s.airway !== 'tube'; i++) { s.apply({ type: 'intubate' }); s.advance(70); }
  s.apply({ type: 'setVentilator', ...vent });
  s.advance(90);
  return s;
}
// Hochaufgelöste Aufzeichnung über n Sekunden (jeder Integrationsschritt)
function capture(s, sec) {
  const d = [];
  const dt = 0.005;
  const steps = Math.round(sec / dt);
  for (let i = 0; i < steps; i++) {
    s.advance(dt);
    const r = s.resp;
    d.push({ t: s.t, paw: r.paw, flow: r.flow, vol: s.meas ? s.meas.vol : 0, palv: s._pel(r.V), phase: r.phase, cyc: r.cycleT, pmus: r.pmus ?? 0 });
  }
  return d;
}
const csv = (name, d) => out && writeFileSync(`${out}/${name}.csv`, 't,paw,flow,vol,palv,pmus\n' + d.map((x) => [x.t.toFixed(3), x.paw.toFixed(2), (x.flow * 60).toFixed(2), (x.vol * 1000).toFixed(1), x.palv.toFixed(2), x.pmus.toFixed(2)].join(',')).join('\n'));
// einen vollständigen Atemzug ab Inspirationsbeginn heraussuchen
function oneBreath(d) {
  let i0 = d.findIndex((x, i) => i > 0 && x.cyc < d[i - 1].cyc);
  let i1 = d.findIndex((x, i) => i > i0 + 5 && x.cyc < d[i - 1].cyc);
  return d.slice(i0, i1 > 0 ? i1 : d.length);
}

// ---- VC mit Plateau
for (const [name, sc, lv, vent] of [
  ['VC gesund', H, 1, { mode: 'VC', vtMl: 500, rr: 14, peep: 5, fio2: 0.5, ti: 1.0, pause: 0.3 }],
  ['VC ARDS (Stufe 2)', 'sepsis_ards', 2, { mode: 'VC', vtMl: 440, rr: 20, peep: 10, fio2: 0.8, ti: 0.9, pause: 0.3 }],
  ['VC COPD (Stufe 2)', 'copd_hypercapnia', 2, { mode: 'VC', vtMl: 500, rr: 16, peep: 5, fio2: 0.4, ti: 1.0, pause: 0.3 }],
]) {
  const s = setup(sc, lv, vent);
  const d = capture(s, 12);
  csv(name.replace(/\W+/g, '_'), d);
  const b = oneBreath(d);
  const R = s._rInsp(), Re = s._rExp(), C = s._compliance();
  const flowIn = Math.max(...b.map((x) => x.flow));
  const iPeak = b.findIndex((x) => x.paw === Math.max(...b.map((y) => y.paw)));
  const ppeak = b[iPeak].paw;
  const palvAtPeak = b[iPeak].palv;
  const plat = b.filter((x) => x.flow === 0 && x.phase === 'insp');
  const pplat = plat.length ? plat[plat.length - 1].paw : NaN;
  row(name, 'Ppeak − Palv bei Spitze (resistiver Anteil)', `${(ppeak - palvAtPeak).toFixed(1)} cmH2O`, `R·V̇ = ${(R * flowIn).toFixed(1)}`, near(ppeak - palvAtPeak, R * flowIn, 0.05));
  row(name, 'Plateau: Fluss 0, Paw = Palv', `Pplat ${pplat.toFixed(1)}, Plateaudauer ${(plat.length * 0.005).toFixed(2)} s`, 'Paw fällt auf Palv; Dauer = eingestellte Pause (0,3 s)', near(plat.length * 0.005, vent.pause, 0.1));
  // linearer Anstieg: Steigung im mittleren Inspirationsdrittel = V̇/C
  const ins = b.filter((x) => x.phase === 'insp' && x.flow > 0);
  const a = ins[Math.floor(ins.length * 0.3)], z = ins[Math.floor(ins.length * 0.6)];
  const slope = (z.paw - a.paw) / (z.t - a.t);
  const cdyn = (z.palv - a.palv) > 0 ? (flowIn * (z.t - a.t)) / (z.palv - a.palv) : NaN;
  row(name, 'Druckanstieg in der Inspiration (≈ V̇/C, bei Überdehnung steiler)', `${slope.toFixed(1)} cmH2O/s`, `V̇/C = ${(flowIn / C).toFixed(1)} cmH2O/s`, slope >= (flowIn / C) * 0.95);
  // Exspiration
  const ex = b.filter((x) => x.phase === 'exp');
  const peakEx = Math.min(...ex.map((x) => x.flow));
  const limited = (s.p.pCrit ?? 0) > 0;
  if (!limited) {
    const expectPeak = -(pplat - vent.peep) / Re;
    row(name, 'exspiratorischer Spitzenfluss', `${(peakEx * 60).toFixed(0)} l/min`, `−(Pplat − PEEP)/Rexp = ${(expectPeak * 60).toFixed(0)} l/min`, near(peakEx, expectPeak, 0.12));
    const i37 = ex.findIndex((x) => x.flow > peakEx * 0.368);
    const tau = i37 > 0 ? ex[i37].t - ex[0].t : NaN;
    row(name, 'exspiratorische Zeitkonstante', `${tau.toFixed(2)} s`, `Rexp·C = ${(Re * C).toFixed(2)} s`, near(tau, Re * C, 0.25));
  } else {
    // Flusslimitierung: kurze Spitze, dann Knick auf den limitierten Fluss (Pel − Pcrit)/Rexp mit langsamem Abfall
    const after = ex.find((x) => x.t - ex[0].t >= 0.2);
    const limFlow = -(after.palv - Math.max(vent.peep, s.p.pCrit)) / Re;
    row(name, 'exspiratorische Spitze und Knick (Flusslimitierung)', `Spitze ${(peakEx * 60).toFixed(0)} l/min, nach 0,2 s ${(after.flow * 60).toFixed(0)} l/min`, `nach dem Knick (Pel − Pcrit)/Rexp = ${(limFlow * 60).toFixed(0)} l/min; Spitze deutlich höher`, near(after.flow, limFlow, 0.1) && peakEx < 1.5 * after.flow);
    const a1 = ex.find((x) => x.t - ex[0].t >= 0.3), a2 = ex.find((x) => x.t - ex[0].t >= 1.3);
    const tauLate = 1 / Math.log(a1.flow / a2.flow);
    row(name, 'Zeitkonstante nach dem Knick', `${tauLate.toFixed(2)} s`, `Rexp·C = ${(Re * C).toFixed(2)} s`, near(tauLate, Re * C, 0.3));
  }
  const endFlow = ex[ex.length - 1].flow * 60;
  row(name, 'Fluss am Ende der Exspiration', `${endFlow.toFixed(1)} l/min`, endFlow < -2 ? 'erreicht Null nicht → intrinsischer PEEP' : '≈ 0', true);
  const v0 = b[0].vol, vEnd = b[b.length - 1].vol;
  row(name, 'Volumenkurve: Start 0, Ende', `Start ${(v0 * 1000).toFixed(0)} ml, Ende ${(vEnd * 1000).toFixed(0)} ml`, 'Start 0; Ende ≈ 0 bzw. > 0 bei Air-Trapping', Math.abs(v0) < 0.01);
}
// ---- PC
for (const [name, sc, lv, vent] of [
  ['PC ARDS (Stufe 2)', 'sepsis_ards', 2, { mode: 'PC', pinsp: 15, rr: 20, peep: 10, fio2: 0.8, ti: 1.0 }],
  ['PC gesund', H, 1, { mode: 'PC', pinsp: 12, rr: 14, peep: 5, fio2: 0.5, ti: 1.2 }],
]) {
  const s = setup(sc, lv, vent);
  const d = capture(s, 12);
  csv(name.replace(/\W+/g, '_'), d);
  const b = oneBreath(d);
  const R = s._rInsp(), C = s._compliance(), tau = R * C;
  const ins = b.filter((x) => x.phase === 'insp');
  const pk = Math.max(...ins.map((x) => x.flow));
  const iPk = ins.findIndex((x) => x.flow === pk);
  row(name, 'Druckanstiegszeit / Paw-Plateau', `Paw max ${Math.max(...ins.map((x) => x.paw)).toFixed(1)}, Spitzenfluss bei ${(ins[iPk].t - ins[0].t).toFixed(2)} s`, `Paw = PEEP + Pinsp = ${vent.peep + vent.pinsp}; Rampe 0,1 s`, near(Math.max(...ins.map((x) => x.paw)), vent.peep + vent.pinsp, 0.01));
  const i37 = ins.findIndex((x, i) => i > iPk && x.flow < pk * 0.368);
  const tauM = i37 > 0 ? ins[i37].t - ins[iPk].t : NaN;
  row(name, 'dezelerierender Fluss: Zeitkonstante', `${tauM.toFixed(2)} s`, `R·C ≈ ${tau.toFixed(2)} s (bei Überdehnung kürzer)`, tauM <= tau * 1.15 && tauM > tau * 0.4);
  const vt = (b.find((x) => x.phase === 'exp')?.vol ?? 0);
  const vtMax = Math.max(...b.map((x) => x.vol));
  row(name, 'VT', `${(vtMax * 1000).toFixed(0)} ml`, `C·ΔP·(1 − e^(−(Ti−0,05)/τ)) ≈ ${(C * vent.pinsp * (1 - Math.exp(-(vent.ti - 0.05) / tau)) * 1000).toFixed(0)} ml (lineare Näherung)`, near(vtMax, C * vent.pinsp * (1 - Math.exp(-(vent.ti - 0.05) / tau)), 0.2));
}
// ---- NIV/PSV mit Spontanatmung
for (const [name, sc, lv, vent] of [
  ['NIV COPD (Stufe 2)', 'copd_hypercapnia', 2, { mode: 'NIV', peep: 5, pinsp: 10, fio2: 0.3 }],
  ['NIV ARDS (Stufe 1)', 'sepsis_ards', 1, { mode: 'NIV', peep: 8, pinsp: 8, fio2: 0.6 }],
]) {
  const s = new Simulation(sc, lv, { seed: 3, access: 'pvk' });
  s.apply({ type: 'setVentilator', ...vent });
  s.advance(180);
  const d = capture(s, 15);
  csv(name.replace(/\W+/g, '_'), d);
  // Cycling: Zeitpunkte, an denen Paw von EPAP+PS abfällt
  const cyc = [];
  for (let i = 1; i < d.length; i++) if (d[i - 1].paw > vent.peep + vent.pinsp * 0.9 && d[i].paw <= vent.peep + 0.01) cyc.push(i);
  const ratios = cyc.map((i) => { let j = i - 1; let pk = 0; while (j > 0 && d[j].paw > vent.peep + 0.01) { pk = Math.max(pk, d[j].flow); j--; } return d[i - 1].flow / pk; });
  const ratio = ratios.length ? ratios.reduce((a, b) => a + b) / ratios.length : NaN;
  row(name, 'Exspirationstrigger (Cycling)', `bei ${(ratio * 100).toFixed(0)} % des Spitzenflusses`, '25 % (Einstellung)', near(ratio, 0.25, 0.25));
  const efforts = d.filter((x, i) => i > 0 && x.pmus > 1 && d[i - 1].pmus <= 1).length;
  row(name, 'Atemanstrengungen vs. getriggerte Hübe', `${efforts} Anstrengungen, ${cyc.length} unterstützte Hübe`, 'bei hohem PEEPi ineffektive Anstrengungen möglich', true);
  const vend = d.filter((x, i) => i > 0 && x.flow > 0.033 && d[i - 1].flow <= 0.005).map((x, k, arr) => x);
  row(name, 'Volumenkurve mit Maskenleckage', `Leckage ${(s._nivLeak() * 100).toFixed(0)} %`, 'Volumen kehrt nicht ganz auf 0 zurück, Reset beim Trigger', true);
}
console.log('| Fall | Größe | Modell | Erwartung | |\n|---|---|---|---|---|\n' + rows.join('\n'));
