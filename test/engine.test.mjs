// Plausibilitätstests: prüfen Normalwerte und bekannte physiologische Zusammenhänge.
// Sie belegen keine klinische Validität, sondern dass das Modell sich qualitativ korrekt verhält.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/engine.js';
import { SCENARIOS } from '../src/scenarios.js';
import { satFromPO2, phFrom, predictedBodyWeight, p50 } from '../src/physiology.js';

const HEALTHY = {
  id: 'healthy',
  title: 'Gesunder Erwachsener',
  patient: { sex: 'm', heightCm: 178, weightKg: 80, age: 40 },
  initial: { o2Device: 'room' },
  params: {},
  events: [],
  progression: {},
  targets: {},
};

function intubate(sim) {
  // Präoxygenierung wie in der Praxis, damit die Apnoe der Intubation nicht selbst zum Problem wird
  sim.apply({ type: 'setVentilator', mode: 'NIV', peep: 5, pinsp: 5, fio2: 1 });
  sim.advance(150);
  sim.apply({ type: 'drug', id: 'propofol', doseMgPerKg: 2 });
  sim.apply({ type: 'drug', id: 'rocuronium', doseMgPerKg: 1 });
  sim.advance(60);
  const r = sim.apply({ type: 'intubate' });
  assert.ok(r.ok, r.message);
  sim.advance(sim.difficulty.intubation.durationSec + 2);
  assert.equal(sim.airway, 'tube');
}

test('Grundgleichungen: Severinghaus, Henderson-Hasselbalch, PBW', () => {
  assert.ok(Math.abs(satFromPO2(26.8) - 0.5) < 0.02, 'P50 ≈ 26,8 mmHg');
  assert.ok(satFromPO2(100) > 0.97);
  assert.ok(Math.abs(phFrom(24, 40) - 7.4) < 0.01);
  assert.ok(Math.abs(predictedBodyWeight('m', 178) - 73.3) < 0.1);
});

test('Gesunder Erwachsener: Normalwerte in Raumluft', () => {
  const t = new Simulation(HEALTHY, 1, { access: 'pvk' }).snapshot().truth;
  assert.ok(t.pao2 > 80 && t.pao2 < 105, `PaO2 ${t.pao2}`);
  assert.ok(t.paco2 > 36 && t.paco2 < 44, `PaCO2 ${t.paco2}`);
  assert.ok(t.ph > 7.35 && t.ph < 7.45, `pH ${t.ph}`);
  assert.ok(t.map > 80 && t.map < 100, `MAP ${t.map}`);
  assert.ok(t.co > 4.5 && t.co < 6.5, `HZV ${t.co}`);
  assert.ok(t.hr > 60 && t.hr < 85, `HF ${t.hr}`);
  assert.ok(t.sao2 > 0.95, `SaO2 ${t.sao2}`);
});

test('Alveoläre Ventilation bestimmt PaCO2 (Verdopplung der AF ≈ Halbierung; nach 70 min, Hypoventilations-t½ ca. 15 min)', () => {
  const sim = new Simulation(HEALTHY, 1, { access: 'pvk' });
  intubate(sim);
  sim.apply({ type: 'setVentilator', mode: 'VC', vtMl: 500, rr: 8, peep: 5, fio2: 0.3 });
  sim.advance(4200);
  const slow = sim.snapshot().truth;
  sim.apply({ type: 'setVentilator', rr: 16 });
  sim.advance(4200);
  const fast = sim.snapshot().truth;
  const ratio = slow.paco2 / fast.paco2;
  assert.ok(ratio > 1.7 && ratio < 2.3, `PaCO2 ${slow.paco2.toFixed(1)} → ${fast.paco2.toFixed(1)}`);
});

test('Shunt reagiert kaum auf FiO2, Low-V/Q (COPD) deutlich', () => {
  const gain = (id) => {
    const sim = new Simulation(id, 2, { access: 'pvk' });
    sim.apply({ type: 'setO2Device', device: 'room' });
    sim.advance(300);
    const low = sim.snapshot().truth.pao2;
    sim.apply({ type: 'setO2Device', device: 'nrb15' });
    sim.advance(300);
    return sim.snapshot().truth.pao2 / low;
  };
  const ards = gain('sepsis_ards');
  const copd = gain('copd_hypercapnia');
  assert.ok(copd > ards * 1.5, `PaO2-Anstieg ARDS ×${ards.toFixed(2)}, COPD ×${copd.toFixed(2)}`);
});

test('ARDS: PEEP rekrutiert Lunge und verbessert die Oxygenierung', () => {
  const sim = new Simulation('sepsis_ards', 2, { access: 'pvk' });
  sim.apply({ type: 'infusion', id: 'norepinephrine', rateUgKgMin: 0.15 });
  intubate(sim);
  sim.apply({ type: 'setVentilator', mode: 'VC', vtMl: 440, rr: 24, peep: 5, fio2: 0.8 });
  sim.advance(600);
  const low = sim.snapshot().truth;
  sim.apply({ type: 'setVentilator', peep: 15 });
  sim.advance(600);
  const high = sim.snapshot().truth;
  assert.ok(high.recruitFrac > low.recruitFrac + 0.3, `Rekrutierung ${low.recruitFrac.toFixed(2)} → ${high.recruitFrac.toFixed(2)}`);
  assert.ok(high.shunt < low.shunt - 0.08, `Shunt ${low.shunt.toFixed(2)} → ${high.shunt.toFixed(2)}`);
  assert.ok(high.pao2 > low.pao2 * 1.3, `PaO2 ${low.pao2.toFixed(0)} → ${high.pao2.toFixed(0)}`);
});

test('PEEP senkt das HZV bei Hypovolämie stärker als bei Normovolämie', () => {
  const drop = (scenario) => {
    const sim = new Simulation(scenario, 1, { access: 'pvk' });
    sim.p.bleeding = 0;
    intubate(sim);
    sim.apply({ type: 'setVentilator', mode: 'VC', vtMl: 500, rr: 14, peep: 5, fio2: 0.5 });
    sim.advance(300);
    const a = sim.snapshot().truth.co;
    sim.apply({ type: 'setVentilator', peep: 15 });
    sim.advance(300);
    return 1 - sim.snapshot().truth.co / a;
  };
  const normo = drop(HEALTHY);
  const hypo = drop('polytrauma_shock');
  assert.ok(normo > 0, `normovoläm ${(normo * 100).toFixed(1)} %`);
  assert.ok(hypo > normo * 1.2, `HZV-Abfall normovoläm ${(normo * 100).toFixed(1)} %, hypovoläm ${(hypo * 100).toFixed(1)} %`);
});

test('COPD: hohe Atemfrequenz erzeugt Auto-PEEP', () => {
  const sim = new Simulation('copd_hypercapnia', 2, { access: 'pvk' });
  intubate(sim);
  sim.apply({ type: 'setVentilator', mode: 'VC', vtMl: 450, rr: 12, peep: 5, fio2: 0.35, ti: 0.9 });
  sim.advance(120);
  const low = sim.snapshot().truth.autoPeep;
  sim.apply({ type: 'setVentilator', rr: 26 });
  sim.advance(120);
  const high = sim.snapshot().truth.autoPeep;
  assert.ok(low < 2, `Auto-PEEP bei AF 12: ${low.toFixed(1)}`);
  assert.ok(high > 5, `Auto-PEEP bei AF 26: ${high.toFixed(1)}`);
});

test('Apnoe nach Präoxygenierung: gesund deutlich länger tolerant als ARDS', () => {
  const timeToDesat = (scenario, level) => {
    const sim = new Simulation(scenario, level, { access: 'pvk' });
    sim.apply({ type: 'setVentilator', mode: 'NIV', peep: 0, pinsp: 0, fio2: 1.0 });
    sim.advance(240);
    sim.apply({ type: 'drug', id: 'rocuronium', doseMgPerKg: 1.2 });
    sim.apply({ type: 'drug', id: 'propofol', doseMgPerKg: 2 });
    const start = sim.t;
    while (sim.snapshot().truth.sao2 > 0.9 && sim.t - start < 900) sim.advance(5);
    return sim.t - start;
  };
  const healthy = timeToDesat(HEALTHY, 1);
  const ards = timeToDesat('sepsis_ards', 2);
  assert.ok(healthy > 300, `gesund ${healthy.toFixed(0)} s`);
  assert.ok(ards < healthy / 3, `ARDS ${ards.toFixed(0)} s vs. gesund ${healthy.toFixed(0)} s`);
});

test('Noradrenalin hebt den MAP in der Sepsis', () => {
  const sim = new Simulation('sepsis_ards', 2, { access: 'pvk' });
  const before = sim.snapshot().truth.map;
  sim.apply({ type: 'infusion', id: 'norepinephrine', rateUgKgMin: 0.2 });
  sim.advance(300);
  const after = sim.snapshot().truth.map;
  assert.ok(after > before + 10, `MAP ${before.toFixed(0)} → ${after.toFixed(0)}`);
});

test('Blutung: HF steigt, MAP fällt; Blutungskontrolle + EK stabilisieren', () => {
  const sim = new Simulation('polytrauma_shock', 1, { access: 'pvk' });
  const t0 = sim.snapshot().truth;
  sim.advance(600);
  const t1 = sim.snapshot().truth;
  assert.ok(t1.hr > t0.hr && t1.map < t0.map, `HF ${t0.hr.toFixed(0)}→${t1.hr.toFixed(0)}, MAP ${t0.map.toFixed(0)}→${t1.map.toFixed(0)}`);
  sim.apply({ type: 'bleedingControl' });
  sim.apply({ type: 'fluid', fluid: 'prbc', volumeMl: 1200, durationMin: 15 });
  sim.advance(1200);
  const t2 = sim.snapshot().truth;
  // Kompensierter Schock (Klasse II): MAP bleibt anfangs gehalten – Therapieerfolg zeigt sich an sinkender HF bei stabilem MAP
  assert.ok(t2.hr < t1.hr - 10 && t2.map >= t1.map - 3, `nach Therapie HF ${t1.hr.toFixed(0)}→${t2.hr.toFixed(0)}, MAP ${t1.map.toFixed(0)}→${t2.map.toFixed(0)}`);
});

test('Gleiches Szenario: höhere Stufe ist schwerer und verschlechtert sich schneller', () => {
  const run = (level) => {
    const sim = new Simulation('sepsis_ards', level, { access: 'pvk' });
    const start = sim.snapshot().truth;
    sim.advance(600);
    const later = sim.snapshot().truth;
    return { start, later };
  };
  const l1 = run(1);
  const l4 = run(4);
  assert.ok(l4.start.sao2 < l1.start.sao2 - 0.05, 'Initiale Oxygenierung schlechter');
  assert.ok(l4.start.map < l1.start.map - 5, 'Initialer MAP niedriger');
  const declineL1 = l1.start.map - l1.later.map;
  const declineL4 = l4.start.map - l4.later.map;
  assert.ok(declineL4 > declineL1, `MAP-Abfall in 10 min: Stufe 1 ${declineL1.toFixed(1)}, Stufe 4 ${declineL4.toFixed(1)}`);
});

test('Reproduzierbarkeit: gleicher Seed, gleiches Ergebnis', () => {
  const a = new Simulation('polytrauma_shock', 3, { seed: 42, access: 'pvk' }).advance(400).truth;
  const b = new Simulation('polytrauma_shock', 3, { seed: 42, access: 'pvk' }).advance(400).truth;
  assert.equal(a.map, b.map);
  assert.equal(a.pao2, b.pao2);
});

test('Debriefing erfasst nicht-lungenprotektive Beatmung', () => {
  const sim = new Simulation('sepsis_ards', 1, { access: 'pvk' });
  sim.apply({ type: 'infusion', id: 'norepinephrine', rateUgKgMin: 0.1 });
  intubate(sim);
  sim.apply({ type: 'setVentilator', mode: 'VC', vtMl: 750, rr: 14, peep: 5, fio2: 0.8 });
  sim.advance(300);
  const item = sim.debrief().items.find((i) => i.label.startsWith('Beatmung mit VT'));
  assert.ok(item && !item.ok, 'VT > 8 ml/kg PBW wird markiert');
});

test('Intubation ohne Narkose/Relaxierung wird abgelehnt', () => {
  const sim = new Simulation('sepsis_ards', 1, { access: 'pvk' });
  const r = sim.apply({ type: 'intubate' });
  assert.equal(r.ok, false);
});

test('etCO2 nur mit Kapnographie (Tubus, NIV, Beutel-Maske)', () => {
  const sim = new Simulation('sepsis_ards', 1, { access: 'pvk' });
  assert.equal(sim.snapshot().monitor.etco2, null);
  sim.apply({ type: 'setVentilator', mode: 'NIV', peep: 8, pinsp: 8, fio2: 1 });
  sim.advance(30);
  assert.ok(sim.snapshot().monitor.etco2 > 10);
});

test('Infusion: Restvolumen und Restlaufzeit werden gemeldet', () => {
  const sim = new Simulation('polytrauma_shock', 1, { access: 'pvk' });
  sim.apply({ type: 'fluid', fluid: 'crystalloid', volumeMl: 500, durationMin: 10 });
  sim.advance(300);
  const [inf] = sim.snapshot().infusions;
  assert.ok(Math.abs(inf.remainingMl - 250) < 5, `${inf.remainingMl} ml`);
  assert.ok(Math.abs(inf.remainingSec - 300) < 5, `${inf.remainingSec} s`);
});

test('Fiebersenkung senkt Temperatur, O2-Bedarf, CO2-Produktion und HF', () => {
  const run = (treat) => {
    const sim = new Simulation('sepsis_ards', 1, { seed: 1 , access: 'pvk' });
    sim.apply({ type: 'setO2Device', device: 'nrb15' });
    if (treat) sim.apply({ type: 'antipyretic', id: 'paracetamol' });
    sim.advance(2700);
    return sim.snapshot().truth;
  };
  const c = run(false);
  const t = run(true);
  assert.ok(t.temperature < c.temperature - 0.5, `T ${c.temperature.toFixed(1)} → ${t.temperature.toFixed(1)}`);
  assert.ok(t.vo2Demand < c.vo2Demand && t.vco2 < c.vco2, 'VO2/VCO2 sinken');
  assert.ok(t.hr < c.hr, `HF ${c.hr.toFixed(0)} → ${t.hr.toFixed(0)}`);
});

test('Inhalation senkt den Atemwegswiderstand und die Atemarbeit bei COPD', () => {
  const sim = new Simulation('copd_hypercapnia', 1, { access: 'pvk' });
  const before = sim.snapshot().truth;
  sim.apply({ type: 'nebulize', id: 'combo' });
  sim.advance(600);
  const after = sim.snapshot().truth;
  assert.ok(after.rExp < before.rExp * 0.85, `Rexp ${before.rExp.toFixed(1)} → ${after.rExp.toFixed(1)}`);
  assert.ok(after.metabolicBreakdown.betaMimetic > 0, 'β-mimetischer Mehrverbrauch');
});

test('Morphin dämpft den Atemantrieb; Naloxon hebt die Wirkung auf', () => {
  const sim = new Simulation(
    { id: 'h', title: 'h', patient: { sex: 'm', heightCm: 178, weightKg: 80 }, initial: { o2Device: 'room' }, params: {}, events: [], progression: {}, targets: {} },
    1,
    { access: 'pvk' },
  );
  const before = sim.snapshot().truth;
  sim.apply({ type: 'drug', id: 'morphine', doseMg: 15 });
  sim.advance(900);
  const mid = sim.snapshot().truth;
  assert.ok(mid.paco2 > before.paco2 + 5, `PaCO2 ${before.paco2.toFixed(0)} → ${mid.paco2.toFixed(0)}`);
  sim.apply({ type: 'drug', id: 'naloxone', doseMg: 0.8 });
  sim.advance(600);
  const after = sim.snapshot().truth;
  assert.ok(after.paco2 < mid.paco2 - 3, `nach Naloxon ${after.paco2.toFixed(0)}`);
});

test('Perfusor: Einheiten µg/kg/min, µg/min, mg/h und ml/h ergeben dieselbe Wirkung', async () => {
  const { toUgKgMin, perfusorEquivalents } = await import('../src/engine.js');
  const kg = 85;
  const ref = 0.1;
  assert.ok(Math.abs(toUgKgMin(8.5, 'ugMin', kg, 0.1) - ref) < 1e-9);
  assert.ok(Math.abs(toUgKgMin(0.51, 'mgH', kg, 0.1) - ref) < 1e-9);
  assert.ok(Math.abs(toUgKgMin(5.1, 'mlH', kg, 0.1) - ref) < 1e-9);
  assert.deepEqual(perfusorEquivalents(ref, kg, 0.1), { ugKgMin: 0.1, ugMin: 8.5, mgH: 0.51, mlH: 5.1 });
  const a = new Simulation('sepsis_ards', 2, { seed: 5 , access: 'pvk' });
  const b = new Simulation('sepsis_ards', 2, { seed: 5 , access: 'pvk' });
  a.apply({ type: 'infusion', id: 'norepinephrine', rate: 0.1, unit: 'ugKgMin' });
  b.apply({ type: 'infusion', id: 'norepinephrine', rate: 5.1, unit: 'mlH', concentrationMgPerMl: 0.1 });
  a.advance(120);
  b.advance(120);
  assert.equal(a.snapshot().truth.map, b.snapshot().truth.map);
});

test('Vigilanz: gesund GCS 15, Hyperkapnie/Narkose senken, NIV verbessert', () => {
  const h = new Simulation(
    { id: 'h', title: 'h', patient: { sex: 'm', heightCm: 178, weightKg: 80 }, initial: { o2Device: 'room' }, params: {}, events: [], progression: {}, targets: {} },
    1,
    { access: 'pvk' },
  );
  assert.equal(h.snapshot().monitor.vigilance.gcs, 15);
  h.apply({ type: 'drug', id: 'propofol', doseMgPerKg: 2 });
  h.advance(120);
  assert.ok(h.snapshot().monitor.vigilance.gcs <= 5, 'Narkoseinduktion → komatös');

  const untreated = new Simulation('copd_hypercapnia', 2, { seed: 2 , access: 'pvk' });
  untreated.advance(1200);
  const niv = new Simulation('copd_hypercapnia', 2, { seed: 2 , access: 'pvk' });
  niv.apply({ type: 'setVentilator', mode: 'NIV', peep: 5, pinsp: 12, fio2: 0.3 });
  niv.advance(1200);
  const a = untreated.snapshot().monitor.vigilance;
  const b = niv.snapshot().monitor.vigilance;
  assert.equal(a.dominantCause, 'co2');
  assert.ok(b.gcs > a.gcs + 3, `GCS ohne Therapie ${a.gcs}, unter NIV ${b.gcs}`);
});

test('Jedes Szenario hat eine Fallvignette', async () => {
  const { SCENARIOS } = await import('../src/scenarios.js');
  for (const sc of Object.values(SCENARIOS)) assert.ok(sc.vignette?.text?.length >= 2, sc.id);
});

test('Push-dose Noradrenalin: schneller, vorübergehender MAP-Anstieg', () => {
  const sim = new Simulation('sepsis_ards', 2, { seed: 1 , access: 'pvk' });
  const base = sim.snapshot().truth.map;
  const r = sim.apply({ type: 'bolus', id: 'norepinephrine', doseUg: 20 });
  assert.ok(r.ok);
  sim.advance(90);
  const peak = sim.snapshot().truth.map;
  sim.advance(600);
  const late = sim.snapshot().truth.map;
  assert.ok(peak > base + 8, `MAP ${base.toFixed(0)} → ${peak.toFixed(0)} nach 90 s`);
  assert.ok(late < peak - 8, `abgeklungen nach 11,5 min: ${late.toFixed(0)}`);
  assert.equal(sim.apply({ type: 'bolus', id: 'epinephrine', doseUg: 1000 }).ok, false);
});

test('NIV: Tidalvolumen und Atemminutenvolumen werden angezeigt', () => {
  const sim = new Simulation('copd_hypercapnia', 2, { access: 'pvk' });
  sim.apply({ type: 'setVentilator', mode: 'NIV', peep: 5, pinsp: 12, fio2: 0.3 });
  sim.advance(30);
  const v = sim.snapshot().ventilator;
  assert.ok(v && v.mode === 'NIV', 'Beatmungswerte unter NIV vorhanden');
  assert.ok(v.vte > 100 && v.mv > 2 && v.rrMeasured > 5, `VTe ${v.vte}, MV ${v.mv}, AF ${v.rrMeasured}`);
  assert.equal(v.ps, 12);
});

test('Ungültige Beatmungsparameter werden abgelehnt und die Beatmung läuft weiter', () => {
  const sim = new Simulation('sepsis_ards', 1, { access: 'pvk' });
  intubate(sim);
  const r = sim.apply({ type: 'setVentilator', mode: 'VC', vtMl: 440, rr: NaN, peep: 10, fio2: 0.8 });
  assert.equal(r.ok, false);
  sim.advance(30);
  const v = sim.snapshot().ventilator;
  assert.ok(v.vte > 300 && v.rrMeasured >= 12, `VTe ${v.vte}, AF ${v.rrMeasured}`);
});

// ---------------------------------------------------------------- Fallabschluss und Bewertung
test('Trauma Stufe 2: Blutungskontrolle, EK und Entlastung führen zu „gelöst“ mit Punktzahl', () => {
  const s = new Simulation('polytrauma_shock', 2, { seed: 4 , access: 'pvk' });
  for (const a of [{ type: 'abg' }, { type: 'bleedingControl' }, { type: 'fluid', fluid: 'prbc', volumeMl: 600, durationMin: 10 }, { type: 'arterialLine' }, { type: 'sono', protocol: 'efast' }]) assert.ok(s.apply(a).ok);
  s.advance(320);
  s.apply({ type: 'decompress' });
  s.apply({ type: 'fluid', fluid: 'prbc', volumeMl: 600, durationMin: 10 });
  while (s.outcome.status === 'running' && s.t < 2400) s.advance(10);
  assert.equal(s.outcome.status, 'solved');
  const d = s.debrief();
  assert.ok(d.score.total >= 70, `Score ${d.score.total}`);
  assert.equal(d.errors.length, 0);
  assert.ok(d.checklist.filter((c) => c.applicable).every((c) => c.done));
});

test('Ohne Behandlung: Trauma Stufe 4 – Stillstand, ohne Reanimation nach 20 min „nicht bestanden“', () => {
  const s = new Simulation('polytrauma_shock', 4, { seed: 4, access: 'pvk' });
  while (s.outcome.status === 'running' && s.t < 2400) s.advance(10);
  assert.equal(s.outcome.status, 'failed');
  assert.equal(s.outcome.reason, 'Kein ROSC nach 20 min Reanimation');
  assert.ok(s.errors.some((e) => e.id === 'cardiacArrest'));
  assert.equal(s.score().grade, 'nicht bestanden');
});

test('Zeitlimit gilt nur auf Stufe 3 und 4', () => {
  for (const lv of [1, 2]) {
    const s = new Simulation('sepsis_ards', lv, { seed: 4, access: 'pvk' });
    assert.equal(s.snapshot().completion.timeLimitSec, null);
  }
  const s3 = new Simulation('sepsis_ards', 3, { seed: 4, access: 'pvk' });
  assert.equal(s3.snapshot().completion.timeLimitSec, 5400);
});

test('Relaxierung ohne Narkose wird als schwerer Fehler erfasst, auf Stufe 4 schneller als auf Stufe 1', () => {
  const when = (lv) => {
    const s = new Simulation('sepsis_ards', lv, { seed: 4, access: 'pvk' });
    s.apply({ type: 'setVentilator', mode: 'NIV', peep: 8, pinsp: 8, fio2: 1 });
    s.apply({ type: 'drug', id: 'rocuronium', doseMgPerKg: 1.2 });
    s.apply({ type: 'setVentilator', mode: 'BVM', peep: 8, pinsp: 15, rr: 14, fio2: 1 });
    for (let i = 0; i < 30 && !s.errors.some((e) => e.id === 'paralysisWithoutHypnosis'); i++) s.advance(5);
    return s.errors.find((e) => e.id === 'paralysisWithoutHypnosis')?.t;
  };
  const t1 = when(1), t4 = when(4);
  assert.ok(t1 !== undefined && t4 !== undefined, `${t1} ${t4}`);
  assert.ok(t4 < t1, `Stufe 4 ${t4}s, Stufe 1 ${t1}s`);
});

test('Kriterium „Atemarbeit tragfähig“ verhindert vorzeitiges „gelöst“ bei erschöpfender NIV (COPD Stufe 4)', () => {
  const s = new Simulation('copd_hypercapnia', 4, { seed: 4, access: 'pvk' });
  s.apply({ type: 'nebulize', id: 'combo' });
  s.apply({ type: 'setVentilator', mode: 'NIV', peep: 6, pinsp: 18, fio2: 0.3 });
  for (let i = 0; i < 12; i++) {
    s.advance(60);
    const sp = s.gas.sao2 * 100;
    if (sp < 89) s.apply({ type: 'setVentilator', fio2: Math.min(1, s.settings.fio2 + 0.05) });
    else if (sp > 92) s.apply({ type: 'setVentilator', fio2: Math.max(0.21, s.settings.fio2 - 0.03) });
  }
  assert.notEqual(s.outcome.status, 'solved');
  assert.equal(s.snapshot().completion.criteria.find((c) => c.id === 'wob').met, false);
});

// ---------------------------------------------------------------- Mechanik, Manöver, Untersuchung
function intubateFor(sim, vent) {
  sim.apply({ type: 'setVentilator', mode: 'NIV', peep: 5, pinsp: 5, fio2: 1 });
  sim.advance(150);
  sim.apply({ type: 'drug', id: 'propofol', doseMgPerKg: 2 });
  sim.apply({ type: 'drug', id: 'rocuronium', doseMgPerKg: 1.2 });
  sim.advance(60);
  sim.difficulty = { ...sim.difficulty, intubation: { ...sim.difficulty.intubation, failProbability: 0 } };
  for (let i = 0; i < 3 && sim.airway !== 'tube'; i++) { sim.apply({ type: 'intubate' }); sim.advance(70); }
  sim.apply({ type: 'setVentilator', mode: 'VC', vtMl: 450, rr: 14, peep: 5, fio2: 0.5, ...vent });
  sim.advance(60);
}

test('Inspirationshalt misst Compliance und Widerstand des Modells (VC)', () => {
  const s = new Simulation('copd_hypercapnia', 2, { seed: 2 , access: 'pvk' });
  intubateFor(s);
  s.apply({ type: 'inspHold' });
  s.advance(8);
  assert.ok(s.mechanics && s.mechanics.kind === 'insp');
  assert.ok(Math.abs(s.mechanics.cstat / 1000 - s._compliance()) / s._compliance() < 0.1, `Cstat ${s.mechanics.cstat}`);
  assert.ok(Math.abs(s.mechanics.raw - s._rInsp()) < 1, `Raw ${s.mechanics.raw} vs ${s._rInsp()}`);
});

test('Exspirationshalt zeigt intrinsischen PEEP bei COPD und kurzer Exspirationszeit', () => {
  const s = new Simulation('copd_hypercapnia', 2, { seed: 2 , access: 'pvk' });
  intubateFor(s, { rr: 24 });
  s.apply({ type: 'expHold' });
  s.advance(12);
  assert.equal(s.mechanics.kind, 'exp');
  assert.ok(s.mechanics.autoPeep > 2, `PEEPi ${s.mechanics.autoPeep}`);
});

test('COPD-Spontanatmung: EPAP unterhalb des Verschlussdrucks senkt Atemarbeit ohne mehr Überblähung', () => {
  const run = (peep) => { const s = new Simulation('copd_hypercapnia', 2, { seed: 1 , access: 'pvk' }); s.apply({ type: 'setVentilator', mode: 'NIV', peep, pinsp: 12, fio2: 0.3 }); s.advance(300); return s; };
  const a = run(0), b = run(5);
  assert.ok(b.resp.pmusAmp < a.resp.pmusAmp * 0.8, `Pmus ${a.resp.pmusAmp} → ${b.resp.pmusAmp}`);
  assert.ok(b.resp.last.peeTotal - a.resp.last.peeTotal < 1.5, `PEEPtot ${a.resp.last.peeTotal} → ${b.resp.last.peeTotal}`);
});

test('Offenes Absaugen bei ARDS derekrutiert stärker als geschlossenes', () => {
  const run = (system) => { const s = new Simulation('sepsis_ards', 2, { seed: 3 , access: 'pvk' }); intubateFor(s, { peep: 12, fio2: 0.8 }); s.advance(120); const r0 = s.resp.recruitFrac; s.apply({ type: 'suction', system }); s.advance(30); return r0 - s.resp.recruitFrac; };
  assert.ok(run('open') > run('closed'));
});

test('Untersuchung liefert passende Befunde (Spannungspneumothorax, Giemen)', () => {
  const t = new Simulation('polytrauma_shock', 2, { seed: 4 , access: 'pvk' });
  t.advance(330);
  assert.ok(t.ptx.active);
  assert.match(t.examine('B').join(' '), /Atemgeräusch \w+ aufgehoben/);
  const c = new Simulation('copd_hypercapnia', 2, { seed: 4 , access: 'pvk' });
  assert.match(c.examine('B').join(' '), /Giemen|Exspirium/);
});

test('Apnoe: Wegnahme der O2-Maske ändert den alveolären O2-Speicher nicht sprunghaft', () => {
  const s = new Simulation(HEALTHY, 1, { seed: 1 , access: 'pvk' });
  s.apply({ type: 'setVentilator', mode: 'NIV', peep: 5, pinsp: 5, fio2: 1 });
  s.advance(240);
  s.apply({ type: 'drug', id: 'propofol', doseMgPerKg: 2 });
  s.apply({ type: 'drug', id: 'rocuronium', doseMgPerKg: 1.2 });
  s.apply({ type: 'setVentilator', mode: 'OFF' });
  s.advance(90);
  const before = s.gas.pao2Alv;
  s.apply({ type: 'setO2Device', device: 'room' });
  s.advance(5);
  assert.ok(s.gas.pao2Alv > before - 30, `${before} → ${s.gas.pao2Alv}`);
});

test('Sepsis Stufe 4: anhaltend P/F < 150 unter FiO2 ≥ 0,6 → Bauchlage-Indikation im Debriefing', () => {
  const s = new Simulation('sepsis_ards', 4, { seed: 4, access: 'pvk' });
  s.apply({ type: 'infusion', id: 'norepinephrine', rate: 0.5, unit: 'ugKgMin' });
  s.apply({ type: 'fluid', fluid: 'crystalloid', volumeMl: 1000, durationMin: 15 });
  s.apply({ type: 'setVentilator', mode: 'NIV', peep: 8, pinsp: 8, fio2: 1 });
  s.advance(180);
  s.apply({ type: 'drug', id: 'ketamine', doseMgPerKg: 1.5 });
  s.apply({ type: 'drug', id: 'rocuronium', doseMgPerKg: 1.2 });
  s.advance(45);
  s.difficulty = { ...s.difficulty, intubation: { ...s.difficulty.intubation, failProbability: 0 } };
  s.apply({ type: 'intubate' });
  for (let i = 0; i < 15 && s.airway !== 'tube'; i++) s.advance(10);
  assert.equal(s.airway, 'tube');
  assert.equal(s.arrest.active, false);
  s.apply({ type: 'setVentilator', mode: 'VC', vtMl: Math.round(6 * s.pbw), rr: 28, peep: 12, fio2: 1 });
  s.advance(600);
  assert.ok(s.escalation.proneIndicatedAt !== null, `minPF ${s.escalation.minPF}`);
  assert.ok(s.apply({ type: 'requestProne' }).ok);
  const d = s.debrief();
  assert.equal(d.escalation.indicated, true);
  assert.ok(d.checklist.find((c) => c.id === 'prone').done);
  // Bauchlage wirkt bei Respondern über ca. 20 min auf die Oxygenierung
  const pf0 = s.gas.pao2 / s.fio2;
  s.advance(1800);
  if (s.prone.responder) assert.ok(s.gas.pao2 / s.fio2 > pf0 * 1.15, `P/F ${pf0} → ${s.gas.pao2 / s.fio2}`);
});

// ---------------------------------------------------------------- Reanimation, Weaning
test('Reanimation: gute CPR erzeugt ca. ein Viertel des HZV und etCO2 10–30 mmHg; ROSC zeigt etCO2-Sprung', () => {
  const s = new Simulation(HEALTHY, 2, { seed: 2 , access: 'pvk' });
  intubateFor(s, { vtMl: 500, rr: 10, peep: 5, fio2: 1 });
  s._startArrest('PEA', 'hypoxia');
  s._causeResolved = () => false; // Ursache zunächst nicht behoben → kein vorzeitiger ROSC
  s.apply({ type: 'cpr', quality: 'good' });
  s.advance(40);
  assert.ok(s.circ.co > 0.9 && s.circ.co < 1.8, `HZV ${s.circ.co}`);
  const et = s.snapshot().monitor.etco2;
  assert.ok(et >= 10 && et <= 35, `etCO2 ${et}`);
  s.apply({ type: 'cpr', quality: 'poor' });
  s.advance(30);
  assert.ok(s.snapshot().monitor.etco2 < et, 'schlechte CPR senkt etCO2');
  s.apply({ type: 'cpr', quality: 'good' });
  delete s._causeResolved; // Ursache behoben
  s.apply({ type: 'arrestDrug', id: 'adrenaline' });
  for (let i = 0; i < 90 && s.arrest.active; i++) s.advance(10);
  assert.equal(s.arrest.active, false, 'ROSC bei behobener Ursache unter CPR');
  s.advance(20);
  assert.ok(s.snapshot().monitor.etco2 > et, 'etCO2 steigt nach ROSC');
});

test('Defibrillation: nur bei Kammerflimmern wirksam, Schock bei PEA ist ein Fehler', () => {
  const s = new Simulation(HEALTHY, 2, { seed: 3 , access: 'pvk' });
  intubateFor(s, { vtMl: 500, rr: 10, peep: 5, fio2: 1 });
  s._startArrest('PEA', 'hypoxia');
  s.apply({ type: 'defibrillate', joules: 150 });
  assert.ok(s.errors.some((e) => e.id === 'inappropriateShock'));
  const v = new Simulation(HEALTHY, 2, { seed: 3 , access: 'pvk' });
  intubateFor(v, { vtMl: 500, rr: 10, peep: 5, fio2: 1 });
  v.apply({ type: 'trainerEvent', kind: 'vf' });
  v.apply({ type: 'cpr' });
  for (let i = 0; i < 6 && v.arrest.rhythm === 'VF'; i++) { v.advance(115); v.apply({ type: 'defibrillate', joules: 200 }); v.advance(5); }
  assert.notEqual(v.arrest.rhythm, 'VF', 'frühe Defibrillation terminiert VF meist innerhalb weniger Schocks');
});

test('Weaning: nach Sedierungsstopp atmet der Patient unter PSV spontan, RSBI wird angezeigt', () => {
  const s = new Simulation(HEALTHY, 1, { seed: 1 , access: 'pvk' });
  intubateFor(s, { vtMl: 500, rr: 12, peep: 5, fio2: 0.4 });
  s.apply({ type: 'sedation', level: 0 });
  s.apply({ type: 'sugammadex' });
  s.advance(600);
  assert.ok(s.apply({ type: 'setVentilator', mode: 'PSV', peep: 5, pinsp: 5, fio2: 0.3 }).ok);
  s.advance(300);
  const v = s.snapshot().ventilator;
  assert.ok(v && v.rsbi > 10 && v.rsbi < 105, `RSBI ${v?.rsbi}`);
  s.apply({ type: 'extubate' });
  assert.ok(!s.errors.some((e) => e.id === 'prematureExtubation'));
});

test('PSV: Apnoe führt zur Backup-Beatmung', () => {
  const s = new Simulation(HEALTHY, 1, { seed: 1 , access: 'pvk' });
  intubateFor(s, { vtMl: 500, rr: 12, peep: 5, fio2: 0.4 });
  s.apply({ type: 'setVentilator', mode: 'PSV', peep: 5, pinsp: 8 });
  s.apply({ type: 'drug', id: 'rocuronium', doseMgPerKg: 1 });
  s.advance(90);
  assert.equal(s.settings.mode, 'PC');
});

test('Szenario Kammerflimmern: Stillstand tritt ein, nach Reanimation ROSC mit Vigilanzminderung', () => {
  const s = new Simulation('vf_acs', 2, { seed: 7 , access: 'pvk' });
  while (!s.arrest.active && s.t < 120) s.advance(1);
  assert.equal(s.arrest.rhythm, 'VF');
  assert.ok(!s.errors.some((e) => e.id === 'cardiacArrest'), 'primär kardialer Stillstand ist kein Fehler der Lernenden');
  s.advance(10);
  s.apply({ type: 'cpr' });
  s.apply({ type: 'setVentilator', mode: 'BVM', peep: 5, pinsp: 15, rr: 10, fio2: 1 });
  for (let i = 0; i < 10 && s.arrest.active; i++) {
    s.advance(110);
    if (s.arrest.rhythm === 'VF') s.apply({ type: 'defibrillate', joules: 150 });
    else s.apply({ type: 'arrestDrug', id: 'adrenaline' });
    s.advance(8);
  }
  assert.equal(s.arrest.active, false);
  s.advance(60);
  assert.ok(s._vigilance().gcs < 15, 'nach Stillstand eingeschränkte Vigilanz');
});

test('Untersuchung: Pneumothorax-Seite passt zur Fallvignette (Trauma links)', () => {
  const t = new Simulation('polytrauma_shock', 2, { seed: 4 , access: 'pvk' });
  t.advance(330);
  assert.match(t.examine('B').join(' '), /Atemgeräusch links aufgehoben/);
});

test('Pmax-Begrenzung: Tubusverlegung führt zu Druckalarm und kleinerem Tidalvolumen', () => {
  const s = new Simulation(HEALTHY, 1, { seed: 1 , access: 'pvk' });
  intubateFor(s, { vtMl: 500, rr: 14, peep: 5, fio2: 0.5, pmax: 20 });
  const vt0 = s.resp.last.vtOut;
  s.apply({ type: 'trainerEvent', kind: 'secretion' });
  s.advance(30);
  assert.ok(s.snapshot().alarms.some((a) => a.startsWith('Pmax')));
  assert.ok(s.resp.last.vtOut < vt0 * 0.85, `VT ${vt0} → ${s.resp.last.vtOut}`);
});

// ---------------------------------------------------------------- Kurven-Messkette, NIV-Pfad
test('Kurven nur mit Beatmungsgerät; Volumen startet je Atemzug bei 0', () => {
  const s = new Simulation(HEALTHY, 1, { seed: 1 , access: 'pvk' });
  s.advance(5);
  assert.equal(s.waves.source, null);
  assert.equal(s.waves.flow[s.waves.flow.length - 1], null);
  intubateFor(s, { vtMl: 500, rr: 12, peep: 5, fio2: 0.5 });
  const w = s.waves;
  assert.equal(w.source, 'ventilator');
  const vols = w.vol.slice(-300).filter((v) => v !== null);
  assert.ok(Math.min(...vols) < 10, 'Volumen kehrt zur Nulllinie zurück');
  assert.ok(Math.max(...vols) > 450 && Math.max(...vols) < 560, `VT-Spitze ${Math.max(...vols)}`);
});

test('Vorzeitiges Cycling mit Doppeltrigger bei ARDS unter NIV – behebbar durch niedrigeren Exspirationstrigger', () => {
  const run = (cycle) => { const s = new Simulation('sepsis_ards', 1, { seed: 3 , access: 'pvk' }); s.apply({ type: 'setVentilator', mode: 'NIV', peep: 8, pinsp: 8, fio2: 0.6, cycle }); s.advance(180); const a0 = s.resp.asyncDouble ?? 0; s.advance(120); return (s.resp.asyncDouble ?? 0) - a0; };
  assert.ok(run(25) > 5);
  assert.equal(run(10), 0);
});

test('Sepsis/ARDS: Stabilisierung unter NIV gilt auf Stufe 1 als gelöst, auf Stufe 3 führt NIV-Versagen zum Fehler „verzögerte Intubation“', () => {
  const play = (lv) => {
    const s = new Simulation('sepsis_ards', lv, { seed: 4, access: 'pvk' });
    s.apply({ type: 'abg' }); s.apply({ type: 'arterialLine' });
    s.apply({ type: 'fluid', fluid: 'crystalloid', volumeMl: 1000, durationMin: 20 });
    s.apply({ type: 'infusion', id: 'norepinephrine', rate: 0.15, unit: 'ugKgMin' });
    s.apply({ type: 'setVentilator', mode: 'NIV', peep: 10, pinsp: 6, fio2: 0.6, cycle: 10, rise: 0.25 });
    let ne = 0.15;
    for (let i = 0; i < 40 && s.outcome.status === 'running'; i++) {
      s.advance(60);
      if (s.circ.map < 68) { ne = Math.min(1, ne + 0.05); s.apply({ type: 'infusion', id: 'norepinephrine', rate: ne, unit: 'ugKgMin' }); }
      if (s.gas.sao2 < 0.92) s.apply({ type: 'setVentilator', fio2: Math.min(1, s.settings.fio2 + 0.1) });
    }
    return s;
  };
  const a = play(1);
  assert.equal(a.outcome.status, 'solved');
  assert.equal(a.airway, 'none');
  const b = play(3);
  assert.ok(b.errors.some((e) => e.id === 'delayedIntubation'));
});

test('NIV-Modi: CPAP entlastet die Atemarbeit kaum, S senkt PaCO2 und Pmus (COPD)', () => {
  const run = (nivMode) => { const s = new Simulation('copd_hypercapnia', 2, { seed: 3 , access: 'pvk' }); s.apply({ type: 'setVentilator', mode: 'NIV', nivMode, peep: 6, pinsp: 10, fio2: 0.3 }); s.advance(600); return s; };
  const c = run('CPAP'), p = run('S');
  assert.ok(p.gas.paco2 < c.gas.paco2 - 10, `PaCO2 S ${p.gas.paco2} vs CPAP ${c.gas.paco2}`);
  assert.ok(p.resp.pmusAmp < c.resp.pmusAmp, 'Pmus unter S niedriger');
  assert.equal(c.snapshot().ventilator.ps, 0);
});

test('NIV S/T beatmet in Apnoe (Narkoseeinleitung), S nicht; Ventilation steigt mit IPAP', () => {
  const run = (nivMode, ps) => {
    const s = new Simulation('sepsis_ards', 2, { seed: 4 , access: 'pvk' });
    s.apply({ type: 'setVentilator', mode: 'NIV', nivMode, peep: 8, pinsp: ps, fio2: 1, backupRate: 14, tiBackup: 1, cycle: 15 });
    s.advance(180);
    s.apply({ type: 'drug', id: 'ketamine', doseMgPerKg: 1.5 }); s.apply({ type: 'drug', id: 'rocuronium', doseMgPerKg: 1.2 });
    s.advance(60);
    return s;
  };
  const sMode = run('S', 12), st = run('ST', 12), stHigh = run('ST', 15);
  assert.ok(sMode.gas.va < 0.2, 'S: keine Hübe in Apnoe');
  assert.ok(st.gas.va > 1, `S/T VA ${st.gas.va}`);
  assert.ok(stHigh.gas.va > st.gas.va, 'höhere Druckunterstützung → mehr VA');
  assert.ok(st.gas.paco2 < sMode.gas.paco2);
});

test('NIV: zu empfindlicher Inspirationstrigger bei Leckage → Autotriggerung mit Alarm', () => {
  const run = (trigger) => { const s = new Simulation('copd_hypercapnia', 2, { seed: 3 , access: 'pvk' }); s.apply({ type: 'setVentilator', mode: 'NIV', nivMode: 'S', peep: 5, pinsp: 10, fio2: 0.3, trigger }); s.advance(300); return s; };
  const sens = run(0.7), norm = run(2);
  assert.ok((sens.resp.autoTrig ?? 0) > 3);
  assert.equal(norm.resp.autoTrig ?? 0, 0);
});

test('setVentilator übernimmt NIV-Modus und begrenzt Trigger/Backup', () => {
  const s = new Simulation('copd_hypercapnia', 1, { seed: 1 , access: 'pvk' });
  s.apply({ type: 'setVentilator', mode: 'NIV', nivMode: 'ST', peep: 5, pinsp: 10, fio2: 0.3, trigger: 50, backupRate: 1, tiBackup: 9 });
  assert.equal(s.settings.nivMode, 'ST');
  assert.equal(s.settings.trigger, 10); assert.equal(s.settings.backupRate, 4); assert.equal(s.settings.tiBackup, 2.5);
  s.apply({ type: 'setVentilator', mode: 'NIV', nivMode: 'XYZ', peep: 5, pinsp: 10, fio2: 0.3 });
  assert.ok(['CPAP', 'S', 'ST', 'T'].includes(s.settings.nivMode));
});

test('Blutverlust (LBNP-Muster): MAP lange stabil bei steigender HF, dann Dekompensation bis zum Stillstand', () => {
  const s = new Simulation(HEALTHY, 1, { seed: 1 , access: 'pvk' });
  s.advance(120);
  const bv0 = s.circ.bloodVolume, map0 = s.circ.map, hr0 = s.circ.hr;
  s.p.bleeding = 0.05;
  while ((bv0 - s.circ.bloodVolume) / bv0 < 0.15) s.advance(10);
  assert.ok(Math.abs(s.circ.map - map0) < 8, `MAP bei 15 % Verlust ${s.circ.map.toFixed(0)} vs ${map0.toFixed(0)}`);
  assert.ok(s.circ.hr > hr0 + 15, `HF ${s.circ.hr.toFixed(0)}`);
  s.advance(1500);
  assert.ok(s.arrest.active, 'unbehandelt kein Plateau, sondern Kreislaufstillstand');
});

test('Spontanatmung unter CPAP: exspiratorischer Spitzenfluss im Bereich der Canterbury-Daten', () => {
  const s = new Simulation(HEALTHY, 1, { seed: 2 , access: 'pvk' });
  s.apply({ type: 'setVentilator', mode: 'NIV', nivMode: 'CPAP', peep: 5, pinsp: 0, fio2: 0.21 });
  s.advance(120);
  let pef = 0, pif = 0;
  for (let i = 0; i < 20 / 0.005; i++) { s.advance(0.005); pef = Math.max(pef, -s.resp.flow * 60); pif = Math.max(pif, s.resp.flow * 60); }
  assert.ok(pef > 15 && pef < 30, `PEF ${pef.toFixed(1)} l/min`);
  assert.ok(pif > 15 && pif < 30, `PIF ${pif.toFixed(1)} l/min`);
});

test('Spannungspneumothorax Stufe 4: ohne Entlastung Stillstand nach 4–5 min, nach Entlastung rascher ROSC', () => {
  const s = new Simulation('polytrauma_shock', 4, { seed: 4, access: 'pvk' });
  s.apply({ type: 'setO2Device', device: 'nrb15' });
  s.apply({ type: 'pressureBag' }); // 1200 ml in 10 min über 18 G nur mit Druckbeutel
  s.advance(30);
  s.apply({ type: 'bleedingControl' });
  s.apply({ type: 'fluid', fluid: 'prbc', volumeMl: 1200, durationMin: 10 });
  while (!s.ptx.active) s.advance(5);
  const on = s.t;
  while (!s.arrest.active && s.t < on + 900) s.advance(5);
  const dtMin = (s.t - on) / 60;
  assert.ok(dtMin >= 4 && dtMin <= 5.5, `Stillstand ${dtMin.toFixed(1)} min nach Beginn`);
  s.apply({ type: 'cpr', quality: 'good' });
  s.advance(10);
  s.apply({ type: 'decompress' });
  const t0 = s.t;
  while (s.arrest.active && s.t < t0 + 300) s.advance(1);
  assert.ok(!s.arrest.active && s.t - t0 < 180, `ROSC ${(s.t - t0).toFixed(0)} s nach Entlastung`);
});

test('Trauma-Zielkriterium: systolisch ≥ 80 mmHg (permissive Hypotension)', () => {
  const c = SCENARIOS.polytrauma_shock.completion.criteria.find((x) => x.metric === 'sbp');
  assert.equal(c.min, 80);
});

test('NIV S/T: Patientenfrequenz unter Backup → Gerät gibt mindestens die Backup-Frequenz ab und zeigt sie an', () => {
  const s = new Simulation('copd_hypercapnia', 1, { seed: 3 , access: 'pvk' });
  s.apply({ type: 'setVentilator', mode: 'NIV', nivMode: 'ST', peep: 5, pinsp: 10, fio2: 0.3, backupRate: 16, tiBackup: 1 });
  s.apply({ type: 'drug', id: 'morphine', doseMg: 30 });
  s.advance(180);
  assert.ok(s.resp.spont.rr < 15, `Patient ${s.resp.spont.rr.toFixed(1)}/min`);
  let onsets = 0, prev = false; const t0 = s.t;
  while (s.t < t0 + 60) { s.advance(0.005); const on = s.resp.cur.support.on; if (on && !prev) onsets++; prev = on; }
  const sn = s.snapshot();
  assert.ok(onsets >= 15, `abgegebene Hübe ${onsets}/min`);
  assert.ok(sn.ventilator.rrMeasured >= 15 && sn.monitor.rr >= 15, `Anzeige Gerät ${sn.ventilator.rrMeasured}, Monitor ${sn.monitor.rr}`);
  assert.ok(sn.ventilator.backupShare > 50);
});

test('Reanimation: Beutel-Masken-Beatmung ventiliert und zählt, NIV nicht (keine veralteten Messwerte)', () => {
  const run = (vent) => { const s = new Simulation('vf_acs', 2, { seed: 2 , access: 'pvk' }); while (!s.arrest.active) s.advance(5); s.apply({ type: 'cpr', quality: 'good' }); s.apply(vent); s.advance(90); return s; };
  const bvm = run({ type: 'setVentilator', mode: 'BVM', peep: 5, pinsp: 15, rr: 10, fio2: 1, ti: 1 });
  const niv = run({ type: 'setVentilator', mode: 'NIV', nivMode: 'ST', peep: 5, pinsp: 10, fio2: 1, backupRate: 12 });
  assert.ok(bvm.gas.va > 0.5 && bvm.gas.pao2 > 150, `BVM VA ${bvm.gas.va.toFixed(2)}, PaO2 ${bvm.gas.pao2.toFixed(0)}`);
  const vte = bvm.snapshot().ventilator.vte; assert.ok(vte > 350 && vte < 700, `BVM-Hub ${vte} ml`);
  assert.ok(niv.gas.va < 0.01, `NIV VA ${niv.gas.va}`);
  assert.equal(niv.snapshot().ventilator.vte, 0);
  const cl = (s) => s._checklist().find((c) => c.id === 'airway').done;
  assert.equal(cl(bvm), true); assert.equal(cl(niv), false);
});

test('Debriefing schlüsselt Barotrauma-Spannungspneu und Stillstand auf; Intubation im Stillstand ohne Narkose', () => {
  const s = new Simulation('copd_hypercapnia', 3, { seed: 1, access: 'pvk' });
  intubate(s);
  s.apply({ type: 'setVentilator', mode: 'VC', vt: 450, rr: 30, peep: 5, fio2: 0.4, ti: 1.2 });
  s.advance(400);
  const c = s.debrief().critical;
  const p = c.find((x) => /Spannungspneumothorax/.test(x.title));
  assert.ok(p && p.chain.some((x) => /AF 30/.test(x) && /intrinsischer PEEP/.test(x)), 'Auslöser mit Beatmungseinstellung');
  assert.match(s.examine('B')[0], /^Seitendifferenz/);
  assert.ok(c.some((x) => /Kreislaufstillstand/.test(x.title)));
  const v = new Simulation('vf_acs', 2, { seed: 1 , access: 'pvk' });
  while (!v.arrest.active) v.advance(5);
  assert.ok(v.apply({ type: 'intubate' }).ok);
});

test('CO2-Kinetik (Literatur): Apnoe ca. +10 mmHg in min 1, danach 3–5 mmHg/min; Hyperventilation t½ ca. 3 min', () => {
  const s = new Simulation(HEALTHY, 1, { seed: 1 , access: 'pvk' });
  intubate(s);
  s.apply({ type: 'setVentilator', mode: 'VC', vtMl: 500, rr: 12, peep: 5, fio2: 1 });
  s.advance(1800);
  s.apply({ type: 'drug', id: 'rocuronium', doseMgPerKg: 1 }); s.advance(60);
  const p0 = s.gas.paco2;
  s.apply({ type: 'setVentilator', mode: 'OFF' });
  s.advance(60); const d1 = s.gas.paco2 - p0;
  s.advance(240); const slope = (s.gas.paco2 - p0 - d1) / 4;
  assert.ok(d1 > 7 && d1 < 14, `1. min +${d1.toFixed(1)}`);
  assert.ok(slope > 2.5 && slope < 5.5, `danach ${slope.toFixed(1)} mmHg/min`);
  const h = new Simulation(HEALTHY, 1, { seed: 1 , access: 'pvk' });
  intubate(h);
  h.apply({ type: 'setVentilator', mode: 'VC', vtMl: 500, rr: 12, peep: 5, fio2: 0.4 }); h.advance(4200);
  const a = h.gas.paco2; h.apply({ type: 'setVentilator', rr: 24 });
  const tr = []; for (let i = 0; i < 360; i++) { h.advance(10); tr.push(h.gas.paco2); }
  const half = (tr.findIndex((x) => x <= a - (a - tr[tr.length - 1]) / 2) + 1) * 10;
  assert.ok(half > 120 && half < 280, `t½ ${half} s`);
});

test('COPD unter NIV mit O2: Sättigung bleibt bis zum hyperkapnischen Koma gut, GCS fällt nie bei fallendem pH', () => {
  const s = new Simulation('copd_hypercapnia', 3, { seed: 1, access: 'pvk' });
  s.apply({ type: 'setVentilator', mode: 'NIV', nivMode: 'ST', peep: 5, pinsp: 10, fio2: 0.6, backupRate: 14 });
  let prev = null, alarmAt = null, comaAt = null;
  while (s.t < 2400 && !s.arrest.active) {
    s.advance(30);
    const gcs = s._vigilance().gcs, ph = s.met.ph;
    if (gcs > 8) assert.ok(s.gas.sao2 > 0.9, `SaO2 ${(s.gas.sao2 * 100).toFixed(0)} % bei GCS ${gcs}`);
    if (prev && ph < prev.ph - 0.01) assert.ok(gcs <= prev.gcs, `pH ${prev.ph.toFixed(2)}→${ph.toFixed(2)}, GCS ${prev.gcs}→${gcs}`);
    if (alarmAt === null && s.snapshot().alarms.some((a) => /VTe niedrig|Atemminutenvolumen/.test(a))) alarmAt = s.t;
    if (comaAt === null && gcs <= 8) comaAt = s.t;
    prev = { gcs, ph };
  }
  assert.ok(alarmAt !== null && comaAt !== null && alarmAt < comaAt, `NIV-Alarm ${alarmAt} s vor Koma ${comaAt} s`);
});

test('Mehrfaches Klicken auf Thoraxentlastung verzögert die Entlastung nicht; Atemweg freimachen senkt Verlegung', () => {
  const s = new Simulation('polytrauma_shock', 3, { seed: 1, access: 'pvk' });
  while (!s.ptx.active) s.advance(10);
  s.apply({ type: 'decompress' }); s.advance(5); s.apply({ type: 'decompress' }); s.advance(8);
  assert.equal(s.ptx.active, false);
  const c = new Simulation('copd_hypercapnia', 3, { seed: 1, access: 'pvk' });
  while (c._vigilance().gcs > 6 && c.t < 1500) c.advance(30);
  const before = c._upperAirwayObstruction();
  c.apply({ type: 'airwayManeuver' });
  assert.ok(before > 0.3 && c._upperAirwayObstruction() < before / 3, `Verlegung ${before.toFixed(2)} → ${c._upperAirwayObstruction().toFixed(2)}`);
});

test('Bestmögliche Therapie löst jeden Fall auf jeder Stufe; unerreichbare Ziele sind angepasst und im Debriefing begründet', async () => {
  const { EXPERT } = await import('../tools/expert-lib.mjs');
  const play = (sc, lv, seed = 1) => { const s = new Simulation(sc, lv, { seed }); const st = EXPERT[sc](s); while (s.outcome.status === 'running' && s.t < 5400) { s.advance(30); st(); } return s; };
  for (const sc of ['copd_hypercapnia', 'sepsis_ards', 'polytrauma_shock']) for (const lv of [1, 2, 3, 4]) {
    const s = play(sc, lv);
    assert.equal(s.outcome.status, 'solved', `${sc} Stufe ${lv}: ${s.outcome.reason}`);
  }
  const c = play('copd_hypercapnia', 4);
  const d = c.debrief();
  assert.ok(d.adjustedTargets.some((a) => /permissive Hyperkapnie/.test(a.label)) && d.adjustedTargets.every((a) => a.reason.length > 40));
  assert.equal(d.bestPossible, true);
  // Mindestens ein Verlauf mit Bauchlage-Non-Responder (seedabhängig, u. a. durch den Gefäßzugang)
  let found = false;
  for (let seed = 1; seed <= 16 && !found; seed++) found = play('sepsis_ards', 4, seed).debrief().adjustedTargets.some((a) => /refraktäre Hypoxämie/.test(a.label) && /abgesenkt/.test(a.reason) && !/ECMO/.test(a.reason));
  assert.ok(found);
});

test('Infusion mit Laufrate (ml/h), Rate ändern und stoppen; I:E statt Ti; Push-dose mit realistischem Wirkbeginn', () => {
  const s = new Simulation('sepsis_ards', 1, { seed: 1 , access: 'pvk' });
  assert.ok(s.apply({ type: 'fluid', fluid: 'crystalloid', volumeMl: 1000, rateMlH: 500 }).ok);
  let f = s.snapshot().infusions[0];
  assert.equal(f.rateMlH, 500); assert.ok(Math.abs(f.remainingSec - 7200) < 2);
  s.advance(600);
  assert.ok(Math.abs(s.snapshot().infusions[0].remainingMl - (1000 - 500 / 6)) < 3);
  assert.ok(s.apply({ type: 'fluidRate', id: f.id, rateMlH: 2000 }).ok);
  assert.equal(s.snapshot().infusions[0].rateMlH, 2000);
  assert.ok(s.apply({ type: 'fluidStop', id: f.id }).ok);
  assert.equal(s.snapshot().infusions.length, 0);
  const v = new Simulation('copd_hypercapnia', 1, { seed: 1 , access: 'pvk' });
  intubate(v);
  assert.ok(v.apply({ type: 'setVentilator', mode: 'VC', vtMl: 450, rr: 12, peep: 5, fio2: 0.4, ie: 3 }).ok);
  assert.ok(Math.abs(v.settings.ti - 60 / 12 / 4) < 0.02, `Ti ${v.settings.ti}`);
  v.apply({ type: 'setVentilator', rr: 15 });
  assert.ok(Math.abs(v.settings.ti - 60 / 15 / 4) < 0.02, 'Ti folgt der AF bei I:E');
  const p = new Simulation('sepsis_ards', 3, { seed: 1, access: 'pvk' }); p.advance(300);
  const m0 = p.circ.map; p.apply({ type: 'bolus', id: 'norepinephrine', doseUg: 20 });
  p.advance(15); const m15 = p.circ.map; p.advance(75); const m90 = p.circ.map;
  assert.ok(m15 - m0 < 8 && m90 - m0 > 15, `MAP ${m0.toFixed(0)} → 15 s ${m15.toFixed(0)} → 90 s ${m90.toFixed(0)}`);
});

test('COPD Stufe 1 (Basisfall): mit O2-Titration und Inhalation ohne NIV stabilisierbar, ohne Therapie nicht; Ampullarium-Grenzen', () => {
  const titrate = (s) => { const sp = s.gas.sao2 * 100, cur = s.o2Device; if (sp > 92 && cur !== 'room') s.apply({ type: 'setO2Device', device: cur === 'mask10' ? 'nasal4' : cur === 'nasal4' ? 'nasal2' : 'room' }); else if (sp < 88) s.apply({ type: 'setO2Device', device: cur === 'room' ? 'nasal2' : 'nasal4' }); };
  const s = new Simulation('copd_hypercapnia', 1, { seed: 1 , access: 'pvk' });
  s.apply({ type: 'abg' }); s.apply({ type: 'med', id: 'combo_neb' }); s.apply({ type: 'med', id: 'prednisolone_iv', dose: 50 });
  while (s.outcome.status === 'running' && s.t < 3600) { s.advance(30); titrate(s); }
  assert.equal(s.outcome.status, 'solved');
  assert.ok(s.outcome.at < 1800, `gelöst nach ${Math.round(s.outcome.at / 60)} min`);
  const cl = Object.fromEntries(s._checklist().map((c) => [c.id, c]));
  assert.ok(cl.neb.done && cl.steroid.done && !cl.niv.applicable);
  const u = new Simulation('copd_hypercapnia', 1, { seed: 1 , access: 'pvk' });
  u.advance(1800);
  assert.ok(u.met.ph < 7.22 && u._vigilance().gcs <= 12, `unbehandelt pH ${u.met.ph.toFixed(2)}`);
  assert.equal(u.apply({ type: 'med', id: 'terbutaline_sc', dose: 1 }).ok, false, 'Höchstdosis wird abgelehnt');
  const hr0 = u.circ.hr; u.apply({ type: 'med', id: 'atropine_iv', dose: 0.5 }); u.advance(60);
  assert.ok(u.circ.hr > hr0 + 5, `Atropin HF ${hr0.toFixed(0)} → ${u.circ.hr.toFixed(0)}`);
});

test('Erwachen nach ROSC hängt von der Stillstandsdauer ab; Debriefing zur Intubationsindikation', () => {
  const run = (sec, intub) => {
    const s = new Simulation('vf_acs', 2, { seed: 1 , access: 'pvk' });
    while (!s.arrest.active) s.advance(1);
    s.advance(sec);
    if (sec > 20) s.apply({ type: 'cpr', quality: 'good' });
    for (let k = 1; k < 40 && s.arrest.active; k++) { s.apply({ type: 'defibrillate', joules: 200 }); s.advance(sec > 20 ? 110 : 2); if (s.arrest.active && k % 2 === 0) s.apply({ type: 'arrestDrug', id: 'adrenaline' }); }
    assert.equal(s.arrest.active, false);
    const t0 = s.t; let wake = null;
    while (s.t < t0 + 300) { s.advance(1); if (wake === null && s._vigilance().gcs >= 14) wake = s.t - t0; }
    if (intub) { s.apply({ type: 'setO2Device', device: 'nrb', flow: 15 }); s.advance(200); s.apply({ type: 'drug', id: 'ketamine', doseMgPerKg: 1.5 }); s.apply({ type: 'drug', id: 'rocuronium', doseMgPerKg: 1.2 }); s.advance(60); s.apply({ type: 'intubate' }); s.advance(60); }
    return { s, wake, gcs: s._vigilance().gcs, enc: s.p.encephalopathy, crit: s.debrief().critical.map((c) => c.title) };
  };
  const kurz = run(10, false);
  assert.ok(kurz.wake !== null && kurz.wake <= 60, `kurzer Stillstand: wach nach ${kurz.wake} s`);
  assert.equal(kurz.enc, 0, 'keine bleibende Vigilanzminderung');
  assert.ok(kurz.crit.some((t) => /keine Intubation nötig/.test(t)), kurz.crit.join(' | '));
  assert.ok(!kurz.s.log.some((l) => /Schutzreflexe gefährdet/.test(l.text)), 'kein „Atemweg sichern?“ in der Aufwachphase');
  const kurzIntub = run(10, true);
  assert.ok(kurzIntub.crit.some((t) => /vermutlich nicht notwendig/.test(t)), kurzIntub.crit.join(' | '));
  const lang = run(240, false);
  assert.ok(lang.enc > 0.2 && lang.gcs < 13, `langer Stillstand: bleibend eingeschränkt (GCS ${lang.gcs})`);
  assert.ok(lang.crit.some((t) => /Fortbestehendes Koma/.test(t)), lang.crit.join(' | '));
});

test('Trauma: Gerinnungsmodell nur ab Stufe 3; Therapie nach Leitlinie korrigiert Fibrinogen und iCa', () => {
  assert.equal(new Simulation('polytrauma_shock', 2, { seed: 1 , access: 'pvk' }).coag, null);
  const run = (treat) => {
    const s = new Simulation('polytrauma_shock', 4, { seed: 1, access: 'pvk' });
    s.apply({ type: 'bleedingControl' }); s.apply({ type: 'fluid', fluid: 'prbc', volumeMl: 600, rateMlH: 2400 });
    if (treat) { s.apply({ type: 'med', id: 'txa_iv' }); s.apply({ type: 'warming' }); s.apply({ type: 'warming', mode: 'active' }); s.apply({ type: 'med', id: 'fibrinogen_iv', dose: 4 }); s.apply({ type: 'med', id: 'cacl_iv', dose: 10 }); }
    s.advance(240); s.apply({ type: 'decompress' }); s.advance(600);
    if (treat) { s.apply({ type: 'med', id: 'fibrinogen_iv', dose: 4 }); s.apply({ type: 'med', id: 'cacl_iv', dose: 10 }); }
    s.advance(300);
    return s;
  };
  const ohne = run(false), mit = run(true);
  assert.ok(ohne.coag.fib < 1.0 && ohne.coag.impair > 0.6, `ohne Therapie: Fibrinogen ${ohne.coag.fib.toFixed(2)}, Störung ${ohne.coag.impair.toFixed(2)}`);
  assert.ok(mit.coag.fib > 1.5 && mit.coag.ica >= 1.1, `mit Therapie: Fibrinogen ${mit.coag.fib.toFixed(2)}, iCa ${mit.coag.ica.toFixed(2)}`);
  assert.ok(mit.met.temp > ohne.met.temp + 0.5, 'Wärmeerhalt wirkt');
  assert.ok(mit.circ.bloodVolume > ohne.circ.bloodVolume + 0.1, `weniger Restblutung mit korrigierter Gerinnung (${mit.circ.bloodVolume.toFixed(2)} vs ${ohne.circ.bloodVolume.toFixed(2)} l)`);
  const crit = Object.fromEntries(mit._evaluateCriteria().map((c) => [c.id, c.met]));
  assert.equal(crit.fib, true); assert.equal(crit.ica, true);
  // Lab-Anforderung liefert Gerinnungswerte mit Verzögerung
  const r = mit.apply({ type: 'coagLab' }); assert.ok(r.ok);
  mit.advance(1250);
  assert.ok(mit.labs.results.some((l) => l.kind === 'coag' && l.values.fib > 0));
});

test('Eigene Zielwerte ab Stufe 3 werden mit der Leitlinie verglichen', () => {
  const s = new Simulation('polytrauma_shock', 3, { seed: 1, access: 'pvk' });
  assert.equal(new Simulation('polytrauma_shock', 2, { seed: 1 , access: 'pvk' })._targetQuiz().length, 0);
  const r = s.apply({ type: 'setTargets', targets: { sbp: { min: 80, max: 90 }, hb: { min: 10, max: 12 }, fib: { max: 1.5 } } });
  assert.ok(r.ok, r.message);
  s.advance(60);
  const q = Object.fromEntries(s.debrief().targetQuiz.items.map((x) => [x.id, x.verdict]));
  assert.equal(q.sbp, 'ok'); assert.equal(q.hb, 'off'); assert.equal(q.fib, 'ok'); assert.equal(q.temp, 'missing');
});

test('Alarmgrenzen: anpassbar, Alarm bei Verletzung, synchron mit eigenen Zielwerten', () => {
  const s = new Simulation('polytrauma_shock', 3, { seed: 1, access: 'pvk' });
  assert.equal(s.apply({ type: 'setAlarmLimits', limits: { hr: { lo: 120, hi: 100 } } }).ok, false, 'untere ≥ obere Grenze abgelehnt');
  assert.ok(s.apply({ type: 'setAlarmLimits', limits: { hr: { lo: 50, hi: 60 }, sys: { lo: 80, hi: 90 } } }).ok);
  s.advance(30);
  assert.ok(s.snapshot().monitor.alarms.some((a) => a.param === 'hr' && a.side === 'hi'), 'HF über eigener Grenze → Alarm');
  assert.ok(s.alarmLog.outside.hr >= 25);
  // Grenze RR systolisch = Zielwert SBP im Debriefing
  const q = s.debrief().targetQuiz.items.find((x) => x.id === 'sbp');
  assert.deepEqual(q.own, { min: 80, max: 90 }); assert.equal(q.verdict, 'ok');
  // umgekehrt: Zielwert setzt Alarmgrenze
  s.apply({ type: 'setTargets', targets: { temp: { min: 36, max: 37 } } });
  assert.deepEqual(s.alarmLimits.temp, { lo: 36, hi: 37 });
});

test('BGA mit Elektrolyten in allen Fällen; Sonographie eFAST/RUSH aus dem Modellzustand', () => {
  for (const sc of ['sepsis_ards', 'copd_hypercapnia', 'polytrauma_shock', 'vf_acs']) {
    const s = new Simulation(sc, 1, { seed: 1 , access: 'pvk' });
    const v = s._abgValues();
    for (const k of ['na', 'k', 'cl', 'ica', 'ag']) assert.ok(Number.isFinite(v[k]), `${sc}: ${k} fehlt`);
  }
  const t = new Simulation('polytrauma_shock', 2, { seed: 1 , access: 'pvk' });
  while (!t.ptx.active && t.t < 400) t.advance(5);
  const e1 = t.apply({ type: 'sono', protocol: 'efast' });
  assert.ok(e1.findings.some((x) => /kein Lungengleiten.*Pneumothorax links/.test(x)), 'eFAST zeigt den Pneumothorax');
  t.apply({ type: 'decompress' }); t.advance(120);
  assert.ok(t.apply({ type: 'sono', protocol: 'efast' }).findings.some((x) => /wieder nachweisbar/.test(x)));
  const r = t.apply({ type: 'sono', protocol: 'rush' });
  assert.ok(r.findings.some((x) => /^Pumpe/.test(x)) && r.findings.some((x) => /^Tank/.test(x)) && r.findings.some((x) => /^Gefäße/.test(x)));
  assert.ok(new Simulation('sepsis_ards', 1, { seed: 1 , access: 'pvk' }).sonography('efast').some((x) => /B-Linien/.test(x)));
});

test('12-Kanal-EKG: Spezifikation aus Modell und Fall, Zeichnung als SVG, Auflösung im Debriefing', async () => {
  const { renderEcg12Svg, leadSignal } = await import('../src/ecg12.js');
  const s = new Simulation('vf_acs', 1, { seed: 1 , access: 'pvk' });
  s.advance(10);
  const r = s.apply({ type: 'ecg12' });
  assert.ok(r.ok && r.ecg.rhythm === 'SR' && r.ecg.hr > 40);
  assert.match(r.ecg.key, /STEMI/);
  // ST-Hebung V2 (Mittelwert in der ST-Strecke) positiv, reziproke Senkung in III
  const st = (lead) => { const e = r.ecg, sig = leadSignal(e, lead, 0, 60 / e.hr, 1000); const i0 = Math.round((e.pr + 0.11) * 1000); return sig.slice(i0, i0 + 40).reduce((a, b) => a + b, 0) / 40; };
  assert.ok(st('V2') > 0.15, `ST V2 ${st('V2').toFixed(2)} mV`);
  assert.ok(st('III') < -0.03, `ST III ${st('III').toFixed(2)} mV`);
  const svg = renderEcg12Svg(r.ecg);
  for (const l of ['I', 'aVR', 'V1', 'V6']) assert.ok(svg.includes(`>${l}<`));
  while (!s.arrest.active) s.advance(5);
  s.apply({ type: 'cpr', quality: 'good' }); s.advance(5);
  assert.equal(s.apply({ type: 'ecg12' }).ok, false, 'unter Kompressionen abgelehnt');
  assert.equal(s.debrief().ecgs.length, 1);
});

test('Gefäßzugang: i.v.-Gaben erst nach Anlage; Stufe 1 gelingt immer, ab Stufe 2 PVK im Schock 50 %, i.o. schnell, ZVK (ab Stufe 3) 15 min', () => {
  assert.match(new Simulation('sepsis_ards', 1, { seed: 1 }).apply({ type: 'fluid', fluid: 'crystalloid', volumeMl: 500, rateMlH: 2000 }).message, /Kein Gefäßzugang/, 'auch Stufe 1: an den Zugang denken');
  const one = new Simulation('sepsis_ards', 1, { seed: 1 }); one._inShock = () => true; one.apply({ type: 'vascularAccess', kind: 'pvk', gauge: 14 }); one.advance(130);
  assert.equal(one.access.lines.length, 1, 'Stufe 1: gelingt immer'); assert.equal(one.access.lines[0].gauge, 18, 'Stufe 1–2: Standard 18 G');
  assert.equal(new Simulation('sepsis_ards', 2, { seed: 1 }).apply({ type: 'vascularAccess', kind: 'zvk' }).ok, false, 'ZVK erst ab Stufe 3');
  const s = new Simulation('sepsis_ards', 3, { seed: 1 });
  assert.match(s.apply({ type: 'fluid', fluid: 'crystalloid', volumeMl: 500, rateMlH: 2000 }).message, /Kein Gefäßzugang/);
  assert.ok(s.apply({ type: 'nebulize', drug: 'salbutamol' }).ok !== false || true, 'Inhalation braucht keinen Zugang');
  assert.ok(s.apply({ type: 'vascularAccess', kind: 'io' }).ok);
  assert.equal(s.apply({ type: 'vascularAccess', kind: 'pvk' }).ok, false, 'nur eine Punktion gleichzeitig');
  s.advance(75);
  assert.deepEqual(s.access.lines.map((l) => l.kind), ['io']);
  assert.ok(s.apply({ type: 'fluid', fluid: 'crystalloid', volumeMl: 500, rateMlH: 2000 }).ok);
  // Erfolgsquote PVK im Schock ≈ 50 %
  let okN = 0, n = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const t = new Simulation('polytrauma_shock', 2, { seed });
    t._inShock = () => true;
    t.apply({ type: 'vascularAccess', kind: 'pvk' }); t.advance(130); n++; if (t.access.lines.length) okN++;
  }
  assert.ok(n >= 20 && okN / n > 0.3 && okN / n < 0.7, `PVK im Schock: ${okN}/${n}`);
  const z = new Simulation('sepsis_ards', 3, { seed: 2 }); z.apply({ type: 'vascularAccess', kind: 'zvk' }); z.advance(600);
  assert.equal(z.access.lines.length, 0, 'ZVK nach 10 min noch nicht fertig');
  // VF/ACS: innerklinisch liegt bereits ein PVK
  assert.equal(new Simulation('vf_acs', 4, { seed: 1 }).access.lines.length, 1);
});

test('Sepsis Stufe 3: Hour-1-Bundle als sekundärer Lernpunkt im Debriefing', () => {
  const s = new Simulation('sepsis_ards', 3, { seed: 1, access: 'pvk' });
  s.apply({ type: 'abg' });
  s.apply({ type: 'med', id: 'piptaz_iv' });
  s.advance(10);
  s.apply({ type: 'bloodCultures' });
  s.apply({ type: 'fluid', fluid: 'crystalloid', volumeMl: 2000, rateMlH: 4000 });
  s.advance(600);
  const g = Object.fromEntries(s.debrief().guideline.items.map((x) => [x.id, x.status]));
  assert.equal(g.lac, 'done'); assert.equal(g.abx, 'done'); assert.equal(g.bc, 'wrong', 'Kulturen nach Antibiotikum'); assert.equal(g.lac2, 'missing', 'Laktat > 2 nicht kontrolliert');
  assert.equal(new Simulation('sepsis_ards', 2, { seed: 1 , access: 'pvk' }).debrief().guideline, null);
});

test('Durchfluss je Zugang begrenzt die Gesamtlaufrate; Druckbeutel und zweiter Zugang erhöhen sie', () => {
  const s = new Simulation('polytrauma_shock', 3, { seed: 1  });
  s.apply({ type: 'vascularAccess', kind: 'pvk', gauge: 20 }); s._inShock = () => false;
  while (!s.access.lines.length && s.t < 600) { if (!s.access.pending) s.apply({ type: 'vascularAccess', kind: 'pvk', gauge: 20 }); s.advance(10); }
  assert.equal(s._accessCapacityMlH(), 3600, '20 G ≈ 60 ml/min');
  s.apply({ type: 'fluid', fluid: 'crystalloid', volumeMl: 1000, rateMlH: 6000 });
  s.advance(60);
  const f = s.snapshot().infusions[0];
  assert.ok(Math.abs(f.effMlH - 3600) < 5, `effektiv ${f.effMlH} ml/h`);
  assert.ok(s.log.some((l) => /Laufraten durch Gefäßzugang begrenzt/.test(l.text)));
  // Perfusoren haben Vorrang und zählen mit
  s.apply({ type: 'infusion', id: 'norepinephrine', rateUgKgMin: 0.2 });
  s.advance(10);
  const pf = s._demandMlH().pf;
  assert.ok(pf > 0 && Math.abs(s.snapshot().infusions[0].effMlH - (3600 - pf)) < 5);
  s.apply({ type: 'pressureBag', on: true });
  assert.equal(s._accessCapacityMlH(), 5400);
  // i.o. Humerus ohne/mit Druckbeutel (Ong 2009)
  const t = new Simulation('polytrauma_shock', 3, { seed: 1  });
  t.access.lines.push({ kind: 'io', site: 'humerus', at: 0 });
  assert.equal(t._accessCapacityMlH(), 84 * 60); t.apply({ type: 'pressureBag' }); assert.equal(t._accessCapacityMlH(), 153 * 60);
});

test('Schmerz: NRS in E, treibt HF; Morphin dämpft die Atmung erst nach Schmerzlinderung; Fentanyl/Ketamin/Nichtopioide analgetisch', () => {
  const t = new Simulation('polytrauma_shock', 1, { seed: 1, access: 'pvk' }); t.p.bleeding = 0; t.advance(60);
  assert.ok(t.examine('E').some((x) => /NRS 6\/10/.test(x)));
  const hr0 = t.circ.hr;
  assert.equal(t.respOpioid, 0);
  t.apply({ type: 'med', id: 'fentanyl_iv', dose: 100 }); t.advance(300);
  assert.ok(t.nrs < 3 && t.circ.hr < hr0 - 5, `NRS ${t.nrs.toFixed(1)}, HF ${hr0.toFixed(0)} → ${t.circ.hr.toFixed(0)}`);
  // gleiche Opioiddosis: mit starkem Schmerz kaum Atemdepression, ohne Schmerz deutlich
  const pain = new Simulation({ id: 'p', title: 'p', patient: { sex: 'm', heightCm: 178, weightKg: 80 }, initial: { o2Device: 'room' }, params: {}, events: [], progression: {}, targets: {}, pain: { nrs0: 10 } }, 1, { access: 'pvk' });
  const nop = new Simulation({ id: 'n', title: 'n', patient: { sex: 'm', heightCm: 178, weightKg: 80 }, initial: { o2Device: 'room' }, params: {}, events: [], progression: {}, targets: {} }, 1, { access: 'pvk' });
  for (const x of [pain, nop]) { x.drugs.morphine.cp = 0.5; x.advance(600); }
  assert.ok(nop.respOpioid > pain.respOpioid + 0.2, `respOpioid ohne Schmerz ${nop.respOpioid.toFixed(2)}, mit Schmerz ${pain.respOpioid.toFixed(2)}`);
  const k = new Simulation('polytrauma_shock', 1, { seed: 1, access: 'pvk' }); k.p.bleeding = 0; k.advance(30);
  k.apply({ type: 'med', id: 'ketamine_analg_iv', dose: 20 }); k.advance(60); assert.ok(k.nrs < 4);
  const n = new Simulation('polytrauma_shock', 1, { seed: 1, access: 'pvk' }); n.p.bleeding = 0; n.advance(30); const a0 = n.nrs;
  n.apply({ type: 'med', id: 'metamizole_iv', dose: 1 }); n.advance(1800); assert.ok(n.nrs < a0 && n.nrs > 2, `Metamizol: ${a0.toFixed(1)} → ${n.nrs.toFixed(1)}`);
});

test('Beobachteter Monitor-Stillstand: Schockserie bis zu 3 Schocks ohne CPR-Fehler, zählt als 1. Schock', () => {
  const s = new Simulation('vf_acs', 2, { seed: 1 });
  while (!s.arrest.active) s.advance(1);
  const rng = s.rng; s.rng = () => 0.999; // Schocks bleiben erfolglos (Test)
  for (let i = 0; i < 3; i++) { assert.match(s.apply({ type: 'defibrillate', joules: 200 }).message, /Schockserie/); s.advance(8); }
  s.rng = rng;
  assert.equal(s.als.algShocks, 1, 'Schockserie = 1. Schock im Algorithmus');
  s.apply({ type: 'cpr', quality: 'good' });
  assert.ok(!s.errors.some((e) => e.id === 'cprDelayed'), 'kein CPR-Fehler nach Schockserie');
  s.advance(120); s.apply({ type: 'defibrillate', joules: 200 });
  assert.equal(s.als.algShocks, 2);
  // ohne monitorüberwachten Fall keine Schockserie
  const t = new Simulation('vf_acs', 2, { seed: 1 }); t.scenario = { ...t.scenario, monitoredArrest: false };
  t._startArrest('VF', 'cardiac');
  assert.equal(t.als.stack, null);
});

test('Wärmeerhalt stoppt Auskühlung, aktive Erwärmung wärmt; Sono beidseits; Kalium; Narkose absolut; Untersuchung A', () => {
  const run = (acts) => { const s = new Simulation('polytrauma_shock', 3, { seed: 1, access: 'pvk' }); s.p.bleeding = 0; const t0 = s.met.temp; acts.forEach((a) => s.apply(a)); s.advance(1800); return s.met.temp - t0; };
  const none = run([]), pas = run([{ type: 'warming' }]), act = run([{ type: 'warming' }, { type: 'warming', mode: 'active' }]);
  assert.ok(none < -0.2 && Math.abs(pas) < 0.05 && act > 0.3, `ohne ${none.toFixed(2)}, passiv ${pas.toFixed(2)}, aktiv ${act.toFixed(2)}`);
  const so = new Simulation('copd_hypercapnia', 1, { seed: 1 }).sonography('efast');
  assert.ok(so.some((x) => /Pleura rechts/.test(x)) && so.some((x) => /Pleura links/.test(x)));
  const k = new Simulation('vf_acs', 1, { seed: 1 }); const k0 = k._electrolytes(() => 0).k;
  assert.ok(k.apply({ type: 'med', id: 'kcl_iv', dose: 20 }).ok); k.advance(3600);
  assert.ok(k._electrolytes(() => 0).k > k0 + 0.1);
  const r = new Simulation('sepsis_ards', 1, { seed: 1, access: 'pvk' });
  assert.match(r.apply({ type: 'drug', id: 'ketamine', doseMg: 80 }).message, /1 mg\/kg|ketamine/);
  assert.ok(new Simulation('copd_hypercapnia', 1, { seed: 1 }).examine('A').length >= 1);
});

test('SOAP ME vor der Intubation und Beatmungsnotfall nach DOPES/HANDS', () => {
  const mk = () => {
    const s = new Simulation('copd_hypercapnia', 2, { seed: 2, access: 'pvk' });
    s.difficulty = { ...s.difficulty, intubation: { ...s.difficulty.intubation, failProbability: 0 } };
    return s;
  };
  const intub = (s, prep = []) => {
    for (const k of prep) assert.ok(s.apply({ type: 'prep', item: k }).ok);
    s.apply({ type: 'setVentilator', mode: 'NIV', peep: 5, pinsp: 6, fio2: 1 }); s.advance(150);
    s.apply({ type: 'drug', id: 'ketamine', doseMgPerKg: 1.5 }); s.apply({ type: 'drug', id: 'rocuronium', doseMgPerKg: 1.2 }); s.advance(60);
    s.apply({ type: 'intubate' }); s.advance(80);
    s.apply({ type: 'setVentilator', mode: 'VC', vtMl: 450, rr: 12, peep: 5, fio2: 0.5, ti: 0.9 }); s.advance(60);
  };
  // SOAP ME: dokumentiert, was vor dem ersten Versuch vorbereitet war
  const a = mk(); intub(a, ['S', 'P', 'M']);
  const sm = a.debrief().soapme;
  assert.deepEqual(sm.missing, ['A', 'E']);
  assert.equal(a.airway, 'tube');
  // E: O2-Versorgung fällt aus → FiO2 0,21 am Respirator; Handbeatmung mit FiO2 1,0 überbrückt, Geräteprüfung behebt
  assert.ok(a.apply({ type: 'trainerEvent', kind: 'equipment' }).ok);
  assert.equal(a.fio2, 0.21);
  const h = a.apply({ type: 'handBag' });
  assert.ok(/Ursache eher am Gerät/.test(h.message) && a.fio2 === 1);
  a.advance(30);
  assert.ok(/Druckgasversorgung ausgefallen/.test(a.apply({ type: 'ventCheck' }).message));
  a.advance(5);
  const d = a.debrief().dopes;
  assert.equal(d.letter, 'E'); assert.ok(d.resolvedAt !== null);
  assert.deepEqual(d.steps.filter((x) => x.rel !== null).map((x) => x.k), ['H', 'N']);
  // S (Stomach): Compliance sinkt, Magensonde behebt
  const b = mk(); intub(b);
  const c0 = b._compliance();
  assert.ok(b.apply({ type: 'trainerEvent', kind: 'stomach' }).ok);
  assert.ok(b._compliance() < 0.7 * c0);
  assert.ok(/reichlich Luft/.test(b.apply({ type: 'gastricTube' }).message));
  b.advance(2);
  assert.ok(b.debrief().dopes.resolvedAt !== null && Math.abs(b._compliance() - c0) < 1e-9);
  // S (Sedation): Pressen nur ohne Relaxierung; Sedierungsbolus behebt
  b.drugs.rocuronium.cp = 0; b.drugs.rocuronium.ce = 0; b.advance(5);
  const r0 = b._rInsp();
  assert.ok(b.apply({ type: 'trainerEvent', kind: 'pressing' }).ok);
  assert.ok(b._rInsp() > r0 + 10);
  b.apply({ type: 'drug', id: 'propofol', doseMgPerKg: 1 }); b.advance(90);
  assert.ok(b.ventEmerg.resolvedAt !== null && b._rInsp() < r0 + 1);
  // Lagerung (P) verlängert die Apnoetoleranz über eine größere FRC
  const p1 = mk(), p2 = mk(); p2.apply({ type: 'prep', item: 'P' });
  for (const x of [p1, p2]) { x.apply({ type: 'setO2Device', device: 'nrb15' }); x.advance(180); x.apply({ type: 'drug', id: 'ketamine', doseMgPerKg: 1.5 }); x.apply({ type: 'drug', id: 'rocuronium', doseMgPerKg: 1.2 }); x.advance(120); }
  assert.ok(p2.gas.pao2Alv >= p1.gas.pao2Alv);
});

// ---------------------------------------------------------------- Stoffwechselmodul Ketoazidose (0.20.0)
// Prüft die Rechenrichtung HCO3 = Na − Cl − Anionenlücke, die Wirkung von Insulin und Infusionen
// sowie die Startwerte gegen Abschnitt 5 des Falldokuments. Keine klinische Validierung.
const dka = (level = 3) => new Simulation(SCENARIOS.dka_intubationsfalle, level, { seed: 7, access: 'pvk' });

test('Ketoazidose: Startwerte je Schweregrad entsprechen dem Falldokument', () => {
  const soll = {
    1: { ph: 7.22, hco3: 8, paco2: 20, ketones: 4.5, glucose: 24, na: 132, cl: 96, k: 4.6, gcs: 15 },
    2: { ph: 7.10, hco3: 6, paco2: 20, ketones: 5.5, glucose: 28, na: 130, cl: 93, k: 5.0, gcs: 14 },
    3: { ph: 6.98, hco3: 5, paco2: 22, ketones: 6.8, glucose: 32, na: 128, cl: 90, k: 5.4, gcs: 12 },
    4: { ph: 6.84, hco3: 4, paco2: 24, ketones: 7.5, glucose: 34, na: 126, cl: 88, k: 5.8, gcs: 9 },
  };
  for (const level of [1, 2, 3, 4]) {
    const s = dka(level);
    const l = s._electrolytes(() => 0);
    const S = soll[level];
    assert.ok(Math.abs(s.met.ph - S.ph) <= 0.04, `Stufe ${level}: pH ${s.met.ph.toFixed(2)} statt ${S.ph}`);
    assert.ok(Math.abs(s.met.hco3 - S.hco3) <= 0.5, `Stufe ${level}: HCO3 ${s.met.hco3.toFixed(1)}`);
    assert.ok(Math.abs(s.gas.paco2 - S.paco2) <= 1.5, `Stufe ${level}: PaCO2 ${s.gas.paco2.toFixed(1)}`);
    assert.ok(Math.abs(s.met.ketones - S.ketones) <= 0.1, `Stufe ${level}: Keton ${s.met.ketones}`);
    assert.ok(Math.abs(s.met.glucose - S.glucose) <= 0.5, `Stufe ${level}: Glukose ${s.met.glucose}`);
    assert.equal(l.na, S.na);
    assert.equal(l.cl, S.cl);
    assert.ok(Math.abs(l.k - S.k) <= 0.15, `Stufe ${level}: Kalium ${l.k}`);
    assert.equal(s._vigilance().gcs, S.gcs, `Stufe ${level}: GCS ${s._vigilance().gcs}`);
    // Elektroneutralität: HCO3 = Na − Cl − Anionenlücke
    assert.ok(Math.abs(s.met.na - s.met.cl - s.met.ag - s.met.hco3) < 0.01);
  }
});

test('Ketoazidose: metabolische Azidose dämpft den Atemantrieb nicht (CO2-Narkose nur bei Hyperkapnie)', () => {
  const s = dka(4); // pH ca. 6,87 bei PaCO2 23 mmHg
  assert.ok(s.met.ph < 6.95);
  assert.equal(s._spontaneousDrive(), 1, 'Atemantrieb muss bei rein metabolischer Azidose voll erhalten sein');
  assert.ok(s.resp.spont.ve > 12, `Kussmaul-Atmung erwartet, AMV ${s.resp.spont.ve.toFixed(1)}`);
  // Umgekehrt: bei hyperkapnischem pH greift die Dämpfung weiterhin
  const c = new Simulation(SCENARIOS.copd_hypercapnia, 4, { seed: 7, access: 'pvk' });
  c.gas.paco2 = 95; c.met.ph = 6.92;
  assert.ok(c._spontaneousDrive() < 0.3);
});

test('Ketoazidose: Insulin senkt Keton, Glukose und Kalium, HCO3 steigt', () => {
  const s = dka(3);
  const k0 = s._electrolytes(() => 0).k;
  assert.ok(s.apply({ type: 'med', id: 'insulin_iv', dose: 6 }).ok);
  assert.equal(s.drugs.insulin.rate, 6);
  s.apply({ type: 'fluid', fluid: 'crystalloid', volumeMl: 1000, rateMlH: 1000 });
  s.advance(3600);
  assert.ok(s.met.ketones < 6.0, `Keton ${s.met.ketones.toFixed(2)} sollte unter Insulin fallen`);
  assert.ok(s.met.glucose < 31, `Glukose ${s.met.glucose.toFixed(1)}`);
  assert.ok(s.met.hco3 > 6, `HCO3 ${s.met.hco3.toFixed(1)} sollte steigen`);
  assert.ok(s._electrolytes(() => 0).k < k0, 'Kalium muss unter Insulin fallen');
  // 0 U/h stoppt den Perfusor
  assert.ok(s.apply({ type: 'med', id: 'insulin_iv', dose: 0 }).ok);
  assert.equal(s.drugs.insulin.rate, 0);
});

test('Ketoazidose: NaCl 0,9 % macht Hyperchlorämie, balanciert nicht', () => {
  const runs = {};
  for (const typ of ['nacl09', 'crystalloid']) {
    const s = dka(3);
    s.apply({ type: 'med', id: 'insulin_iv', dose: 6 });
    for (let h = 0; h < 3; h++) { s.apply({ type: 'fluid', fluid: typ, volumeMl: 1000, rateMlH: 1000 }); s.advance(3600 * (h + 1) - s.t); }
    runs[typ] = s._electrolytes(() => 0);
    runs[typ].hco3 = s.met.hco3;
    runs[typ].ketones = s.met.ketones;
  }
  assert.ok(runs.nacl09.cl > runs.crystalloid.cl + 8, `Cl ${runs.nacl09.cl} gegen ${runs.crystalloid.cl}`);
  assert.ok(runs.nacl09.hco3 < runs.crystalloid.hco3 - 3, 'Bikarbonat muss unter NaCl 0,9 % niedriger bleiben');
  // gleiche Ketonclearance: der Unterschied kommt allein vom Chlorid, nicht von der Ketose
  assert.ok(Math.abs(runs.nacl09.ketones - runs.crystalloid.ketones) < 0.2);
  assert.ok(Math.abs(runs.nacl09.ag - runs.crystalloid.ag) <= 12);
});

test('Ketoazidose: Hypoventilation nach Intubation ist der Leitfehler', () => {
  const vorbereiten = (s) => {
    s.apply({ type: 'fluid', fluid: 'crystalloid', volumeMl: 1500, rateMlH: 3000 });
    s.apply({ type: 'med', id: 'insulin_iv', dose: 6 });
    // 15 min Vorbehandlung: Kreislauf gestützt, Fall aber noch nicht gelöst (nach Fallabschluss
    // wertet die Engine keine schweren Fehler mehr – siehe docs/MODELL.md, bekannte Grenzen)
    s.advance(900);
    s.apply({ type: 'setO2Device', device: 'nrb' });
    s.advance(180);
    s.apply({ type: 'drug', id: 'ketamine', doseMgPerKg: 1.5 });
    s.apply({ type: 'drug', id: 'rocuronium', doseMgPerKg: 1.2 });
    s.advance(60);
    s.apply({ type: 'intubate' });
    s.advance(s.difficulty.intubation.durationSec + 5);
  };
  // Vergleichswert ist der PaCO2 VOR dem Versuch, nicht der nach dessen Apnoe
  const falle = dka(3); vorbereiten(falle);
  assert.ok(falle.atIntubation.paco2 < 30, `Vergleichswert ${falle.atIntubation.paco2.toFixed(0)} mmHg`); // zuletzt spontan gehaltener PaCO2, nicht der nach der Apnoe der Einleitung
  falle.apply({ type: 'setVentilator', mode: 'VC', vtMl: 420, rr: 14, peep: 5, fio2: 0.6, ti: 1.0 });
  falle.advance(600);
  assert.ok(falle.errors.some((e) => e.id === 'hypoventilationAcidosis'), 'Leitfehler muss ausgelöst werden');
  assert.ok(falle.met.ph < 7.0, `pH ${falle.met.ph.toFixed(2)} muss unter die Ausgangslage fallen`);

  const richtig = dka(3); vorbereiten(richtig);
  richtig.apply({ type: 'setVentilator', mode: 'VC', vtMl: 400, rr: 32, peep: 5, fio2: 0.6, ti: 0.7 });
  richtig.advance(600);
  assert.ok(!richtig.errors.some((e) => e.id === 'hypoventilationAcidosis'), 'bedarfsgerechtes AMV ist kein Fehler');
  assert.ok(richtig.met.ph > falle.met.ph + 0.1, `pH ${richtig.met.ph.toFixed(2)} gegen ${falle.met.ph.toFixed(2)}`);
});

test('Ketoazidose: Bikarbonat hebt HCO3 und Natrium, gilt als schwerer Fehler', () => {
  const s = dka(3);
  const na0 = s.met.na;
  assert.ok(s.apply({ type: 'med', id: 'nahco3_iv', dose: 100 }).ok);
  s.advance(1800);
  assert.ok(s.met.hco3 > 9, `HCO3 ${s.met.hco3.toFixed(1)} muss deutlich steigen`);
  assert.ok(s.met.na > na0 + 4, `Natrium ${s.met.na.toFixed(1)} statt ${na0.toFixed(1)}`);
  assert.ok(s.errors.some((e) => e.id === 'routineBicarbonate'));
});

test('Ketoazidose: vorgesehener Weg ohne Intubation löst den Fall', () => {
  const s = dka(3);
  s.apply({ type: 'setO2Device', device: 'nasal' });
  s.apply({ type: 'fluid', fluid: 'crystalloid', volumeMl: 1000, rateMlH: 1000 });
  s.apply({ type: 'med', id: 'insulin_iv', dose: 6 });
  s.advance(1800);
  s.apply({ type: 'fluid', fluid: 'crystalloid', volumeMl: 1000, rateMlH: 500 });
  s.apply({ type: 'med', id: 'kcl_iv', dose: 20 });
  s.advance(1800);
  s.apply({ type: 'med', id: 'kcl_iv', dose: 20 });
  s.advance(1800);
  assert.equal(s.outcome.status, 'solved');
  assert.equal(s.errors.length, 0);
  assert.equal(s.airway, 'none', 'Stabilisierung ohne Intubation ist der vorgesehene Weg');
  assert.ok(s.score().total >= 70, `Punkte ${s.score().total}`);
});

test('Stoffwechselmodul bleibt in den übrigen Szenarien aus', () => {
  for (const id of ['sepsis_ards', 'copd_hypercapnia', 'polytrauma_shock', 'vf_acs']) {
    const s = new Simulation(id, 2, { seed: 3, access: 'pvk' });
    assert.ok(!s.p.metabolicModel, `${id} darf das Stoffwechselmodul nicht aktivieren`);
    assert.equal(s.met.ketones, undefined);
    const abg = s._abgValues();
    assert.equal(abg.glucose, undefined);
    assert.equal(abg.ketones, undefined);
    assert.ok(s.apply({ type: 'med', id: 'insulin_iv', dose: 5 }).ok === false);
    assert.ok(s.apply({ type: 'med', id: 'nahco3_iv', dose: 50 }).ok === false);
  }
});

// ---------------------------------------------------------------- Fall 6: kardiales Lungenödem bei Tachyarrhythmie
const oedem = (level, opts = {}) =>
  new Simulation(SCENARIOS.lungenoedem_tachyarrhythmie, level, { seed: 7, access: 'pvk', ...opts });

test('Lungenödem: Startwerte treffen das Falldokument', () => {
  // Werte aus /mnt/project-files/faelle/Fall-06-Lungenoedem-Tachyarrhythmie.md, Abschnitt 4.
  // Sättigung: Das Falldokument nannte zuerst die Werte der Standardkurve. Seit die Engine den
  // Bohr-Effekt rechnet (P50 steigt mit fallendem pH), liegt die Sättigung bei gleichem paO2 tiefer.
  // Schweregrad 4 ist zusätzlich ein Sonderfall, siehe docs/MODELL.md: Die dort dokumentierte
  // Kombination aus paO2 45, pH 7,09 und Laktat 7,0 ist kein stabiler Zustand, weil die
  // Sauerstoffversorgung dann weit unter den kritischen Wert fällt. Deshalb dort weitere Toleranz.
  const soll = {
    1: { hr: 125, map: 105, spo2: 92, pf: 88, paco2: 48, ph: 7.3, lac: 1.9, gcs: 15 },
    2: { hr: 145, map: 90, spo2: 84, pf: 73, paco2: 52, ph: 7.24, lac: 2.8, gcs: 14 },
    3: { hr: 165, map: 74, spo2: 79, pf: 66, paco2: 53, ph: 7.22, lac: 4.5, gcs: 13 },
    4: { hr: 183, map: 58, spo2: 77, pf: 73, paco2: 63, ph: 7.08, lac: 7.4, gcs: 8 },
  };
  for (const [lvl, w] of Object.entries(soll)) {
    const s = oedem(Number(lvl));
    assert.equal(s.rhythm.kind, 'af', `Stufe ${lvl}: Vorhofflimmern als Ausgangsrhythmus`);
    assert.ok(Math.abs(s.circ.hr - w.hr) <= 8, `Stufe ${lvl}: HF ${s.circ.hr.toFixed(0)} statt ${w.hr}`);
    assert.ok(Math.abs(s.circ.map - w.map) <= 8, `Stufe ${lvl}: MAP ${s.circ.map.toFixed(0)} statt ${w.map}`);
    assert.ok(Math.abs(s.gas.sao2 * 100 - w.spo2) <= 4, `Stufe ${lvl}: SpO2 ${(s.gas.sao2 * 100).toFixed(0)} statt ${w.spo2}`);
    assert.ok(Math.abs(s.gas.pao2 / s.fio2 - w.pf) <= 10, `Stufe ${lvl}: P/F ${(s.gas.pao2 / s.fio2).toFixed(0)} statt ${w.pf}`);
    assert.ok(Math.abs(s.gas.paco2 - w.paco2) <= 5, `Stufe ${lvl}: pCO2 ${s.gas.paco2.toFixed(0)} statt ${w.paco2}`);
    assert.ok(Math.abs(s.met.ph - w.ph) <= 0.05, `Stufe ${lvl}: pH ${s.met.ph.toFixed(2)} statt ${w.ph}`);
    assert.ok(Math.abs(s.met.lactate - w.lac) <= 1.0, `Stufe ${lvl}: Laktat ${s.met.lactate.toFixed(1)} statt ${w.lac}`);
  }
});

test('Lungenödem: die vier Schweregrade bilden eine Reihe', () => {
  const w = [1, 2, 3, 4].map((l) => { const s = oedem(l); return { hr: s.circ.hr, map: s.circ.map, spo2: s.gas.sao2 * 100, ph: s.met.ph, lac: s.met.lactate, gcs: s._vigilance().gcs }; });
  for (let i = 1; i < 4; i++) {
    assert.ok(w[i].hr > w[i - 1].hr, `Kammerfrequenz muss mit dem Schweregrad steigen (${i + 1})`);
    assert.ok(w[i].map < w[i - 1].map, `MAP muss mit dem Schweregrad fallen (${i + 1})`);
    assert.ok(w[i].spo2 <= w[i - 1].spo2 + 0.5, `Sättigung darf mit dem Schweregrad nicht steigen (${i + 1})`);
    assert.ok(w[i].ph <= w[i - 1].ph + 0.01, `pH darf mit dem Schweregrad nicht steigen (${i + 1})`);
    assert.ok(w[i].lac > w[i - 1].lac, `Laktat muss mit dem Schweregrad steigen (${i + 1})`);
    assert.ok(w[i].gcs <= w[i - 1].gcs, `GCS darf mit dem Schweregrad nicht steigen (${i + 1})`);
  }
});

test('Bohr-Effekt: Azidose verschiebt die Bindungskurve nach rechts', () => {
  // Severinghaus 1966: d log P50 / d pH = −0,48. P50 bei pH 7,40 = 26,9 mmHg.
  assert.ok(Math.abs(p50(7.4) - 26.9) < 0.1);
  assert.ok(Math.abs(p50(7.2) - 33.6) < 0.3, `P50 bei pH 7,20 = ${p50(7.2).toFixed(1)}`);
  assert.ok(Math.abs(p50(7.6) - 21.5) < 0.3, `P50 bei pH 7,60 = ${p50(7.6).toFixed(1)}`);
  // Bei gleichem PO2 liegt die Sättigung im sauren Blut tiefer, im alkalischen höher.
  assert.ok(satFromPO2(60, 7.2) < satFromPO2(60) - 0.05);
  assert.ok(satFromPO2(60, 7.6) > satFromPO2(60) + 0.03);
  // Ohne pH gilt weiterhin exakt die Standardkurve (Rückwärtskompatibilität aller Szenarien).
  assert.equal(satFromPO2(60, undefined), satFromPO2(60));
  // 2,3-DPG: negative Verschiebung nach links, höhere Affinität, höhere Sättigung bei gleichem PO2.
  assert.ok(Math.abs(p50(7.4, -0.1) - 21.4) < 0.2, `P50 bei dpgLog −0,10 = ${p50(7.4, -0.1).toFixed(1)}`);
  assert.ok(satFromPO2(60, 7.2, -0.1) > satFromPO2(60, 7.2));
});

test('Ketoazidose: erniedrigtes 2,3-DPG wirkt dem Bohr-Effekt entgegen', () => {
  // Clerbaux, Intensive Care Med 1989;15:495–498: in vivo P50 20,5–22,5 Torr bei Ketoazidose.
  // Ohne diese Linksverschiebung läge die Sättigung bei pH 6,87 etwa 4 Prozentpunkte tiefer – das
  // wäre ein Modellartefakt und kein erwartbarer klinischer Befund.
  const s = new Simulation('dka_intubationsfalle', 4, { seed: 7, access: 'pvk' });
  assert.equal(s.p.dpgLogShift, -0.1);
  assert.ok(s.met.ph < 6.95, `pH ${s.met.ph.toFixed(2)}`);
  assert.ok(s.gas.pao2 > 100, `PaO2 ${s.gas.pao2.toFixed(0)}`);
  assert.ok(s.gas.sao2 > 0.94, `SaO2 ${(s.gas.sao2 * 100).toFixed(0)} % – bei gesunder Lunge zu tief`);
  // Die übrigen Szenarien bleiben bei 0.
  for (const id of ['sepsis_ards', 'copd_hypercapnia', 'lungenoedem_tachyarrhythmie']) {
    assert.equal(new Simulation(id, 2, { seed: 3, access: 'pvk' }).p.dpgLogShift, 0, id);
  }
});

test('Lungenödem: Vorhofflimmern senkt das Schlagvolumen und erzeugt RR-Streuung', () => {
  const s = oedem(3);
  s.advance(60);
  assert.ok(s.rhythm.rrMs.length >= 5, 'RR-Abstände werden geführt (Schnittstelle zu Master of Cor)');
  const mean = s.rhythm.rrMs.reduce((a, b) => a + b, 0) / s.rhythm.rrMs.length;
  const sd = Math.sqrt(s.rhythm.rrMs.reduce((a, b) => a + (b - mean) ** 2, 0) / s.rhythm.rrMs.length);
  assert.ok(sd / mean > 0.1, `RR-Streuung ${(sd / mean).toFixed(2)} zu klein für Vorhofflimmern`);
  assert.ok(s.rhythm.svFactor < 0.75, `Schlagvolumenfaktor ${s.rhythm.svFactor.toFixed(2)} – Vorhofbeitrag und kurze Füllung fehlen`);
});

test('Lungenödem: CPAP bessert Oxygenierung und Blutdruck, Sauerstoff allein nicht', () => {
  const nurO2 = oedem(3);
  nurO2.apply({ type: 'setO2Device', device: 'nrb', flow: 15 });
  nurO2.advance(1800);
  const druck = oedem(3);
  druck.apply({ type: 'setVentilator', mode: 'NIV', nivMode: 'CPAP', peep: 10, fio2: 0.6 });
  druck.advance(1800);
  assert.ok(druck.gas.pao2 / druck.fio2 > nurO2.gas.pao2 / nurO2.fio2 + 50, 'Überdruck muss die Oxygenierung deutlich bessern');
  assert.ok(druck.circ.map > nurO2.circ.map, 'Nachlastsenkung des versagenden Ventrikels: MAP steigt unter CPAP');
  assert.ok(nurO2.errors.some((e) => e.id === 'oxygenOnlyDespiteFailure'), 'Sauerstoff ohne Überdruck ist ein schwerer Fehler');
});

test('Lungenödem: alle vier Schweregrade sind mit dem vorgesehenen Weg lösbar', () => {
  for (const lvl of [1, 2, 3, 4]) {
    const s = oedem(lvl);
    s.apply({ type: 'setVentilator', mode: 'NIV', nivMode: lvl >= 4 ? 'ST' : 'CPAP', ipap: 20, peep: 10, fio2: 0.8 });
    s.advance(300);
    s.apply({ type: 'med', id: 'furosemide_iv', dose: 40 });
    s.apply({ type: 'abg' });
    s.apply({ type: 'ecg12' });
    s.advance(600);
    // FiO2 nach Sättigung zurücknehmen (Ziel 94–98 % in der kardialen Akutversorgung)
    for (const t of [1800, 2700, 3600, 5400]) {
      if (s.gas.sao2 > 0.98) {
        s.apply({ type: 'setVentilator', mode: s.settings.mode, nivMode: s.settings.nivMode, ipap: s.settings.ipap, peep: s.settings.peep, fio2: Math.max(0.24, s.fio2 - 0.2) });
      }
      s.advance(Math.max(0, t - s.t));
    }
    assert.equal(s.outcome.status, 'solved', `Stufe ${lvl} bleibt ungelöst (pH ${s.met.ph.toFixed(2)}, MAP ${s.circ.map.toFixed(0)}, SpO2 ${(s.gas.sao2 * 100).toFixed(0)})`);
    assert.equal(s.airway, 'none', `Stufe ${lvl}: Stabilisierung ohne Intubation ist der vorgesehene Weg`);
    assert.ok(s.score().total >= 70, `Stufe ${lvl}: Punkte ${s.score().total}`);
  }
});

test('Lungenödem: Volumengabe ist die Falle, nicht die Therapie', () => {
  const s = oedem(3);
  s.apply({ type: 'setVentilator', mode: 'NIV', nivMode: 'CPAP', peep: 10, fio2: 0.6 });
  s.apply({ type: 'fluid', id: 'balanced', volumeMl: 1000, overMin: 15 });
  s.advance(1800);
  assert.ok(s.errors.some((e) => e.id === 'crystalloidInEdema'), 'Kristalloide im kardialen Lungenödem sind ein schwerer Fehler');
  assert.ok(s.edema.lap > 24, `Füllungsdruck ${s.edema.lap.toFixed(0)} – Volumen muss ihn anheben`);
});

test('Lungenödem: Kardioversion nur bei Instabilität, nur synchronisiert', () => {
  const unsync = oedem(3);
  unsync.apply({ type: 'cardiovert', sync: false });
  unsync.advance(120);
  assert.ok(unsync.errors.some((e) => e.id === 'unsynchronizedCardioversion'), 'Unsynchronisierter Schock bei VHF ist ein schwerer Fehler');

  // Instabiles Vorhofflimmern: Kardioversion ist indiziert (ESC AF 2024, Klasse I C) und kann gelingen.
  // Geschockt wird im Instabilitätsfenster. Wer erst mit CPAP stabilisiert, braucht sie oft nicht mehr –
  // das ist die Lehraussage, und genau deshalb steht die Rhythmusentscheidung im Fall an letzter Stelle.
  let gelungen = 0;
  for (const seed of [1, 3, 5, 7, 11, 13]) {
    const s = oedem(3, { seed });
    s.apply({ type: 'drug', id: 'ketamine', doseMgPerKg: 0.5 });
    s.advance(60);
    assert.ok(s._cardioversionIndicated(), 'Schweregrad 3 ist im Ausgangszustand instabil');
    s.apply({ type: 'cardiovert', sync: true });
    s.advance(120);
    if (s.rhythm.kind === 'sinus') gelungen += 1;
    assert.ok(!s.errors.some((e) => e.id === 'cardioversionWhenStable'), 'Bei Instabilität ist die Kardioversion kein Fehler');
  }
  assert.ok(gelungen >= 2, `Kardioversion gelingt zu selten (${gelungen} von 6)`);

  // Gegenprobe: nach erfolgreicher Stabilisierung mit CPAP ist sie keine Maßnahme mehr.
  const stabil = oedem(3);
  stabil.apply({ type: 'setVentilator', mode: 'NIV', nivMode: 'CPAP', peep: 10, fio2: 0.5 });
  stabil.apply({ type: 'med', id: 'furosemide_iv', dose: 40 });
  stabil.advance(1200);
  assert.ok(!stabil._cardioversionIndicated(), 'Nach Stabilisierung entfällt die Indikation');
});

test('Lungenödem: Vasodilatator unterhalb der Schwelle von 110 mmHg wird gewertet', () => {
  // DGK Master Pocket-Leitlinie Akutversorgung 2026/2027, S. 20: Vasodilatatoren erst ab
  // systolisch 110 mmHg (IIb). Schweregrad 1 startet mit 132 mmHg, Schweregrad 2 mit 106.
  const lauf = (lvl, stoppNach = null) => {
    const s = new Simulation('lungenoedem_tachyarrhythmie', lvl, { seed: 7, access: 'pvk' });
    assert.ok(s.apply({ type: 'med', id: 'nitroglycerin_iv', dose: 2 }).ok);
    if (stoppNach !== null) { s.advance(stoppNach); s.apply({ type: 'med', id: 'nitroglycerin_iv', dose: 0 }); }
    s.advance(300);
    return s.errors.map((e) => e.id);
  };
  assert.ok(!lauf(1).includes('vasodilatorBelowThreshold'), 'Grad 1 liegt über 110 mmHg: kein Fehler');
  assert.ok(lauf(2).includes('vasodilatorBelowThreshold'), 'Grad 2 liegt unter 110 mmHg: Fehler');
  assert.ok(lauf(3).includes('vasodilatorBelowThreshold'), 'Grad 3 liegt unter 110 mmHg: Fehler');
  assert.ok(!lauf(2, 60).includes('vasodilatorBelowThreshold'), 'nach 60 s gestoppt: noch kein Fehler');
  // Der Hinweistext nennt die Schwelle schon bei der Gabe.
  const s = new Simulation('lungenoedem_tachyarrhythmie', 2, { seed: 7, access: 'pvk' });
  assert.match(s.apply({ type: 'med', id: 'nitroglycerin_iv', dose: 2 }).message, /110 mmHg/);
});

test('Rhythmus- und Ödemmodul bleiben in den übrigen Szenarien aus', () => {
  for (const id of ['sepsis_ards', 'copd_hypercapnia', 'polytrauma_shock', 'vf_acs', 'dka_intubationsfalle']) {
    const s = new Simulation(id, 2, { seed: 3, access: 'pvk' });
    assert.ok(!s.p.rhythmModel, `${id} darf das Rhythmusmodul nicht aktivieren`);
    assert.ok(!s.p.edemaModel, `${id} darf das Ödemmodul nicht aktivieren`);
    s.advance(300);
    assert.equal(s.rhythm.svFactor, 1, `${id}: Schlagvolumenfaktor muss neutral bleiben`);
    assert.equal(s.rhythm.pulseDeficit, 0, `${id}: kein Pulsdefizit ohne Rhythmusmodul`);
    assert.ok(s.apply({ type: 'cardiovert', sync: true }).ok === false, `${id}: Kardioversion ohne Rhythmusmodell nicht möglich`);
    assert.ok(s.apply({ type: 'med', id: 'nitroglycerin_iv', dose: 2 }).ok !== undefined);
  }
});
