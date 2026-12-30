// Physiologie-Engine für Beatmung und Kreislauf (Lehrmodell).
// Nicht für klinische Entscheidungen. Modell und Parameterquellen: docs/MODELL.md

import { drugById } from './drugs.js';
import {
  CMH2O_TO_MMHG,
  clamp,
  predictedBodyWeight,
  satFromPO2,
  pio2,
  solveOxygenation,
  phFrom,
  baseExcess,
  solveCirculation,
  emax,
  makeRng,
  gaussian,
} from './physiology.js';
import { getDifficulty } from './difficulty.js';
import { SCENARIOS, resolveParams } from './scenarios.js';

const DT = 0.005; // s, Atemmechanik
const SLOW_EVERY = 10; // Gasaustausch/Kreislauf alle 0,05 s
const WAVE_EVERY = 4; // Kurven alle 0,02 s
const WAVE_SECONDS = 12;

// Näherungswerte der FiO2 je O2-Applikationsform (Lehrkalibrierung, real stark variabel)
// O2-Applikation ohne Beatmungsgerät: Gerät + Flow (l/min). FiO2 als Faustregel bei normalem Atemmuster
// (Nasenbrille ca. +4 % je l/min; einfache Maske 5–10 l/min ca. 0,35–0,55; Reservoirmaske 10–15 l/min ca. 0,6–0,8).
// Bei hohem Atemminutenvolumen ist die reale FiO2 niedriger (Raumluftbeimischung) – im Modell nicht abgebildet.
export const O2_SYSTEMS = {
  room: { label: 'Raumluft', min: 0, max: 0, std: 0, fio2: () => 0.21 },
  nasal: { label: 'Nasenbrille', min: 1, max: 6, std: 2, fio2: (f) => 0.21 + 0.04 * f },
  mask: { label: 'Einfache Gesichtsmaske', min: 5, max: 10, std: 6, fio2: (f) => 0.35 + 0.04 * (f - 5) },
  nrb: { label: 'Maske mit Reservoir', min: 10, max: 15, std: 15, fio2: (f) => 0.6 + 0.04 * (f - 10) },
};
// Kurzformen (Kompatibilität): z. B. 'nasal2', 'mask10', 'nrb15'
export const O2_DEVICES = {
  room: { label: 'Raumluft', fio2: 0.21 },
  nasal2: { label: 'Nasenbrille 2 l/min', fio2: 0.29 },
  nasal4: { label: 'Nasenbrille 4 l/min', fio2: 0.37 },
  mask10: { label: 'Einfache Gesichtsmaske 10 l/min', fio2: 0.55 },
  nrb15: { label: 'Maske mit Reservoir 15 l/min', fio2: 0.8 },
};
export function parseO2(device, flow) {
  if (O2_SYSTEMS[device]) return { system: device, flow: device === 'room' ? 0 : Number(flow ?? O2_SYSTEMS[device].std) };
  const m = /^(nasal|mask|nrb)(\d+)$/.exec(device ?? '');
  if (m) return { system: m[1], flow: Number(m[2]) };
  return null;
}

// Perfusoren: Laufraten in µg/kg/min, µg/min, mg/h oder ml/h (mit Konzentration in mg/ml).
// Die Voreinstellung 0,1 mg/ml (5 mg auf 50 ml) ist nur ein änderbarer Ausgangswert.
export const PERFUSORS = {
  norepinephrine: { label: 'Noradrenalin', defaultConcentration: 0.1 },
  epinephrine: { label: 'Adrenalin', defaultConcentration: 0.1 },
};

export const RATE_UNITS = {
  ugKgMin: 'µg/kg/min',
  ugMin: 'µg/min',
  mgH: 'mg/h',
  mlH: 'ml/h',
};

/** Rechnet eine Laufrate in µg/kg/min um. */
export function toUgKgMin(value, unit, weightKg, concentrationMgPerMl) {
  if (!Number.isFinite(value)) return NaN;
  switch (unit) {
    case 'ugKgMin': return value;
    case 'ugMin': return value / weightKg;
    case 'mgH': return (value * 1000) / 60 / weightKg;
    case 'mlH': return (value * concentrationMgPerMl * 1000) / 60 / weightKg;
    default: return NaN;
  }
}

/** Gleiche Laufrate in allen Einheiten (gerundet für die Anzeige). */
export function perfusorEquivalents(ugKgMin, weightKg, concentrationMgPerMl) {
  const ugMin = ugKgMin * weightKg;
  const r = (x, d) => Math.round(x * 10 ** d) / 10 ** d;
  return {
    ugKgMin: r(ugKgMin, 3),
    ugMin: r(ugMin, 1),
    mgH: r((ugMin * 60) / 1000, 2),
    mlH: r((ugMin * 60) / 1000 / concentrationMgPerMl, 1),
  };
}

/** Lineare Interpolation über Stützstellen [x, y] (x absteigend oder aufsteigend); außerhalb konstant. */
function interp(x, pts) {
  const asc = pts[0][0] < pts[pts.length - 1][0];
  const P = asc ? pts : [...pts].reverse();
  if (x <= P[0][0]) return P[0][1];
  if (x >= P[P.length - 1][0]) return P[P.length - 1][1];
  for (let i = 1; i < P.length; i++) if (x <= P[i][0]) { const [x0, y0] = P[i - 1], [x1, y1] = P[i]; return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0); }
  return P[P.length - 1][1];
}
// pH → Vigilanzminderung 0..1 (GCS ≈ 15 − 12·x): 7,30 wach; 7,22 ≈ GCS 12; 7,13 ≈ GCS 8; ≤ 6,98 GCS 3 (Modellannahme)
const CO2_NARCOSIS_VIGILANCE = [[7.3, 0], [7.25, 0.1], [7.2, 0.25], [7.13, 0.58], [7.05, 0.85], [6.98, 1]];
// pH → Dämpfung des Atemantriebs 0..1 (Apnoe ab ca. pH 6,9; Modellannahme)
const CO2_NARCOSIS_DRIVE = [[7.15, 0], [7.05, 0.35], [6.95, 0.8], [6.9, 1]];
// Beide pH-Kurven bilden die CO2-Narkose ab, also die RESPIRATORISCHE Azidose. Sie dürfen nicht bei einer
// rein metabolischen Azidose greifen: ein Patient mit Ketoazidose (pH 6,98 bei PaCO2 22 mmHg) hat maximalen
// Atemantrieb, keine Apnoe. Deshalb wird die Wirkung mit einem PaCO2-Tor skaliert (Modellannahme).
// Das Tor folgt dem ABSOLUTEN PaCO2: eine CO2-Narkose entsteht klinisch erst bei deutlich erhöhten
// Werten, nicht schon bei 50 mmHg. Werte als Modellannahme (keine belegte Schwelle).
const HYPERCAPNIA_GATE = [[45, 0], [55, 0.3], [70, 0.65], [85, 1]];

// Schwere Fehler, die die Bewertung beeinflussen (Zeitfenster werden mit errorTolerance der Stufe skaliert)
export const RHYTHMS = { PEA: 'pulslose elektrische Aktivität', VF: 'Kammerflimmern', pVT: 'pulslose ventrikuläre Tachykardie', ASY: 'Asystolie' };
export const ARREST_CAUSES = {
  hypoxia: 'Hypoxie', hypovolemia: 'Hypovolämie', tension: 'Spannungspneumothorax', hyperinflation: 'dynamische Überblähung', acidosis: 'schwere Azidose', vasoplegia: 'distributiver Schock (Vasoplegie)', cardiac: 'primär kardial',
  hypercapnia: 'Hyperkapnie mit respiratorischer Azidose (Hypoventilation)', circulatory: 'Kreislaufversagen ohne eindeutige Einzelursache',
};

const ALS_ERRORS = ['cardiacArrest', 'cprDelayed', 'lowCprFraction', 'inappropriateShock', 'cprWithPulse', 'prematureExtubation'];

export const CRITICAL_ERRORS = {
  delayedIntubation: { label: 'Verzögerte Intubation bei NIV-Versagen', why: 'Anhaltende Versagenszeichen unter NIV (hohe AF, großes VTe, Erschöpfung, Hypoxämie) sprechen für eine zeitnahe Intubation; verzögerte Intubation ist mit schlechterem Outcome assoziiert.' },
  prematureExtubation: { label: 'Extubation ohne erfüllte Kriterien', why: 'Vor der Extubation: wach und kooperativ, Spontanatmungsversuch bestanden (z. B. RSBI < 105), ausreichende Oxygenierung bei niedrigem PEEP/FiO2, Kreislauf stabil, Sekret beherrschbar.' },
  cprWithPulse: { label: 'Herzdruckmassage bei erhaltenem Kreislauf', why: 'Vor Beginn der Kompressionen Kreislaufstillstand sichern (Bewusstsein, Atmung, Puls, Monitor).' },
  cardiacArrest: { label: 'Kreislaufstillstand', why: 'Viele Stillstände im Krankenhaus kündigen sich an. Ursache benennen: Was hätte früher erkannt oder behandelt werden können?' },
  cprDelayed: { label: 'Herzdruckmassage verzögert', why: 'Jede Minute ohne Kompressionen verschlechtert die Prognose; Beginn innerhalb weniger Sekunden nach Erkennen.' },
  lowCprFraction: { label: 'Zu viele Unterbrechungen der Herzdruckmassage', why: 'Ziel ist ein Kompressionsanteil von über 80 %; Pausen nur kurz für Rhythmusanalyse und Schock.' },
  inappropriateShock: { label: 'Schock bei nicht defibrillierbarem Rhythmus', why: 'PEA und Asystolie werden nicht defibrilliert; Herzdruckmassage, Adrenalin, reversible Ursachen.' },
  intubationWithoutPreox: { label: 'Intubation ohne ausreichende Präoxygenierung', why: 'Ohne Präoxygenierung ist der O2-Speicher der Lunge klein – die sichere Apnoezeit während der Intubation ist kurz.' },
  paralysisWithoutHypnosis: { label: 'Relaxierung ohne ausreichende Narkose', why: 'Wachheit unter Relaxierung ist ein schweres, vermeidbares Ereignis: Hypnotikum vor oder zusammen mit dem Relaxans.' },
  apneaUnventilated: { label: 'Relaxierter Patient desaturiert ohne Beatmung', why: 'Relaxierte Patienten atmen nicht – bei Desaturation sofort Maskenbeatmung bzw. Oxygenierung sichern.' },
  severeHypoxemia: { label: 'Anhaltende schwere Hypoxämie', why: 'Eine anhaltende SaO2 unter 80 % gefährdet Herz und Gehirn; Oxygenierung hat Vorrang.' },
  sustainedHypotension: { label: 'Anhaltende schwere Hypotonie', why: 'Ein MAP unter 50 mmHg über Minuten bedeutet Organminderperfusion – Ursache behandeln, Volumen/Vasopressor.' },
  injuriousVentilation: { label: 'Lungenschädigende Beatmung', why: 'Hohe Tidalvolumina oder Plateaudrücke verursachen beatmungsassoziierte Lungenschäden.' },
  hyperoxiaCopd: { label: 'Anhaltende Hyperoxie bei Hyperkapnie-Risiko', why: 'Bei Hyperkapnie-Risiko kann unnötig hohe FiO2 den CO2-Anstieg verstärken; Ziel 88–92 %.' },
  overinflationHypotension: { label: 'Dynamische Überblähung mit Hypotonie', why: 'Intrinsischer PEEP erhöht den intrathorakalen Druck und senkt den venösen Rückstrom – Exspirationszeit verlängern.' },
  missedTensionPtx: { label: 'Spannungspneumothorax nicht rechtzeitig entlastet', why: 'Ein unbehandelter Spannungspneumothorax führt zum obstruktiven Schock.' },
  lateBleedingControl: { label: 'Blutungskontrolle zu spät', why: 'Ohne Blutungskontrolle ist jede Volumengabe nur Überbrückung.' },
  crystalloidExcess: { label: 'Mehr als 2 l Kristalloid', why: 'Große Kristalloidmengen verdünnen Gerinnungsfaktoren und Hb und verstärken die Koagulopathie.' },
  hypoventilationAcidosis: { label: 'Hypoventilation bei metabolischer Azidose', why: 'Bei niedrigem Bikarbonat trägt die Hyperventilation den pH. Fällt das Atemminutenvolumen nach Intubation unter den Eigenbedarf, steigt der PaCO2 und der pH stürzt ab (Henderson-Hasselbalch). Minutenvolumen am gemessenen PaCO2 vor Intubation ausrichten.' },
  insulinWithLowPotassium: { label: 'Insulin bei Kalium unter 3,5 mmol/l', why: 'Insulin verschiebt Kalium nach intrazellulär. Unter 3,5 mmol/l erst Kalium substituieren, Insulin aussetzen (ADA/EASD/JBDS/AACE/DTS-Konsensus 2024). Schwere Hypokaliämie ist mit erhöhter Sterblichkeit verbunden.' },
  routineBicarbonate: { label: 'Routinemäßige Bikarbonatgabe', why: 'Der Konsensus 2024 empfiehlt bei Ketoazidose keine routinemäßige Bikarbonatgabe. Das gepufferte H+ wird zu CO2 und verschlechtert den pH, wenn die Ventilation nicht mitsteigt; Insulin und Volumen beheben die Ursache.' },
  cardioversionWhenStable: { label: 'Kardioversion ohne Zeichen der Lebensgefahr', why: 'Der ERC/GRC-Algorithmus für Peri-Arrest-Tachykardien 2025 gilt ausdrücklich nicht für Sinustachykardien: Die Frequenz ist dort Folge und nicht Ursache, behandelt wird die Ursache. Bei Vorhofflimmern ist die elektrische Kardioversion bei akuter oder progredienter hämodynamischer Instabilität vorgesehen (ESC Vorhofflimmern 2024, Klasse I C) – ohne solche Zeichen nicht.' },
  unsynchronizedCardioversion: { label: 'Unsynchronisierter Schock beim Patienten mit Kreislauf', why: 'Beim Patienten mit Kreislauf wird der Schock auf die R-Zacke synchronisiert. Ein Schock in die vulnerable Phase kann Kammerflimmern auslösen. Ablauf und Energien lehrt der Master of Cor.' },
  oxygenOnlyDespiteFailure: { label: 'Nur Sauerstoff trotz schwerer Oxygenierungsstörung', why: 'Beim kardialen Lungenödem bessert nicht-invasive Überdruckbeatmung Atemnot, Herzfrequenz, Azidose und Hyperkapnie schneller als alleinige Sauerstofftherapie (3CPO, 1 069 Patienten; Sterblichkeit nach 7 Tagen unverändert). Bei Shunt hebt mehr FiO2 die Sättigung kaum – nötig ist Überdruck.' },
  vasodilatorBelowThreshold: { label: 'Vasodilatator unterhalb der Algorithmus-Schwelle', why: 'Im Lungenödem-Algorithmus der DGK Master Pocket-Leitlinie Akutversorgung 2026/2027 (S. 20) sind Vasodilatatoren erst ab systolisch 110 mmHg vorgesehen (Empfehlungsgrad IIb); darunter führt die Vorlastsenkung zum Druckabfall, ohne die Oxygenierung zu verbessern — dafür wirkt der Überdruck (CPAP). Die Schwelle stammt aus der Leitlinie; dass die Gabe darunter als schwerer Fehler gewertet wird, ist eine didaktische Festlegung dieses Projekts.' },
  crystalloidInEdema: { label: 'Kristalloid beim Lungenödem', why: 'Beim hydrostatischen Lungenödem erhöht jede Volumenzufuhr den Füllungsdruck und damit das Lungenwasser. Die Grenze von 500 ml ist eine Projektfestlegung und keine Leitlinienangabe.' },
  glucoseWithoutDextrose: { label: 'Glukose unter 13,9 mmol/l ohne Glukosezufuhr', why: 'Der Konsensus 2024 verlangt ab Glukose unter 13,9 mmol/l eine Glukoseinfusion (5–10 %) und Insulin 0,05 U/kg/h, damit die Ketose weiter behandelt werden kann, ohne eine Hypoglykämie auszulösen.' },
};

// MODELLANNAHME: Anteil des mittleren Schlagvolumens, ab dem ein Schlag peripher tastbar ist.
// Für diese Schwelle gibt es keine belegbare Quelle (siehe Fall 6, Abschnitt 7.2); sie ist
// ausschließlich eine Lehrfestlegung, damit das Pulsdefizit überhaupt darstellbar wird.
const PULSE_PALPABLE = 0.5;

// Alveolärer Totraumanteil der trockenen Lunge (Ausgangswert des Modells, siehe BASE_PARAMS)
const VD_ALV_DRY = 0.05;

// Anteil des ödembedingten Shunts, der unter Überdruck rekrutierbar ist (Lehrkalibrierung).
// Dass Überdruck beim kardialen Lungenödem rasch wirkt, ist belegt (3CPO); die Aufteilung ist Modellannahme.
const EDEMA_RECRUITABLE = 0.75;
// Anteil der Compliance, der beim überfluteten Patienten rekrutierbar ist, je Liter Lungenwasser.
// Modellannahme (Lehrkalibrierung): dient nur dazu, dass Rekrutierung im Ödem überhaupt greift.
const EDEMA_COMPLIANCE_RECRUITABLE = 0.55;

// Physiologische Konstanten des Modells (Herleitung in docs/MODELL.md)
const K = {
  hrBase: 72,
  svrBase: 17.5, // mmHg·min/l
  rvr: 1.2, // mmHg·min/l
  cSys: 0.12, // l/mmHg, Kapazität des venösen Systems
  svMax: 0.135, // l
  pHalf: 4, // mmHg
  cArt: 1.6, // ml/mmHg
  mapSet: 90,
  gainHR: 1.2,
  gainSVR: 0.9,
  gainVenous: 1.2, // l pro Einheit relativer MAP-Abweichung
  gainFill: 0.8, // Anteil des Füllungssignals am Reflexantrieb (Kalibrierung an LBNP-Mustern)
  co2CapFast: 0.4, // ml CO2/mmHg/kg, schnelles Kompartiment (Blut/Lunge) – Modellannahme
  co2CapSlow: 0.6, // ml CO2/mmHg/kg, langsames Kompartiment (Gewebe) – Modellannahme
  co2TauSlow: 10, // min, Austausch-Zeitkonstante langsames Kompartiment – Modellannahme
  vdAnatPerKg: 0.0022, // l/kg PBW
  vdTube: 0.05,
  // Zusätzlicher alveolärer Totraum unter Narkose/Intubation (Atelektasen, V/Q). Kalibriert an VitalDB
  // (OP, kontrolliert beatmet, ohne Thoraxchirurgie: PaCO2 − etCO2 Median 6, IQR 4–9 mmHg; Analysen/bga_vitaldb_v2.py)
  vdAlvTube: 0.05,
  vdMask: 0.1,
  rTube: 4,
  do2CritPerM2: 330, // ml/min/m²
  lactateClearancePerMin: 0.035,
  pmusMax: 45, // maximal nachführbarer Atemmuskeldruck in cmH2O (Kalibrierung; MIP gesunder Erwachsener deutlich höher)
  chemoCO2: 2.0, // l/min pro mmHg
  ve0: 6,
};

function bsa(heightCm, weightKg) {
  return Math.sqrt((heightCm * weightKg) / 3600); // Mosteller
}

/** Monitor-Alarmgrenzen: Voreinstellung (Beispielwerte eines Monitors, keine Leitlinie) – von Lernenden anpassbar. */
export const ALARM_PARAMS = {
  hr: { label: 'HF', unit: '/min', lo: 50, hi: 120, step: 5 },
  spo2: { label: 'SpO2', unit: '%', lo: 90, hi: null, step: 1 },
  sys: { label: 'RR systolisch', unit: 'mmHg', lo: 90, hi: 180, step: 5 },
  map: { label: 'MAP', unit: 'mmHg', lo: 65, hi: null, step: 5 },
  etco2: { label: 'etCO2', unit: 'mmHg', lo: 30, hi: 50, step: 1 },
  rr: { label: 'AF', unit: '/min', lo: 8, hi: 30, step: 1 },
  temp: { label: 'Temperatur', unit: '°C', lo: 35.5, hi: 38.5, step: 0.1 },
};

/**
 * Maximaler Durchfluss je Zugang (ml/min, Schwerkraft, Wasser) – Herstellerangaben/Studien:
 * PVK 14/16/18/20/22 G ≈ 240/180/90/60/35 ml/min (typische Herstellerangaben, z. B. Lippincott/Wolters Kluwer IV Catheter
 * Reference 2026; BD Insyte); i.o. ohne/mit Druckbeutel: Tibia 73/165, Humerus 84/153 ml/min (Ong et al., Am J Emerg
 * Med 2009); ZVK 3-lumig: distal (16 G) 52, medial/proximal (18 G) je 26 ml/min (Lippincott Pocket Card 2025).
 * Druckbeutel bei PVK/ZVK: Faktor 1,5 (Annahme, nicht belegt). Blutprodukte (höhere Viskosität) nicht gesondert modelliert.
 */
export const ACCESS_FLOW = {
  pvk: { 14: 240, 16: 180, 18: 90, 20: 60, 22: 35 },
  io: { humerus: { gravity: 84, pressure: 153 }, tibia: { gravity: 73, pressure: 165 } },
  zvk: { gravity: 104, lumens: 'distal 52 + medial 26 + proximal 26' },
};

/** Gefäßzugänge: Dauer und Erfolgswahrscheinlichkeit (Kalibrierung; PVK im Schock 50 % nach Vorgabe des Fallautors). */
export const ACCESS_KINDS = {
  pvk: { name: 'Peripherer Venenzugang', short: 'PVK', durSec: [60, 120], p: 0.9, pShock: 0.5 },
  io: { name: 'Intraossärer Zugang', short: 'i.o.', durSec: [50, 70], p: 0.95, pShock: 0.95 },
  zvk: { name: 'Zentraler Venenkatheter', short: 'ZVK', durSec: [840, 960], p: 0.95, pShock: 0.95 },
};

const FLUID_NAMES = { crystalloid: 'Kristalloid (balanciert)', nacl09: 'Natriumchlorid 0,9 %', glucose5: 'Glukose 5 %', glucose10: 'Glukose 10 %', prbc: 'Erythrozytenkonzentrat', ffp: 'Gefrorenes Frischplasma (FFP)', plt: 'Thrombozytenkonzentrat' };
const FLUID_SHORT = { crystalloid: 'Kristalloid', nacl09: 'NaCl 0,9 %', glucose5: 'G 5 %', glucose10: 'G 10 %', prbc: 'EK', ffp: 'FFP', plt: 'TK' };
// Kristalloide Lösungen im Sinne von Verteilung, Wärmebilanz und Gerinnungsverdünnung
const CRYSTALLOIDS = new Set(['crystalloid', 'nacl09', 'glucose5', 'glucose10']);
// Zusammensetzung in mmol/l (Richtwerte handelsüblicher Lösungen, keine Produktangabe):
// balanciertes Kristalloid stellvertretend Na 140 / Cl 110 (z. B. Ringer-Acetat, Sterofundin),
// NaCl 0,9 % Na 154 / Cl 154, Glukose 5 % = 50 g/l / 180 g/mol = 278 mmol/l ohne Elektrolyte.
const FLUID_COMPOSITION = {
  crystalloid: { na: 140, cl: 110, glucose: 0 },
  nacl09: { na: 154, cl: 154, glucose: 0 },
  glucose5: { na: 0, cl: 0, glucose: 278 },
  glucose10: { na: 0, cl: 0, glucose: 555 },
  prbc: { na: 140, cl: 110, glucose: 0 },
  ffp: { na: 140, cl: 110, glucose: 0 },
  plt: { na: 140, cl: 110, glucose: 0 },
};

/** Version der Engine (für Feedback und Debriefing). */
export const ENGINE_VERSION = '0.19.0';

export class Simulation {
  constructor(scenarioOrId, level = 1, { seed = 1, warmupSec = 900, access = null } = {}) {
    this.scenario = typeof scenarioOrId === 'string' ? SCENARIOS[scenarioOrId] : scenarioOrId;
    if (!this.scenario) throw new Error(`Unbekanntes Szenario: ${scenarioOrId}`);
    this.difficulty = getDifficulty(level);
    this.p = resolveParams(this.scenario, this.difficulty.severity, this.difficulty.id);
    this.patient = { ...this.scenario.patient };
    this.pbw = predictedBodyWeight(this.patient.sex, this.patient.heightCm);
    this.bsa = bsa(this.patient.heightCm, this.patient.weightKg);
    this.rng = makeRng(seed);
    this.labRng = makeRng(seed + 7919);
    this.accessRng = makeRng(seed + 104729); // eigener Zufallsstrom für Punktionserfolg // eigener Zufallsstrom für zusätzliche Laborwerte (verändert den Physiologie-Verlauf nicht)

    this.t = 0;
    this.stepCount = 0;
    this.airway = 'none';
    this.o2Device = this.scenario.initial?.o2Device ?? 'room';
    this.airwayAdjunct = false;
    this.settings = { mode: 'OFF', vt: 0.5, rr: 14, peep: 5, fio2: 1.0, ti: 1.0, pause: 0, pinsp: 15, pmax: 40, cycle: 25, rise: 0.15, nivMode: 'S', trigger: 2, backupRate: 12, tiBackup: 1.0 };

    this.resp = {
      V: 0,
      flow: 0,
      paw: 0,
      phase: 'exp',
      phaseT: 0,
      cycleT: 0,
      breathDur: 5,
      recruitFrac: 0,
      rAdd: 0,
      cur: this._newBreath(),
      last: null,
      spont: { rr: 12, vt: 0.5 },
      pmusAmp: 6,
      pmus: 0,
      timeSinceBreath: 0,
      pmeanAcc: 0,
      pmeanN: 0,
      pmean: 0,
    };
    this.gas = { va: 4.5, paco2: this.p.paco2Initial, pao2Alv: 100, pao2: 90, sao2: 0.97, cao2: 18, cvo2: 13, svo2: 0.75, vo2: this.p.vo2 };
    this.circ = {
      hr: K.hrBase,
      co: 5,
      map: 90,
      mapLag: 90,
      rap: 2,
      sys: 120,
      dia: 75,
      svr: K.svrBase,
      pitLag: -3,
      vsBase: this.p.stressedVolume,
      bloodVolume: 0.07 * this.patient.weightKg,
      ppvMin: Infinity,
      ppvMax: -Infinity,
      ppv: 0,
    };
    this.met = { lactate: this.p.lactate0, hco3: this.p.hco3Base, ph: 7.4, fatigue: 1, temp: this.p.temperature, vo2Demand: this.p.vo2, vco2: this.p.vco2, breakdown: {} };
    if (this.p.metabolicModel) {
      // Zustandsgrößen des Stoffwechselmoduls. kState ist das Kalium OHNE pH-Verschiebung;
      // das gemessene Kalium entsteht erst in _electrolytes (Azidose hebt es an).
      Object.assign(this.met, {
        ketones: this.p.ketones0,
        glucose: this.p.glucose0,
        na: this.p.na0,
        cl: this.p.cl0,
        kState: this.p.k0,
        ag: this.p.agBase,
      });
      // Die Bewusstseinstrübung der Ketoazidose kommt vor allem aus der Hyperosmolalität, nicht aus dem pH.
      // Sie bildet sich deshalb zurück, wenn die Glukose fällt (Konsensus 2024, Schweregradtabelle).
      this.encephalopathy0 = this.p.encephalopathy ?? 0;
      this._ketoDerive();
    }
    // Lungenödem: Füllungsdruck und Lungenwasser als Zustandsgrößen (nur bei edemaModel)
    this.edema = { lap: this.p.lap0, water: this.p.water0 ?? 0, water0: Math.max(this.p.water0 ?? 0, 0.01), vd0: this.p.vdAlvFrac, co2Set0: this.p.co2Setpoint, on: !!this.p.edemaModel };
    if (this.p.edemaModel) {
      const shuntTotal0 = (this.p.shuntPerWater ?? 0) * this.edema.water;
      this.p.shuntFixed = (this.p.shuntDry ?? 0.03) + (1 - EDEMA_RECRUITABLE) * shuntTotal0;
      this.p.shuntRecruitable = EDEMA_RECRUITABLE * shuntTotal0;
      this.p.complianceOpen = (this.p.complianceDry ?? 0.08) * (1 - (this.p.compliancePerWater ?? 0) * this.edema.water);
      this.p.recruitable = clamp(EDEMA_COMPLIANCE_RECRUITABLE * this.edema.water, 0, 0.5);
    }
    // Rhythmuszustand. Ohne rhythmModel bleibt alles neutral (svFactor 1, kein Pulsdefizit),
    // damit sich für die bestehenden Szenarien nichts ändert.
    this.rhythm = {
      kind: this.p.rhythmModel ? (this.p.rhythm0 ?? 'sinus') : 'sinus',
      rrMs: [],
      svFactor: 1,
      pulseDeficit: 0,
      beats: 0,
      beatDebt: 0,
      cardioversions: [],
      converted: false,
    };
    this.drugs = {
      propofol: { cp: 0, ce: 0 },
      ketamine: { cp: 0, ce: 0 },
      morphine: { cp: 0, ce: 0 },
      fentanyl: { cp: 0, ce: 0 },
      analgNo: { cp: 0, ce: 0 }, // Nichtopioid-Analgesie (Paracetamol, Metamizol)
      kcl: { pending: 0, rate: 0, effect: 0 },
      insulin: { rate: 0, total: 0, startedAt: null }, // Normalinsulin-Perfusor in U/h
      nahco3: { pending: 0, rate: 0, total: 0, co2Debt: 0, extraVco2: 0 },
      nitroglycerin: { rate: 0, effect: 0, total: 0 }, // mg/h, Wirkanteil 0..1
      furosemide: { total: 0, effect: 0, givenAt: null }, // mg, Wirkanteil 0..1

      naloxone: { cp: 0 },
      broncho: { cp: 0, ce: 0, beta: 0 },
      terbutaline: { depot: 0 },
      magnesium: { inf: 0, ce: 0 },
      steroid: { cp: 0, ce: 0 },
      hydrocortisone: { cp: 0, ce: 0 },
      atropine: { cp: 0 },
      antipyretic: { cp: 0, ce: 0 },
      metamizole: { cp: 0 },
      rocuronium: { cp: 0, ce: 0 },
      norepinephrine: { rate: 0, ce: 0, bolus: 0 },
      epinephrine: { rate: 0, ce: 0, bolus: 0 },
      fluids: [],
      crystalloidTotal: 0,
    };
    this.ptx = { active: false, since: 0, decompressing: -1 };
    this.bleedingControlAt = -1;
    this.residualBleeding = 0;
    this.intubation = { inProgress: false, endsAt: 0, attempts: 0, intubatedAt: -1 };
    this.artLine = { placed: false, readyAt: -1 };
    this.nibp = { intervalSec: 180, lastAt: -Infinity, value: null };
    this.monitor = { spo2Lag: 0.97 };
    this.neuro = { impair: this.p.encephalopathy ?? 0, components: {} };
    this.arrest = { active: false, since: -1, lowSec: 0, rhythm: null, cause: null, events: 0 };
    // Reanimation (ALS): Zustand und Qualitätskennzahlen
    this.als = {
      cpr: false, quality: 'good', pauseUntil: 0, cprSec: 0, arrestSec: 0, noFlowSec: 0, vfNoFlowSec: 0,
      firstCprAt: null, firstShockAt: null, shocks: 0, adrenaline: [], amiodaroneMg: 0, amiodaroneAt: null,
      rosc: [], episodes: 0, inappropriateShocks: 0, stun: 1,
    };
    this.labs = { pending: [], results: [] };
    this.firedEvents = new Set();
    this.eventCond = {};
    this.hintCooldown = {};
    this.log = [];
    this.metrics = {
      spo2Below: 0,
      spo2Above: 0,
      mapBelow: 0,
      vtHigh: 0,
      pplatHigh: 0,
      dpHigh: 0,
      autoPeepHigh: 0,
      secondsElapsed: 0,
    };
    this.waves = { paw: [], flow: [], vol: [] };
    this.mechanics = null;
    this.outcome = { status: 'running', at: null, reason: null };
    this.completionState = { stableSince: null, criteria: [], eventsSettled: true };
    this.errors = [];
    this.sedationLevel = 0.5;
    this.prone = { on: false, turningUntil: 0, since: null, effect: 0, responder: null, turns: 0 };
    this.escalation = { proneSec: 0, proneIndicatedAt: null, proneRequestedAt: null, minPF: null, respSec: 0, respIndicatedAt: null };
    this.errorTimers = {};
    this.history = [];
    this.crit = { ptx: [], arrests: [], failedIntubations: [], roscs: [] };
    this.coag = this._initCoag();
    // SOAP ME (Vorbereitung Notfallintubation) und DOPES/HANDS (Beatmungsnotfall)
    this.soapme = { S: null, A: null, P: null, M: null, E: null, atIntubation: null };
    this.positioned = false;
    this.ventEmerg = null; // { kind, at, steps: {H,A,N,D,S}, resolvedAt }
    this.ventFault = null; // aktive neue Ursache: equipment | pressing | stomach
    this.gastricTube = false;
    // Gefäßzugang: ab Stufe 3 Aufgabe der Lernenden (Stufe 1–2: Zugang vorhanden). Option `access` für Tests.
    {
      // Alle Stufen: Zugang muss gelegt werden (Stufe 1–2: Standard-PVK 18 G; Stufe 1 gelingt immer,
      // ab Stufe 2 im Schock nur 50 %; ab Stufe 3 Kanülengröße/i.o.-Ort/ZVK wählbar)
      const need = true;
      const init = access ? [access] : this.scenario.vascularAccess?.initial ?? [];
      this.access = { required: need, lines: init.map((kind) => ({ kind, at: 0, initial: true, gauge: 18, site: 'humerus' })), pending: null, attempts: [], pressureBag: false, limited: false };
    }
    this.learnerTargets = null;
    this.alarmLimits = Object.fromEntries(Object.entries(ALARM_PARAMS).map(([k, v]) => [k, { lo: v.lo, hi: v.hi, ...(this.scenario.alarmDefaults?.[k] ?? {}) }]));
    this.alarmLog = { changes: 0, outside: Object.fromEntries(Object.keys(ALARM_PARAMS).map((k) => [k, 0])) };
    this.warmingUp = true;

    this.resp.recruitFrac = this._sustainableFraction(0);
    this._advanceInternal(warmupSec);
    this.warmingUp = false;
    this.t = 0;
    // Szenarien, die selbst unter der Hypoxämie-Schwelle starten (z. B. Lungenödem Schweregrad 3–4).
    this.hypoxemicStart = this.gas.sao2 < 0.82;
    this.metrics.secondsElapsed = 0;
    this.log = [];
    this._log('info', `Szenario gestartet: ${this.difficulty.showGoalsLive ? this.scenario.title : this.scenario.caseTitle ?? 'Fall'} (Stufe ${this.difficulty.id} – ${this.difficulty.name})`);
  }

  // ------------------------------------------------------------------ Hilfsfunktionen
  /** Geräte-Messung (NIV/PSV): jeder abgegebene Hub (patientengetriggert, zeitgesteuert, Autotrigger) beginnt eine neue Messung. */
  _deviceBreath(timed) {
    const r = this.resp;
    const d = r.dev ?? (r.dev = { list: [], t0: this.t, vOut: 0, timed: false });
    if (this.t - d.t0 > 0.3) d.list.push({ t: d.t0, dur: this.t - d.t0, vtOut: d.vOut, timed: d.timed });
    if (d.list.length > 12) d.list.shift();
    d.t0 = this.t; d.vOut = 0; d.timed = !!timed;
    r.cur.delivered = (r.cur.delivered ?? 0) + 1;
  }

  /** Gemessene Atemfrequenz unter NIV/PSV (abgegebene Hübe der letzten 30 s) oder null. */
  _devRate() {
    if (!this.supported || (this.niv && this.settings.nivMode === 'CPAP') || !this.resp.dev) return null;
    const dl = this.resp.dev.list.filter((b) => this.t - b.t < 30);
    return dl.length >= 2 ? 60 / (dl.reduce((a, b) => a + b.dur, 0) / dl.length) : null;
  }

  _newBreath() {
    return { vtIn: 0, vtOut: 0, ppeak: -Infinity, palvMax: -Infinity, pplatMeasured: null, startT: 0, support: { on: false, done: false, t0: 0, peak: 0, n: 0, tOff: 0, trigT: -1 } };
  }

  _log(type, text, data) {
    if (this.warmingUp) return;
    this.log.push({ t: this.t, type, text, ...(data ? { data } : {}) });
  }

  get fio2() {
    // Geräteausfall (DOPES „E“): Druckgasversorgung O2 ausgefallen – der Respirator liefert nur Raumluft
    if (this.ventFault?.kind === 'equipment' && this.airway === 'tube' && ['VC', 'PC', 'PSV'].includes(this.settings.mode)) return 0.21;
    if (this.settings.mode !== 'OFF' || this.airway === 'tube') return this.settings.fio2;
    const o = parseO2(this.o2Device);
    return o ? +O2_SYSTEMS[o.system].fio2(o.flow).toFixed(2) : 0.21;
  }

  /** Positivdruckbeatmung mit kontrollierten Atemzügen (VC, PC, Beutel-Masken-Beatmung). */
  get ventilated() {
    return ['VC', 'PC', 'BVM'].includes(this.settings.mode);
  }

  get niv() {
    return this.settings.mode === 'NIV';
  }

  /** Druckunterstützte Spontanatmung über Tubus (CPAP/ASB bzw. PSV). */
  get psv() {
    return this.settings.mode === 'PSV' && this.airway === 'tube';
  }

  /** Spontanatmung mit Druckunterstützung – NIV oder PSV. */
  get supported() {
    return this.niv || this.psv;
  }

  get paralyzed() {
    return this.drugs.rocuronium.ce > 0.4;
  }

  get hypnosis() {
    return this.drugs.propofol.ce + this.drugs.ketamine.ce;
  }

  /** Spannungspneumothorax beginnt: je höher die Stufe (Schwere), desto rascher und ausgeprägter (Kalibrierung). */
  _startPtx() {
    const sev = this.difficulty.severity ?? 0;
    const lvl = sev < 0.2 ? 1 : sev < 0.5 ? 2 : sev < 0.85 ? 3 : 4;
    this.ptx.active = true;
    this.ptx.since = this.t;
    this.crit.ptx.push({ t: this.t, ctx: this._ptxCtx ?? { kind: 'trainer' }, decompressAt: null });
    this._ptxCtx = null;
    // Dauer bis zum Vollbild (s) und max. intrathorakaler Druckanstieg (mmHg). Ergebnis ohne Entlastung bei
    // behandelter Blutung: Kreislaufstillstand nach ca. 8 (Stufe 2), 6 (Stufe 3), 4–5 min (Stufe 4) – Kalibrierung.
    this.ptx.dur = { 1: 480, 2: 480, 3: 360, 4: 360 }[lvl];
    this.ptx.pitMax = { 1: 22, 2: 22, 3: 18, 4: 18 }[lvl];
  }

  /** Fortschritt des Spannungspneumothorax 0–1; Dauer bis zum Vollbild und maximaler intrathorakaler Druckanstieg je Stufe (Kalibrierung). */
  _ptxProg() {
    return this.ptx.active ? Math.min(1, (this.t - this.ptx.since) / (this.ptx.dur ?? 300)) : 0;
  }

  _compliance() {
    const ptxFactor = this.ptx.active ? 1 - Math.min(0.4, this._ptxProg() * 0.4) : 1;
    const stomach = this.ventFault?.kind === 'stomach' ? 0.65 : 1; // Magenüberblähung: Zwerchfellhochstand (Kalibrierung)
    return this.p.complianceOpen * (1 - this.p.recruitable * (1 - this.resp.recruitFrac)) * ptxFactor * stomach;
  }

  /** Anteil des reversiblen Atemwegswiderstands, der durch Inhalation aufgehoben ist (0..1). */
  get bronchodilation() {
    const d = this.drugs;
    return clamp(d.broncho.ce + 0.15 * d.magnesium.ce + 0.12 * clamp(d.steroid.ce, 0, 1), 0, 1);
  }

  /** Wirksamer Opioideffekt nach Abzug des Antagonisten (0..1,5). */
  get opioid() {
    return clamp(this.drugs.morphine.ce + this.drugs.fentanyl.ce - this.drugs.naloxone.cp, 0, 1.5);
  }

  _rInsp() {
    const rev = 1 - (this.p.rReversible ?? 0) * this.bronchodilation;
    return this.p.rInsp * rev + (this.airway === 'tube' ? K.rTube : 0) + this.resp.rAdd + this._pressR() + this._upperAirwayR();
  }

  _rExp() {
    const rev = 1 - (this.p.rReversible ?? 0) * this.bronchodilation;
    return this.p.rExp * rev + (this.airway === 'tube' ? K.rTube : 0) + this.resp.rAdd + this._pressR() + this._upperAirwayR();
  }

  /** Grad der Verlegung der oberen Atemwege bei Bewusstseinsminderung (0..1): Zurückfallen der Zunge, Schnarchen. */
  _upperAirwayObstruction() {
    if (this.airway === 'tube' || this.arrest.active) return 0;
    const gcs = this._vigilance().gcs;
    let o = clamp((9 - gcs) / 6, 0, 1);
    if (this.airwayAdjunct) o *= 0.15; // Esmarch-Handgriff/Guedel-/Wendl-Tubus
    if (this.niv || this.settings.mode === 'BVM') o *= 0.5; // Überdruck schient die oberen Atemwege teilweise
    return o;
  }

  /** Zusätzlicher Widerstand durch Atemwegsverlegung (cmH2O/l/s, Modellannahme). */
  _upperAirwayR() {
    return 25 * this._upperAirwayObstruction();
  }

  /** Exspiratorischer Fluss mit Flusslimitierung: Gegendruck ist max(Paw, Pcrit) („Wasserfall“). */
  _expFlow(paw) {
    const pel = this._pel(this.resp.V);
    const pc = this.p.pCrit ?? 0;
    if (pc > 0) {
      // Flusslimitierung entwickelt sich in den ersten ca. 0,12 s der Exspiration: anfangs entleeren sich die zentralen
      // Atemwege über einen kleineren Widerstand (kurze Spitze), danach kollabieren die kleinen Atemwege („Knick“ der Flusskurve).
      const k = Math.min(1, (this.resp.expT ?? 0) / 0.12);
      const rTube = this.airway === 'tube' ? K.rTube : 0;
      const rEff = rTube + (this._rExp() - rTube) * (0.35 + 0.65 * k);
      const back = paw + (Math.max(paw, pc) - paw) * k;
      if (pel > back) return (back - pel) / rEff;
      return pel < paw ? (paw - pel) / this._rInsp() : 0;
    }
    const back = Math.max(paw, pc);
    if (pel > back) return (back - pel) / this._rExp();
    // Inspiratorisch gerichteter Druckgradient (z. B. PEEP-Erhöhung): freier Einstrom
    return pel < paw ? (paw - pel) / this._rInsp() : 0;
  }

  _pel(V) {
    const C = this._compliance();
    const vod = C * 26; // Überdehnung ab ca. 26 cmH2O elastischem Druck
    const extra = V > vod ? 300 * (V - vod) * (V - vod) : 0;
    return V / C + extra;
  }

  _sustainableFraction(pee) {
    if (this.p.recruitable <= 0) return 1;
    return 1 / (1 + Math.exp(-(pee - this.p.pClose50) / 3));
  }

  _openingFraction(palvMax) {
    if (this.p.recruitable <= 0) return 1;
    return 1 / (1 + Math.exp(-(palvMax - (this.p.pClose50 + this.p.openingOffset)) / 3));
  }

  /** Zusatzwiderstand durch Pressen/Husten bei zu flacher Narkose (DOPES „S“, Kalibrierung). */
  _pressR() {
    return this.ventFault?.kind === 'pressing' && !this.paralyzed ? 12 : 0;
  }

  static get DOPES() {
    return {
      dislocation: { letter: 'D', label: 'Dislokation (akzidentelle Extubation)' },
      obstruction: { letter: 'O', label: 'Obstruktion (Sekretverlegung des Tubus)' },
      patient: { letter: 'P', label: 'Patient (Spannungspneumothorax)' },
      equipment: { letter: 'E', label: 'Equipment (Ausfall der O2-Druckgasversorgung am Respirator)' },
      stomach: { letter: 'S', label: 'Stomach (Magenüberblähung nach Maskenbeatmung)' },
      pressing: { letter: 'S', label: 'Sedation (Pressen bei zu flacher Narkose)' },
    };
  }

  /** Beatmungsnotfall beginnen (Ereignis oder Trainer). Neue Ursachen wirken über ventFault. */
  _startVentEmergency(kind) {
    if (this.ventEmerg && this.ventEmerg.resolvedAt === null) return false;
    if (['equipment', 'pressing', 'stomach'].includes(kind)) {
      if (this.airway !== 'tube') return false;
      this.ventFault = { kind, since: this.t };
      if (kind === 'pressing') { this.sedationLevel = Math.min(this.sedationLevel ?? 0.5, 0.15); this.drugs.propofol.cp = Math.min(this.drugs.propofol.cp, 0.15); this.drugs.propofol.ce = Math.min(this.drugs.propofol.ce, 0.3); }
      if (kind === 'stomach') this.gastricTube = false;
    }
    this.ventEmerg = { kind, at: this.t, steps: {}, resolvedAt: null };
    return true;
  }

  _hands(letter) {
    const v = this.ventEmerg;
    if (v && v.resolvedAt === null && v.steps[letter] === undefined) v.steps[letter] = this.t;
  }

  _updateVentEmergency() {
    const v = this.ventEmerg;
    if (!v || v.resolvedAt !== null) return;
    v.minSpo2 = Math.min(v.minSpo2 ?? 100, Math.round(this.gas.sao2 * 100));
    const f = this.ventFault;
    let ok = false;
    if (v.kind === 'obstruction') ok = this.resp.rAdd <= 0;
    else if (v.kind === 'patient') ok = !this.ptx.active;
    else if (v.kind === 'dislocation') ok = this.airway === 'tube';
    else if (v.kind === 'equipment') ok = !f;
    else if (v.kind === 'stomach') ok = this.gastricTube;
    else if (v.kind === 'pressing') ok = this.paralyzed || this.hypnosis > 0.6;
    if (ok) {
      v.resolvedAt = this.t;
      if (f && v.kind !== 'equipment') this.ventFault = null;
      if (v.kind === 'pressing' && this.sedationLevel < 0.5) this.sedationLevel = 0.5; // Sedierungsperfusor wieder angeschlossen (Ursache: Spritze leer)
      this._log('info', 'Beatmungsproblem behoben', { hidden: !this.difficulty.hints });
    }
  }

  _propofolAgeFactor() {
    return Math.exp(0.012 * ((this.patient.age ?? 35) - 35));
  }

  _vdAnat() {
    // Tubus überbrückt die oberen Atemwege (ca. 40 % des anatomischen Totraums)
    return K.vdAnatPerKg * this.pbw * (this.airway === 'tube' ? 0.6 : 1);
  }

  _vdApparatus() {
    if (this.airway === 'tube') return K.vdTube;
    if (this.settings.mode === 'BVM') return K.vdMask;
    return 0;
  }

  _vdAlvFrac() {
    let f = this.p.vdAlvFrac + (this.airway === 'tube' ? K.vdAlvTube : 0);
    f += this.p.o2VdSensitivity * Math.max(0, this.fio2 - 0.28);
    const palv = this.resp.last?.palvMax ?? 0;
    if (this.ventilated && palv > 30) f += 0.1 * Math.min(1, (palv - 30) / 10);
    if (this.circ.co < 3) f += 0.2 * (3 - this.circ.co) / 3;
    return clamp(f, 0, 0.8);
  }

  // ------------------------------------------------------------------ öffentliche API
  advance(seconds) {
    this._advanceInternal(seconds);
    return this.snapshot();
  }

  _advanceInternal(seconds) {
    const n = Math.round(seconds / DT);
    for (let i = 0; i < n; i++) this._step();
  }

  _step() {
    this._stepMechanics(DT);
    this.resp.expT = this.resp.flow < 0 ? (this.resp.expT ?? 0) + DT : 0;
    this._measureStep(DT);
    this.stepCount++;
    if (this.stepCount % SLOW_EVERY === 0) this._stepSlow(DT * SLOW_EVERY);
    if (!this.warmingUp && this.stepCount % WAVE_EVERY === 0) this._recordWave();
    this.t += DT;
  }

  // ------------------------------------------------------------------ Atemmechanik
  _stepMechanics(dt) {
    const r = this.resp;
    const s = this.settings;
    r.phaseT += dt;
    r.cycleT += dt;
    r.timeSinceBreath += dt;

    if (this.intubation.inProgress || (this.arrest.active && !this.ventilated)) {
      // Bei Kreislaufstillstand ventiliert NIV nicht (keine Eigenatmung, Maske/Gerät nicht für die Reanimation ausgelegt)
      if (this.arrest.active && this.niv && !r.nivArrestHint && this.difficulty.hints) {
        r.nivArrestHint = true;
        this._log('hint', 'NIV ersetzt bei Kreislaufstillstand keine Beatmung: Beutel-Masken-Beatmung 30:2 oder Atemweg sichern.');
      }
      this._passive(dt, 0);
      return;
    }

    if (this.ventilated) {
      const tCycle = 60 / s.rr;
      // Okklusionsmanöver: Ventile geschlossen, kein Fluss, Paw gleicht sich dem Alveolardruck an
      if (r.hold) {
        const h = r.hold;
        h.left -= dt;
        r.flow = 0;
        // Druckausgleich (Pendelluft/Spannungsrelaxation vereinfacht) mit τ ≈ 0,15 s
        r.paw += (this._pel(r.V) - r.paw) * Math.min(1, dt / 0.15);
        if (h.left <= 0) {
          if (h.kind === 'insp') {
            const pplat = r.paw;
            const vt = r.V - (r.cur.vStart ?? 0);
            const pee = r.last?.peeTotal ?? s.peep;
            const cstat = (vt * 1000) / Math.max(pplat - pee, 0.5);
            const raw = s.mode === 'VC' && r.cur.flowInsp > 0 ? (r.cur.ppeak - pplat) / r.cur.flowInsp : null;
            this.mechanics = { t: this.t, kind: 'insp', ppeak: r.cur.ppeak, pplat, peeTotal: pee, cstat, raw, tau: raw !== null ? (raw * cstat) / 1000 : null };
            r.cur.pplatMeasured = pplat;
            this._log('measure', `Inspirationshalt: Ppeak ${r.cur.ppeak.toFixed(1)}, Pplat ${pplat.toFixed(1)} cmH2O · Cstat ${cstat.toFixed(0)} ml/cmH2O` + (raw !== null ? ` · Raw ${raw.toFixed(1)} cmH2O/l/s · τ ${((raw * cstat) / 1000).toFixed(2)} s` : ' · Raw nur unter VC (konstanter Fluss) bestimmbar'));
            r.cycleT = Math.min(s.ti, tCycle * 0.8); // Exspiration beginnt nach dem Halt
          } else {
            const pee = r.paw;
            this.mechanics = { ...(this.mechanics ?? {}), t: this.t, kind: 'exp', peeTotal: pee, autoPeep: Math.max(0, pee - s.peep) };
            this._log('measure', `Exspirationshalt: PEEPtotal ${pee.toFixed(1)} cmH2O · intrinsischer PEEP ${Math.max(0, pee - s.peep).toFixed(1)} cmH2O`);
            r.cycleT = tCycle; // nächster Atemzug startet sofort
          }
          r.hold = null;
        }
        r.pmeanAcc += r.paw;
        r.pmeanN++;
        return;
      }
      if (r.disconnectUntil > this.t) {
        this._passive(dt, 0);
        return;
      }
      if (r.cycleT >= tCycle) {
        if (r.holdRequest === 'exp') { r.holdRequest = null; r.hold = { kind: 'exp', left: 3 }; r.paw = s.peep; return; }
        this._startBreath(tCycle);
      }
      const ti = Math.min(s.ti, tCycle * 0.8);
      if (r.holdRequest === 'insp' && r.cycleT >= ti && r.cycleT - dt < ti) { r.holdRequest = null; r.hold = { kind: 'insp', left: 2 }; return; }
      const inInsp = r.cycleT < ti;
      const leak = s.mode === 'BVM' && this.airway !== 'tube' ? 0.75 : 1;
      if (inInsp) {
        r.phase = 'insp';
        if (s.mode === 'VC') {
          const tf = Math.max(ti - s.pause, 0.2);
          if (r.cycleT < tf) {
            r.flow = s.vt / tf;
            r.cur.flowInsp = r.flow;
            r.V += r.flow * dt;
            r.paw = this._pel(r.V) + this._rInsp() * r.flow;
            // Druckbegrenzung: Bei Erreichen von Pmax bricht der Respirator die Inspiration ab (Volumen wird nicht appliziert)
            if (r.paw >= (s.pmax ?? 40)) {
              r.cur.pmaxHit = true;
              r.cycleT = ti;
              r.paw = s.pmax ?? 40;
            }
          } else {
            r.flow = 0;
            r.paw = this._pel(r.V);
            r.cur.pplatMeasured = r.paw;
          }
        } else {
          const rise = Math.min(1, r.cycleT / 0.1);
          r.paw = s.peep + s.pinsp * rise;
          r.flow = ((r.paw - this._pel(r.V)) / this._rInsp()) * leak;
          // Beutel-Maske: Hubvolumen durch den Beutel begrenzt (Ziel ca. 6–7 ml/kg, sichtbare Thoraxhebung; Kalibrierung)
          if (s.mode === 'BVM' && r.cur.vtIn >= Math.min(0.6, 0.0065 * this.pbw)) { r.flow = 0; r.paw = this._pel(r.V); }
          r.V += r.flow * dt;
        }
        r.cur.vtIn += Math.max(r.flow, 0) * dt;
      } else {
        r.phase = 'exp';
        r.paw = s.peep;
        r.flow = this._expFlow(s.peep);
        r.V += r.flow * dt;
        r.cur.vtOut += Math.max(-r.flow, 0) * dt;
      }
      r.cur.ppeak = Math.max(r.cur.ppeak, r.paw);
      r.cur.palvMax = Math.max(r.cur.palvMax, this._pel(r.V));
      r.pmeanAcc += r.paw;
      r.pmeanN++;
      return;
    }

    // Spontanatmung (ggf. mit NIV: EPAP = PEEP, Druckunterstützung = pinsp) oder Apnoe
    const epap = this.supported ? s.peep : 0;
    const apnoeic = this.paralyzed || this._spontaneousDrive() <= 0.05;
    const nivTimed = this.niv && (s.nivMode === 'ST' || s.nivMode === 'T') && s.pinsp >= 0;
    if (apnoeic && nivTimed) {
      // NIV S/T bzw. T beim apnoischen Patienten: zeitgesteuerte, druckkontrollierte Maskenhübe mit Backup-Frequenz
      this._nivTimedApnoea(dt, epap, s);
      return;
    }
    if (apnoeic) {
      // Apnoe unter PSV: Respirator schaltet nach 20 s auf Backup-Beatmung (PC) um
      if (this.psv && r.timeSinceBreath > 20) {
        this.settings = { ...s, mode: 'PC', rr: 12, pinsp: Math.max(12, s.pinsp + 5), ti: 1 };
        r.cycleT = 999;
        this._log('event', 'Apnoe-Alarm: Respirator wechselt in die Backup-Beatmung (PC, AF 12)');
      }
      this._passive(dt, epap);
      return;
    }
    // Bewegungsgleichung mit Atemmuskeldruck: Paw + Pmus = Pel(V) + R·V'
    // Pmus steigt über die neurale Inspirationszeit an und relaxiert danach rasch; die Amplitude wird
    // Atemzug für Atemzug so nachgeführt, dass das vom Atemantrieb geforderte VT erreicht wird.
    // Exspiration passiv über Rexp → bei hohem Widerstand unvollständige Entleerung (intrinsischer PEEP).
    const sp = r.spont;
    const tCycle = 60 / sp.rr;
    if (r.cycleT >= tCycle) this._startBreath(tCycle);
    const ti = 0.4 * (60 / sp.rr);
    const tt = r.cycleT;
    // Postinspiratorische Aktivität (Bremsung der frühen Exspiration): bei ruhiger Atmung länger, bei hohem Antrieb kurz.
    // Kalibriert an Canterbury-CPAP-Daten (exspiratorischer Spitzenfluss Ruheatmung Median ca. 21–22 l/min).
    const tauPost = clamp(0.15 * tCycle, 0.3, 0.75);
    const pmus = tt < ti ? r.pmusAmp * Math.sin((Math.PI / 2) * (tt / ti)) : r.pmusAmp * Math.exp(-(tt - ti) / tauPost);
    // NIV: Flow-Trigger (≈ 2 l/min), Druckanstieg 150 ms, Flow-Cycling bei 25 % des Spitzenflusses
    let paw = epap;
    // Impedanz von Gerät, Schlauch und Maske: ohne laufende Druckunterstützung fällt Paw bei Einatmung unter EPAP
    // und steigt bei Ausatmung darüber (CPAP-Daten Canterbury: Druckschwankung an der Maske ca. 3 cmH2O bei Ruheatmung).
    // Rdev 3 cmH2O/(l/s) für NIV, 1 über Tubus (Respirator regelt schneller) – Kalibrierung. Fluss tiefpassgefiltert (τ 30 ms).
    r.qDev = (r.qDev ?? 0) + (r.flow - (r.qDev ?? 0)) * Math.min(1, dt / 0.03);
    const rDev = this.niv ? 3 : 1;
    if (this.supported && !r.cur.support.on) paw = epap - rDev * r.qDev;
    const nivMode = this.niv ? s.nivMode ?? 'S' : 'S';
    const psEff = this.niv && nivMode === 'CPAP' ? 0 : s.pinsp;
    if (this.supported && psEff > 0) {
      const sup = r.cur.support;
      const cyc = (s.cycle ?? 25) / 100; // Exspirationstrigger in % des Spitzenflusses
      const trigFlow = (s.trigger ?? 2) / 60; // Flow-Trigger in l/s
      // Backup (S/T, T): zeitgesteuerter Hub, wenn seit dem letzten Hub das Backup-Intervall verstrichen ist
      const timedDue = this.niv && (nivMode === 'ST' || nivMode === 'T') && this.t - (r.nivLastTrig ?? -999) >= 60 / Math.max(s.backupRate, 4);
      if (timedDue && !sup.on) {
        sup.on = true; sup.timed = true; sup.t0 = tt; sup.peak = 0; sup.n = (sup.n ?? 0) + 1; sup.trigT = this.t; r.nivLastTrig = this.t;
        this._deviceBreath(true);
      }
      // Trigger bei inspiratorischem Fluss > ca. 2 l/min. Nach dem Cycling kann eine noch aktive Patientenanstrengung
      // einen zweiten Hub auslösen (Doppeltrigger), frühestens nach einer Refraktärzeit von 0,15 s.
      // Doppeltrigger nur bei noch kräftiger Anstrengung (Pmus > 3 cmH2O) mit verbleibender neuraler Inspirationszeit > 0,3 s,
      // frühestens 0,3 s nach dem Cycling (Kalibrierung)
      const canTrigger = !sup.on && (!sup.done ? tt < ti : sup.n < 2 && tt - sup.tOff > 0.3 && pmus > 3 && ti - tt > 0.3);
      const patientTriggerAllowed = !(this.niv && nivMode === 'T');
      // Autotriggerung: sehr empfindlicher Trigger plus Maskenleckage löst Hübe ohne Patientenanstrengung aus (Kalibrierung)
      const autoTrig = this.niv && (s.trigger ?? 2) < 1 && !sup.on && r.phase === 'exp' && tt - (sup.tOff ?? 0) > 0.6 && this.rng() < 0.4 * this._nivLeak() * dt * 10;
      if (autoTrig) { r.autoTrig = (r.autoTrig ?? 0) + 1; r.lastAutoT = this.t; sup.on = true; sup.t0 = tt; sup.peak = 0; sup.n = (sup.n ?? 0) + 1; sup.trigT = this.t; r.nivLastTrig = this.t; this._deviceBreath(false); }
      if (patientTriggerAllowed && canTrigger && r.flow > trigFlow) {
        if (sup.done) {
          r.asyncDouble = (r.asyncDouble ?? 0) + 1;
          r.lastAsyncT = this.t;
          if (this.difficulty.hints && !(r.asyncHintT > this.t - 300)) {
            r.asyncHintT = this.t;
            this._log('hint', 'Doppeltrigger: Die Druckunterstützung endet vor der Patientenanstrengung (vorzeitiges Cycling). Exspirationstrigger senken, Rampe verlängern – und hohen Atemantrieb als Warnzeichen werten.');
          }
        }
        sup.on = true; sup.timed = false; sup.t0 = tt; sup.peak = 0; sup.n = (sup.n ?? 0) + 1; sup.trigT = this.t; r.nivLastTrig = this.t;
        this._deviceBreath(false);
      }
      if (sup.on) {
        const ts = tt - sup.t0;
        // patientengetriggert: Flow-Cycling; zeitgesteuert (Backup): Ende nach Backup-Ti
        const end = sup.timed ? ts >= (s.tiBackup ?? 1) : (ts > 0.25 && r.flow < cyc * sup.peak) || ts > 2.0;
        if (end) { sup.on = false; sup.done = true; sup.tOff = tt; }
        else paw = epap + psEff * Math.min(1, ts / (s.rise ?? 0.15));
      }
      if (sup.on) sup.peak = Math.max(sup.peak, r.flow);
    }
    this._gastricCheck(s, epap);
    const drivingP = paw + pmus - this._pel(r.V);
    // Exspiration mit Flusslimitierung; Pmus-Restaktivität bremst den Ausstrom (postinspiratorische Aktivität)
    r.flow = drivingP >= 0 ? drivingP / this._rInsp() : Math.min(0, this._expFlow(paw + pmus));
    r.V += r.flow * dt;
    r.paw = paw;
    r.pmus = pmus;
    r.phase = tt < ti ? 'insp' : 'exp';
    if (r.flow > 0) r.cur.vtIn += r.flow * dt;
    else { r.cur.vtOut += -r.flow * dt; if (r.dev) r.dev.vOut += -r.flow * dt; }
    r.cur.palvMax = Math.max(r.cur.palvMax, this._pel(r.V));
    r.cur.ppeak = Math.max(r.cur.ppeak, r.paw);
    r.pmeanAcc += r.paw;
    r.pmeanN++;
  }

  _nivTimedApnoea(dt, epap, s) {
    const r = this.resp;
    const interval = 60 / Math.max(s.backupRate, 4);
    if (r.cycleT >= interval) this._startBreath(interval);
    const tt = r.cycleT;
    const ti = Math.min(s.tiBackup, interval * 0.6);
    r.pmus = 0;
    if (tt < ti) {
      r.phase = 'insp';
      r.paw = epap + s.pinsp * Math.min(1, tt / (s.rise ?? 0.15));
      // druckkontrollierter Maskenhub: das Gerät kompensiert die Leckage, die Lunge erhält (Paw − Palv)/R;
      // die Leckage wirkt auf die gemessene Exspiration (_waveSource) und pauschal in der VA-Bilanz (×0,95)
      r.flow = Math.max(0, (r.paw - this._pel(r.V)) / this._rInsp());
      if (tt < dt * 1.5) { r.cur.support.trigT = this.t; r.cur.support.timed = true; }
    } else {
      r.phase = 'exp';
      r.paw = epap;
      r.flow = this._expFlow(epap);
    }
    r.V += r.flow * dt;
    if (r.flow > 0) r.cur.vtIn += r.flow * dt;
    else r.cur.vtOut += -r.flow * dt;
    r.cur.palvMax = Math.max(r.cur.palvMax, this._pel(r.V));
    r.cur.ppeak = Math.max(r.cur.ppeak, r.paw);
    r.pmeanAcc += r.paw;
    r.pmeanN++;
    this._gastricCheck(s, epap);
  }

  _gastricCheck(s, epap) {
    // Mageninsufflation droht bei Maskendrücken oberhalb von ca. 20 cmH2O (didaktischer Hinweis)
    if (this.niv && epap + s.pinsp > 20 && this.difficulty.hints && !(this.resp.gastricHintT > this.t - 600)) {
      this.resp.gastricHintT = this.t;
      this._log('hint', `Maskendruck ${epap + s.pinsp} cmH2O: Risiko der Mageninsufflation und Aspiration – Spitzendruck möglichst ≤ 20 cmH2O halten.`);
    }
  }

  _passive(dt, paw) {
    const r = this.resp;
    r.phase = 'apnoe';
    r.paw = paw;
    r.pmus = 0;
    r.flow = this._expFlow(paw);
    r.V += r.flow * dt;
  }

  _startBreath(tCycle) {
    const r = this.resp;
    const peeTotal = this._pel(r.V);
    const breath = {
      ...r.cur,
      dur: r.cycleT,
      peeTotal,
      // intrinsischer PEEP = endexspiratorischer Alveolardruck über dem angelegten PEEP/EPAP (auch spontan)
      autoPeep: Math.max(0, peeTotal - (this.ventilated || this.supported ? this.settings.peep : 0)),
      pmean: r.pmeanN ? r.pmeanAcc / r.pmeanN : 0,
      mode: this.settings.mode,
    };
    r.last = breath;
    r.pmean = breath.pmean;
    r.pmeanAcc = 0;
    r.pmeanN = 0;

    // alveoläre Ventilation des abgelaufenen Atemzugs
    const vt = Math.max(breath.vtOut, 0);
    // mehrere abgegebene Hübe in einem Patientenzyklus (S/T-Backup): Totraum je Hub
    const nDel = Math.max(1, breath.delivered ?? 1);
    const vd = (this._vdAnat() + this._vdApparatus()) * nDel + this._vdAlvFrac() * vt;
    const leak = this.settings.mode === 'BVM' && this.airway !== 'tube' ? 0.75 : this.niv ? 0.95 : 1;
    const vaInst = (Math.max(0, vt - vd) * 60 * leak) / Math.max(breath.dur, 0.5);
    r.vaBreath = vaInst;
    this.gas.va += (vaInst - this.gas.va) * 0.35;
    r.timeSinceBreath = 0;

    // Rekrutierung (Hysterese: Eröffnung über Inspirationsdruck, Offenhalten über PEEP)
    const sustain = this._sustainableFraction(peeTotal);
    const opened = this._openingFraction(breath.palvMax);
    const target = Math.min(Math.max(r.recruitFrac, opened), sustain);
    const tau = target > r.recruitFrac ? 20 : 10;
    r.recruitFrac += (target - r.recruitFrac) * Math.min(1, breath.dur / tau);

    // PPV-Fenster abschließen
    if (this.ventilated && Number.isFinite(this.circ.ppvMax)) {
      const mean = (this.circ.ppvMax + this.circ.ppvMin) / 2;
      this.circ.ppv = mean > 0 ? ((this.circ.ppvMax - this.circ.ppvMin) / mean) * 100 : 0;
    } else {
      this.circ.ppv = 0;
    }
    this.circ.ppvMax = -Infinity;
    this.circ.ppvMin = Infinity;

    // neuer Spontanatemzug: Pmus-Amplitude an das Soll-VT des letzten Atemzugs anpassen
    if (!this.ventilated && !this.paralyzed && breath.vtIn > 0.02 && r.spont?.vt > 0) {
      const ratio = clamp(r.spont.vt / breath.vtIn, 0.75, 1.35);
      r.pmusAmp = clamp(r.pmusAmp * Math.pow(ratio, 0.8), 0.5, K.pmusMax);
    }
    if (!this.ventilated) this._planSpontaneousBreath();

    const prevSup = r.cur.support;
    r.cycleT = 0;
    r.cur = this._newBreath();
    r.cur.startT = this.t;
    r.cur.vStart = r.V;
    // Ein laufender Geräte-Hub (z. B. Backup-Hub) endet nicht, nur weil der Patient einen neuen Atemzyklus beginnt
    if (prevSup?.on) {
      const elapsed = breath.dur - prevSup.t0;
      r.cur.support = { ...prevSup, t0: -elapsed, n: 1, done: false };
    }
  }

  _spontaneousDrive() {
    if (this.arrest.active) return 0;
    const sedation = clamp(this.drugs.propofol.ce, 0, 1) + 0.3 * clamp(this.drugs.ketamine.ce, 0, 1) + 0.35 * Math.min(this.opioid, 1.5);
    // Jenseits des maximalen Atemantriebs (PaCO2 ca. 60–65 mmHg) dämpft die respiratorische Azidose den Atemantrieb
    // zunehmend bis zur Apnoe (pathophysiologisch plausibel, Schwellen nicht evidenzbasiert – Modellannahme).
    const co2Narcosis = interp(this.met.ph, CO2_NARCOSIS_DRIVE) * interp(this.gas.paco2, HYPERCAPNIA_GATE);
    return clamp(1 - sedation - co2Narcosis, 0, 1);
  }

  _planSpontaneousBreath() {
    const g = this.gas;
    const m = this.met;
    const setpoint = this.p.co2Setpoint ?? 40;
    const ve0 = K.ve0 * (this.p.vco2 / 200);
    let demand = ve0 + K.chemoCO2 * (1 - 0.5 * Math.min(this.respOpioid, 1)) * Math.max(0, g.paco2 - setpoint);
    if (g.pao2 < 60) demand += 0.3 * (60 - g.pao2);
    if (m.ph < 7.35) demand += 20 * (7.35 - m.ph);
    demand *= this._spontaneousDrive();
    const C = this._compliance();
    const ps = this.supported && !(this.niv && this.settings.nivMode === 'CPAP') ? this.settings.pinsp : 0;
    const rRelief = 1 / Math.sqrt(1 - (this.p.rReversible ?? 0) * this.bronchodilation); // Bronchodilatation senkt die Atemlast
    const support = (1 + ps / 15) * rRelief; // Entlastung durch Druckunterstützung und Bronchodilatation (Kalibrierung)
    const capacity = this.p.veMax * m.fatigue * support;
    // Opioide dämpfen zusätzlich direkt die Atemfrequenz/Ventilation (Kalibrierung)
    const ve = clamp(Math.min(demand, capacity) * (1 - 0.3 * Math.min(this.respOpioid, 1)), 0, 60);
    const rrBase = this.p.rrBase ?? 12;
    // Druckunterstützung verschiebt das Atemmuster zu größerem VT und niedrigerer Frequenz (Kalibrierung)
    const rr = clamp((rrBase * Math.sqrt(Math.max(ve, 0.5) / 6) * Math.pow(0.06 / C, 0.3)) / Math.sqrt(1 + ps / 15), 6, 45);
    const vt = ve / rr;
    this.resp.spont = { rr, vt, ve, demand, capacity, support };
  }

  // ------------------------------------------------------------------ langsame Systeme
  _stepSlow(dt) {
    const dtMin = dt / 60;
    this._updateDrugs(dtMin);
    this._updateFluidsAndVolume(dtMin);
    this._updateCoag(dtMin);
    this._updateAccess();
    this._updateMetabolicDemand(dtMin);
    this._updateEdema(dtMin);
    this._updateGasExchange(dtMin);
    this._updateRhythm(dt);
    this._updateCirculation(dt);
    this._updateMetabolism(dtMin);
    this._updateVigilance(dt);
    // Letzten spontan gehaltenen Gasaustausch merken: Das ist der Vergleichswert dafür, welches
    // Atemminutenvolumen eine Beatmung ersetzen muss (Narkoseeinleitung hebt den PaCO2 schon vor der Intubation).
    if (!this.warmingUp && !this.paralyzed && this.airway !== 'tube' && !this.arrest.active && this._spontaneousDrive() > 0.9) {
      this.lastSpontaneous = { paco2: this.gas.paco2, ph: this.met.ph, hco3: this.met.hco3, ve: this.resp.spont?.ve ?? null, t: this.t };
    }
    this._checkIntubation();
    if (!this.warmingUp) {
      this._progression(dtMin);
      this._updateMonitoring(dt);
      this._checkEvents(dt);
      this._checkArrest(dt);
      this._updateMetrics(dt);
      this._processLabs();
      this._updateCompletion(dt);
      if (this.stepCount % (SLOW_EVERY * 100) === 0) this._hints();
    }
    {
      const pr = this.prone;
      const target = pr.on && this.t >= pr.turningUntil ? (pr.responder ? 1 : 0.3) : 0;
      pr.effect += (target - pr.effect) * (1 - Math.exp(-dt / (target > pr.effect ? 1200 : 300)));
    }
    if (this.als.stun < 1) this.als.stun = Math.min(1, this.als.stun + (dt / 900) * 0.45);
    // Apnoe: alveoläre Ventilation fällt ab
    if (this.resp.timeSinceBreath > 8) this.gas.va *= Math.exp(-dt / 3);
  }

  _updateDrugs(dtMin) {
    const d = this.drugs;
    const pk = (x, tauP, tauE) => {
      x.cp *= Math.exp(-dtMin / tauP);
      x.ce += (x.cp - x.ce) * (1 - Math.exp(-dtMin / tauE));
    };
    pk(d.propofol, 4, 1);
    pk(d.ketamine, 8, 1);
    pk(d.rocuronium, 30, 0.6);
    pk(d.morphine, 150, 6);
    pk(d.fentanyl, 30, 1.5); // Fentanyl: Wirkbeginn 1–2 min, kürzer wirksam (Kalibrierung)
    pk(d.analgNo, 240, 20); // Paracetamol/Metamizol: Wirkbeginn ca. 15–30 min
    if (d.kcl.pending > 0) { const inf = Math.min(d.kcl.pending, d.kcl.rate * dtMin); d.kcl.pending -= inf; d.kcl.effect += inf * 0.01; } // ca. +0,1 mmol/l je 10 mmol (Kalibrierung)
    d.kcl.effect *= Math.exp(-dtMin / 720);
    if (d.insulin && d.insulin.rate > 0) d.insulin.total += (d.insulin.rate / 60) * dtMin;
    // Glyceroltrinitrat: Wirkanteil folgt der Laufrate (Bezug 8 mg/h = voller Effekt), Zeitkonstante
    // 3 min an und ab (kurze Halbwertszeit; Kalibrierung). Wirkt nur im Lungenödemmodul.
    if (d.nitroglycerin) {
      const want = clamp(d.nitroglycerin.rate / 8, 0, 1);
      d.nitroglycerin.effect += (want - d.nitroglycerin.effect) * (1 - Math.exp(-dtMin / 3));
      d.nitroglycerin.total += (d.nitroglycerin.rate / 60) * dtMin;
    }
    // Furosemid: Wirkbeginn nach ca. 15 min, Plateau nach ca. 45 min, Abklingen über Stunden.
    // Dosis-Wirkungs-Verlauf ist Lehrkalibrierung, keine Literaturbeziehung.
    if (d.furosemide && d.furosemide.total > 0) {
      const want = clamp(d.furosemide.total / 40, 0, 1.5);
      const since = d.furosemide.givenAt === null ? 0 : (this.t - d.furosemide.givenAt) / 60;
      const ramp = clamp((since - 10) / 35, 0, 1);
      d.furosemide.effect += (want * ramp - d.furosemide.effect) * (1 - Math.exp(-dtMin / 10));
    }
    if (d.nahco3 && d.nahco3.pending > 0 && this.p.metabolicModel) {
      const inf = Math.min(d.nahco3.pending, d.nahco3.rate * dtMin);
      d.nahco3.pending -= inf;
      // Natriumhydrogencarbonat ist eine Natriumzufuhr ohne Chlorid: über HCO3 = Na − Cl − AG hebt sie
      // das Bikarbonat um genau denselben Betrag. Verteilungsvolumen ca. 0,2 l/kg.
      const vd = 0.2 * this.patient.weightKg;
      this.met.na += inf / vd;
      this._ketoDerive();
      // Gepuffertes H+ wird zu CO2: 1 mmol HCO3 ≙ 22,4 ml CO2. Nur ein Teil fällt sofort an (Kalibrierung);
      // bei erschöpfter Atempumpe oder zu niedrigem Atemminutenvolumen steigt dadurch der PaCO2 – die Falle des Falls.
      d.nahco3.co2Debt = (d.nahco3.co2Debt ?? 0) + inf * 22.4 * 0.5;
    }
    if (d.nahco3 && (d.nahco3.co2Debt ?? 0) > 0) {
      const out = Math.min(d.nahco3.co2Debt, 60 * dtMin);
      d.nahco3.co2Debt -= out;
      d.nahco3.extraVco2 = out / dtMin;
    } else if (d.nahco3) d.nahco3.extraVco2 = 0;
    d.naloxone.cp *= Math.exp(-dtMin / 45);
    // Terbutalin s. c.: Resorption aus dem Depot (τ ca. 8 min) → Bronchodilatation und systemische β2-Wirkung
    if (d.terbutaline.depot > 1e-4) {
      const abs = d.terbutaline.depot * (1 - Math.exp(-dtMin / 8));
      d.terbutaline.depot -= abs;
      d.broncho.cp = Math.min(d.broncho.cp + abs * 1.6, 1.3); // 0,25 mg ≈ +0,4 (Kalibrierung)
      d.broncho.beta = Math.min(d.broncho.beta + abs * 6, 2.5); // deutlicher systemisch als inhalativ
    }
    pk(d.broncho, 180, 5);
    d.broncho.beta *= Math.exp(-dtMin / 120);
    // Magnesium: Infusion über 20 min, Wirkung klingt über Stunden ab
    if (d.magnesium.inf > 1e-4) { const x = Math.min(d.magnesium.inf, dtMin / 20); d.magnesium.inf -= x; d.magnesium.ce = Math.min(d.magnesium.ce + x, 1); }
    d.magnesium.ce *= Math.exp(-dtMin / 240);
    // Glukokortikoide: Wirkung verzögert (Gen-vermittelt) – Vorstufe τ 30 min, Wirkort τ 60 min (zeitlich verdichtet, Kalibrierung)
    for (const x of [d.steroid, d.hydrocortisone]) { x.ce += (x.cp - x.ce) * (1 - Math.exp(-dtMin / 60)); }
    d.atropine.cp *= Math.exp(-dtMin / 45);
    pk(d.antipyretic, 240, 15);
    d.metamizole.cp *= Math.exp(-dtMin / 30);
    // laufende Analgosedierung über Perfusor (Zielwert über Aktion 'sedation' steuerbar; Standard nach Intubation 0,5)
    if (this.airway === 'tube' && d.propofol.cp < this.sedationLevel) d.propofol.cp = this.sedationLevel;
    for (const id of ['norepinephrine', 'epinephrine']) {
      const x = d[id];
      // Perfusor: Plasmaspiegel folgt der Laufrate mit τ ca. 2,5 min (HWZ Katecholamine ca. 2–3 min); Wirkort mit τ ca. 0,7 min.
      // Push-dose als infusionsäquivalente Konzentration, Abbau τ 2,5 min; Wirkbeginn ca. 30–60 s, Maximum nach ca. 1,5–2 min (Kalibrierung)
      x.cpI = (x.cpI ?? 0) + (x.rate - (x.cpI ?? 0)) * (1 - Math.exp(-dtMin / 2.5));
      // Push-dose gelangt über Zuleitung und Kreislaufzeit verzögert in den Plasmaspiegel (τ ca. 0,4 min)
      const tr = (x.bolusIn ?? 0) * (1 - Math.exp(-dtMin / 0.4));
      x.bolusIn = (x.bolusIn ?? 0) - tr;
      x.bolus = x.bolus * Math.exp(-dtMin / 2.5) + tr;
      x.ce += (x.cpI + x.bolus - x.ce) * (1 - Math.exp(-dtMin / 0.7));
    }
  }

  _updateFluidsAndVolume(dtMin) {
    const c = this.circ;
    const d = this.drugs;
    const ff = this._flowFactor();
    if (ff < 0.999 !== this.access.limited) {
      this.access.limited = ff < 0.999;
      if (this.access.limited) this._log('warning', `Laufraten durch Gefäßzugang begrenzt: angefordert ${Math.round(this._demandMlH().total)} ml/h, möglich ${Math.round(this._accessCapacityMlH())} ml/h – größeren/zusätzlichen Zugang oder Druckbeutel`);
    }
    for (const f of d.fluids) {
      if (f.remaining <= 0) continue;
      f.eff = f.rate * ff;
      const v = Math.min(f.remaining, f.rate * ff * dtMin);
      f.remaining -= v;
      if (this.coag) this._coagInflow(f.type, v);
      if (this.p.metabolicModel) this._infusionMixing(f.type, v);
      if (f.type === 'prbc') {
        this.p.hb = (this.p.hb * c.bloodVolume + 20 * v * 0.9) / (c.bloodVolume + v * 0.9);
        c.bloodVolume += v * 0.9;
        c.vsBase += v * 0.9;
      } else if (f.type === 'ffp' || f.type === 'plt') {
        // Plasma/Thrombozytenkonzentrat: bleibt überwiegend intravasal, ohne Erythrozyten
        this.p.hb = (this.p.hb * c.bloodVolume) / (c.bloodVolume + v * 0.9);
        c.bloodVolume += v * 0.9;
        c.vsBase += v * 0.9;
      } else {
        const retain = this.p.capillaryLeak > 0 ? 0.3 : 0.5;
        this.p.hb = (this.p.hb * c.bloodVolume) / (c.bloodVolume + v * retain);
        c.bloodVolume += v * retain;
        c.vsBase += v * retain;
        d.crystalloidTotal += v;
        if (this.p.fluidLungSensitivity) this.p.shuntFixed += this.p.fluidLungSensitivity * v;
      }
    }
    d.fluids = d.fluids.filter((f) => f.remaining > 0);

    let bleed = this.p.bleeding;
    const ci = this.coag ? this.coag.impair : 0;
    if (this.bleedingControlAt >= 0 && this.t >= this.bleedingControlAt) {
      // Nach chirurgischer/interventioneller Kontrolle: Restblutung durch Koagulopathie (diffuse Blutung), Kalibrierung
      bleed = this.p.bleeding * (this.coag ? 0.03 + 0.6 * ci : this.residualBleeding);
    } else bleed *= 1 + 0.8 * ci;
    if (this.coag) this.coag.bleedRate = bleed;
    const leak = this.p.capillaryLeak / 60;
    // In der Vorlaufphase (Zeit seit dem Ereignis) zählt der Blutverlust nur fürs Gesamtvolumen; der Ausgangszustand
    // des Kreislaufs wird über das gestresste Volumen der Stufe festgelegt (sonst hinge er von der Vorlaufdauer ab).
    if (!this.warmingUp) c.vsBase -= (bleed + leak) * dtMin;
    c.bloodVolume -= (bleed + leak) * dtMin;
  }

  // ------------------------------------------------------------------ Gerinnung (Trauma, ab Szenario-Mindeststufe)
  /**
   * Vereinfachtes Gerinnungsmodell für den blutenden Traumapatienten (traumainduzierte Koagulopathie):
   * Fibrinogen (g/l), Thrombozyten (/nl), Quick (%), ionisiertes Calcium (mmol/l), Temperatur, pH, Hyperfibrinolyse.
   * Verlust/Verbrauch über die Blutung, Verdünnung durch Kristalloide und EK, Zufuhr durch FFP, TK, Fibrinogen, PZB, Calcium.
   * Alle Raten sind Kalibrierung (keine Validierung), Schwellen der Therapie folgen der Europäischen Leitlinie 2023.
   */
  // ------------------------------------------------------------------ Schmerz
  /**
   * Schmerz (NRS 0–10): Ausgangswert je Fall (`scenario.pain`), gesenkt durch Analgesie
   * (Opioide, Ketamin subanästhetisch, Nichtopioide). Schmerz treibt HF und SVR (Sympathikus) und hemmt die
   * opioidbedingte Atemdepression – Morphin dämpft die Atmung erst, wenn die Schmerzen weitgehend behandelt sind.
   * Alle Gewichte sind Kalibrierung.
   */
  _analgesia() {
    const d = this.drugs;
    const op = 0.85 * clamp(this.opioid, 0, 1);
    const no = 0.35 * clamp(d.analgNo.ce, 0, 1);
    const ket = 0.7 * clamp(d.ketamine.ce / 0.3, 0, 1);
    return 1 - (1 - op) * (1 - no) * (1 - ket);
  }

  get nrs() {
    const base = this.scenario.pain?.nrs?.[this.difficulty.id] ?? this.scenario.pain?.nrs0 ?? 0;
    if (this.arrest.active || this.hypnosis > 0.7) return 0;
    return clamp(base * (1 - this._analgesia()), 0, 10);
  }

  /** Atemdepressiv wirksamer Opioidanteil: durch Schmerz gehemmt (bei NRS ≥ 6 keine Atemdepression). */
  get respOpioid() { return this.opioid * clamp(1 - this.nrs / 6, 0, 1); }

  // ------------------------------------------------------------------ Gefäßzugang
  _inShock() { return this.arrest.active || this.circ.sys < 90 || this.circ.map < 65; }

  _updateAccess() {
    const p = this.access.pending;
    if (!p || this.t < p.doneAt) return;
    this.access.pending = null;
    const name = ACCESS_KINDS[p.kind].name;
    this.access.attempts.push({ kind: p.kind, at: p.startAt, doneAt: this.t, ok: p.ok, shock: p.shock });
    if (p.ok) { this.access.lines.push({ kind: p.kind, at: this.t, gauge: p.gauge, site: p.site }); this._log('event', `${this._lineName(this.access.lines[this.access.lines.length - 1])} liegt – max. Durchfluss jetzt ${Math.round(this._accessCapacityMlH())} ml/h`); }
    else this._log('warning', `${name}: Punktion frustran${p.shock ? ' (zentralisierter Schockpatient)' : ''} – erneuter Versuch${p.kind === 'pvk' ? ', intraossärer Zugang' : ''} oder ZVK`);
  }

  _lineName(l) { return l.kind === 'pvk' ? `PVK ${l.gauge ?? 18} G` : l.kind === 'io' ? `i.o. ${l.site === 'tibia' ? 'Tibia' : 'Humerus'}` : 'ZVK (3-lumig)'; }

  /** Durchfluss eines Zugangs in ml/h (Schwerkraft bzw. Druckbeutel). */
  _lineCapacityMlH(l) {
    const pb = this.access.pressureBag;
    let mlMin;
    if (l.kind === 'pvk') mlMin = ACCESS_FLOW.pvk[l.gauge ?? 18] * (pb ? 1.5 : 1);
    else if (l.kind === 'io') mlMin = ACCESS_FLOW.io[l.site ?? 'humerus'][pb ? 'pressure' : 'gravity'];
    else mlMin = ACCESS_FLOW.zvk.gravity * (pb ? 1.5 : 1);
    return mlMin * 60;
  }

  _accessCapacityMlH() { return this.access.lines.reduce((a, l) => a + this._lineCapacityMlH(l), 0); }

  /** Angeforderte Laufraten (ml/h): Infusionen und Perfusoren. */
  _demandMlH() {
    const fl = this.drugs.fluids.filter((f) => f.remaining > 0).reduce((a, f) => a + f.rate * 60000, 0);
    const pf = Object.keys(PERFUSORS).reduce((a, id) => { const d = this.drugs[id]; return a + (d?.rate > 0 ? perfusorEquivalents(d.rate, this.patient.weightKg, d.concentration ?? PERFUSORS[id].defaultConcentration).mlH : 0); }, 0);
    return { fl, pf, total: fl + pf };
  }

  /** Faktor (0–1), mit dem Infusionen tatsächlich laufen, wenn die Zugänge die Gesamtlaufrate nicht schaffen. Perfusoren haben Vorrang. */
  _flowFactor() {
    const cap = this._accessCapacityMlH(), d = this._demandMlH();
    if (!this.access.lines.length || d.fl <= 0) return 1;
    return clamp((cap - d.pf) / d.fl, 0, 1);
  }

  /** Fehlermeldung, wenn eine i.v.-Gabe ohne Zugang versucht wird, sonst null. */
  _ivBlocked() {
    if (!this.access.required || this.access.lines.length) return null;
    return `Kein Gefäßzugang${this.access.pending ? ` – ${ACCESS_KINDS[this.access.pending.kind].name} wird gerade gelegt` : ' – zuerst peripheren Zugang, i.o.-Zugang oder ZVK legen (Reiter „Kreislauf“)'}`;
  }

  _initCoag() {
    const cfg = this.scenario.coagulation;
    if (!cfg || this.difficulty.id < (cfg.minLevel ?? 99)) return null;
    const b = cfg.byLevel?.[this.difficulty.id] ?? {};
    this.met.temp = b.temp ?? 36;
    return { fib: b.fib ?? 2, plt: b.plt ?? 200, quick: b.quick ?? 80, ica: b.ica ?? 1.1, fibrinolysis: b.fibrinolysis ?? 0,
      txaAt: null, warming: false, warmFluids: false, impair: 0, bleedRate: 0, injuryAgoMin: cfg.injuryAgoMin ?? 45,
      given: { fibG: 0, ffpMl: 0, pltMl: 0, prbcMl: 0, pccIE: 0, caMmol: 0 }, minFib: b.fib ?? 2, minIca: b.ica ?? 1.1 };
  }

  /**
   * Mischt die zugeführte Lösung in den Extrazellulärraum (Verteilungsvolumen ca. 0,2 l/kg).
   * So entsteht die Hyperchlorämie nach großen Mengen NaCl 0,9 % von selbst: Chlorid steigt stärker
   * als Natrium, und über HCO3 = Na − Cl − Anionenlücke fällt das Bikarbonat, ohne dass sich die
   * Anionenlücke ändert (Unterscheidung Ketoazidose gegen Verdünnungsazidose im Debriefing).
   */
  _infusionMixing(type, v) {
    const m = this.met;
    const comp = FLUID_COMPOSITION[type] ?? FLUID_COMPOSITION.crystalloid;
    const vd = 0.2 * this.patient.weightKg;
    const frac = Math.min(v / vd, 0.5);
    m.na += (comp.na - m.na) * frac;
    m.cl += (comp.cl - m.cl) * frac;
    m.glucose = clamp(m.glucose + (comp.glucose - m.glucose) * frac, 2, 60);
    m.ketones += (0 - m.ketones) * frac; // Ketone werden mitverdünnt
    this._ketoDerive();
  }

  /** Zufuhr: Konzentrationen im zirkulierenden Volumen mischen; kalte Infusionen kühlen (ohne Infusionswärmer). */
  _coagInflow(type, v) {
    const k = this.coag, bv = this.circ.bloodVolume;
    const src = { crystalloid: { fib: 0, plt: 0, quick: 0 }, prbc: { fib: 0.2, plt: 0, quick: 10 }, ffp: { fib: 2.3, plt: 0, quick: 90 }, plt: { fib: 1.5, plt: 900, quick: 60 } }[type] ?? { fib: 0, plt: 0, quick: 0 };
    const eff = CRYSTALLOIDS.has(type) ? v * (this.p.capillaryLeak > 0 ? 0.3 : 0.5) : v * 0.9;
    for (const x of ['fib', 'plt', 'quick']) k[x] = (k[x] * bv + src[x] * eff) / (bv + eff);
    // Citrat aus Blutprodukten senkt das ionisierte Calcium (Kalibrierung: ca. −0,08 mmol/l pro 300 ml)
    // Citrat: EK (SAGM, plasmaarm) wenig, FFP und TK deutlich mehr (Kalibrierung; Richtung nach Literatur)
    const citrate = { prbc: 0.02 / 0.3, ffp: 0.06 / 0.25, plt: 0.06 / 0.25 }[type] ?? 0;
    k.ica -= citrate * v * (4.5 / Math.max(bv, 2.5));
    // Wärmebilanz: Kristalloid ca. 20 °C, Blutprodukte aus dem Kühlschrank ca. 4 °C (TK raumtemperiert); spezifische Wärme ≈ 3,5 kJ/(kg·K)
    if (!k.warmFluids) { const tIn = CRYSTALLOIDS.has(type) || type === 'plt' ? 21 : 4; this.met.temp -= (v * (37 - tIn) * 4.18) / (this.patient.weightKg * 3.5); }
    if (type === 'ffp') k.given.ffpMl += v * 1000; if (type === 'plt') k.given.pltMl += v * 1000; if (type === 'prbc') k.given.prbcMl += v * 1000;
  }

  _updateCoag(dtMin) {
    const k = this.coag;
    if (!k || this.warmingUp) return;
    // Verbrauch an der Wundfläche und Hyperfibrinolyse (bis Tranexamsäure)
    const b = k.bleedRate ?? 0;
    k.fib -= (0.45 * b + (k.txaAt === null ? k.fibrinolysis : 0)) * dtMin;
    k.plt -= 20 * b * dtMin;
    k.quick -= 12 * b * dtMin;
    // Citratabbau in der Leber: Erholung des iCa Richtung 1,15 mmol/l, im Schock verlangsamt
    const liver = clamp((this.circ.map - 45) / 25, 0.1, 1);
    k.ica += (1.15 - k.ica) * (1 - Math.exp(-dtMin * liver / 30));
    k.fib = clamp(k.fib, 0.2, 6); k.plt = clamp(k.plt, 5, 600); k.quick = clamp(k.quick, 10, 120); k.ica = clamp(k.ica, 0.5, 1.6);
    k.minFib = Math.min(k.minFib, k.fib); k.minIca = Math.min(k.minIca, k.ica);
    const comp = {
      fibrinogen: 0.6 * clamp((1.8 - k.fib) / 1.2, 0, 1),
      thrombozyten: 0.4 * clamp((80 - k.plt) / 60, 0, 1),
      faktoren: 0.4 * clamp((60 - k.quick) / 40, 0, 1),
      calcium: 0.35 * clamp((1.05 - k.ica) / 0.3, 0, 1),
      hypothermie: 0.35 * clamp((35.5 - this.met.temp) / 2.5, 0, 1),
      azidose: 0.3 * clamp((7.25 - this.met.ph) / 0.2, 0, 1),
      fibrinolyse: k.txaAt === null && k.fibrinolysis > 0 ? 0.3 : 0,
    };
    k.components = comp;
    k.impair = 1 - Object.values(comp).reduce((a, x) => a * (1 - x), 1);
  }

  /** Spezifikation eines 12-Kanal-EKGs aus Modellzustand und Fallkonfiguration (Zeichnung in ecg12.js). */
  _ecg12Spec() {
    const e = this._ecg(), cfg = this.scenario.ecg12 ?? {};
    const rhythm = e.rhythm === 'ST' || e.rhythm === 'SR' ? 'SR' : e.rhythm;
    const hr = rhythm === 'VF' || rhythm === 'ASY' ? null : Math.round(e.baseRate ?? this.circ.hr);
    const lytes = this._electrolytes(() => 0);
    const k = lytes.k;
    const features = { axisDeg: 50, ...(cfg.features ?? {}) };
    const wide = rhythm === 'pVT';
    const qrs = wide ? 0.16 : features.qrs ?? 0.09;
    const rr = hr ? 60 / hr : 1;
    const qtc = (k < 3.6 ? 0.46 : 0.42) + (this.met.temp < 34 ? 0.04 : 0);
    const qt = qtc * Math.sqrt(rr);
    const n = (this.ecgs?.length ?? 0) + 1;
    const organized = rhythm === 'SR' || rhythm === 'PEA';
    const measure = [
      `EKG Nr. ${n} · ${Math.floor(this.t / 60)}:${String(Math.round(this.t % 60)).padStart(2, '0')} min`,
      hr === null ? 'Herzfrequenz: nicht bestimmbar' : `Herzfrequenz ${hr}/min`,
      organized ? `PQ ${Math.round((features.pr ?? 0.16) * 1000)} ms · QRS ${Math.round(qrs * 1000)} ms · QT ${Math.round(qt * 1000)} ms · QTc ${Math.round(qtc * 1000)} ms (Bazett)` : 'Intervalle nicht messbar',
      organized ? `QRS-Achse ca. ${features.axisDeg}°` : '',
      'Automatische Messung ohne Interpretation – Befundung durch dich; Auflösung im Debriefing',
    ].filter(Boolean);
    return { n, t: this.t, rhythm, hr, pr: features.pr ?? 0.16, qrs, qt, qtc, k, temp: this.met.temp, vfPP: e.vfPP, features, seed: 17 + n, measure, key: this._ecgKey(rhythm, hr, k, cfg) };
  }

  /** Lösung (Debriefing): Rhythmus aus dem Modell, Morphologie aus der Fallkonfiguration, Kaliumzeichen aus den Elektrolyten. */
  _ecgKey(rhythm, hr, k, cfg) {
    const r = { SR: hr > 100 ? `Sinustachykardie ${hr}/min` : hr < 60 ? `Sinusbradykardie ${hr}/min` : `Sinusrhythmus ${hr}/min`, VF: 'Kammerflimmern', pVT: 'Ventrikuläre Tachykardie (pulslos)', ASY: 'Asystolie', PEA: `Organisierter Rhythmus ${hr}/min ohne Puls (PEA)` }[rhythm] ?? rhythm;
    const parts = [r];
    if (rhythm === 'SR' || rhythm === 'PEA') {
      if (cfg.key) parts.push(cfg.key);
      if (k > 5.5) parts.push(`hohe, spitze T-Wellen (K⁺ ${k.toFixed(1)} mmol/l)`);
      if (k < 3.6) parts.push(`flache T-Wellen, U-Wellen, verlängerte QTc (K⁺ ${k.toFixed(1)} mmol/l)`);
      if (this.met.temp < 32.5) parts.push('Osborn-(J-)Wellen bei Hypothermie');
    }
    return parts.join('; ');
  }

  /**
   * Point-of-Care-Sonographie: eFAST (Trauma) bzw. RUSH (Pump – Tank – Pipes) beim Schock.
   * Befunde werden aus dem Modellzustand abgeleitet (Kontraktilität, rechtsatrialer Druck → V. cava, Pneumothorax,
   * Lungenbild des Szenarios) und aus szenariospezifischen festen Befunden (`scenario.sono`). Vereinfachte Lehrbefunde.
   */
  sonography(proto) {
    const sc = this.scenario.sono ?? {};
    const c = this.circ, side = this.p.ptxSide ?? 'rechts', other = side === 'links' ? 'rechts' : 'links';
    const out = [];
    const ptxNow = this.ptx.active, ptxDone = !this.ptx.active && this.crit.ptx.some((x) => x.decompressAt !== null);
    const lung = () => {
      if (ptxNow) out.push(`Lunge ${side}: kein Lungengleiten, keine B-Linien, Lungenpunkt nicht sicher abgrenzbar – Pneumothorax ${side}`);
      else if (ptxDone) out.push(`Lunge ${side}: Lungengleiten nach Entlastung wieder nachweisbar`);
      out.push(...(sc.lung ?? [`Lunge ${ptxNow || ptxDone ? other : 'beidseits'}: Lungengleiten vorhanden, A-Linien-Muster`]));
      const pl = sc.pleura ?? {};
      out.push(`Pleura rechts basal: ${pl.rechts ?? 'kein Erguss'}`, `Pleura links basal: ${pl.links ?? 'kein Erguss'}`);
    };
    const fast = () => {
      const ff = sc.freeFluid ?? {};
      out.push(`Morison-Pouch (rechter Oberbauch): ${ff.ruq ?? 'keine freie Flüssigkeit'}`);
      out.push(`Perisplenisch (linker Oberbauch): ${ff.luq ?? 'keine freie Flüssigkeit'}`);
      out.push(`Becken (retrovesikal): ${ff.pelvis ?? 'keine freie Flüssigkeit'}`);
      out.push('Subxiphoidal: kein Perikarderguss');
      if (sc.fastNote) out.push(sc.fastNote);
    };
    if (proto === 'efast') { fast(); lung(); return out; }
    // RUSH: Pump
    if (this.arrest.active) {
      const r = this.arrest.rhythm;
      out.push(`Pumpe: ${r === 'VF' || r === 'pVT' ? 'flimmernde, ungeordnete Myokardbewegung ohne effektive Kontraktion' : r === 'ASY' ? 'keine Myokardbewegung (kardialer Stillstand)' : 'keine bzw. minimale, ineffektive Kontraktion'} – Untersuchung nur in der Rhythmuskontrolle, Pause ≤ 10 s`);
    } else {
      const k = c.contractility ?? 1, hyper = c.rap < 3 && c.hr > 105;
      out.push(`Pumpe – linker Ventrikel: ${k < 0.65 ? 'deutlich eingeschränkte Pumpfunktion' : k < 0.85 ? 'leicht bis mäßig eingeschränkte Pumpfunktion' : hyper ? 'hyperdynam, kleines Cavum (Wände berühren sich endsystolisch)' : 'gute Pumpfunktion'}${sc.lvNote ? ` – ${sc.lvNote}` : ''}`);
      out.push(`Pumpe – rechter Ventrikel: ${this.ptx.active ? 'klein, schlecht gefüllt' : 'normal groß'}; kein Perikarderguss`);
    }
    // Tank
    const rap = c.rap ?? 5, ppv = this.ventilated && this.settings.mode !== 'BVM';
    const ivc = this.ptx.active || rap > 11 ? 'V. cava inferior plethorisch (> 2,5 cm), kaum atemvariabel' : rap < 4 ? 'V. cava inferior schmal (< 1,5 cm), atemabhängig > 50 % kollabierend' : 'V. cava inferior 1,5–2,5 cm, atemabhängig < 50 % kollabierend';
    out.push(`Tank – ${ivc}${ppv ? ' (unter Überdruckbeatmung nur eingeschränkt verwertbar)' : ''}${this.ptx.active ? ' – bei Spannungspneumothorax Stauung trotz Volumenmangels möglich' : ''}`);
    fast(); lung();
    // Pipes
    out.push(`Gefäße: Aorta abdominalis ${sc.aorta ?? 'normal weit (< 3 cm), keine Dissektionsmembran'}; Beinvenen beidseits kompressibel`);
    return out;
  }

  _coagLabValues() {
    const k = this.coag, n = (sd) => gaussian(this.rng) * sd;
    const quick = clamp(k.quick + n(1.5), 10, 120);
    // INR aus Quick (vereinfachte Umrechnung, Modellannahme)
    const inr = clamp(1 + (100 - quick) / 50 + Math.max(0, (60 - quick) / 25), 0.9, 6);
    const aptt = 30 + Math.max(0, 70 - quick) * 0.9 + 10 * clamp((1.0 - k.fib) / 0.8, 0, 1);
    return { quick: Math.round(quick), inr: +inr.toFixed(2), aptt: Math.round(aptt + n(1)), fib: +(k.fib + n(0.05)).toFixed(2), plt: Math.round(k.plt + n(3)) };
  }

  /** Sauerstoffbedarf und CO2-Produktion: Grundumsatz × (Fieber, Stress, β-Mimetika) + Atemarbeit. */
  _updateMetabolicDemand(dtMin) {
    const m = this.met;
    const d = this.drugs;
    const anti = clamp(d.antipyretic.ce, 0, 1);
    const fever = Math.max(0, this.p.temperature - 37);
    if (this.coag && !this.warmingUp) {
      // Traumapatient: Auskühlung ohne Wärmeerhalt (ca. 0,6 °C/h, Kalibrierung), aktive Wärmung ca. 1 °C/h; kalte Infusionen s. _coagInflow
      m.temp += (this.coag.activeWarming ? 1.0 : this.coag.warming ? 0 : -0.6) * dtMin / 60;
      m.temp = clamp(m.temp, 31, 37.2);
    } else if (!this.coag) {
      const target = 37 + fever * (1 - 0.8 * anti) + Math.min(0, this.p.temperature - 37);
      m.temp += (target - m.temp) * (1 - Math.exp(-dtMin / 25));
    }

    const feverFactor = 0.1 * (m.temp - 37);
    const relief = clamp(0.7 * this.opioid + 0.5 * clamp(this.hypnosis, 0, 1), 0, 0.9);
    const stressFactor = (this.p.stressMet ?? 0) * (1 - relief);
    const betaFactor = 0.06 * clamp(d.broncho.beta, 0, 1.5) + 0.1 * emax(d.epinephrine.ce, 0.08);

    let wob = 0;
    const sp = this.resp.spont;
    if (!this.ventilated && !this.paralyzed && this.resp.phase !== 'apnoe' && sp.ve > 0) {
      const load = Math.sqrt((this._rInsp() + this._rExp()) / 6) * Math.sqrt(0.08 / this._compliance());
      wob = (0.25 * Math.pow(sp.ve, 1.5) * load) / (sp.support ?? 1);
    }
    const basal = this.p.vo2;
    const factor = 1 + feverFactor + stressFactor + betaFactor;
    m.vo2Demand = basal * factor + wob;
    m.vco2 = this.p.vco2 * factor + 0.8 * wob + (this.drugs.nahco3?.extraVco2 ?? 0);
    m.breakdown = {
      basal,
      fever: basal * feverFactor,
      stress: basal * stressFactor,
      betaMimetic: basal * betaFactor,
      workOfBreathing: wob,
    };
  }

  get capnography() {
    return this.airway === 'tube' || this.settings.mode === 'NIV' || this.settings.mode === 'BVM';
  }

  _updateGasExchange(dtMin) {
    const g = this.gas;
    const eelv = this.p.frc * (this.positioned && this.airway !== 'tube' ? 1.1 : 1) + Math.max(this.resp.V, 0) * (this.ventilated ? 1 : 0.2);
    const PIO2 = pio2(this.fio2);
    const vco2 = this.met.vco2;
    // Im Kreislaufstillstand begrenzt die Lungendurchblutung den CO2-Abtransport (Kalibrierung)
    const flowLimit = this.arrest.active ? clamp(this.circ.co / 4, 0, 1) : 1;
    // CO2-Speicher mit zwei Kompartimenten (Modellannahme, kalibriert an Literaturwerten, siehe docs/MODELL.md):
    // schnell (Blut/Lunge, ca. 0,4 ml/mmHg/kg) und langsam (Gewebe, ca. 0,6 ml/mmHg/kg, Austausch-τ ca. 10 min).
    // Ergebnis: Apnoe +10 mmHg in der 1. min, danach 3–5 mmHg/min; Hyperventilation t½ ca. 3,3 min; Hypoventilation t½ ca. 8 min.
    {
      const W = this.patient.weightKg;
      const cf = K.co2CapFast * W, cs = K.co2CapSlow * W, kx = cs / K.co2TauSlow;
      if (g.co2S === undefined) g.co2S = g.paco2 - (g.co2Fast ?? 0);
      const flux = kx * (g.co2S - g.paco2);
      g.paco2 += ((vco2 + flux - (g.va * flowLimit * g.paco2) / 0.863) / cf) * dtMin;
      g.co2S -= (flux / cs) * dtMin;
    }
    // Schnelle Komponente: Bei abrupt fehlender Ventilation gleicht sich der alveoläre/arterielle PCO2 innerhalb ca. 1 min
    // dem gemischt-venösen Wert an (ca. +6–8 mmHg), danach bestimmt der Ganzkörperspeicher den Anstieg (Kalibrierung).
    {
      const vaNeed = (0.863 * vco2) / 1000 / Math.max(g.paco2, 10) * 1000;
      const deficit = clamp(1 - g.va / Math.max(vaNeed, 0.5), 0, 1);
      const prev = g.co2Fast ?? 0;
      g.co2Fast = prev + (7 * deficit - prev) * (1 - Math.exp(-dtMin / 0.5));
      g.paco2 += g.co2Fast - prev;
    }
    g.paco2 = clamp(g.paco2, 10, 300);
    // Massenfluss: Die Lunge nimmt mehr O2 auf, als sie CO2 in die Alveolen abgibt; die Differenz strömt bei offenem
    // Atemweg mit inspiratorischer Gaszusammensetzung nach (Grundlage der apnoischen Oxygenierung; Weingart & Levitan 2012).
    // Offener Atemweg: Tubus, Spontanatmung oder Maskenbeatmung; relaxiert unter Maske ohne Beatmung: verlegt (Benumof-Annahme).
    {
      const spontOpen = !this.paralyzed && this._spontaneousDrive() > 0.05;
      const patent = this.airway === 'tube' || spontOpen || (this.ventilated && this.settings.mode === 'BVM') ? 1 : 0;
      const qNet = patent * Math.max(0, (0.863 * g.vo2 - g.va * g.paco2) / 713); // l/min BTPS
      g.pao2Alv += (((g.va + qNet) * PIO2 - g.va * g.pao2Alv - 0.863 * g.vo2) / eelv) * dtMin;
    }
    // Obergrenze ist der maximal mögliche inspiratorische PO2 – nicht der aktuelle: in der Apnoe bleibt der
    // alveoläre O2-Speicher erhalten, auch wenn die O2-Zufuhr wegfällt (kein Ventilationsaustausch).
    g.pao2Alv = clamp(g.pao2Alv, 15, Math.max(PIO2, pio2(1)));

    const ptxShunt = this.ptx.active ? 0.12 * this._ptxProg() : 0;
    // Bauchlage: homogenere Ventilations-/Perfusionsverteilung, weniger Shunt (Wirkung baut sich über ca. 20 min auf, Kalibrierung)
    const pe = this.prone.effect;
    const shunt = clamp(this.p.shuntFixed * (1 - 0.35 * pe) + this.p.shuntRecruitable * (1 - this.resp.recruitFrac) * (1 - 0.45 * pe) + ptxShunt, 0, 0.8);
    const ox = solveOxygenation({
      pao2Alv: g.pao2Alv,
      shunt,
      lowVQ: this.p.lowVQ,
      lowVQFactor: this.p.lowVQFactor,
      hb: this.p.hb,
      co: this.circ.co,
      vo2: g.vo2,
      // Bohr-Effekt: Der aktuelle arterielle pH verschiebt die Bindungskurve. Für das gemischtvenöse
      // Blut wird derselbe pH eingesetzt; der venöse pH liegt real etwas tiefer, das ist nicht modelliert.
      ph: this.met.ph,
      // 2,3-DPG-Verschiebung des Szenarios (negativ = Linksverschiebung). Bei der Ketoazidose ist das
      // Erythrozyten-2,3-DPG erniedrigt, was dem Bohr-Effekt entgegenwirkt; Begründung in docs/MODELL.md.
      dpgLog: this.p.dpgLogShift ?? 0,
    });
    Object.assign(g, ox, { shunt });

    // Sauerstoffangebot und -verbrauch (lieferabhängig unterhalb DO2crit)
    const do2 = this.circ.co * ox.cao2 * 10;
    const do2Crit = K.do2CritPerM2 * this.bsa;
    const vo2Demand = this.met.vo2Demand;
    g.do2 = do2;
    g.do2Crit = do2Crit;
    g.vo2 = do2 < do2Crit ? vo2Demand * clamp(do2 / do2Crit, 0.2, 1) : vo2Demand;
  }

  _updateCirculation(dt) {
    const c = this.circ;
    const d = this.drugs;
    const res = this.difficulty.reserve;
    const tauLag = (tau) => 1 - Math.exp(-dt / tau);

    c.mapLag += (c.map - c.mapLag) * tauLag(5);
    // Reflexantrieb: arterieller Barorezeptor (MAP) plus Füllungssignal (kardiopulmonale Rezeptoren, über den mittleren
    // Füllungsdruck): schon vor dem MAP-Abfall Tachykardie und Vasokonstriktion. LBNP-Daten (Murphy et al. 2024):
    // HF steigt bei stabilem MAP, MAP fällt erst kurz vor der Dekompensation. Referenz 8 mmHg, Sättigung 0,2 – Kalibrierung.
    c.msfpLag = (c.msfpLag ?? c.msfp ?? 8) + ((c.msfp ?? 8) - (c.msfpLag ?? c.msfp ?? 8)) * tauLag(5);
    const eFill = clamp((8 - c.msfpLag) / 8, 0, 1);
    // Füllungssignal wirkt nur, solange der MAP nicht über dem Sollwert liegt (keine reflektorische Hypertonie)
    const fillGate = clamp((K.mapSet + 5 - c.mapLag) / 10, 0, 1);
    const e = clamp((K.mapSet - c.mapLag) / K.mapSet + K.gainFill * Math.tanh(eFill / 0.2) * fillGate, -0.3, 0.8);

    const ne = emax(d.norepinephrine.ce, 0.2);
    const epi = d.epinephrine.ce;
    const prop = clamp(d.propofol.ce, 0, 1.5);
    const ket = clamp(d.ketamine.ce, 0, 1.5);

    // intrathorakaler Druck
    const C = this._compliance();
    let pitInst;
    if (this.ventilated && !this.arrest.active) {
      const tr = clamp(0.5 * Math.sqrt(C / 0.06), 0.25, 0.6);
      pitInst = -2 + tr * this.resp.paw * CMH2O_TO_MMHG;
    } else if (this.supported) {
      const tr = clamp(0.5 * Math.sqrt(C / 0.06), 0.25, 0.6);
      pitInst = -3 + tr * this.settings.peep * CMH2O_TO_MMHG;
    } else if (this.resp.phase === 'apnoe') {
      pitInst = -1;
    } else {
      pitInst = -3;
    }
    if (this.ptx.active) pitInst += this.ptx.pitMax * this._ptxProg();
    c.pitLag += (pitInst - c.pitLag) * tauLag(0.8);

    // Säure-Base- und Hypoxie-Effekte auf das Herz
    const sao2 = this.gas.sao2;
    let myo = 1;
    if (this.met.ph < 7.2) myo *= clamp(1 - (7.2 - this.met.ph) * 2, 0.4, 1);
    if (sao2 < 0.6) myo *= clamp((sao2 - 0.3) / 0.3, 0.1, 1);
    const pressorResponse = this.met.ph < 7.2 ? clamp(1 - (7.2 - this.met.ph) * 2, 0.4, 1) : 1;

    const stressRelief = clamp(0.7 * this.opioid + 0.5 * clamp(this.hypnosis, 0, 1), 0, 0.9);
    let hr = (K.hrBase + this.p.hrExtra - (this.p.hrStress ?? 0) * stressRelief + 10 * Math.max(0, this.met.temp - 37)) * (1 + K.gainHR * e * res);
    hr += 8 * clamp(this.drugs.broncho.beta, 0, 2.5);
    hr += 12 * Math.min(this.drugs.atropine.cp, 3) ** 0.7; // Atropin 0,5 mg ≈ +12/min (Kalibrierung)
    if (sao2 < 0.85) hr += (0.85 - sao2) * 150;
    hr += 15 * ket + 35 * emax(epi, 0.08) * pressorResponse;
    hr += 1.8 * this.nrs; // Schmerz: Sympathikusaktivierung (NRS 10 ≈ +18/min, Kalibrierung)
    if (sao2 < 0.6) hr *= clamp((sao2 - 0.3) / 0.3, 0.3, 1);
    c.hr += (clamp(hr, 25, this.p.hrMax ?? 175) - c.hr) * tauLag(4);

    const svr =
      K.svrBase *
      this.p.svrFactor *
      (1 + K.gainSVR * e * res) *
      (1 + 1.5 * ne * pressorResponse) *
      (1 + 0.5 * emax(epi, 0.15) * pressorResponse) *
      (1 - 0.25 * prop) *
      (1 - 0.08 * Math.min(this.opioid, 1)) *
      (1 - 0.12 * clamp(this.drugs.metamizole.cp, 0, 1)) *
      (1 - 0.06 * clamp(this.drugs.magnesium.ce, 0, 1)) *
      (1 + 0.07 * clamp(this.drugs.hydrocortisone.ce, 0, 1)) *
      (1 + 0.1 * ket) *
      (1 - 0.1 * clamp(d.nitroglycerin?.effect ?? 0, 0, 1)) * // Nitrat: geringer arterieller Anteil
      (1 + 0.012 * this.nrs); // Schmerz: Vasokonstriktion (NRS 10 ≈ +12 %, Kalibrierung)
    c.svr += (Math.max(svr, 3) - c.svr) * tauLag(6);

    // Überdruck senkt beim insuffizienten Ventrikel die transmurale Wandspannung und damit die Nachlast;
    // das Schlagvolumen steigt, obwohl der venöse Rückstrom fällt. Richtung belegt (schnellere Besserung
    // unter nicht-invasiver Beatmung beim kardialen Lungenödem, 3CPO), Höhe als Lehrkalibrierung je cmH2O.
    const peepNow = this.ventilated || this.supported ? this.settings.peep : 0;
    const afterloadRelief = 1 + (this.p.peepAfterloadRelief ?? 0) * peepNow;
    const contractility =
      this.als.stun *
      this.p.contractility *
      afterloadRelief *
      myo *
      (1 + 0.15 * ne) *
      (1 + 0.6 * emax(epi, 0.08) * pressorResponse) *
      (1 - 0.15 * prop) *
      (1 - 0.05 * ket);

    c.contractility = contractility;
    const venousShift = clamp(K.gainVenous * e * res, -0.2, 0.8);
    // Nitrat wirkt überwiegend venös (Vorlastsenkung); Größenordnung als Lehrkalibrierung
    const nitro = clamp(d.nitroglycerin?.effect ?? 0, 0, 1);
    const vs = c.vsBase + venousShift + 0.2 * ne - 0.25 * Math.min(prop, 1) - 0.1 * Math.min(this.opioid, 1) - 0.3 * nitro;
    const msfp = Math.max(vs / K.cSys, 0.5);

    if (this.arrest.active) {
      // Thoraxkompressionen: ca. 25 % des normalen HZV bei guter, ca. 12 % bei schlechter Qualität (Kalibrierung);
      // geringer bei Hypovolämie (wenig Füllung) und bei Spannungspneumothorax (obstruktiv).
      const als = this.als;
      const compressing = als.cpr && this.t >= als.pauseUntil;
      const fill = clamp(msfp / 7, 0.25, 1.1);
      const obstr = this.ptx.active ? 0.4 : 1;
      const coCpr = compressing ? (als.quality === 'good' ? 1.3 : 0.6) * fill * obstr : 0;
      c.co += (coCpr - c.co) * tauLag(compressing ? 0.5 : 2);
      // Adrenalin erhöht den Gefäßwiderstand und damit den Perfusionsdruck unter CPR (α-Effekt)
      const svrCpr = 12 * (1 + 1.5 * emax(epi, 0.5) + 0.8 * ne);
      const mapTarget = compressing ? c.co * svrCpr + msfp * 0.3 : msfp * 0.9;
      c.map += (mapTarget - c.map) * tauLag(compressing ? 0.8 : 3);
      c.hr = 0;
      c.sys = compressing ? c.map + 30 : c.map;
      c.dia = compressing ? Math.max(c.map - 10, msfp * 0.7) : c.map;
      c.msfp = msfp;
      return;
    }

    const sol = solveCirculation({ msfp, rvr: K.rvr, hr: c.hr, svMax: K.svMax * (this.rhythm?.svFactor ?? 1), contractility, pit: c.pitLag, pHalf: K.pHalf });
    c.co += (sol.co - c.co) * tauLag(1.5);
    c.rap = sol.rap;
    c.msfp = msfp;
    c.map = c.co * c.svr + c.rap;
    const svMl = c.hr > 0 ? (c.co / c.hr) * 1000 : 0;
    // Arterielle Compliance: im Alter und bei Arteriosklerose geringer, dadurch höhere Blutdruckamplitude
    // bei gleichem Schlagvolumen. Als Szenarioparameter, Standard ist der Wert des Modells.
    const pp = svMl / (this.p.cArt ?? K.cArt);
    c.dia = c.map - pp / 3;
    c.sys = c.dia + pp;
    c.sv = svMl;
    c.ppvMax = Math.max(c.ppvMax, pp);
    c.ppvMin = Math.min(c.ppvMin, pp);
  }

  /**
   * Lungenödemmodul (nur bei edemaModel): hydrostatisches Ödem aus dem linksatrialen Füllungsdruck.
   *
   * Der Füllungsdruck steigt mit zugeführtem Volumen und mit der Kammerfrequenz (kurze Diastole,
   * unvollständige Entleerung des Vorhofs) und fällt unter Nitrat und Schleifendiuretikum. Übersteigt
   * er die Schwelle, in der die Filtration den Lymphabfluss übertrifft, sammelt sich Lungenwasser;
   * das Wasser erhöht den Shunt und senkt die Compliance. Damit hängen Oxygenierung, Atemarbeit und
   * Rhythmus an einer gemeinsamen Größe, statt dass jede Wirkung einzeln hinterlegt wird.
   *
   * ALLE Zahlen dieses Moduls sind Lehrkalibrierungen [M]: Schwelle (klassisch etwa 18 mmHg nach
   * Starling), Bildungs- und Abflussgeschwindigkeit und die Umrechnung von Wasser auf Shunt und
   * Compliance. Belegt ist nur die Therapierichtung (DGK Master Pocket-Leitlinie Akutversorgung
   * 2026/2027, S. 20: Sauerstoff I, Atmungsunterstützung IIa, Schleifendiuretikum I, Vasodilatator
   * IIb ab systolisch ≥ 110 mmHg; 3CPO zur schnelleren Besserung unter Überdruck).
   */
  _updateEdema(dtMin) {
    if (!this.p.edemaModel) return;
    const e = this.edema;
    const d = this.drugs;
    const hr = this.circ.hr;
    const lapTarget =
      this.p.lap0
      + (this.p.lapPerLiter ?? 0) * (d.crystalloidTotal ?? 0)
      // Frequenzkopplung relativ zur Ausgangsfrequenz des Szenarios: Steigt die Kammerfrequenz weiter,
      // steigt der Füllungsdruck (kurze Diastole); sinkt sie unter die Ausgangsfrequenz, fällt er.
      + ((this.p.lapPerRate ?? 0) * (hr - (this.p.hrRef ?? 100))) / 10
      - (this.p.lapNitrate ?? 0) * (d.nitroglycerin?.effect ?? 0)
      - (this.p.lapDiuretic ?? 0) * (d.furosemide?.effect ?? 0)
      // Überdruckbeatmung senkt den transmuralen Füllungsdruck (Vorlastsenkung durch PEEP/CPAP);
      // Größenordnung als Lehrkalibrierung, Richtung belegt über die schnelle Wirkung der NIV (3CPO).
      - (this.supported || this.ventilated ? 0.25 * this.settings.peep : 0);
    e.lap += (lapTarget - e.lap) * (1 - Math.exp(-dtMin / 1.5));
    const filtration = (this.p.edemaGain ?? 0) * Math.max(0, e.lap - (this.p.lapThreshold ?? 18));
    const clearance = (this.p.edemaClear ?? 0) * e.water;
    e.water = clamp(e.water + (filtration - clearance) * dtMin, 0, 1);
    // Überflutete Alveolen sind zum größten Teil rekrutierbar: genau das ist die Wirkung von CPAP/PEEP.
    // Nur ein kleiner Anteil bleibt auch unter Druck Shunt (Lehrkalibrierung des Verhältnisses).
    const shuntTotal = (this.p.shuntPerWater ?? 0) * e.water;
    this.p.shuntFixed = (this.p.shuntDry ?? 0.03) + (1 - EDEMA_RECRUITABLE) * shuntTotal;
    this.p.shuntRecruitable = EDEMA_RECRUITABLE * shuntTotal;
    this.p.complianceOpen = (this.p.complianceDry ?? 0.08) * (1 - (this.p.compliancePerWater ?? 0) * e.water);
    // Der rekrutierbare Anteil der Compliance folgt ebenfalls dem Lungenwasser; ohne ihn bliebe
    // recruitFrac bei 1 und der rekrutierbare Shunt wäre wirkungslos (Gate in _sustainableFraction).
    this.p.recruitable = clamp(EDEMA_COMPLIANCE_RECRUITABLE * e.water, 0, 0.5);
    this.p.crackles = e.water > 0.15;
    // Der alveoläre Totraum folgt dem Lungenwasser: überflutete, aber belüftete Bezirke erhöhen die
    // Totraumventilation; trocknet die Lunge, fällt der PaCO2 von selbst. Startwert aus dem Szenario,
    // Rückgang proportional zum Wasser (Lehrkalibrierung).
    const feucht = clamp(e.water / e.water0, 0, 1.5);
    this.p.vdAlvFrac = VD_ALV_DRY + Math.max(0, (e.vd0 ?? VD_ALV_DRY) - VD_ALV_DRY) * feucht;
    // Auch der tolerierte CO2-Sollwert gehört zum Krankheitsbild: Der erschöpfte Patient lässt den PaCO2
    // steigen; trocknet die Lunge und fällt die Atemarbeit, nähert er sich wieder dem Normalwert.
    // Modellkonstruktion (Lehrkalibrierung), keine gemessene Größe.
    this.p.co2Setpoint = 42 + ((e.co2Set0 ?? 42) - 42) * feucht;
  }

  /**
   * Rhythmusmodul (nur bei rhythmModel). Bildet Vorhofflimmern mit schneller Überleitung ab:
   * unregelmäßige RR-Abstände, schlagweise schwankendes Schlagvolumen und daraus das Pulsdefizit.
   *
   * Belegte Grundlagen (siehe faelle/Fall-06-Lungenoedem-Tachyarrhythmie.md, Abschnitt 7.2):
   * - Das Schlagvolumen verhält sich nahezu linear zum Verhältnis RR1/RR2 (Doppler-VTI über der Aortenklappe,
   *   r = 0,99; Regression y = 1,01 x + 0,26); beim Schlag mit RR1 = RR2 entspricht es dem Mittel über alle
   *   Schläge, woraus sich die Normierung durch 1,27 ergibt.
   *   Sumida et al., J Am Soc Echocardiogr 2003;16(7):712–715 (doi:10.1016/S0894-7317(03)00275-X).
   * - Die Schlag-zu-Schlag-Schwankung des Schlagvolumens nimmt mit steigender Kammerfrequenz zu, obwohl die
   *   RR-Streuung dabei abnimmt: die Empfindlichkeit gegenüber RR1 und RR2 steigt mit der Frequenz.
   *   Kerr et al., Am J Cardiol 1998;82(12):1496–1500 (doi:10.1016/s0002-9149(98)00693-6).
   * - Vorangehendes RR, Vorlast, Nachlast und Kontraktionszustand wirken unabhängig voneinander.
   *   Muntinga et al., Heart 1999;82(5):575–580 (doi:10.1136/hrt.82.5.575).
   *
   * MODELLANNAHMEN (nicht belegbar, ausdrücklich gekennzeichnet): der Verlust des Vorhofbeitrags
   * (p.afAtrialLoss), die Füllungszeitfunktion und vor allem die Schwelle, unterhalb derer ein Schlag
   * peripher nicht mehr tastbar ist (PULSE_PALPABLE).
   */
  _updateRhythm(dt) {
    const r = this.rhythm;
    if (!r) return;
    const tauLag = (tau) => 1 - Math.exp(-dt / tau);
    if (!this.p.rhythmModel) return; // Szenarien ohne Rhythmusmodul bleiben exakt wie bisher (svFactor 1)
    if (r.kind !== 'af' || this.arrest.active) {
      // Sinusrhythmus: voller Vorhofbeitrag, keine Schlag-zu-Schlag-Schwankung. Der Faktor läuft weich
      // zurück, damit eine Kardioversion keinen Sprung im Blutdruck erzeugt.
      r.svFactor += (this._fillFactor(this.circ.hr) - r.svFactor) * tauLag(4);
      r.pulseDeficit = 0;
      if (r.kind !== 'af') r.rrMs = [];
      return;
    }
    const hr = clamp(this.circ.hr, 30, 260);
    const meanRr = 60000 / hr;
    // RR-Streuung: nimmt mit steigender Frequenz ab (Kerr 1998), Bezugsfrequenz 120/min
    const cv = clamp((this.p.afRrCv ?? 0.22) * (120 / hr), 0.04, 0.45);
    // Empfindlichkeit des Schlagvolumens gegenüber RR1/RR2 steigt mit der Frequenz (Kerr 1998)
    const sens = clamp(hr / 120, 0.5, 2.0);
    r.beatDebt += (hr / 60) * dt;
    const n = Math.floor(r.beatDebt);
    r.beatDebt -= n;
    for (let i = 0; i < n; i++) {
      const rr = clamp(meanRr * (1 + gaussian(this.rng) * cv), meanRr * 0.35, meanRr * 2.2);
      r.rrMs.push(Math.round(rr));
      if (r.rrMs.length > 20) r.rrMs.shift();
      r.beats++;
    }
    if (r.rrMs.length >= 3) {
      // Schlagvolumenfaktor je Schlag aus RR1/RR2 nach Sumida, Empfindlichkeit nach Kerr
      const f = [];
      for (let i = 2; i < r.rrMs.length; i++) {
        const x = r.rrMs[i - 1] / Math.max(r.rrMs[i - 2], 1);
        const s0 = (1.01 * x + 0.26) / 1.27;
        f.push(Math.max(0, 1 + sens * (s0 - 1)));
      }
      const mean = f.reduce((a, b) => a + b, 0) / f.length;
      // MODELLANNAHME: Ein Schlag ist peripher nicht mehr tastbar, wenn sein Schlagvolumen unter
      // PULSE_PALPABLE des mittleren Schlagvolumens liegt. Für diese Schwelle gibt es keine Quelle.
      const palpable = f.filter((x) => x >= PULSE_PALPABLE).length / f.length;
      const target = (1 - (this.p.afAtrialLoss ?? 0)) * mean * this._fillFactor(hr);
      r.svFactor += (target - r.svFactor) * tauLag(3);
      r.pulseDeficit += ((1 - palpable) - r.pulseDeficit) * tauLag(3);
    }
  }

  /**
   * Füllungsfunktion: je kürzer die Diastole, desto weniger füllt sich der Ventrikel. Normiert auf 75/min,
   * damit die bestehenden Szenarien bei Sinusrhythmus unverändert bleiben (Faktor 1 bei 75/min).
   * MODELLANNAHME: Form und Zeitkonstante sind Lehrkalibrierung, keine gemessene Größe.
   */
  _fillFactor(hr) {
    const f = (rate) => {
      const rr = 60000 / clamp(rate, 30, 260);
      // Systolendauer verkürzt sich mit steigender Frequenz (Kalibrierung: 300 ms bei 75/min)
      const sys = 300 * Math.sqrt(75 / clamp(rate, 30, 260));
      const dia = Math.max(rr - sys, 30);
      return dia / (dia + 150);
    };
    return f(hr) / f(75);
  }

  /** HCO3, Anionenlücke und der CO2-Sollwert der Kompensation aus den Zustandsgrößen (Elektroneutralität). */
  _ketoDerive() {
    const m = this.met;
    // Gemessen wird β-Hydroxybutyrat; Acetoacetat und weitere Ketosäuren zählen zur Anionenlücke mit,
    // deshalb ein Faktor je mmol/l β-OHB statt 1:1 (Kalibrierung je Schweregrad, siehe scenarios.js).
    m.ag = this.p.agBase + this.p.ketoAGPerKetone * m.ketones + Math.max(0, m.lactate - 1);
    m.hco3 = clamp(m.na - m.cl - m.ag, 1, 45);
    // Sollwert der Atmung = erwarteter PaCO2 nach Winter (1,5 · HCO3 + 8) plus die Kompensationslücke des
    // Schweregrads. Die Lücke ist genau der Lehrsatz des Falls: liegt der gemessene PaCO2 über dem erwarteten,
    // ist die respiratorische Kompensation erschöpft. Weil der Sollwert dem HCO3 folgt, normalisiert sich der
    // PaCO2 unter Therapie von selbst, statt in eine Alkalose zu laufen.
    // Winter-Formel: Albert, Dell, Winters, Ann Intern Med 1967;66:312–322 (doi:10.7326/0003-4819-66-2-312),
    // zitiert nach Yee et al., Kidney360 2022;3:1458–1466 (doi:10.34067/KID.0008102021); Rundung = Lehrannahme.
    m.paco2Expected = 1.5 * m.hco3 + 8;
    this.p.co2Setpoint = clamp(m.paco2Expected + (this.p.co2SetpointOffset ?? 0), 10, 60);
  }

  /**
   * Stoffwechselmodul der Ketoazidose (nur bei metabolicModel).
   * Zustandsgrößen: β-Hydroxybutyrat, Glukose, Natrium, Chlorid und Kalium; HCO3 folgt daraus
   * über HCO3 = Na − Cl − Anionenlücke. Damit wirken Insulin, Infusionszusammensetzung und
   * Wasserverschiebung auf denselben Weg, auf dem auch die Anionenlücke gelehrt wird.
   * Bezugsdosis und Richtungen nach ADA/EASD/JBDS/AACE/DTS-Konsensus 2024 (doi:10.1007/s00125-024-06183-8);
   * die Geschwindigkeiten sind Lehrkalibrierungen (siehe docs/MODELL.md).
   */
  _updateKetoMetabolism(dtMin) {
    const m = this.met;
    if (this.warmingUp) { this._ketoDerive(); return; }
    const prog = (0.5 + this.difficulty.progression / 2) / this.difficulty.reserve;
    // Insulindosis bezogen auf 0,1 U/kg/h (Konsensus 2024: Standarddosis der Insulininfusion)
    const rel = (this.drugs.insulin?.rate ?? 0) / Math.max(0.1 * this.patient.weightKg, 0.1);
    // Ketone: Bildung ohne Insulin, Abbau unter Insulin. Der Konsensus nennt 0,5 mmol/l/h als
    // Mindestabfall zur Therapiekontrolle; der Modellwert liegt darüber (Lehrkalibrierung).
    // Insulin wirkt doppelt: es stoppt die Ketonbildung in der Leber UND fördert den Abbau der Ketonkörper.
    const ketoUp = this.p.ketoProduction * prog * Math.max(0, 1 - rel);
    const ketoDown = m.ketones > 0.05 ? this.p.ketoClearance * rel : 0;
    m.ketones = clamp(m.ketones + (ketoUp - ketoDown) * dtMin, 0, 15);
    // Glukose: ohne Insulin steigend, unter Insulin fallend (Konsensus-Zielkorridor 2,8–4,2 mmol/l/h
    // unter Insulin plus Volumen); dextrose = laufende Glukosezufuhr aus Infusionen.
    const gluBefore = m.glucose;
    m.glucose = clamp(m.glucose + (this.p.glucoseProduction * prog - this.p.glucoseClearance * rel) * dtMin, 2, 60);
    // Kalium: Insulin verschiebt Kalium nach intrazellulär (Richtung nach Konsensus 2024: Kontrolle 2 h
    // nach Insulinbeginn, dann alle 4 h; Tempo Lehrkalibrierung).
    m.kState = clamp(m.kState - this.p.insulinKShift * rel * dtMin, 1.5, 8);
    // Osmotische Wasserverschiebung: fällt die Glukose, strömt Wasser in die Zellen zurück und alle
    // Anionen des Extrazellulärraums steigen gemeinsam. Faktor aus der Natriumkorrektur
    // 2,4 mmol/l je 5,6 mmol/l Glukose (= 0,43 je mmol/l), deshalb erscheint das gemessene Natrium
    // unter Therapie steigend, obwohl kein Natrium zugeführt wurde.
    const f = 1 - (0.43 * (m.glucose - gluBefore)) / Math.max(m.na, 100);
    m.na *= f; m.cl *= f; m.ketones *= f;
    // Bewusstseinslage folgt der Glukose/Osmolalität: ab ca. 20 mmol/l aufgehoben (Kalibrierung)
    this.p.encephalopathy = (this.encephalopathy0 ?? 0) * clamp((m.glucose - 20) / Math.max(this.p.glucose0 - 20, 1), 0, 1);
    // Warnungen, die auch nach erreichtem Fallziel noch gelten: Hypoglykämie und schwere Hypokaliämie
    // sind die beiden häufigsten Komplikationen der Behandlung (Konsensus 2024).
    if (m.glucose < 3.9 && !this.ketoWarn?.hypo) {
      this.ketoWarn = { ...(this.ketoWarn ?? {}), hypo: true };
      this._log('warning', `Hypoglykämie: Glukose ${m.glucose.toFixed(1)} mmol/l. Ab unter 13,9 mmol/l gehören Glukose 5–10 % und eine Insulinrate von 0,05 U/kg/h dazu.`);
    }
    {
      const kNow = m.kState + 0.15 * ((7.4 - m.ph) / 0.1) + (this.drugs.kcl?.effect ?? 0);
      if (kNow < 2.5 && !this.ketoWarn?.hypoK) {
        this.ketoWarn = { ...(this.ketoWarn ?? {}), hypoK: true };
        this._log('warning', `Schwere Hypokaliämie: Kalium ${kNow.toFixed(1)} mmol/l. Insulin aussetzen, Kalium substituieren (schwere Hypokaliämie ≤ 2,5 mmol/l ist mit erhöhter Krankenhaussterblichkeit verbunden, adjustierte OR 4,9).`);
      }
    }
    this._ketoDerive();
  }

  _updateMetabolism(dtMin) {
    const m = this.met;
    const g = this.gas;
    const hypoperfusion = g.do2 < g.do2Crit ? (g.do2Crit - g.do2) / g.do2Crit : 0;
    const epiLactate = 0.01 * emax(this.drugs.epinephrine.ce, 0.08) + 0.004 * clamp(this.drugs.broncho.beta, 0, 1.5);
    const production = this.p.lactateProduction + 0.5 * hypoperfusion + epiLactate;
    const clearance = K.lactateClearancePerMin * clamp(this.circ.co / 5, 0.2, 1.2) * (m.lactate - 1);
    m.lactate = clamp(m.lactate + (production - clearance) * dtMin, 0.5, 25);
    if (this.p.metabolicModel) this._updateKetoMetabolism(dtMin);
    else m.hco3 = this.p.hco3Base - (m.lactate - this.p.lactate0) + 0.1 * (g.paco2 - (this.p.paco2Initial ?? 40));
    m.ph = phFrom(m.hco3, g.paco2);
    m.be = baseExcess(m.hco3, m.ph);

    // Atemmuskelermüdung bei Spontanatmung
    if (!this.warmingUp) {
      if (!this.ventilated && this.resp.spont.capacity > 0) {
        // Überdruck entlastet beim Lungenödem die Atempumpe auch ohne Druckunterstützung: der CPAP-Anteil
        // hält überflutete Alveolen offen, verbessert die Compliance und gleicht intrinsischen PEEP aus.
        // Richtung belegt (3CPO: Atemnot und Atemfrequenz bessern sich unter CPAP so schnell wie unter
        // druckunterstützter NIV); Höhe als Lehrkalibrierung.
        const cpapUnload = this.p.edemaModel && (this.supported || this.ventilated) ? 0.4 * clamp(this.settings.peep / 10, 0, 1) : 0;
        const load = this.resp.spont.demand / Math.max(this.p.veMax * (this.resp.spont.support ?? 1) * (1 + cpapUnload), 1);
        // Tension-Time-Index des Zwerchfells: TTdi = Pmus/Pimax · Ti/Ttot; kritisch ab ca. 0,15 (Bellemare & Grassino 1982)
        const pimax = (this.p.pimax ?? 90) * (0.5 + 0.5 * m.fatigue);
        const tti = (this.resp.pmusAmp / pimax) * 0.4;
        m.tti = tti;
        const prog = (0.5 + this.difficulty.progression / 2) / this.difficulty.reserve;
        if (load > 0.6) m.fatigue -= 0.02 * Math.min(load - 0.6, 1) * prog * dtMin;
        if (tti > 0.15) m.fatigue -= 0.03 * Math.min((tti - 0.15) / 0.15, 1) * prog * dtMin;
        if (load <= 0.6 && tti < 0.12 && this.supported) m.fatigue += 0.02 * dtMin;
      } else if (this.ventilated) {
        m.fatigue += 0.05 * dtMin;
      }
      m.fatigue = clamp(m.fatigue, 0.15, 1);
    }
  }

  /**
   * Vigilanz als Zusammenwirken mehrerer Störgrößen (je 0..1), kombiniert als
   * 1 − Π(1 − i). Daraus werden ein geschätzter GCS-Wert und eine Vigilanzstufe abgeleitet.
   * Schwellen und Gewichte sind Kalibrierung (siehe docs/MODELL.md).
   */
  _updateVigilance(dt) {
    const g = this.gas;
    const d = this.drugs;
    const setpoint = this.p.co2Setpoint ?? 40;
    const comp = {
      // CO2-Narkose über den pH (korreliert besser mit der Vigilanz als der PaCO2; chronisch kompensierte Patienten bleiben wach).
      // Stützstellen angelehnt an Scala 2005 (Kelly > 3 bei pH ≈ 7,22) und Díaz 2005 (GCS ≤ 8 bei pH 7,13 ± 0,06) – Modellannahme.
      // Nur die respiratorische Azidose trübt hier das Bewusstsein (PaCO2-Tor, siehe HYPERCAPNIA_GATE).
      // Die Vigilanzminderung bei Ketoazidose kommt dagegen vor allem aus der Hyperosmolalität und steht
      // im Szenario als `encephalopathy` (Konsensus 2024, Schweregradtabelle: wach / wach-schläfrig / Stupor-Koma).
      co2: interp(this.met.ph, CO2_NARCOSIS_VIGILANCE) * interp(g.paco2, HYPERCAPNIA_GATE),
      hypoxia: clamp((0.85 - g.sao2) / 0.35, 0, 1),
      perfusion: clamp((60 - this.circ.map) / 30, 0, 1),
      sedation: clamp(1.5 * clamp(d.propofol.ce, 0, 1.2) + 1.2 * clamp(d.ketamine.ce, 0, 1) + 0.35 * Math.min(this.opioid, 1.2), 0, 1),
      encephalopathy: clamp(this.p.encephalopathy ?? 0, 0, 1),
    };
    // Physiologische Störgrößen wirken verzögert (Hirn-Gewebe), Medikamente über ihr Effektkompartiment direkt
    const { sedation, ...phys } = comp;
    const physTarget = this.arrest.active ? 1 : 1 - Object.values(phys).reduce((acc, x) => acc * (1 - x), 1);
    // Kreislaufstillstand: Bewusstlosigkeit innerhalb von ca. 10 s
    // Erholung langsamer als Verschlechterung (Hirngewebe/Liquor-pH; klinisch Stunden, hier zeitlich verdichtet – Modellannahme)
    const recovering = physTarget <= (this.neuro.phys ?? 0);
    const tau = this.arrest.active ? 3 : !recovering ? 30 : (this.neuro.recTau ?? 150);
    if (this.neuro.recTau && (this.neuro.phys ?? 0) - physTarget < 0.03) this.neuro.recTau = null; // Erholung nach ROSC abgeschlossen
    this.neuro.phys = (this.neuro.phys ?? 0) + (physTarget - (this.neuro.phys ?? 0)) * (1 - Math.exp(-dt / tau));
    this.neuro.impair = 1 - (1 - this.neuro.phys) * (1 - sedation);
    const rr = this.crit.roscs[this.crit.roscs.length - 1];
    if (rr && rr.wakeAt === null && !this.arrest.active && 15 - 12 * this.neuro.phys >= 13) rr.wakeAt = this.t;
    this.neuro.components = comp;
  }

  _vigilance() {
    const impair = this.neuro.impair;
    const gcs = clamp(Math.round(15 - 12 * impair), 3, 15);
    let label;
    if (gcs >= 15) label = 'wach, orientiert';
    else if (gcs >= 13) label = 'wach, verlangsamt/desorientiert';
    else if (gcs >= 9) label = 'somnolent';
    else if (gcs >= 6) label = 'soporös';
    else label = 'komatös';
    let note = null;
    if (this.paralyzed) note = 'relaxiert – klinisch nicht beurteilbar';
    else if (this.airway === 'tube') note = 'intubiert – verbale Antwort nicht beurteilbar';
    else if (this.drugs.propofol.ce + this.drugs.ketamine.ce > 0.3) note = 'medikamentös sediert';
    const dominant = Object.entries(this.neuro.components).sort((a, b) => b[1] - a[1])[0];
    return { gcs, label, note, impairment: +impair.toFixed(2), dominantCause: dominant && dominant[1] > 0.05 ? dominant[0] : null };
  }

  /** NIV-Versagenszeichen (vereinfacht): hohe AF, großes VTe bei schwerer Oxygenierungsstörung (Carteaux 2016), Erschöpfung, Vigilanz, SpO2. */
  _nivFailureSigns() {
    const f = [];
    const last = this.resp.last;
    if (!last) return ['keine Messung'];
    const rr = 60 / Math.max(last.dur, 0.5);
    const vtkg = (last.vtOut * 1000) / this.pbw;
    const pf = this.gas.pao2 / this.fio2;
    if (rr > 30) f.push(`AF ${Math.round(rr)}/min`);
    if (vtkg > 9.5 && pf <= 200) f.push(`VTe ${vtkg.toFixed(1)} ml/kg PBW bei P/F ${Math.round(pf)}`);
    const tr = this._trend('fatigue', 180);
    if (tr === null || tr < -0.01) f.push('zunehmende Erschöpfung');
    if (this._vigilance().gcs < 13) f.push('Vigilanzminderung');
    if (this.gas.sao2 < 0.88) f.push('SpO2 < 88 %');
    return f;
  }

  // ------------------------------------------------------------------ Klinische Untersuchung
  /**
   * Untersuchungsbefunde, abgeleitet aus dem Modellzustand. Schwellen sind didaktische Kalibrierungen,
   * keine validierten Grenzwerte. Befunde sind bewusst qualitativ formuliert.
   */
  examine(region) {
    const g = this.gas, c = this.circ, r = this.resp, m = this.met;
    const f = [];
    if (region === 'A') {
      const ob = this._upperAirwayObstruction(), v = this._vigilance();
      if (this.airway === 'tube') f.push('Endotrachealtubus liegt, Cuff geblockt; Lage durch Kapnographie bestätigt');
      else if (this.arrest.active) f.push('Keine Schutzreflexe – Atemweg muss gesichert bzw. freigehalten werden');
      else if (ob > 0.5) f.push('Atemweg verlegt: Schnarchen/Stridor, paradoxe Atembewegung – Atemweg freimachen');
      else if (ob > 0.1) f.push('Atemweg teilweise verlegt: Schnarchen');
      else if (v.gcs >= 13 && !this.paralyzed) f.push(`Atemweg frei – Patient spricht${this._breathingAssessment().level === 'schwer' ? ' nur einzelne Worte' : this._breathingAssessment().level === 'deutlich' ? ' in kurzen Sätzen' : ''}`);
      else f.push('Atemweg frei, keine Geräusche über den oberen Atemwegen');
      if (!this.paralyzed && this.airway !== 'tube' && v.gcs <= 8) f.push('Schutzreflexe abgeschwächt (GCS ≤ 8) – Aspirationsgefahr');
    } else if (region === 'B') {
      const ctrl = this.ventilated && ['VC', 'PC'].includes(this.settings.mode);
      if (this.arrest.active) f.push('Keine suffiziente Spontanatmung');
      else if (ctrl) f.push(this.paralyzed ? 'Kontrolliert beatmet, keine Eigenatmung (relaxiert)' : 'Kontrolliert beatmet');
      else if (this.settings.mode === 'BVM') f.push(this._upperAirwayObstruction() > 0.3 ? 'Beutel-Masken-Beatmung: kaum Thoraxhebung, hoher Beatmungsdruck – Atemweg verlegt?' : 'Beutel-Masken-Beatmung: Thorax hebt sich mit jedem Hub');
      else if (this.paralyzed || this._spontaneousDrive() <= 0.05) {
        const timed = this.niv && ['ST', 'T'].includes(this.settings.nivMode);
        f.push(timed ? 'Keine Eigenatmung – Thoraxhebung nur durch die NIV-Backup-Hübe' : 'Apnoe – keine Atemexkursionen');
      } else {
        const ba = this._breathingAssessment();
        const rr = Math.round(r.spont.rr);
        const WOB = {
          ruhig: 'ruhige Atmung ohne erkennbare Atemhilfsmuskulatur', leicht: 'leicht erhöhte Atemarbeit', maessig: 'mäßig erhöhte Atemarbeit, geringer Einsatz der Atemhilfsmuskulatur – tragfähig',
          deutlich: 'deutlich erhöhte Atemarbeit mit Einsatz der Atemhilfsmuskulatur', schwer: 'schwere Atemarbeit: Einziehungen, Einsatz der Atemhilfsmuskulatur, Sprechen nur in Wortfetzen',
          hypovent: 'langsame, flache Atmung (Hypoventilation), kaum noch Atemanstrengung', erschoepft: 'flache Atemzüge, wirkt erschöpft – unter Unterstützung kaum sichtbare Atemarbeit',
        };
        let wob = WOB[ba.level] ?? WOB.ruhig;
        if (ba.tiring) wob = wob.replace(' – tragfähig', '') + ' – wirkt aber zunehmend erschöpft (Atemzüge werden flacher)';
        f.push(`Atemfrequenz ca. ${rr}/min, ${wob}`);
        if (ba.paradox) f.push('Thorakoabdominelle Asynchronie (paradoxe Bauchatmung) – Erschöpfungszeichen');
        if (this.niv) f.push('NIV-Maske sitzt, geringe Leckage');
      }
      if (g.sao2 < 0.85) f.push('Zentrale Zyanose (Lippen, Zunge)');
      { const ob = this._upperAirwayObstruction();
        if (ob > 0.5) f.push('Schnarchende, teils stridoröse Atmung – Zunge fällt zurück, obere Atemwege verlegt');
        else if (ob > 0.1) f.push('Schnarchende Atmung (obere Atemwege teilweise verlegt), Schutzreflexe abgeschwächt');
        else if (this.niv && this._vigilance().gcs <= 8) f.push('Unter NIV komatös: Schutzreflexe vermindert, Aspirationsgefahr'); }
      // Spannungspneumothorax: eigener, vorangestellter Befund (Inspektion, Perkussion, Auskultation, Palpation)
      const side = this.p.ptxSide ?? 'rechts';
      if (this.ptx.active) {
        const pr = this._ptxProg();
        const items = [`Thorax ${side} gebläht, bewegt sich kaum mit (asymmetrische Thoraxexkursion)`, `Atemgeräusch ${side} aufgehoben`, `hypersonorer Klopfschall ${side}`];
        if (this.ventilated || this.niv) items.push(`Hautemphysem ${side} thorakal (Knistern bei Palpation)`);
        if (pr > 0.5) items.push(`Trachea zur Gegenseite verlagert (Spätzeichen)`);
        f.unshift(`Seitendifferenz: ${items.join('; ')}`);
      }
      // Auskultation
      const aus = [];
      if (this.ptx.active) aus.push(`${side} kein Atemgeräusch`);
      const rRev = (this.p.rReversible ?? 0) * (1 - this.bronchodilation) * this.p.rExp;
      const lowFlow = !this.ventilated && r.spont && r.spont.ve < 4;
      if (this.p.rExp >= 15) {
        if (lowFlow && rRev > 8) aus.push('kaum Atemgeräusch beidseits („silent chest“) – Warnzeichen');
        else if (rRev > 5) aus.push('exspiratorisches Giemen und Brummen beidseits, deutlich verlängertes Exspirium');
        else aus.push('leises Atemgeräusch mit verlängertem Exspirium, nur noch vereinzelt Giemen');
      }
      if (this.p.crackles) aus.push('beidseits feinblasige Rasselgeräusche, basal betont');
      if (r.rAdd > 0) aus.push('grobblasige Rasselgeräusche über der Trachea, Sekret im Tubus sichtbar');
      if (!aus.length) aus.push('vesikuläres Atemgeräusch beidseits, keine Nebengeräusche');
      f.push(`Auskultation: ${aus.join('; ')}`);
      if (this.airway === 'tube') f.push('Tubuslage: seitengleiche Belüftung' + (this.ptx.active ? ' nicht gegeben (s. o.)' : ', Kapnographie mit regelrechter Kurve'));
    } else if (region === 'C') {
      if (this.arrest.active) {
        f.push('Kein zentraler Puls tastbar');
      } else {
        const ci = c.co / (this.bsa || 1.9);
        const pulse = c.map < 55 || c.sys - c.dia < 25 ? 'fadenförmig, peripher kaum tastbar' : c.map < 65 ? 'schwach tastbar' : 'gut tastbar';
        f.push(`Puls ${Math.round(c.hr)}/min, ${pulse}${c.hr > 100 ? ', tachykard' : ''}`);
        const vasodil = c.svr < 0.7 * K.svrBase && ci > 2.5;
        let skin;
        if (g.sao2 < 0.8) skin = 'Haut grau-livide, zyanotisch' + (ci < 2.2 || m.lactate > 4 ? ', kühl, marmoriert' : '');
        else if (vasodil) skin = 'Haut warm und gerötet, Extremitäten warm (vasodilatiert)';
        else if (ci < 2.2 || m.lactate > 4) skin = 'Haut kühl, blass, an den Knien marmoriert';
        else skin = 'Haut rosig und warm';
        f.push(skin);
        const crt = ci < 2.0 || m.lactate > 4 || c.map < 55 ? 'deutlich verlängert (> 3 s)' : ci < 2.5 || m.lactate > 2.5 || c.map < 62 ? 'grenzwertig (ca. 3 s)' : 'unter 2 s';
        f.push(`Rekapillarisierungszeit ${crt}`);
        // Spannungspneumothorax: Halsvenenstauung durch den erhöhten intrathorakalen Druck (bei ausgeprägter Hypovolämie kann sie fehlen)
        if (this.ptx.active && this._ptxProg() > 0.15 && c.msfp >= 6) f.push('Halsvenen gestaut');
        else if (this.ptx.active && this._ptxProg() > 0.15) f.push('Halsvenen trotz Schock nicht kollabiert');
        else if (c.rap > 12) f.push('Halsvenen gestaut');
        else if (c.rap < 3) f.push('Halsvenen nicht gefüllt (im Liegen)');
        else f.push('Halsvenen unauffällig gefüllt');
      }
      if (this.p.bleeding > 0) {
        const ctrl = this.bleedingControlAt >= 0 && this.t >= this.bleedingControlAt;
        f.push(ctrl ? 'Blutungsquelle versorgt, kein relevanter Blutverlust mehr sichtbar' : 'Anhaltender Blutverlust (Verband durchgeblutet), Beckenregion instabil-verdächtig');
      }
    } else if (region === 'D') {
      const v = this._vigilance();
      if (v.note) f.push(`Vigilanz: ${v.note}`);
      else f.push(`Vigilanz: ${v.label}, GCS ca. ${v.gcs}`);
      if (!this.paralyzed && g.paco2 > 70 && v.gcs >= 9) f.push('Feinschlägiger Tremor/Asterixis (Flapping Tremor)');
      if (!this.paralyzed && this.opioid > 0.6) f.push('Miotische Pupillen');
      if (this.paralyzed) f.push('Pupillen nicht verwertbar beurteilbar unter Narkose');
      else if (this.arrest.active && this.t - this.arrest.since > 60) f.push('Pupillen weit, lichtstarr');
      if (!this.paralyzed && v.gcs >= 13 && (g.sao2 < 0.88 || c.map < 60)) f.push('Unruhig, ängstlich, zieht an Kabeln');
    } else if (region === 'E') {
      f.push(`Körpertemperatur ${m.temp.toFixed(1)} °C`);
      {
        const v = this._vigilance(), n = Math.round(this.nrs);
        if (this.arrest.active) {} else if (this.paralyzed || this.hypnosis > 0.7) f.push('Schmerz: unter Narkose nicht erhebbar');
        else if (v.gcs >= 13) f.push(`Schmerz: NRS ${n}/10${this.scenario.pain?.where ? ` (${this.scenario.pain.where})` : ''}`);
        else if (v.gcs >= 9) f.push(n >= 4 ? 'Schmerzmimik, Abwehrbewegungen – NRS nicht erhebbar' : 'Keine Schmerzmimik – NRS nicht erhebbar');
        else f.push('Schmerz nicht beurteilbar (GCS ≤ 8)');
      }
      if (g.paco2 > 60 && !this.paralyzed) f.push('Schweißig, gerötete Gesichtshaut');
      if (m.temp >= 38.5) f.push('Fieberhaft, Schüttelfrost anamnestisch');
      if (this.p.bleeding > 0) f.push('Prellmarken und Schürfwunden an Thorax und Becken');
      if (this.coag && this.coag.impair > 0.3) f.push('Diffuses Nachsickern aus Schürfwunden und Punktionsstellen (Hinweis auf Koagulopathie)');
      if (this.coag && this.met.temp < 35.5) f.push(`Kühle Haut, Kältezittern${this.coag.warming ? ' – Wärmeerhalt läuft' : ' – kein Wärmeerhalt'}`);
    } else return null;
    return f;
  }

  // ------------------------------------------------------------------ Fallabschluss und Bewertung
  /**
   * Eine gemeinsame Einschätzung der Atemarbeit für Untersuchungsbefund, Blickdiagnose und Zielkriterium,
   * damit Befund und Fallziel nie widersprechen. level: controlled | apnoe | hypovent | schwer | deutlich | leicht | erschoepft | ruhig
   */
  _breathingAssessment() {
    const r = this.resp, m = this.met;
    if (this.airway === 'tube' && ['VC', 'PC'].includes(this.settings.mode)) return { level: 'controlled', ok: true, tiring: false };
    if (this.ventilated && this.settings.mode === 'BVM') return { level: 'controlled', ok: false, tiring: false };
    if (this.paralyzed || this._spontaneousDrive() <= 0.05 || this.arrest.active) return { level: 'apnoe', ok: false, tiring: false };
    const rr = r.spont.rr, work = r.pmusAmp ?? 0, vtKg = (r.spont.vt * 1000) / this.pbw;
    const tr = this._trend('fatigue', 180);
    const tiring = tr !== null && tr < -0.01;
    let level = 'ruhig';
    if (this._spontaneousDrive() < 0.9 || (vtKg < 4.5 && rr < 14)) level = 'hypovent';
    else if (work > 22) level = 'schwer';
    else if (work > 16) level = 'deutlich';
    else if (work > 12) level = 'maessig';
    else if (work > 8) level = 'leicht';
    else if (m.ph < 7.25) level = 'erschoepft';
    // tragfähig: höchstens leicht erhöhte Atemarbeit, keine Hypoventilation, keine zunehmende Erschöpfung (Trend über 3 min)
    const ok = tr !== null && !tiring && ['ruhig', 'leicht', 'maessig'].includes(level);
    return { level, ok, tiring, work, rr, paradox: m.fatigue < 0.45 && work > 12 };
  }

  /** Was man am Patienten ohne gezielte Untersuchung sieht (Blickdiagnose) – für die Hinweisleiste. */
  _visibleSigns() {
    const out = [];
    if (this.arrest.active) return ['reagiert nicht, keine normale Atmung'];
    const b = this._breathingAssessment(), v = this._vigilance(), g = this.gas, m = this.met;
    if (b.level === 'schwer') out.push('schwere Atemnot, Einziehungen');
    else if (b.level === 'deutlich') out.push('Atemhilfsmuskulatur im Einsatz');
    else if (b.level === 'hypovent') out.push('flache, langsame Atmung');
    if (b.paradox) out.push('paradoxe Bauchatmung');
    if (b.tiring) out.push('wirkt zunehmend erschöpft');
    if (g.sao2 < 0.85) out.push('zyanotisch');
    if (this._upperAirwayObstruction() > 0.1) out.push('schnarchende Atmung');
    if (!this.paralyzed && this.hypnosis < 0.4) { if (v.gcs <= 8) out.push('nicht erweckbar'); else if (v.gcs <= 12) out.push('somnolent'); }
    if (m.lactate > 4 || this.circ.map < 55) out.push('blass-marmoriert, kaltschweißig');
    else if (g.paco2 > 70 && !this.paralyzed) out.push('schwitzt, gerötet');
    return out;
  }

  _trend(key, seconds) {
    const old = [...this.history].reverse().find((h) => h.t <= this.t - seconds);
    if (!old) return null;
    const now = key === 'lactate' ? this.met.lactate : key === 'fatigue' ? this.met.fatigue : this.gas.paco2;
    return now - old[key];
  }

  /** Messgröße für ein Zielkriterium; null = nicht anwendbar (gilt als erfüllt). */
  _metric(id) {
    const last = this.resp.last;
    const ctrl = ['VC', 'PC'].includes(this.settings.mode);
    switch (id) {
      case 'fibrinogen': return this.coag ? this.coag.fib : null;
      case 'platelets': return this.coag ? this.coag.plt : null;
      case 'ica': return this.coag ? this.coag.ica : null;
      case 'temperature': return this.met.temp;
      case 'tempOk': return this.met.temp >= 36 || (!!this.coag?.activeWarming && this.met.temp >= 34.5);
      case 'airwaySecured': return this.airway === 'tube';
      case 'spo2': return this.gas.sao2 * 100;
      case 'spo2Rounded': return Math.round(this.gas.sao2 * 100);
      case 'spo2CopdTarget': {
        // BTS-Zielbereich 88–92 %: höhere Werte nur dann ein Problem, wenn zusätzlich O2 gegeben wird
        const sp = Math.round(this.gas.sao2 * 100);
        return sp >= 88 && (sp <= 92 || this.fio2 <= 0.22);
      }
      case 'map': return this.circ.map;
      case 'sbp': return this.arrest.active ? 0 : this.circ.sys;
      case 'vtPerKg': return ctrl && last ? (last.vtOut * 1000) / this.pbw : null;
      case 'pplat': return ctrl && last ? last.palvMax : null;
      case 'drivingPressure': return ctrl && last ? last.palvMax - last.peeTotal : null;
      case 'autoPeep': return (ctrl || this.supported) && last ? last.autoPeep : 0;
      case 'ph': return this.met.ph;
      case 'glucose': return this.p.metabolicModel ? this.met.glucose : null;
      case 'ketones': return this.p.metabolicModel ? this.met.ketones : null;
      case 'potassium': return this.p.metabolicModel ? this._electrolytes(() => 0).k : null;
      case 'insulinRunning': return (this.drugs.insulin?.rate ?? 0) > 0;
      case 'vigilanceOrAirway': {
        // Ziel 7.2 des Falls: GCS ≥ 13 ODER gesicherter Atemweg mit bedarfsgerechtem Minutenvolumen,
        // also einem PaCO2 nicht über dem Wert, den die Patientin spontan gehalten hat.
        if (this.airway === 'tube') {
          const ai = this.atIntubation;
          return !ai || this.gas.paco2 <= ai.paco2 + 3;
        }
        return this._vigilance().gcs >= 13;
      }
      case 'phNotFalling': {
        // pH über 10 min nicht weiter fallend (Ziel des Falls: die Azidose kippt nicht weiter ab)
        const old = [...this.history].reverse().find((h) => h.t <= this.t - 600);
        return old ? this.met.ph >= old.ph - 0.01 : null;
      }
      case 'ketonesFalling': {
        // Therapiekontrolle nach Konsensus 2024: β-OHB soll um mindestens 0,5 mmol/l/h fallen
        const old = [...this.history].reverse().find((h) => h.t <= this.t - 1800);
        if (!old || old.ketones === undefined) return null;
        return this.met.ketones <= old.ketones - 0.25 || this.met.ketones < 0.6;
      }
      case 'hb': return this.p.hb;
      case 'lactateImproving': {
        // Laktat-Clearance: ≥ 10 % unter dem bisherigen Maximum oder < 2 mmol/l
        const peak = Math.max(...this.history.map((h) => h.lactate), this.met.lactate);
        // Modellgrenze: septische Grund-Laktatproduktion ist konstant (keine Antibiose/Fokussanierung modelliert),
        // daher zählt auch ein Plateau (5-min-Trend ≤ +0,05 mmol/l) als „nicht mehr steigend".
        const tr = this._trend('lactate', 300);
        return this.met.lactate < 2 || this.met.lactate <= 0.9 * peak || (tr !== null && tr <= 0.05);
      }
      case 'paco2Improving': {
        const tr = this._trend('paco2', 180);
        return this.gas.paco2 <= (this.p.co2Setpoint ?? 40) + 5 || (tr !== null && tr < -0.5);
      }
      case 'breathingSustainable':
        // dieselbe Einschätzung wie im Untersuchungsbefund (siehe _breathingAssessment)
        return this._breathingAssessment().ok;
      case 'airwayOrNivStable':
      case 'respStable': {
        // Ziel ist die Stabilisierung: spontan (mit O2, HFNC oder NIV) ohne Versagenszeichen ist ebenso gut wie intubiert
        if (this.airway === 'tube') return true;
        return this._nivFailureSigns().length === 0;
      }
      case 'gcsOrIntubated': return this.airway === 'tube' || this._vigilance().gcs >= 13;
      case 'bleedingControlled': return this.p.bleeding <= 0 || (this.bleedingControlAt >= 0 && this.t >= this.bleedingControlAt);
      case 'noActivePtx': return !this.ptx.active;
      case 'noArrest': return !this.arrest.active;
      case 'paco2': return this.gas.paco2;
      default: return null;
    }
  }

  /**
   * Zielkriterium für die aktuelle Stufe. Ist ein Ziel auf einer Stufe auch mit bestmöglicher Therapie nicht erreichbar,
   * enthält das Szenario unter `byLevel[stufe]` einen angepassten Grenzwert, eine neue Beschriftung und die Begründung
   * (geprüft mit tools/expert.mjs). Optional `when`: Anpassung nur, wenn die Bedingung erfüllt ist (z. B. intubiert).
   */
  _criterionFor(c) {
    const adj = c.byLevel?.[this.difficulty.id];
    const cond = { intubated: () => this.airway === 'tube', proneNonResponder: () => this.prone.turns > 0 && this.prone.responder === false };
    if (!adj || (adj.when && !cond[adj.when]?.())) return { ...c, adjusted: null };
    return { ...c, ...adj, adjusted: { reason: adj.reason, originalLabel: c.label } };
  }

  _evaluateCriteria() {
    const crit = (this.scenario.completion?.criteria ?? []).filter((c) => !(c.minLevel > this.difficulty.id)).map((c) => this._criterionFor(c));
    return crit.map((c) => {
      const value = this._metric(c.metric);
      let met;
      if (value === null) met = true;
      else if (c.equals !== undefined) met = value === c.equals;
      else met = (c.min === undefined || value >= c.min) && (c.max === undefined || value <= c.max);
      return { id: c.id, label: c.label, met, na: value === null, value: typeof value === 'number' ? +value.toFixed(c.metric === 'ph' ? 2 : 1) : value, adjusted: c.adjusted };
    });
  }

  /** Alle für diese Stufe geplanten Ereignisse sind eingetreten und behandelt. */
  _eventsSettled() {
    for (const ev of this.scenario.events ?? []) {
      if (ev.minLevel > this.difficulty.id || ev.silent) continue;
      const fired = this.firedEvents.has(ev.id);
      const tr = ev.trigger;
      if (!fired) {
        if (tr.type === 'time') {
          const sec = typeof tr.seconds === 'object' ? tr.seconds[this.difficulty.id] : tr.seconds;
          if (sec !== undefined) return false;
        }
        if (tr.type === 'afterIntubation' && this.airway === 'tube') return false;
        continue;
      }
      if (ev.resolvedBy === 'decompress' && this.ptx.active) return false;
      if (ev.resolvedBy === 'suction' && this.resp.rAdd > 0) return false;
      if (this.ventEmerg && this.ventEmerg.resolvedAt === null) return false;
      if (ev.resolvedBy === 'rosc' && this.arrest.active) return false;
    }
    return true;
  }

  _recordError(id, detail, opts = {}) {
    const list = [...(this.scenario.completion?.criticalErrors ?? []), ...ALS_ERRORS];
    if (!list.includes(id) || this.errors.some((e) => e.id === id) || this.outcome.status !== 'running') return;
    const label = CRITICAL_ERRORS[id]?.label ?? id;
    this.errors.push({ id, label, why: CRITICAL_ERRORS[id]?.why ?? '', t: this.t, detail });
    this._log('critical', `Schwerer Fehler: ${label}${detail ? ` (${detail})` : ''}`, { hidden: opts.alwaysHidden || !this.difficulty.showGoalsLive });
  }

  _errorTimer(id, condition, thresholdSec, detail, cumulative = false) {
    const tol = this.difficulty.errorTolerance ?? 1;
    const tm = (this.errorTimers[id] = this.errorTimers[id] ?? 0);
    this.errorTimers[id] = condition ? tm + this._slowDt : cumulative ? tm : 0;
    if (this.errorTimers[id] >= thresholdSec * tol) this._recordError(id, typeof detail === 'function' ? detail() : detail);
  }

  _updateCompletion(dt) {
    const comp = this.scenario.completion;
    if (!comp) return;
    this._slowDt = dt;
    if (!this.history.length || this.t - this.history[this.history.length - 1].t >= 10) {
      const lb = this.resp.last ?? {};
      { const old = this.history.find((h) => h.t >= this.t - 125); this._phTrend = old ? (this.met.ph - old.ph) / Math.max((this.t - old.t) / 60, 0.5) : 0; }
      this.history.push({ t: this.t, ketones: this.met.ketones, glucose: this.met.glucose, lactate: this.met.lactate, paco2: this.gas.paco2, fatigue: this.met.fatigue, spo2: this.gas.sao2 * 100, map: this.circ.map, hr: this.circ.hr, fio2: this.fio2,
        ph: this.met.ph, va: this.gas.va, ve: this.resp.spont?.ve ?? null, autoPeep: lb.autoPeep ?? 0, palv: lb.palvMax ?? 0, tube: this.airway === 'tube', niv: !!this.niv, arrest: this.arrest.active });
      if (this.history.length > 400) this.history.shift();
    }
    // Indikation zur Atemunterstützung (NIV/Intubation): Versagenszeichen halten unter konventioneller Therapie ≥ 3 min an
    // (oder Atemunterstützung wurde bereits begonnen – dann gilt die Entscheidung als getroffen, aber nicht als Pflicht)
    {
      const es = this.escalation;
      if (es.respIndicatedAt === null && this.airway !== 'tube' && !this.niv && !this.arrest.active) {
        const signs = this._nivFailureSigns().filter((x) => x !== 'keine Messung');
        const hyperc = this.met.ph < 7.3 && this.gas.paco2 > (this.p.co2Setpoint ?? 40) + 8;
        es.respSec = signs.length || hyperc ? es.respSec + dt : Math.max(0, es.respSec - dt);
        // Zählt nur, solange sich der pH nicht bessert (Basistherapie wirkt noch nicht oder nicht ausreichend)
        const improving = (this._phTrend ?? 0) > 0.003;
        if (improving) es.respSec = Math.max(0, es.respSec - dt);
        if (es.respSec >= 300) es.respIndicatedAt = this.t;
      }
    }
    // Eskalation: schweres ARDS nach PROSEVA-Kriterien (P/F < 150 bei FiO2 ≥ 0,6, PEEP ≥ 5, intubiert)
    if (this.airway === 'tube' && ['VC', 'PC'].includes(this.settings.mode)) {
      const pf = this.gas.pao2 / this.fio2;
      const es = this.escalation;
      if (this.t > 0) es.minPF = es.minPF === null ? pf : Math.min(es.minPF, pf);
      if (pf < 150 && this.fio2 >= 0.6 && this.settings.peep >= 5) es.proneSec += dt;
      // Im Original nach 12–24 h Stabilisierung; hier auf 5 min verdichtet (Kalibrierung)
      if (es.proneIndicatedAt === null && es.proneSec >= 300) {
        es.proneIndicatedAt = this.t;
        if (this.difficulty.hints) this._log('hint', 'Oxygenierung trotz FiO2 ≥ 0,6 und PEEP anhaltend schlecht (P/F < 150): Eskalation erwägen?');
      }
    }
    if (false && this.outcome.status === 'solved' && this.arrest.active && !this.outcome.lateArrest) {
      this.outcome = { status: 'failed', at: this.t, reason: 'Kreislaufstillstand nach zunächst erreichter Stabilisierung', lateArrest: true };
      this._log('outcome', 'Bewertung geändert: Kreislaufstillstand nach zunächst erreichter Stabilisierung');
    }
    if (this.outcome.status !== 'running') return;

    // schwere Fehler
    const last = this.resp.last;
    const ctrl = ['VC', 'PC'].includes(this.settings.mode);
    const tol = this.difficulty.errorTolerance ?? 1;
    // Nicht als Fehler werten: Desaturierung während eines Intubationsversuchs oder kurz nach einem (zufällig) misslungenen
    // Versuch, sofern sofort mit hoher FiO2 über Beutel/NIV oxygeniert wird – das ist die richtige Reaktion.
    const lastFail = this.crit.failedIntubations[this.crit.failedIntubations.length - 1] ?? -1e9;
    const rescue = this.intubation.inProgress || (this.t - lastFail < 150 && (this.settings.mode === 'BVM' || this.niv) && this.fio2 >= 0.9);
    // Ebenfalls kein Fehler: Die Sättigung steigt bereits unter laufender Sauerstoff- oder Überdrucktherapie.
    // Wer das Richtige tut, wird nicht dafür bestraft, dass die Maßnahme Zeit braucht (Szenarien, die hypoxäm
    // starten, wären sonst ab Sekunde 60 automatisch mit einem schweren Fehler belastet).
    // Startet das Szenario selbst unter der Schwelle, braucht der Lernende erst einmal Zeit zu handeln:
    // Die ersten zwei Minuten zählen nicht. Sonst ist der Fehler mit dem Startzustand schon gesetzt.
    const startHypox = (this.scenario.startSao2 ?? this.hypoxemicStart) === true && this.t < 120;
    const spo2Vor = [...this.history].reverse().find((h) => h.t <= this.t - 60);
    const oxyWirkt = (this.niv || this.ventilated || this.settings.mode === 'BVM' || this.fio2 >= 0.5)
      && spo2Vor && this.gas.sao2 * 100 > spo2Vor.spo2 + 0.5;
    this._errorTimer('severeHypoxemia', this.gas.sao2 < 0.8 && !rescue && !oxyWirkt && !startHypox, 60, 'SaO2 < 80 %');
    this._errorTimer('sustainedHypotension', this.circ.map < 50 && !this.arrest.active, 180, 'MAP < 50 mmHg');
    this._errorTimer('injuriousVentilation', ctrl && last && ((last.vtOut * 1000) / this.pbw > 10 || last.palvMax > 35), 120, 'VT > 10 ml/kg PBW oder Pplat > 35 cmH2O');
    this._errorTimer('paralysisWithoutHypnosis', this.paralyzed && this.hypnosis < 0.3, 30, 'Wachheit unter Relaxierung');
    // Apnoephase der RSI ist normal; Fehler erst, wenn der relaxierte Patient ohne Beatmung desaturiert
    this._errorTimer(
      'apneaUnventilated',
      this.paralyzed && this.airway !== 'tube' && this.settings.mode !== 'BVM' && !(this.niv && ['ST', 'T'].includes(this.settings.nivMode)) && !this.intubation.inProgress && this.gas.sao2 < 0.9,
      30,
      'relaxiert, SpO2 < 90 %, keine Maskenbeatmung',
    );
    this.errorTimers._preoxSec = this.fio2 >= 0.9 ? (this.errorTimers._preoxSec ?? 0) + dt : 0;
    this._errorTimer('hyperoxiaCopd', this.t > 120 && this.gas.sao2 > 0.96 && this.fio2 > 0.22, 600, 'SpO2 > 96 % (kumulativ)', true);
    this._errorTimer('overinflationHypotension', (ctrl || this.supported) && last && last.autoPeep > 10 && this.circ.map < 65, 120, 'Auto-PEEP > 10 cmH2O mit MAP < 65 mmHg');
    this._errorTimer('missedTensionPtx', this.ptx.active, 300, 'Spannungspneumothorax unbehandelt');
    // Verzögerte Intubation: unter NIV anhaltende Versagenszeichen (mind. zwei gleichzeitig oder SpO2 < 85 %) über 10 min
    {
      const signs = this.niv ? this._nivFailureSigns() : [];
      const failing = this.niv && (signs.length >= 2 || this.gas.sao2 < 0.85);
      this._errorTimer('delayedIntubation', failing, 600, () => `NIV-Versagenszeichen: ${this._nivFailureSigns().join(', ')}`);
    }
    if (this.p.bleeding > 0 && this.bleedingControlAt < 0 && this.t > 600 * tol) this._recordError('lateBleedingControl', `keine Blutungskontrolle nach ${Math.round((600 * tol) / 60)} min`);
    if (this.drugs.crystalloidTotal > 2.0) this._recordError('crystalloidExcess', `${(this.drugs.crystalloidTotal * 1000).toFixed(0)} ml Kristalloid`);
    if (this.p.edemaModel) {
      // Projektfestlegung (Fall 6, Abschnitt 6.3): mehr als 500 ml Kristalloid beim Lungenödem
      // Laufende Nitratinfusion unterhalb der Schwelle des Algorithmus (systolisch 110 mmHg).
      // Zwischen 110 und dem Start steht nur der Hinweistext; wer die Infusion trotz des
      // Hinweises laufen lässt, bekommt nach zwei Minuten den schweren Fehler.
      this._errorTimer('vasodilatorBelowThreshold', (this.drugs.nitroglycerin?.rate ?? 0) > 0 && this.circ.sys < 110, 120, 'Glyceroltrinitrat bei systolisch < 110 mmHg');
      if ((this.drugs.crystalloidTotal ?? 0) > 0.5) this._recordError('crystalloidInEdema', `${((this.drugs.crystalloidTotal ?? 0) * 1000).toFixed(0)} ml Kristalloid bei Lungenödem`);
      // Nur Sauerstoff trotz schwerer Oxygenierungsstörung und steigender Atemarbeit: 3CPO belegt die
      // schnellere Besserung unter Überdruck, die Zeitgrenze von 10 min ist Lehrkalibrierung.
      const schwer = this.gas.sao2 < 0.92 && (this.gas.pao2 / Math.max(this.fio2, 0.21)) < 200;
      const ohneDruck = !this.supported && !this.ventilated && this.airway !== 'tube';
      this._errorTimer('oxygenOnlyDespiteFailure', schwer && ohneDruck && !this.arrest.active, 600,
        () => `SpO2 ${Math.round(this.gas.sao2 * 100)} %, Horovitz ${Math.round(this.gas.pao2 / Math.max(this.fio2, 0.21))} mmHg ohne Überdruckbeatmung`);
    }
    if (this.p.metabolicModel) {
      const kNow = this._electrolytes(() => 0).k;
      const insulinOn = (this.drugs.insulin?.rate ?? 0) > 0;
      // Insulin bei Hypokaliämie: Konsensus 2024 – unter 3,5 mmol/l Insulin aussetzen und Kalium substituieren
      this._errorTimer('insulinWithLowPotassium', insulinOn && kNow < 3.5, 300, () => `Kalium ${kNow.toFixed(1)} mmol/l unter laufendem Insulin`);
      // Hypoventilation nach Intubation: PaCO2 deutlich über dem Wert, den der Patient spontan gehalten hat
      const ai = this.atIntubation;
      // Der Auswaschvorgang nach der Apnoe der Einleitung zählt nicht: ein unter bedarfsgerechter
      // Beatmung FALLENDER PaCO2 ist kein Fehler, auch wenn er kurz noch über dem Spontanwert liegt.
      const co2Vor = [...this.history].reverse().find((h) => h.t <= this.t - 120);
      const co2NichtFallend = !co2Vor || this.gas.paco2 >= co2Vor.paco2 - 2;
      this._errorTimer(
        'hypoventilationAcidosis',
        this.airway === 'tube' && ctrl && ai && this.met.hco3 < 14 && this.gas.paco2 > ai.paco2 + 6 && co2NichtFallend,
        180,
        () => `PaCO2 ${Math.round(this.gas.paco2)} mmHg nach Intubation gegenüber ${Math.round(ai.paco2)} mmHg spontan, HCO3 ${this.met.hco3.toFixed(0)} mmol/l → pH ${this.met.ph.toFixed(2)}`,
      );
      // Bikarbonat: keine routinemäßige Gabe; unterhalb pH 6,9 bleibt es eine Einzelfallentscheidung
      if ((this.drugs.nahco3?.total ?? 0) > 0 && (this.atBicarbPh ?? 7) >= 6.9) this._recordError('routineBicarbonate', `${this.drugs.nahco3.total} mmol bei pH ${(this.atBicarbPh ?? 0).toFixed(2)}`);
      // Glukose unter 13,9 mmol/l ohne Glukoseinfusion, während Insulin unverändert weiterläuft
      const dextroseRunning = this.drugs.fluids.some((f) => f.remaining > 0 && (f.type === 'glucose5' || f.type === 'glucose10'));
      this._errorTimer('glucoseWithoutDextrose', insulinOn && this.met.glucose < 13.9 && !dextroseRunning, 600, () => `Glukose ${this.met.glucose.toFixed(1)} mmol/l, Insulin ${this.drugs.insulin.rate} U/h, keine Glukoseinfusion`);
    }

    // Zielkriterien und Stabilität
    // Gnadenfrist: ein Kriterium gilt erst als verletzt, wenn es länger als GRACE_SEC am Stück verfehlt wird
    const GRACE_SEC = 30;
    this.completionState.missSince = this.completionState.missSince ?? {};
    const criteria = this._evaluateCriteria().map((c) => {
      const ms = this.completionState.missSince;
      if (c.met) { delete ms[c.id]; return c; }
      if (ms[c.id] === undefined) ms[c.id] = this.t;
      return this.t - ms[c.id] <= GRACE_SEC && this.completionState.stableSince !== null ? { ...c, met: true, grace: true } : c;
    });
    const settled = this._eventsSettled();
    this.completionState.criteria = criteria;
    this.completionState.eventsSettled = settled;
    if (criteria.every((c) => c.met) && settled) {
      if (this.completionState.stableSince === null) this.completionState.stableSince = this.t;
      if (this.t - this.completionState.stableSince >= comp.stableSeconds) {
        const adjusted = this._evaluateCriteria().filter((c) => c.adjusted).map((c) => ({ label: c.label, originalLabel: c.adjusted.originalLabel, reason: c.adjusted.reason }));
        this.outcome = { status: 'solved', at: this.t, reason: `Alle Ziele ${comp.stableSeconds / 60} min stabil erreicht`, adjusted };
        this._log('outcome', `Fall gelöst – alle Ziele ${comp.stableSeconds / 60} Minuten stabil erreicht`);
      }
    } else {
      this.completionState.stableSince = null;
    }
    if (this.outcome.status === 'running') {
      if (false) {
        // Kreislaufstillstand beendet den Fall nicht mehr: Reanimation ist möglich (Abbruch nach 20 min ohne ROSC in _updateAls)
      } else if (this.difficulty.timeLimit && this.t >= comp.timeLimitSec) {
        this.outcome = { status: 'failed', at: this.t, reason: 'Zeitlimit erreicht' };
        this._log('outcome', `Fall nicht gelöst – Zeitlimit von ${comp.timeLimitSec / 60} Minuten erreicht`);
      }
    }
  }

  _checklist() {
    const comp = this.scenario.completion;
    if (!comp) return [];
    const done = this.log.filter((l) => (l.type === 'action' || l.type === 'exam') && l.data?.action);
    return comp.checklist.filter((c) => !(c.minLevel > this.difficulty.id)).map((c) => {
      if (c.onlyIfIndication === 'cprNeeded' && !(this.als.firstCprAt !== null || (this.arrest.active && !this.als.stack?.on) || this.crit.arrests.some((x) => !x.stackRosc))) return { id: c.id, label: c.label, applicable: false, done: false };
      if (c.onlyIfIndication === 'adrNeeded' && !(this.als.adrenaline.length || (this.als.algShocks ?? 0) >= 3 || this.crit.arrests.some((x) => !['VF', 'pVT'].includes(x.rhythm)) || (this.arrest.active && !['VF', 'pVT'].includes(this.arrest.rhythm)))) return { id: c.id, label: c.label, applicable: false, done: false };
      if (c.onlyIfIndication === 'afterRosc' && !this.als.rosc.length) return { id: c.id, label: c.label, applicable: false, done: false };
      if (c.onlyIfIndication === 'fibLow' && !(this.coag && this.coag.minFib <= 1.5)) return { id: c.id, label: c.label, applicable: false, done: false };
      if (c.onlyIfIndication === 'icaLow' && !(this.coag && this.coag.minIca < 1.0)) return { id: c.id, label: c.label, applicable: false, done: false };
      if (c.onlyIfEvent && !this.firedEvents.has(c.onlyIfEvent)) return { id: c.id, label: c.label, applicable: false, done: false };
      if (c.onlyIfIndication === 'prone' && this.escalation.proneIndicatedAt === null) return { id: c.id, label: c.label, applicable: false, done: false };
      // Atemunterstützung nur gefordert, wenn die Basistherapie (O2, Inhalation, Volumen …) nicht stabilisiert hat
      if (c.onlyIfIndication === 'respSupport' && this.escalation.respIndicatedAt === null) return { id: c.id, label: c.label, applicable: false, done: false };
      // Fall ohne Atemunterstützung stabilisiert → Basistherapie hat gereicht, Punkt entfällt
      if (c.onlyIfIndication === 'respSupport' && this.outcome.status === 'solved' && !this.log.some((l) => l.type === 'action' && ((l.data?.action?.type === 'setVentilator' && ['NIV', 'VC', 'PC', 'BVM'].includes(l.data.action.mode)) || l.data?.action?.type === 'intubate'))) return { id: c.id, label: c.label, applicable: false, done: false };
      // Beatmung/Atemweg im Stillstand: entfällt, wenn jeder Stillstand binnen ca. 1 min ohne Ischämiefolgen beendet wurde (z. B. sofortige Defibrillation)
      if (c.onlyIfIndication === 'arrestVent' && !this.arrest.active && this.crit.roscs.length && this.crit.roscs.every((r) => r.dose < 60)) return { id: c.id, label: c.label, applicable: false, done: false };
      if (c.onlyIfIntubated && this.intubation.intubatedAt < 0) return { id: c.id, label: c.label, applicable: false, done: false };
      const types = Array.isArray(c.action) ? c.action : [c.action];
      const hit = done.find(
        (l) =>
          types.includes(l.data.action.type) &&
          (c.onlyIfIndication !== 'afterRosc' || l.t >= this.als.rosc[0]) &&
          (c.mode === undefined || l.data.action.mode === c.mode) &&
          (c.anyMode === undefined || l.data.action.type !== 'setVentilator' || c.anyMode.includes(l.data.action.mode)) &&
          (c.fluid === undefined || l.data.action.fluid === c.fluid) &&
          (c.ids === undefined || l.data.action.type !== 'med' || c.ids.includes(l.data.action.id)),
      );
      const inTime = hit && (c.withinSec === undefined || hit.t <= c.withinSec);
      return { id: c.id, label: c.label, applicable: true, done: !!inTime, t: hit ? hit.t : null, late: !!hit && !inTime };
    });
  }

  /** Punktebewertung (didaktische Gewichtung, anpassbar). */
  score() {
    const comp = this.scenario.completion;
    const m = this.metrics;
    const elapsed = Math.max(m.secondsElapsed, 1);
    const solved = this.outcome.status === 'solved';
    const stab = solved
      ? 40 * clamp(1 - (0.5 * (this.outcome.at - comp.stableSeconds)) / Math.max(comp.timeLimitSec - comp.stableSeconds, 1), 0.5, 1)
      : 0;
    const outOfRange = (m.spo2Below + m.spo2Above + m.mapBelow + m.vtHigh + m.pplatHigh + m.dpHigh + m.autoPeepHigh) / elapsed;
    const ranges = 25 * (1 - clamp(outOfRange, 0, 1));
    const cl = this._checklist().filter((c) => c.applicable);
    const actions = cl.length ? (20 * cl.filter((c) => c.done).length) / cl.length : 20;
    const errors = Math.max(0, 15 - 8 * this.errors.length);
    const total = Math.round(stab + ranges + actions + errors);
    let grade;
    if (!solved) {
      const esc = this.escalation;
      if (this.outcome.status === 'running') grade = 'noch nicht abgeschlossen';
      else if (this.outcome.reason?.startsWith('Zeitlimit') && esc.proneIndicatedAt !== null && esc.proneRequestedAt !== null && !this.errors.length)
        grade = 'nicht stabilisierbar – Eskalation richtig erkannt';
      else grade = 'nicht bestanden';
    }
    else if (total >= 85) grade = 'sehr gut';
    else if (total >= 70) grade = 'gut';
    else grade = 'bestanden';
    return {
      total,
      grade,
      parts: [
        { label: 'Stabilisierung (Ziel erreicht, Tempo)', points: Math.round(stab), max: 40 },
        { label: 'Zeit in Zielbereichen', points: Math.round(ranges), max: 25 },
        { label: 'Zentrale Maßnahmen', points: Math.round(actions), max: 20 },
        { label: 'Keine schweren Fehler', points: errors, max: 15 },
      ],
    };
  }

  /** Wie weit bremst die aktuelle Therapie das Fortschreiten der Erkrankung? 0 = gar nicht, 1 = vollständig. */
  _therapyEffect(kind) {
    if (kind === 'copd') {
      const broncho = clamp(this.bronchodilation / 0.7, 0, 1);
      const unload = this.airway === 'tube' && ['VC', 'PC', 'PSV'].includes(this.settings.mode) ? 1 : this.niv && this.settings.nivMode !== 'CPAP' ? clamp(this.settings.pinsp / 10, 0, 1) : 0;
      // Bronchodilatation allein bremst deutlich, Atemunterstützung (NIV/Beatmung) entlastet zusätzlich (Kalibrierung)
      const steroid = clamp(this.drugs.steroid.ce, 0, 1);
      return 1 - (1 - 0.75 * broncho) * (1 - 0.3 * steroid) * (1 - unload);
    }
    if (kind === 'dka') {
      // Kausaltherapie der Ketoazidose: Volumen und Insulin. Beides zusammen bremst das Fortschreiten
      // (Konsensus 2024: Behandlungspfad Flüssigkeit + Insulin + Kalium); Gewichtung ist Kalibrierung.
      const insulin = clamp((this.drugs.insulin?.rate ?? 0) / Math.max(0.1 * this.patient.weightKg, 0.1), 0, 1);
      const volume = clamp(this.drugs.crystalloidTotal / 1.0, 0, 1);
      return 1 - (1 - 0.6 * insulin) * (1 - 0.5 * volume);
    }
    if (kind === 'edema') {
      // Kausaltherapie des kardialen Lungenödems: Überdruck (Oxygenierung, Atemarbeit, Nachlast),
      // Entwässerung und Vorlastsenkung. Richtung belegt (DGK Master Pocket-Leitlinie Akutversorgung
      // 2026/2027, S. 20: Atmungsunterstützung IIa, Schleifendiuretikum I, Vasodilatator IIb ab 110 mmHg
      // systolisch; 3CPO zur schnellen Besserung unter Überdruck); Gewichtung ist Lehrkalibrierung.
      const druck = this.ventilated || this.supported ? clamp(this.settings.peep / 8, 0, 1) : 0;
      const entwaesserung = clamp(this.drugs.furosemide?.effect ?? 0, 0, 1);
      const vorlast = clamp(this.drugs.nitroglycerin?.effect ?? 0, 0, 1);
      return 1 - (1 - 0.7 * druck) * (1 - 0.4 * entwaesserung) * (1 - 0.3 * vorlast);
    }
    return 0;
  }

  _progression(dtMin) {
    const rate = this.difficulty.progression;
    for (const [key, rule] of Object.entries(this.scenario.progression ?? {})) {
      // Therapie bremst das Fortschreiten; je Stufe bleibt ein Rest (rule.residual), der auch optimale Therapie überdauert (Kalibrierung)
      const residual = rule.residual?.[this.difficulty.id] ?? 1;
      const eff = rule.haltedBy ? this._therapyEffect(rule.haltedBy) : 0;
      const factor = 1 - eff * (1 - residual);
      const next = this.p[key] + rule.perMin * rate * factor * dtMin;
      this.p[key] = rule.perMin > 0 ? Math.min(next, rule.limit) : Math.max(next, rule.limit);
    }
  }

  // ------------------------------------------------------------------ Monitoring
  _updateMonitoring(dt) {
    const mon = this.monitor;
    mon.spo2Lag += (this.gas.sao2 - mon.spo2Lag) * (1 - Math.exp(-dt / 12));
    if (this.artLine.placed === false && this.artLine.readyAt >= 0 && this.t >= this.artLine.readyAt) {
      this.artLine.placed = true;
      this._log('action', 'Arterielle Kanüle liegt – kontinuierliche Druckmessung');
    }
    if (this.t - this.nibp.lastAt >= this.nibp.intervalSec) this._measureNibp();
  }

  _measureNibp() {
    this.nibp.lastAt = this.t;
    const n = () => gaussian(this.rng) * 3 * this.difficulty.monitorNoise;
    this.nibp.value = this.arrest.active
      ? null
      : { sys: Math.round(this.circ.sys + n()), dia: Math.round(this.circ.dia + n()), map: Math.round(this.circ.map + n()), t: this.t };
  }

  _noisy(x, sd) {
    return x + gaussian(this.rng) * sd * this.difficulty.monitorNoise;
  }

  /** Respiratoralarme (vereinfachter Alarmsatz). */
  _alarms() {
    const a = [];
    const last = this.resp.last;
    const s = this.settings;
    if (this.airway === 'tube' && s.mode !== 'OFF' && last) {
      if (last.pmaxHit) a.push(`Pmax erreicht (${s.pmax} cmH2O) – Inspiration abgebrochen`);
      const vte = last.vtOut * 1000;
      if (s.mode === 'VC' && vte < 0.7 * s.vt * 1000) a.push('VTe niedrig');
      if (s.mode === 'PC' && vte < 4 * this.pbw) a.push('VTe niedrig');
      const mv = (last.vtOut * 60) / Math.max(last.dur, 0.5);
      if (mv < 3) a.push('Atemminutenvolumen niedrig');
      if (60 / Math.max(last.dur, 0.5) > 35) a.push('Atemfrequenz hoch');
      if (Number.isFinite(last.ppeak) && last.ppeak > 40 && !last.pmaxHit) a.push(`Spitzendruck hoch (${Math.round(last.ppeak)} cmH2O)`);
      // Exspirationsfluss erreicht vor dem nächsten Hub nicht null (Flusskurve) – Hinweis auf Air-Trapping
      if (['VC', 'PC'].includes(s.mode) && (last.autoPeep ?? 0) > 5) a.push('Exspiration unvollständig – Air-Trapping? (Exspirationshalt)');
    }
    // NIV: Volumenmonitoring über die Maske (exspiratorisches Volumen der letzten 30 s)
    if (this.niv && this.settings.nivMode !== 'CPAP' && this.resp.dev && !this.arrest.active) {
      const dl = this.resp.dev.list.filter((b) => this.t - b.t < 30);
      if (dl.length >= 2) {
        const vte = (dl.reduce((x, b) => x + b.vtOut, 0) / dl.length) * 1000;
        const mv = (dl.reduce((x, b) => x + b.vtOut, 0) * 60) / Math.max(dl.reduce((x, b) => x + b.dur, 0), 1);
        if (vte < 5 * this.pbw) a.push(`VTe niedrig (${Math.round(vte)} ml)`);
        if (mv < 5) a.push(`Atemminutenvolumen niedrig (${mv.toFixed(1)} l/min)`);
      }
    }
    if ((this.psv || this.niv) && this.resp.timeSinceBreath > 15) a.push('Apnoe');
    if ((this.psv || this.niv) && this.resp.lastAsyncT !== undefined && this.t - this.resp.lastAsyncT < 20) a.push('Asynchronie: Doppeltrigger');
    if (this.niv && this.resp.lastAutoT !== undefined && this.t - this.resp.lastAutoT < 20) a.push('Autotriggerung (Trigger zu empfindlich/Leckage)');
    if (this.resp.disconnectUntil > this.t) a.push('Diskonnektion');
    return a;
  }

  /** EKG-Darstellung: Rhythmus, Frequenz und Kompressionsartefakt. */
  _ecg() {
    const a = this.arrest;
    const compressing = this.als.cpr && this.t >= this.als.pauseUntil;
    if (!a.active) return { rhythm: this.circ.hr > 100 ? 'ST' : 'SR', rate: this.circ.hr, baseRate: this.circ.hr, cpr: false, since: 0 };
    const t = this.t - a.since;
    const rate = { PEA: Math.max(28, 55 - t / 20), VF: null, pVT: 190, ASY: 0 }[a.rhythm];
    // VF-Amplitude (Spitze-Spitze, mV): kalibriert an CUDB (früh, Median 2,1 mV) und präklinischem VF
    // (Cardially, Median ca. 0,5–0,9 mV); Abfall mit der VF-No-Flow-Zeit (CPR verlangsamt ihn), Boden 0,3 mV
    const vfPP = a.rhythm === 'VF' ? Math.max(0.3, 2.2 * Math.exp(-this.als.vfNoFlowSec / 420)) : null;
    // Unter Kompressionen zählt der Monitor die Artefakte (ca. 110/min)
    return { rhythm: a.rhythm, rate: compressing ? 110 : rate, baseRate: rate, cpr: compressing, since: t, vfPP };
  }

  _etco2() {
    const last = this.resp.last;
    if (this.arrest.active) {
      // etCO2 unter CPR spiegelt den Lungenblutfluss: gute Kompressionen ca. 15–25 mmHg, schlechte < 10 mmHg
      if (!last || this.resp.timeSinceBreath > 10) return 0;
      return Math.max(0, this.gas.paco2 * Math.pow(clamp(this.circ.co / 5, 0, 1), 0.7));
    }
    if (!last || this.resp.timeSinceBreath > 10) return 0;
    const vt = Math.max(last.vtOut, 0.05);
    const vdAlv = this._vdAlvFrac() * (this.p.etco2VdShare ?? 1) * vt;
    const alvVt = Math.max(vt - this._vdAnat() - this._vdApparatus(), 0.05);
    const perfusion = Math.sqrt(clamp(this.circ.co / 3, 0, 1));
    return Math.max(0, this.gas.paco2 * (1 - vdAlv / alvVt) * perfusion);
  }

  // ------------------------------------------------------------------ Ereignisse, Hinweise, Metriken
  _checkEvents(dt) {
    for (const ev of this.scenario.events ?? []) {
      if (ev.minLevel > this.difficulty.id || this.firedEvents.has(ev.id)) continue;
      const tr = ev.trigger;
      let fire = false;
      if (tr.type === 'time') {
        const sec = typeof tr.seconds === 'object' ? tr.seconds[this.difficulty.id] : tr.seconds;
        fire = sec !== undefined && this.t >= sec;
      } else if (tr.type === 'afterIntubation') {
        fire = this.intubation.intubatedAt >= 0 && this.t - this.intubation.intubatedAt >= tr.minutes * 60;
      } else if (tr.type === 'condition' && tr.check === 'hyperinflation') {
        const last = this.resp.last;
        const bad = this.ventilated && last && (last.palvMax > 35 || last.autoPeep > 10);
        this.eventCond[ev.id] = bad ? (this.eventCond[ev.id] ?? 0) + dt : 0;
        fire = this.eventCond[ev.id] >= tr.seconds;
      }
      if (!fire) continue;
      this.firedEvents.add(ev.id);
      const eff = ev.effect;
      if (eff.tensionPneumothorax) {
        const l = this.resp.last ?? {}, st = this.settings;
        this._ptxCtx = tr.type === 'condition'
          ? { kind: 'barotrauma', seconds: tr.seconds, autoPeep: l.autoPeep ?? 0, palv: l.palvMax ?? 0, mode: st.mode, rr: st.rr, ti: st.ti, vt: st.vt, peep: st.peep, pinsp: st.pinsp }
          : { kind: 'trauma' };
        this._startPtx();
      }
      if (eff.rAdd) { this.resp.rAdd += eff.rAdd; if (this.airway === 'tube') this._startVentEmergency('obstruction'); }
      if (eff.arrest && !this.arrest.active) this._startArrest(eff.arrest, 'cardiac', { trainer: true });
      if (eff.residualBleedingAfterControl !== undefined) this.p.residualBleedingAfterControl = eff.residualBleedingAfterControl;
      if (!ev.silent) this._log('event', ev.title, { eventId: ev.id, hidden: !this.difficulty.hints });
    }
    // DOPES-Ereignis auf Stufe 4 (Szenario-Feld `dopes`), 6 min nach Intubation
    const dk = this.scenario.dopes;
    if (dk && this.difficulty.id >= 4 && !this.firedEvents.has('dopes') && this.intubation.intubatedAt >= 0 && this.airway === 'tube' && this.t - this.intubation.intubatedAt >= 360 && !this.arrest.active && !(dk === 'pressing' && this.paralyzed)) {
      this.firedEvents.add('dopes');
      if (this._startVentEmergency(dk)) this._log('event', `Beatmungsnotfall: ${Simulation.DOPES[dk].label}`, { eventId: 'dopes', hidden: !this.difficulty.hints });
    }
    this._updateVentEmergency();
    if (this.ptx.decompressing >= 0 && this.t >= this.ptx.decompressing) {
      this.ptx.active = false;
      this.ptx.decompressing = -1;
      this._log('info', 'Thorax entlastet – Pneumothorax behoben');
    }
  }

  _hints() {
    if (!this.difficulty.hints) return;
    const tg = this.scenario.targets ?? {};
    const last = this.resp.last;
    const hint = (id, text) => {
      if ((this.hintCooldown[id] ?? -Infinity) > this.t) return;
      this.hintCooldown[id] = this.t + 120;
      this._log('hint', text);
    };
    if (this.gas.sao2 * 100 < (tg.spo2Min ?? 90)) hint('spo2', `SpO2 unter ${tg.spo2Min ?? 90} %: Oxygenierung verbessern (FiO2, PEEP, Atemweg?)`);
    if (tg.spo2Max && this.gas.sao2 * 100 > tg.spo2Max + 2 && this.fio2 > 0.22) hint('spo2max', `SpO2 über ${tg.spo2Max} %: bei Hyperkapnie-Risiko O2 reduzieren`);
    if (this.circ.map < (tg.mapMin ?? 65)) hint('map', `MAP < ${tg.mapMin ?? 65} mmHg: Volumenstatus, Vasopressor, Ursache?`);
    if (this.ventilated && last) {
      const vtKg = (last.vtOut * 1000) / this.pbw;
      if (vtKg > 8) hint('vt', `VT ${vtKg.toFixed(1)} ml/kg PBW (PBW ${this.pbw.toFixed(0)} kg): Tidalvolumen reduzieren`);
      if (last.palvMax > 30) hint('pplat', 'Plateaudruck > 30 cmH2O');
      if (last.autoPeep > 5) hint('autopeep', 'Auto-PEEP: Exspirationszeit verlängern (Atemfrequenz/Ti reduzieren)');
    }
    if (!this.ventilated && this.met.fatigue < 0.6) hint('fatigue', 'Zunehmende Erschöpfung der Atemmuskulatur');
    const vig = this._vigilance();
    // Kein „Atemweg sichern?“ im Stillstand (CPR-Algorithmus) und nicht in der Aufwachphase direkt nach ROSC
    const lastRosc = this.crit.roscs[this.crit.roscs.length - 1];
    const waking = lastRosc && lastRosc.wakeAt === null && lastRosc.dose < 120 && this.t - lastRosc.t < 120; // kurzer Stillstand: Aufwachen abwarten
    if (this.airway !== 'tube' && !this.paralyzed && !this.arrest.active && !waking && vig.gcs <= 8) hint('gcs', `Vigilanz GCS ${vig.gcs}: Schutzreflexe gefährdet – Atemweg sichern?`);
    else if (this.niv && vig.gcs <= 12) hint('nivgcs', 'Vigilanz unter NIV abnehmend – NIV-Versagen?');
    if (this.ptx.active && this.t - this.ptx.since > 60) hint('ptx', 'Akute Verschlechterung: Thorax untersuchen (Atemgeräusch, Halsvenen)?');
    if (this.resp.rAdd > 0 && this.ventilated) hint('obstr', 'Spitzendruck stark gestiegen: Tubus prüfen');
  }

  _arrestCause() {
    if (this.ptx.active) return 'tension';
    if (this.gas.sao2 < 0.5) return 'hypoxia';
    if ((this.resp.last?.autoPeep ?? 0) > 12 && (this.ventilated || this.niv)) return 'hyperinflation';
    if (this.circ.msfp < 5 || this.circ.bloodVolume < 0.055 * this.patient.weightKg) return 'hypovolemia';
    if (this.circ.svr < 0.6 * K.svrBase) return 'vasoplegia';
    if (this.gas.paco2 > 90 && this.met.ph < 7.15) return 'hypercapnia';
    if (this.met.ph < 6.9) return 'acidosis';
    return this.gas.sao2 < 0.8 ? 'hypoxia' : 'circulatory';
  }

  /**
   * Zeichen der Lebensgefahr bei Tachyarrhythmie, bei denen die synchronisierte Kardioversion vorgesehen ist.
   * Belegt: Der ERC/GRC-Algorithmus Peri-Arrest-Tachykardien 2025 nennt Schock, Synkope, myokardiale
   * Ischämie und schwere Herzinsuffizienz mit Lungenödem; bei Vorhofflimmern mit akuter oder progredienter
   * hämodynamischer Instabilität ist die elektrische Kardioversion Klasse I, Evidenzgrad C
   * (ESC Vorhofflimmern 2024, deutsche Pocket-Fassung S. 37).
   * Wortlaut des ERC/GRC-Algorithmus 2025, wie ihn der Master of Cor lehrt (Station „Synchronisierte
   * Kardioversion"): „Tachykardie mit lebensbedrohlichen Zeichen (Kreislaufschock, Synkope,
   * Myokardischämie, schwere Herzinsuffizienz) oder direkt nach ROSC: synchronisierte Kardioversion,
   * bis zu 3 Versuche." Dieses Szenario kann von den vier Zeichen zwei messen: Kreislaufschock und
   * schwere Herzinsuffizienz (als Lungenödem mit Hypoxämie). Synkope und Myokardischämie sind hier
   * nicht modelliert. Die Schwellenwerte, mit denen der Simulator die beiden Zeichen misst, sind
   * Lehrkalibrierung [M].
   */
  _cardioversionIndicated() {
    if (this.rhythm?.kind !== 'af') return false;
    const schock = this.circ.map < 65 || this.circ.sys < 90 || this.met.lactate > 4;
    const oedem = (this.edema?.water ?? 0) > 0.3 && this.gas.sao2 < 0.92;
    return schock || oedem;
  }

  _startArrest(rhythm, cause, opts = {}) {
    const a = this.arrest;
    a.active = true;
    a.since = this.t;
    a.rhythm = rhythm;
    a.cause = cause;
    a.events++;
    this.crit.arrests.push({ t: this.t, cause, rhythm, trainer: !!opts.trainer, v: { sao2: this.gas.sao2, map: this.circ.map, ph: this.met.ph, paco2: this.gas.paco2, autoPeep: this.resp.last?.autoPeep ?? 0, hr: this.circ.hr, va: this.gas.va, fio2: this.fio2, obstruction: this._upperAirwayObstruction(), tube: this.airway === 'tube' } });
    this.als.episodes++;
    this.als.episodeStart = { noFlow: this.als.noFlowSec, cpr: this.als.cprSec };
    // Beobachteter, monitorüberwachter Stillstand mit sofort verfügbarem Defibrillator: bis zu 3 Schocks in Folge möglich (ERC 2025)
    this.als.stack = this.scenario.monitoredArrest && (rhythm === 'VF' || rhythm === 'pVT') && !this.als.cpr ? { on: true, n: 0, lastAt: null, start: this.t } : null;
    this.neuro.recTau = null;
    if (this.als.firstArrestAt === undefined) this.als.firstArrestAt = this.t;
    this.als.vfNoFlowSec = 0;
    // Vom Trainer ausgelöstes Kammerflimmern ist kein Fehler der Lernenden
    if (!opts.trainer) this._recordError('cardiacArrest', `${RHYTHMS[rhythm]}, Ursache im Modell: ${ARREST_CAUSES[cause]}`, { alwaysHidden: true });
    this._log('event', 'Plötzliche Verschlechterung – Monitoralarm', { hidden: false });
  }

  /** Ist die reversible Ursache behoben? (4 H / HITS, vereinfacht) */
  _causeResolved() {
    switch (this.arrest.cause) {
      case 'tension': return !this.ptx.active;
      case 'hypercapnia': return (this.ventilated || this.airway === 'tube') && this.gas.va > 2;
      case 'circulatory': return this.circ.msfp >= 6;
      case 'hypoxia': return this.ventilated && this.fio2 >= 0.5 && this.gas.pao2Alv > 150;
      case 'hyperinflation': return (this.resp.last?.autoPeep ?? 0) < 5;
      case 'hypovolemia': return this.circ.msfp >= 6 && (this.p.bleeding <= 0 || (this.bleedingControlAt >= 0 && this.t >= this.bleedingControlAt));
      case 'acidosis': return this.met.ph > 7.05;
      case 'vasoplegia': return this.drugs.norepinephrine.rate >= 0.1 || this.drugs.epinephrine.rate >= 0.05;
      case 'cardiac': return true;
      default: return true;
    }
  }

  _checkArrest(dt) {
    if (this.arrest.active) {
      this._updateAls(dt);
      return;
    }
    const critical = this.circ.map < 30 || this.gas.sao2 < 0.4 || this.met.ph < 6.85;
    // tiefe Hypoxämie führt schneller zum Stillstand als mäßige (Kalibrierung)
    this.arrest.lowSec = critical ? this.arrest.lowSec + dt * (this.gas.sao2 < 0.25 ? 2 : 1) : 0;
    if (this.arrest.lowSec >= 60) {
      const cause = this._arrestCause();
      // Hypoxie/Azidose können auch in Kammerflimmern münden (Kalibrierung: 15 % ab Stufe 3)
      const vf = (cause === 'hypoxia' || cause === 'acidosis') && this.difficulty.id >= 3 && this.rng() < 0.15;
      this._startArrest(vf ? 'VF' : 'PEA', cause);
    }
  }

  _updateAls(dt) {
    const als = this.als;
    const a = this.arrest;
    const compressing = als.cpr && this.t >= als.pauseUntil;
    als.arrestSec += dt;
    if (compressing) als.cprSec += dt;
    else als.noFlowSec += dt;
    if (a.rhythm === 'VF' || a.rhythm === 'pVT') als.vfNoFlowSec += compressing ? -dt * 0.5 : dt;
    als.vfNoFlowSec = Math.max(0, als.vfNoFlowSec);
    const tArr = this.t - a.since;
    // Rhythmusverlauf: PEA → Asystolie nach längerer Low-/No-Flow-Zeit; VF wird fein und geht in Asystolie über (Kalibrierung)
    if (a.rhythm === 'PEA' && (als.noFlowSec > 240 || tArr > 900)) { a.rhythm = 'ASY'; this._log('ecg', 'EKG: Asystolie', { hidden: !this.difficulty.hints }); }
    if (a.rhythm === 'VF' && als.vfNoFlowSec > 600) { a.rhythm = 'ASY'; this._log('ecg', 'EKG: Asystolie', { hidden: !this.difficulty.hints }); }
    // Spontane Rückkehr des Kreislaufs bei organisiertem Rhythmus (PEA/Asystolie) unter CPR und behobener Ursache
    if ((a.rhythm === 'PEA' || a.rhythm === 'ASY') && compressing) {
      const adr = emax(this.drugs.epinephrine.ce, 0.5);
      const resolved = this._causeResolved();
      const oxy = this.gas.pao2Alv > 100 ? 1 : 0.3;
      const base = a.rhythm === 'PEA' ? (a.cause === 'tension' && resolved ? 4 : 0.35) : 0.08; // pro Minute (Kalibrierung); nach Entlastung eines Spannungspneumothorax rasch
      const hazard = (resolved ? base : 0.01) * (1 + 1.2 * adr) * (als.quality === 'good' ? 1 : 0.4) * oxy;
      if (this.rng() < hazard * (dt / 60)) this._rosc();
    }
    // Abbruchkriterium der Simulation (keine Empfehlung zur Therapiebegrenzung)
    if (tArr > 1200 && this.outcome.status === 'running') {
      this._checkCprFraction();
      this.outcome = { status: 'failed', at: this.t, reason: 'Kein ROSC nach 20 min Reanimation' };
      this._log('outcome', 'Fall nicht gelöst – kein ROSC nach 20 min');
    }
  }

  arrestHistoryStart() {
    return this.als.firstArrestAt ?? this.arrest.since;
  }

  _checkCprFraction() {
    const als = this.als;
    if (als.arrestSec > 90) {
      const ccf = als.cprSec / Math.max(als.arrestSec - (als.stackSec ?? 0), 1);
      if (ccf < 0.8) this._recordError('lowCprFraction', `Kompressionsanteil ${Math.round(ccf * 100)} %`);
    }
  }

  _rosc() {
    if (this.als.stack && this.als.stack.n > 0 && this.als.firstCprAt === null) { const last = this.crit.arrests[this.crit.arrests.length - 1]; if (last) last.stackRosc = true; }
    if (this.als.stack) this.als.stack.on = false;
    this._checkCprFraction();
    const a = this.arrest;
    a.active = false;
    a.rhythm = null;
    a.lowSec = 0;
    this.als.cpr = false;
    this.als.rosc.push(this.t);
    this.als.stun = 0.55; // myokardiales Stunning nach Stillstand, Erholung über ca. 15 min (Kalibrierung)
    // Hypoxisch-ischämische Hirnschädigung: Vigilanzminderung nach ROSC, abhängig von No-/Low-Flow-Zeit (Kalibrierung)
    // Ischämie-Dosis dieser Episode: No-Flow voll, Low-Flow unter CPR halb gewichtet.
    // Bis ca. 1 min (z. B. sofort defibrilliertes Kammerflimmern) keine bleibende Vigilanzminderung,
    // danach linear zunehmend (Kalibrierung, keine Prognosevorhersage).
    const ep = this.als.episodeStart ?? { noFlow: 0, cpr: 0 };
    const dose = (this.als.noFlowSec - ep.noFlow) + 0.5 * (this.als.cprSec - ep.cpr);
    this.p.encephalopathy = Math.max(this.p.encephalopathy ?? 0, clamp((dose - 60) / 600, 0, 0.85));
    // Erwachen nach ROSC: nach kurzem Stillstand binnen Sekunden bis ca. 1 min, nach langem verzögert (Zeitkonstante, Kalibrierung)
    this.neuro.recTau = clamp(10 + dose / 2, 10, 150);
    this.crit.roscs.push({ t: this.t, dose, wakeAt: null, tube: this.airway === 'tube' });
    this.circ.hr = 105;
    this.circ.co = 3;
    this.circ.map = 70;
    this._log('event', 'ROSC – Rückkehr eines Spontankreislaufs (etCO2-Anstieg, Puls tastbar)');
  }

  /** Aktuelle Monitorwerte für die Alarmprüfung (wie angezeigt, ohne Messrauschen; RR aus Arterie bzw. letzter NIBP). */
  _alarmValues() {
    const c = this.circ, art = this.artLine.placed, nb = this.nibp.value;
    return {
      hr: this.arrest.active ? 0 : c.hr,
      spo2: this.arrest.active ? null : this.monitor.spo2Lag * 100,
      sys: art ? c.sys : nb?.sys ?? null,
      map: art ? c.map : nb?.map ?? null,
      etco2: this.capnography ? this._etco2() : null,
      rr: this.ventilated ? this.settings.rr : this.resp.timeSinceBreath > 10 || this.arrest.active ? 0 : this.resp.spont.rr,
      temp: this.met.temp,
    };
  }

  /** Verletzte eigene Alarmgrenzen. */
  _monitorAlarms() {
    const v = this._alarmValues(), out = [];
    for (const [k, lim] of Object.entries(this.alarmLimits)) {
      const x = v[k];
      if (x === null || x === undefined) continue;
      if (lim.lo !== null && x < lim.lo) out.push({ param: k, side: 'lo', value: x, limit: lim.lo });
      else if (lim.hi !== null && x > lim.hi) out.push({ param: k, side: 'hi', value: x, limit: lim.hi });
    }
    return out;
  }

  _updateMetrics(dt) {
    for (const a of this._monitorAlarms()) this.alarmLog.outside[a.param] += dt;
    const m = this.metrics;
    const tg = this.scenario.targets ?? {};
    if (this.arrest.active) return;
    m.secondsElapsed += dt;
    if (this.gas.sao2 * 100 < (tg.spo2Min ?? 90)) m.spo2Below += dt;
    if (tg.spo2Max && this.gas.sao2 * 100 > tg.spo2Max + 2 && this.fio2 > 0.22) m.spo2Above += dt;
    if (this.circ.map < (tg.mapMin ?? 65)) m.mapBelow += dt;
    const last = this.resp.last;
    if (this.ventilated && this.settings.mode !== 'BVM' && last) {
      if ((last.vtOut * 1000) / this.pbw > (tg.vtPerKgMax ?? 8)) m.vtHigh += dt;
      if (last.palvMax > (tg.pplatMax ?? 30)) m.pplatHigh += dt;
      if (last.palvMax - last.peeTotal > (tg.drivingPressureMax ?? 15)) m.dpHigh += dt;
      if (last.autoPeep > (tg.autoPeepMax ?? 5)) m.autoPeepHigh += dt;
    }
  }

  _processLabs() {
    const ready = this.labs.pending.filter((l) => this.t >= l.readyAt);
    for (const l of ready) {
      this.labs.results.push(l);
      this._log('lab', l.kind === 'coag' ? 'Gerinnungslabor liegt vor' : 'BGA-Ergebnis liegt vor', { lab: l.values });
    }
    this.labs.pending = this.labs.pending.filter((l) => this.t < l.readyAt);
  }

  /**
   * Messkette des Beatmungsgeräts: Kurven gibt es nur mit Respirator bzw. NIV-Gerät (Flowsensor).
   * Volumen = Integral des gemessenen Flusses, zurückgesetzt zu Beginn jeder Inspiration (wie am Respirator);
   * unter NIV mindert die Maskenleckage den gemessenen Exspirationsfluss, sodass die Volumenkurve nicht auf null zurückkehrt.
   */
  _waveSource() {
    const m = this.settings.mode;
    if (this.airway === 'tube' && ['VC', 'PC', 'PSV'].includes(m)) return 'ventilator';
    if (m === 'NIV') return 'niv';
    return null;
  }

  _nivLeak() {
    // Leckage steigt mit dem Maskendruck (Kalibrierung: ca. 5 % bei 10 cmH2O, bis 30 %)
    return clamp(0.05 + 0.012 * (this.settings.peep + this.settings.pinsp - 10), 0.03, 0.3);
  }

  _measureStep(dt) {
    const r = this.resp;
    const src = this._waveSource();
    const m = (this.meas = this.meas ?? { vol: 0, lastStart: -1, flow: 0, paw: 0, prevFlow: 0 });
    if (!src) { m.vol = 0; m.flow = 0; m.paw = 0; return; }
    let f = r.flow;
    if (src === 'niv' && f < 0) f *= 1 - this._nivLeak();
    // Volumenreset zu Beginn einer Inspiration (Atemzugbeginn bzw. Flussumkehr von exspiratorisch auf inspiratorisch)
    // kontrollierte Beatmung: Reset beim Start des Maschinenhubs; Spontanatmung (NIV/PSV): beim Trigger, d. h. Flussumkehr
    const controlled = ['VC', 'PC'].includes(this.settings.mode);
    const newBreath = controlled && r.cur.startT !== m.lastStart;
    if (!controlled && f <= 0.005) m.armed = true; // Exspiration erkannt → nächster inspiratorischer Fluss ist ein neuer Atemzug
    const trig = r.cur.support?.trigT ?? -1;
    const supportedTrigger = this.supported && this.settings.pinsp > 0;
    const newTrig = supportedTrigger && trig >= 0 && trig !== m.lastTrig;
    if (newTrig) m.lastTrig = trig;
    if (newBreath || newTrig || (!controlled && !supportedTrigger && m.armed && f > 0.033)) {
      m.vol = 0;
      m.armed = false;
      m.lastStart = r.cur.startT;
    }
    m.vol = Math.max(0, m.vol + f * dt); // Respiratoren zeigen kein negatives Volumen
    m.flow = f;
    m.paw = r.paw;
    m.prevFlow = f;
  }

  _recordWave() {
    const w = this.waves;
    const max = Math.round(WAVE_SECONDS / (DT * WAVE_EVERY));
    const src = this._waveSource();
    const m = this.meas ?? { vol: 0, flow: 0, paw: 0 };
    w.source = src;
    w.paw.push(src ? m.paw : null);
    w.flow.push(src ? m.flow * 60 : null);
    w.vol.push(src ? m.vol * 1000 : null);
    if (w.paw.length > max) {
      w.paw.shift();
      w.flow.shift();
      w.vol.shift();
    }
  }

  // ------------------------------------------------------------------ Aktionen
  apply(action) {
    const a = action;
    const ok = (text) => {
      this._log('action', text, { action: a });
      return { ok: true, message: text };
    };
    const fail = (text) => {
      this._log('warning', text, { action: a });
      return { ok: false, message: text };
    };
    const kg = this.patient.weightKg;

    // i.v.-pflichtige Maßnahmen ohne Zugang ablehnen (ab Stufe 3)
    {
      const ivTypes = ['drug', 'bolus', 'fluid', 'arrestDrug', 'sugammadex', 'sedation', 'antipyretic'];
      const rateOn = a.type === 'infusion' && [a.rateUgKgMin, a.rateMlH, a.rate].some((x) => Number(x) > 0);
      const medIv = a.type === 'med' && /i\. ?v\./.test(drugById(a.id)?.route ?? '');
      if (ivTypes.includes(a.type) || rateOn || medIv) { const b = this._ivBlocked(); if (b) return fail(b); }
    }
    switch (a.type) {
      case 'vascularAccess': {
        const kind = ACCESS_KINDS[a.kind] ? a.kind : 'pvk';
        if (this.access.pending) return fail(`${ACCESS_KINDS[this.access.pending.kind].name} wird bereits gelegt`);
        const k = ACCESS_KINDS[kind], shock = this._inShock();
        const dur = k.durSec[0] + this.accessRng() * (k.durSec[1] - k.durSec[0]);
        const okP = this.difficulty.id === 1 ? 1 : shock ? k.pShock : k.p;
        if (kind === 'zvk' && this.difficulty.id < 3) return fail('ZVK-Anlage erst ab Stufe 3 im Simulator');
        const gauge = kind === 'pvk' ? (this.difficulty.id >= 3 && ACCESS_FLOW.pvk[a.gauge] ? Number(a.gauge) : 18) : undefined;
        const site = kind === 'io' ? (a.site === 'tibia' ? 'tibia' : 'humerus') : undefined;
        this.access.pending = { kind, startAt: this.t, doneAt: this.t + dur, ok: this.accessRng() < okP, shock, gauge, site };
        return ok(`${kind === 'pvk' ? `PVK ${gauge} G` : kind === 'io' ? `i.o.-Zugang ${site === 'tibia' ? 'Tibia' : 'Humerus'}` : k.name} wird gelegt (ca. ${Math.round(dur / 60 * 10) / 10 >= 2 ? Math.round(dur / 60) : (dur / 60).toFixed(1).replace('.', ',')} min)`);
      }
      case 'pressureBag': {
        this.access.pressureBag = a.on !== false;
        return ok(this.access.pressureBag ? `Druckbeutel (300 mmHg) an – max. Durchfluss ${Math.round(this._accessCapacityMlH())} ml/h` : 'Druckbeutel ab');
      }
      case 'bloodCultures': {
        this.bloodCulturesAt ??= this.t;
        return ok('Blutkulturen abgenommen (2 Paare)');
      }
      case 'consult': {
        const what = { pci: 'Herzkatheterlabor angemeldet (Koronarangiographie)' }[a.kind];
        if (!what) return fail('Unbekannte Anmeldung');
        (this.consults ??= {})[a.kind] ??= this.t;
        return ok(what);
      }
      case 'setO2Device': {
        const o = parseO2(a.device, a.flow);
        if (!o) return fail('Unbekannte O2-Applikation');
        const sys = O2_SYSTEMS[o.system];
        if (o.system !== 'room' && (!(o.flow >= sys.min) || o.flow > sys.max))
          return fail(`${sys.label}: Flow ${sys.min}–${sys.max} l/min${o.system === 'nrb' ? ' (unter 10 l/min fällt der Reservoirbeutel zusammen)' : o.system === 'mask' ? ' (unter 5 l/min CO2-Rückatmung)' : ''}`);
        this.o2Device = o.system === 'room' ? 'room' : `${o.system}${o.flow}`;
        const note = this.settings.mode !== 'OFF' || this.airway === 'tube' ? ' – wirkt erst, wenn das Beatmungsgerät aus ist' : '';
        return ok(o.system === 'room' ? `O2 beendet (Raumluft)${note}` : `O2: ${sys.label} ${o.flow} l/min (FiO2 ≈ ${sys.fio2(o.flow).toFixed(2).replace('.', ',')})${note}`);
      }
      case 'setVentilator': {
        if (this.airway === 'tube' && ['VC', 'PC', 'PSV'].includes(a.mode ?? this.settings.mode)) this._hands('N');
        const s = { ...this.settings };
        if (a.mode !== undefined) s.mode = a.mode;
        if (a.nivMode !== undefined) s.nivMode = a.nivMode;
        if (!['OFF', 'NIV', 'BVM', 'VC', 'PC', 'PSV'].includes(s.mode)) return fail(`Unbekannter Beatmungsmodus: ${s.mode}`);
        if (s.mode === 'PSV' && this.airway !== 'tube') return fail('PSV/CPAP über Tubus – ohne Tubus NIV wählen');
        const invalid = [];
        for (const k of ['rr', 'peep', 'fio2', 'ti', 'pause', 'pinsp', 'vtMl', 'pmax', 'cycle', 'rise', 'trigger', 'backupRate', 'tiBackup']) {
          if (a[k] === undefined) continue;
          const v = Number(a[k]);
          if (a[k] === '' || a[k] === null || !Number.isFinite(v)) invalid.push(k);
          else if (k === 'vtMl') s.vt = v / 1000;
          else s[k] = v;
        }
        // Alternativ zur Ti: I:E-Verhältnis (ie = E-Anteil je 1 I, z. B. 2 für 1:2). Ti folgt dann der Atemfrequenz.
        if (a.ie !== undefined) {
          const ie = Number(a.ie);
          if (!Number.isFinite(ie) || ie < 0.5 || ie > 6) invalid.push('ie');
          else { s.ie = ie; s.timing = 'ie'; }
        } else if (a.ti !== undefined) s.timing = 'ti';
        if (s.timing === 'ie' && Number.isFinite(s.ie)) s.ti = +(60 / clamp(s.rr, 4, 40) / (1 + s.ie) - (s.pause ?? 0)).toFixed(2);
        if (invalid.length) return fail(`Ungültige Eingabe (${invalid.join(', ')}) – Einstellungen nicht geändert`);
        if ((s.mode === 'VC' || s.mode === 'PC') && this.airway !== 'tube') return fail('Kontrollierte Beatmung erfordert einen gesicherten Atemweg');
        if (s.mode === 'BVM' && this.airway === 'tube') s.mode = 'PC';
        if (s.mode === 'NIV' && this.airway === 'tube') return fail('NIV nur ohne Tubus – bei liegendem Tubus PC/VC wählen');
        s.rr = clamp(s.rr, 4, 40);
        s.peep = clamp(s.peep, 0, 24);
        s.fio2 = clamp(s.fio2, 0.21, 1);
        s.ti = clamp(s.ti, 0.4, 3);
        s.pause = clamp(s.pause, 0, 0.6);
        s.pinsp = clamp(s.pinsp, 0, 40);
        s.vt = clamp(s.vt, 0.15, 1.2);
        s.pmax = clamp(s.pmax ?? 40, 15, 80);
        s.cycle = clamp(s.cycle ?? 25, 5, 70);
        s.rise = clamp(s.rise ?? 0.15, 0.05, 0.4);
        s.trigger = clamp(s.trigger ?? 2, 0.5, 10);
        s.backupRate = clamp(s.backupRate ?? 12, 4, 30);
        s.tiBackup = clamp(s.tiBackup ?? 1, 0.5, 2.5);
        if (!['CPAP', 'S', 'ST', 'T'].includes(s.nivMode ?? 'S')) return fail(`Unbekannter NIV-Modus: ${s.nivMode}`);
        const wasOff = this.settings.mode === 'OFF';
        this.settings = s;
        if (wasOff && s.mode !== 'OFF' && s.mode !== 'NIV' && s.mode !== 'PSV') this.resp.cycleT = 999;
        const desc =
          s.mode === 'OFF'
            ? 'Beatmung aus'
            : s.mode === 'NIV' || s.mode === 'PSV'
            ? s.mode === 'NIV'
              ? `NIV ${{ CPAP: 'CPAP', S: 'S (spontan)', ST: 'S/T', T: 'T (zeitgesteuert)' }[s.nivMode]}: ${s.nivMode === 'CPAP' ? `CPAP ${s.peep}` : `IPAP ${s.peep + s.pinsp} / EPAP ${s.peep} cmH2O`}${s.nivMode === 'CPAP' ? '' : `, Rampe ${s.rise} s, Insp.-Trigger ${s.trigger} l/min, Exsp.-Trigger ${s.cycle} %`}${s.nivMode === 'ST' || s.nivMode === 'T' ? `, Backup ${s.backupRate}/min, Ti ${s.tiBackup} s` : ''}, FiO2 ${s.fio2.toFixed(2)}`
              : `PSV/CPAP über Tubus: PEEP ${s.peep}, Druckunterstützung ${s.pinsp}, Rampe ${s.rise} s, Exsp.-Trigger ${s.cycle} %, FiO2 ${s.fio2.toFixed(2)}`
            : `${s.mode}: ${s.mode === 'VC' ? `VT ${Math.round(s.vt * 1000)} ml` : `Pinsp ${s.pinsp} über PEEP`}, AF ${s.rr}, PEEP ${s.peep}, FiO2 ${s.fio2.toFixed(2)}, ${s.timing === 'ie' ? `I:E 1:${s.ie} (Ti ${s.ti} s)` : `Ti ${s.ti} s (I:E 1:${(60 / s.rr / (s.ti + (s.pause ?? 0)) - 1).toFixed(1)})`}`;
        return ok(desc);
      }
      case 'drug': {
        if (a.id === 'morphine' || a.id === 'naloxone') {
          const mg = Number(a.doseMg);
          if (!(mg > 0)) return fail('Ungültige Dosis');
          if (a.id === 'morphine') {
            this.drugs.morphine.cp += mg / (0.1 * kg); // 0,1 mg/kg ≙ Effektwert 1 (Kalibrierung)
            return ok(`Morphin ${mg} mg i. v.`);
          }
          this.drugs.naloxone.cp += mg / 0.4; // 0,4 mg hebt Effektwert 1 auf, kürzer wirksam als Morphin
          return ok(`Naloxon ${mg} mg i. v.`);
        }
        const dose = a.doseMg !== undefined ? Number(a.doseMg) / kg : Number(a.doseMgPerKg);
        if (!(dose > 0)) return fail('Ungültige Dosis');
        // Propofol: Alterseffekt nach Eleveld-PK/PD (BJA 2018, doi:10.1016/j.bja.2018.01.018): Spitzen-Ce/C50 je mg/kg
        // relativ zu 35 J ≈ exp(0,012·(Alter−35)) (20 J 0,82; 65 J 1,44; 80 J 1,71) – Auswertung tools/propofol_eleveld (lokal)
        if (a.id === 'propofol' || a.id === 'ketamine') this._hands('S');
        if (a.id === 'propofol') this.drugs.propofol.cp += (dose / 2) * this._propofolAgeFactor();
        else if (a.id === 'ketamine') this.drugs.ketamine.cp += dose / 1.0;
        else if (a.id === 'rocuronium') this.drugs.rocuronium.cp += dose / 1.0;
        else return fail('Unbekanntes Medikament');
        return ok(`${a.id} ${dose} mg/kg (${Math.round(dose * kg)} mg) i. v.`);
      }
      case 'med': {
        const m = drugById(a.id);
        if (!m) return fail('Unbekanntes Medikament');
        const dose = Number(a.dose ?? m.std);
        // Insulin wird als Laufrate gegeben; 0 U/h bedeutet „Perfusor stoppen" und ist eine gültige Eingabe
        // Perfusoren dürfen auf 0 gestellt werden (= Infusion stoppen), Boli nicht
        if (['insulin_iv', 'nitroglycerin_iv'].includes(m.id) ? !(dose >= 0) : !(dose > 0)) return fail('Ungültige Dosis');
        if (dose > m.max + 1e-9) return fail(`${m.name}: ${dose} ${m.unit} überschreitet die Einzelhöchstdosis (${m.max} ${m.unit}) – nicht gegeben`);
        const lbl = `${m.name} ${String(dose).replace('.', ',')} ${m.unit} ${m.route}`;
        const d = this.drugs;
        switch (m.id) {
          case 'salbutamol_neb': case 'ipratropium_neb': case 'combo_neb': {
            if (this.settings.mode === 'BVM') return fail('Vernebelung unter Beutel-Masken-Beatmung nicht vorgesehen');
            const f = m.id === 'combo_neb' ? 1 : dose / m.std;
            const p = { salbutamol_neb: [0.5, 1], ipratropium_neb: [0.35, 0], combo_neb: [0.7, 1] }[m.id];
            d.broncho.cp = Math.min(d.broncho.cp + p[0] * Math.min(f, 1.5), 1.2);
            d.broncho.beta = Math.min(d.broncho.beta + p[1] * f, 2.5);
            return ok(`${lbl}${this.airway === 'tube' ? ' (Inline-Vernebler)' : this.niv ? ' (über NIV)' : ''}`);
          }
          case 'terbutaline_sc': d.terbutaline.depot += dose; return ok(`${lbl} – Wirkbeginn in ca. 5–15 min`);
          case 'magnesium_iv': d.magnesium.inf += dose / 2; return ok(`${lbl}`);
          case 'prednisolone_iv': d.steroid.cp = Math.min(d.steroid.cp + dose / 50, 1.5); return ok(`${lbl} – Wirkung erst nach Stunden (im Simulator verdichtet ab ca. 30 min)`);
          case 'hydrocortisone_iv': d.hydrocortisone.cp = Math.min(d.hydrocortisone.cp + dose / 100, 1.5); return ok(`${lbl}`);
          case 'morphine_iv': d.morphine.cp += dose / (0.1 * kg); return ok(lbl);
          case 'naloxone_iv': d.naloxone.cp += dose / 0.4; return ok(lbl);
          case 'norepinephrine_push': case 'epinephrine_push': {
            const id = m.id.startsWith('nor') ? 'norepinephrine' : 'epinephrine';
            d[id].bolusIn = (d[id].bolusIn ?? 0) + (2 * dose) / (kg * 2.5);
            return ok(lbl);
          }
          case 'atropine_iv': d.atropine.cp += dose / 0.5; return ok(lbl);
          case 'piptaz_iv': case 'meropenem_iv': this.antibioticAt ??= this.t; return ok(`${lbl} – Wirkung im Simulator nicht messbar, wird als Maßnahme gewertet`);
          case 'paracetamol_iv': d.antipyretic.cp = Math.min(d.antipyretic.cp + 1, 1.3); d.analgNo.cp = Math.min(d.analgNo.cp + 0.6 * dose, 1.3); return ok(lbl);
          case 'metamizole_iv': d.antipyretic.cp = Math.min(d.antipyretic.cp + dose, 1.3); d.metamizole.cp += dose; d.analgNo.cp = Math.min(d.analgNo.cp + 0.8 * dose, 1.3); return ok(lbl);
          case 'fentanyl_iv': d.fentanyl.cp += dose / kg; return ok(`${lbl} (${(dose / kg).toFixed(1).replace('.', ',')} µg/kg)`); // 1 µg/kg ≈ Morphin 0,1 mg/kg
          case 'ketamine_analg_iv': d.ketamine.cp += dose / kg; return ok(`${lbl} (${(dose / kg).toFixed(2).replace('.', ',')} mg/kg, analgetisch)`);
          case 'insulin_iv': {
            if (!this.p.metabolicModel) return fail('In diesem Fall ist keine Insulininfusion vorgesehen');
            const r = clamp(dose, 0, 20);
            const ins = d.insulin;
            if (r > 0 && ins.startedAt === null) ins.startedAt = this.t;
            ins.rate = r;
            if (r === 0) return ok('Insulininfusion gestoppt');
            return ok(`Normalinsulin ${r} U/h = ${(r / kg).toFixed(3)} U/kg/h i. v. (Konsensus 2024: 0,1 U/kg/h; bei Kalium < 3,5 mmol/l zuerst Kalium substituieren)`);
          }
          case 'nahco3_iv': {
            if (!this.p.metabolicModel) return fail('Natriumhydrogencarbonat ist in diesem Fall nicht vorgesehen');
            if (this.atBicarbPh === undefined) this.atBicarbPh = this.met.ph;
            d.nahco3.pending += dose;
            d.nahco3.rate = dose / 30; // über ca. 30 min
            d.nahco3.total += dose;
            return ok(`Natriumhydrogencarbonat 8,4 % ${dose} mmol über ca. 30 min (Konsensus 2024: keine routinemäßige Bikarbonatgabe bei Ketoazidose)`);
          }
          case 'nitroglycerin_iv': {
            if (!this.p.edemaModel) return fail('In diesem Fall ist keine Nitratinfusion vorgesehen');
            const r = clamp(dose, 0, 8);
            d.nitroglycerin.rate = r;
            if (r === 0) return ok('Nitratinfusion gestoppt');
            // Der Algorithmus sieht Vasodilatatoren erst ab systolisch ≥ 110 mmHg vor (Empfehlungsgrad IIb);
            // darunter wird die Gabe nicht verweigert, aber ausdrücklich benannt (Lernhinweis).
            const warn = this.circ.sys < 110 ? ' – Achtung: systolisch unter 110 mmHg, der Lungenödem-Algorithmus sieht Vasodilatatoren erst ab 110 mmHg vor' : '';
            return ok(`Glyceroltrinitrat ${r} mg/h i. v.${warn}`);
          }
          case 'furosemide_iv': {
            if (!this.p.edemaModel) return fail('In diesem Fall ist kein Schleifendiuretikum vorgesehen');
            if (d.furosemide.givenAt === null) d.furosemide.givenAt = this.t;
            d.furosemide.total += dose;
            return ok(`Furosemid ${dose} mg i. v. (Diurese nach ca. 10–20 min)`);
          }
          case 'kcl_iv': {
            if (d.kcl.pending > 0) return fail('Kalium-Infusion läuft noch');
            d.kcl.pending = dose; d.kcl.rate = dose / 60;
            return ok(`${lbl} als Kurzinfusion über 60 min`);
          }
          case 'aspirin_iv': case 'heparin_iv': return ok(lbl);
          case 'txa_iv': {
            if (this.coag) {
              const since = this.coag.injuryAgoMin + this.t / 60;
              if (since > 180) return ok(`${lbl} – Hinweis: mehr als 3 h nach dem Trauma (${Math.round(since)} min). Nach 3 h kein Nutzen, eher Schaden (CRASH-2).`);
              this.coag.txaAt ??= this.t;
            }
            return ok(`${lbl} über 10 min, danach 1 g über 8 h (Perfusor)`);
          }
          case 'fibrinogen_iv': {
            // Recovery ca. 60 % im Plasmavolumen (Plasma ≈ Blutvolumen × (1 − Hkt)), Kalibrierung
            if (this.coag) { const pv = this.circ.bloodVolume * (1 - this.p.hb * 0.03); this.coag.fib += (0.6 * dose) / pv; this.coag.given.fibG += dose; }
            return ok(lbl);
          }
          case 'pcc_iv': {
            if (this.coag) { this.coag.quick = Math.min(110, this.coag.quick + dose / kg); this.coag.given.pccIE += dose; }
            return ok(`${lbl} (${Math.round(dose / kg)} IE/kg)`);
          }
          case 'cacl_iv': case 'cagluc_iv': {
            const mmol = m.id === 'cacl_iv' ? dose * 0.68 : dose * 0.225;
            if (this.coag) { this.coag.ica = Math.min(1.45, this.coag.ica + mmol * 0.022 * (4.5 / Math.max(this.circ.bloodVolume, 2.5))); this.coag.given.caMmol += mmol; }
            return ok(`${lbl} (${mmol.toFixed(1).replace('.', ',')} mmol Ca²⁺)`);
          }
        }
        return fail('Medikament im Modell nicht hinterlegt');
      }
      case 'nebulize': {
        const preset = {
          salbutamol: { label: 'Salbutamol 2,5 mg vernebelt', dilation: 0.5, beta: 1 },
          ipratropium: { label: 'Ipratropiumbromid 0,5 mg vernebelt', dilation: 0.35, beta: 0 },
          combo: { label: 'Salbutamol 2,5 mg + Ipratropium 0,5 mg vernebelt', dilation: 0.7, beta: 1 },
        }[a.id];
        if (!preset) return fail('Unbekannte Inhalation');
        if (this.settings.mode === 'BVM') return fail('Vernebelung unter Beutel-Masken-Beatmung nicht vorgesehen');
        this.drugs.broncho.cp = Math.min(this.drugs.broncho.cp + preset.dilation, 1.2);
        this.drugs.broncho.beta = Math.min(this.drugs.broncho.beta + preset.beta, 1.5);
        return ok(`${preset.label}${this.airway === 'tube' ? ' (Inline-Vernebler)' : this.niv ? ' (über NIV)' : ''}`);
      }
      case 'antipyretic': {
        if (a.id === 'paracetamol') {
          this.drugs.antipyretic.cp = Math.min(this.drugs.antipyretic.cp + 1, 1.3);
          return ok('Paracetamol 1 g i. v. über 15 min');
        }
        if (a.id === 'metamizole') {
          this.drugs.antipyretic.cp = Math.min(this.drugs.antipyretic.cp + 1, 1.3);
          this.drugs.metamizole.cp += 1;
          return ok('Metamizol 1 g i. v. als Kurzinfusion');
        }
        return fail('Unbekanntes Antipyretikum');
      }
      case 'bolus': {
        if (!PERFUSORS[a.id]) return fail('Unbekannter Bolus');
        const ug = Number(a.doseUg);
        if (!(ug > 0)) return fail('Ungültige Dosis');
        if (ug > 100) return fail('Push-dose über 100 µg ist in der Simulation nicht vorgesehen (Reanimationsdosen nicht abgebildet)');
        // Menge im Plasma ≙ Infusionsrate · kg · τ; Faktor 2 für das kleine initiale Verteilungsvolumen (Kalibrierung)
        this.drugs[a.id].bolusIn = (this.drugs[a.id].bolusIn ?? 0) + (2 * ug) / (kg * 2.5);
        return ok(`Push-dose ${PERFUSORS[a.id].label} ${ug} µg i. v.`);
      }
      case 'infusion': {
        if (!PERFUSORS[a.id]) return fail('Unbekannte Infusion');
        const conc = Number(a.concentrationMgPerMl) > 0 ? Number(a.concentrationMgPerMl) : this.drugs[a.id].concentration ?? PERFUSORS[a.id].defaultConcentration;
        let rate;
        if (a.rateUgKgMin !== undefined) rate = Number(a.rateUgKgMin);
        else rate = toUgKgMin(Number(a.rate), a.unit ?? 'ugKgMin', kg, conc);
        if (!Number.isFinite(rate) || rate < 0) return fail('Ungültige Laufrate');
        this.drugs[a.id].rate = clamp(rate, 0, 2);
        this.drugs[a.id].concentration = conc;
        const eq = perfusorEquivalents(this.drugs[a.id].rate, kg, conc);
        return ok(
          this.drugs[a.id].rate === 0
            ? `${PERFUSORS[a.id].label} gestoppt`
            : `${PERFUSORS[a.id].label}: ${eq.ugKgMin} µg/kg/min = ${eq.ugMin} µg/min = ${eq.mgH} mg/h = ${eq.mlH} ml/h (${conc} mg/ml)`,
        );
      }
      case 'fluid': {
        const vol = (Number(a.volumeMl) || 0) / 1000;
        if (vol <= 0 || vol > 5) return fail('Ungültiges Volumen (1–5000 ml)');
        // Laufrate in ml/h (bevorzugt) oder Dauer in min; Druckinfusion max. ca. 6000 ml/h (Modellgrenze)
        const rateMlH = Number(a.rateMlH) > 0 ? clamp(Number(a.rateMlH), 10, 6000) : (vol * 1000 * 60) / Math.max(Number(a.durationMin) || 10, 1);
        const type = ['prbc', 'ffp', 'plt', 'nacl09', 'glucose5', 'glucose10'].includes(a.fluid) ? a.fluid : 'crystalloid';
        const id = (this.drugs.fluidSeq = (this.drugs.fluidSeq ?? 0) + 1);
        this.drugs.fluids.push({ id, type, volume: vol, remaining: vol, rate: rateMlH / 1000 / 60, startedAt: this.t });
        const name = FLUID_NAMES[type];
        const ff = this._flowFactor();
        const lim = ff < 0.999 ? ` – Achtung: Zugang schafft insgesamt nur ${Math.round(this._accessCapacityMlH())} ml/h, Infusionen laufen mit ca. ${Math.round(ff * 100)} % der Sollrate` : '';
        return ok(`${name} ${Math.round(vol * 1000)} ml mit ${Math.round(rateMlH)} ml/h (Dauer ca. ${Math.round((vol * 1000 * 60) / (rateMlH * ff))} min)${lim}`);
      }
      case 'fluidRate': {
        const f = this.drugs.fluids.find((x) => x.id === Number(a.id));
        if (!f) return fail('Infusion läuft nicht mehr');
        const rateMlH = clamp(Number(a.rateMlH) || 0, 10, 6000);
        f.rate = rateMlH / 1000 / 60;
        return ok(`${FLUID_SHORT[f.type]}: Laufrate ${Math.round(rateMlH)} ml/h (Rest ${Math.round(f.remaining * 1000)} ml)`);
      }
      case 'fluidStop': {
        const f = this.drugs.fluids.find((x) => x.id === Number(a.id));
        if (!f) return fail('Infusion läuft nicht mehr');
        this.drugs.fluids = this.drugs.fluids.filter((x) => x !== f);
        return ok(`${FLUID_SHORT[f.type]} gestoppt (${Math.round((f.volume - f.remaining) * 1000)} von ${Math.round(f.volume * 1000)} ml gelaufen)`);
      }
      case 'intubate': {
        if (this.airway === 'tube') return fail('Patient ist bereits intubiert');
        if (this.intubation.inProgress) return fail('Intubation läuft bereits');
        // Im Kreislaufstillstand (bewusstlos, ohne Schutzreflexe) keine Narkose/Relaxierung erforderlich
        if (!this.arrest.active && (!this.paralyzed || this.hypnosis < 0.4)) {
          const miss = [!this.paralyzed && 'nicht relaxiert (Muskelrelaxans geben bzw. Anschlagzeit abwarten)', this.hypnosis < 0.4 && 'nicht ausreichend narkotisiert (Hypnotikum geben bzw. nachdosieren)'].filter(Boolean);
          return fail(`Intubation nicht möglich: ${miss.join(' und ')}`);
        }
        // Präoxygenierung: ≥ 2 min FiO2 ≥ 0,9 unmittelbar vorher oder alveolärer PO2 ≥ 300 mmHg (nicht im Kreislaufstillstand)
        // Folgeversuch: Zwischenoxygenierung ≥ 60 s mit FiO2 ≥ 0,9 genügt (Erstversuch: 120 s)
        const preoxNeed = this.intubation.attempts > 0 ? 60 : 120;
        if (!this.arrest.active && (this.errorTimers._preoxSec ?? 0) < preoxNeed && this.gas.pao2Alv < 300)
          this._recordError('intubationWithoutPreox', `FiO2 ≥ 0,9 nur ${Math.round(this.errorTimers._preoxSec ?? 0)} s, alveolärer PO2 ${Math.round(this.gas.pao2Alv)} mmHg`);
        if (this.intubation.attempts === 0 && !this.arrest.active) {
          const O = (this.errorTimers._preoxSec ?? 0) >= 120 || this.gas.pao2Alv >= 300;
          this.soapme.atIntubation = { t: this.t, S: this.soapme.S, O: O ? this.t : null, A: this.soapme.A, P: this.soapme.P, M: this.soapme.M, E: this.soapme.E };
        }
        this.intubation.inProgress = true;
        // Werte VOR dem Versuch festhalten: die Apnoe des Versuchs treibt den PaCO2 schon hoch, der Vergleichswert
        // für das nötige Atemminutenvolumen ist aber der spontan gehaltene PaCO2.
        this.preIntubation = { paco2: this.gas.paco2, ph: this.met.ph, hco3: this.met.hco3, ve: this.resp.spont?.ve ?? null, t: this.t };
        this.intubation.attempts++;
        this.intubation.endsAt = this.t + this.difficulty.intubation.durationSec;
        this.settings.mode = 'OFF';
        // Folgeversuche gelingen häufiger (Optimierung von Lagerung/Hilfsmitteln, erfahrenere Person; Kalibrierung)
        const success = this.rng() >= this.difficulty.intubation.failProbability * Math.pow(0.5, this.intubation.attempts - 1);
        this._pendingIntubation = success;
        return ok(`Intubationsversuch ${this.intubation.attempts} begonnen (Apnoe)`);
      }
      case 'cpr': {
        if (a.on === false) {
          this.als.cpr = false;
          return ok('Herzdruckmassage beendet');
        }
        if (!this.arrest.active) {
          this._recordError('cprWithPulse', 'Kompressionen bei vorhandenem Kreislauf');
          return fail('Patient hat einen Kreislauf – Herzdruckmassage nicht indiziert');
        }
        if (this.prone.on) {
          this.prone.on = false;
          this.prone.turningUntil = this.t + 30;
          this._log('event', 'Notfallmäßig in Rückenlage gedreht (30 s) für die Herzdruckmassage');
        }
        const first = this.als.firstCprAt === null;
        const st = this.als.stack;
        if (st?.on) { st.on = false; if (st.n) this.als.stackSec = (this.als.stackSec ?? 0) + (st.lastAt - st.start); }
        if (first) {
          this.als.firstCprAt = this.t;
          const delay = st?.n ? this.t - st.lastAt : this.t - this.arrest.since;
          if (delay > 60 * (this.difficulty.errorTolerance ?? 1)) this._recordError('cprDelayed', st?.n ? `Beginn ${Math.round(delay)} s nach dem letzten Schock der Schockserie` : `Beginn nach ${Math.round(delay)} s`);
        }
        this.als.cpr = true;
        this.als.quality = a.quality === 'poor' ? 'poor' : 'good';
        return ok(`Herzdruckmassage ${this.als.quality === 'good' ? '(gute Qualität: 100–120/min, 5–6 cm, vollständige Entlastung)' : '(unzureichende Qualität)'}`);
      }
      case 'rhythmCheck': {
        // Kurze Pause zur Rhythmus- und Pulskontrolle (≤ 10 s)
        if (this.als.cpr) this.als.pauseUntil = this.t + 8;
        if (!this.arrest.active) return ok('Rhythmus-/Pulskontrolle: organisierter Rhythmus, Puls tastbar');
        const r = this.arrest.rhythm;
        return ok(`Rhythmusanalyse: ${RHYTHMS[r]} – ${r === 'VF' || r === 'pVT' ? 'defibrillierbar' : 'nicht defibrillierbar'}, kein Puls`);
      }
      case 'defibrillate': {
        const j = Number(a.joules) || 150;
        if (this.als.cpr) this.als.pauseUntil = Math.max(this.als.pauseUntil, this.t + 5);
        this.als.shocks++;
        if (this.als.firstShockAt === null) this.als.firstShockAt = this.t;
        const r = this.arrest.rhythm;
        if (!this.arrest.active || !(r === 'VF' || r === 'pVT')) {
          this.als.inappropriateShocks++;
          this._recordError('inappropriateShock', this.arrest.active ? RHYTHMS[r] : 'Patient mit Kreislauf');
          return ok(`Schock ${j} J abgegeben – kein defibrillierbarer Rhythmus`);
        }
        const st = this.als.stack;
        let stackInfo = '';
        if (st?.on && this.arrest.active && !this.als.cpr && st.n < 3 && (r === 'VF' || r === 'pVT')) {
          st.n++; st.lastAt = this.t; this.als.stackMax = Math.max(this.als.stackMax ?? 0, st.n);
          stackInfo = ` (Schockserie ${st.n}/3 – zählt im ALS-Algorithmus als 1. Schock)`;
          if (st.n >= 3) { st.on = false; this.als.stackSec = (this.als.stackSec ?? 0) + (st.lastAt - st.start); }
          if (st.n === 1) this.als.algShocks = (this.als.algShocks ?? 0) + 1;
        } else {
          if (st?.on) { st.on = false; if (st.n) this.als.stackSec = (this.als.stackSec ?? 0) + (st.lastAt - st.start); }
          this.als.algShocks = (this.als.algShocks ?? 0) + 1;
        }
        // Erfolgswahrscheinlichkeit sinkt mit der Dauer unbehandelten Kammerflimmerns, Amiodaron erhöht sie leicht (Kalibrierung)
        const amio = this.als.amiodaroneMg > 0 ? 1.15 : 1;
        const pSuccess = clamp(0.85 * Math.exp(-this.als.vfNoFlowSec / 480) * amio * (j >= 120 ? 1 : 0.8), 0.05, 0.95);
        if (this.rng() < pSuccess) {
          if (this._causeResolved() && this.rng() < 0.75) {
            this._rosc();
            return ok(`Schock ${j} J${stackInfo} – Terminierung des Kammerflimmerns, organisierter Rhythmus mit Puls`);
          }
          this.arrest.rhythm = 'PEA';
          if (st) st.on = false;
          return ok(`Schock ${j} J${stackInfo} – Kammerflimmern terminiert, organisierter Rhythmus ohne Puls (PEA) – sofort Herzdruckmassage`);
        }
        return ok(`Schock ${j} J abgegeben${stackInfo} – weiterhin ${RHYTHMS[r]}${st && !st.on && st.n >= 3 ? ' – Schockserie beendet: jetzt Herzdruckmassage für 2 min' : ''}`);
      }
      case 'cardiovert': {
        // Synchronisierte Kardioversion beim Patienten MIT Kreislauf. Energien, Sedierung und Ablauf
        // lehrt der Master of Cor (führendes Modul); der Simulator nennt bewusst keine Energie.
        if (this.arrest.active) return fail('Kreislaufstillstand: hier gilt der Reanimationsalgorithmus, nicht die Kardioversion');
        if (!this.p.rhythmModel) return fail('In diesem Fall ist keine Kardioversion vorgesehen');
        const r = this.rhythm;
        const sync = a.sync !== false;
        const unstable = this._cardioversionIndicated();
        r.cardioversions.push({ t: this.t, sync, rhythm: r.kind, unstable, sedated: this.hypnosis > 0.3 });
        if (!sync) {
          // Unsynchronisiert beim Patienten mit Kreislauf: Schock kann in die vulnerable Phase fallen.
          // Belegt ist nur, DASS ein Schock in die T-Welle Kammerflimmern auslösen kann (ERC 2025: beim
          // Patienten mit Kreislauf wird synchronisiert). Die Wahrscheinlichkeit von 30 % ist eine reine
          // MODELLANNAHME [M] ohne Quelle. Der Master of Cor löst dasselbe deterministisch über die
          // Repolarisationsphase (ebenfalls [M]); das kann die Engine nicht, weil sie keine Kammerphase führt.
          this._recordError('unsynchronizedCardioversion', 'Schock ohne Synchronisation beim Patienten mit Kreislauf');
          if (this.rng() < 0.3) { this._startArrest('VF', 'cardiac'); return ok('Unsynchronisierter Schock – Kammerflimmern ausgelöst'); }
          return ok('Unsynchronisierter Schock abgegeben – kein Rhythmuswechsel');
        }
        if (r.kind !== 'af') {
          // ERC/GRC 2025: Bei Sinustachykardie ausdrücklich keine Kardioversion, sondern Ursache behandeln.
          this._recordError('cardioversionWhenStable', 'Kardioversion bei Sinusrhythmus bzw. Sinustachykardie');
          return ok('Synchronisierter Schock bei Sinusrhythmus – kein Rhythmuswechsel, die Frequenz ist hier Folge und nicht Ursache');
        }
        if (!unstable) {
          // ESC Vorhofflimmern 2024: elektrische Kardioversion bei akuter oder progredienter
          // hämodynamischer Instabilität (Klasse I C). Ohne Instabilitätszeichen ist sie hier nicht indiziert.
          this._recordError('cardioversionWhenStable', 'Kardioversion ohne Zeichen der Lebensgefahr');
        }
        if (this.hypnosis < 0.3 && this.difficulty.hints) this._log('hint', 'Kardioversion beim wachen Patienten: Kurzsedierung gehört dazu (Ablauf im Master of Cor).');
        // Erfolg: MODELLANNAHME. Beim akut dekompensierten Vorhofflimmern gelingt die Konversion häufig,
        // hält aber nicht immer; bei schwerer Azidose und Hypoxie schlechter.
        const pSuccess = clamp(0.8 * (this.met.ph > 7.2 ? 1 : 0.6) * (this.gas.sao2 > 0.85 ? 1 : 0.7), 0.1, 0.9);
        if (this.rng() < pSuccess) {
          r.kind = 'sinus';
          r.converted = true;
          r.rrMs = [];
          // Nach Konversion fällt die Kammerfrequenz; der verbleibende Antrieb bleibt der Reflex.
          this.p.hrExtra = Math.min(this.p.hrExtra, this.p.hrExtraSinus ?? this.p.hrExtra);
          return ok('Synchronisierte Kardioversion – Sinusrhythmus, Vorhofbeitrag und regelmäßige Füllung sind zurück');
        }
        return ok('Synchronisierte Kardioversion – weiterhin Vorhofflimmern');
      }
      case 'arrestDrug': {
        if (a.id === 'adrenaline') {
          // 1 mg i. v./i. o. – modelliert über das Adrenalin-Kompartiment (Faktor wie Push-dose)
          this.drugs.epinephrine.bolus += (2 * 1000) / (kg * 2.5);
          this.als.adrenaline.push(this.t);
          return ok('Adrenalin 1 mg i. v.');
        }
        if (a.id === 'amiodarone') {
          const mg = this.als.amiodaroneMg === 0 ? 300 : 150;
          this.als.amiodaroneMg += mg;
          this.als.amiodaroneAt = this.t;
          return ok(`Amiodaron ${mg} mg i. v.`);
        }
        return fail('Unbekanntes Reanimationsmedikament');
      }
      case 'trainerEvent': {
        // Vom Trainer ausgelöste Ereignisse (Trainer-Fenster); erscheinen für Lernende nur über Monitor und Befund
        const k = a.kind;
        const note = (t) => { this._log('trainer', `Trainer: ${t}`, { hidden: true, action: a }); return { ok: true, message: t }; };
        if (k === 'vf') { if (this.arrest.active) return fail('Bereits Stillstand'); this._startArrest('VF', 'cardiac', { trainer: true }); return note('Kammerflimmern ausgelöst'); }
        if (k === 'ptx') { if (this.ptx.active) return fail('Spannungspneumothorax bereits aktiv'); this._startPtx(); if (this.airway === 'tube') this._startVentEmergency('patient'); return note('Spannungspneumothorax ausgelöst'); }
        if (k === 'bleed') { this.p.bleeding = (this.p.bleeding ?? 0) + 0.1; this.bleedingControlAt = -1; return note('Neue Blutung (ca. 100 ml/min)'); }
        if (k === 'secretion') { if (this.airway !== 'tube') return fail('Nur bei liegendem Tubus'); this.resp.rAdd += 14; this._startVentEmergency('obstruction'); return note('Sekretverlegung des Tubus'); }
        if (['equipment', 'pressing', 'stomach'].includes(k)) { if (this.airway !== 'tube') return fail('Nur bei liegendem Tubus'); if (!this._startVentEmergency(k)) return fail('Es läuft bereits ein Beatmungsnotfall'); return note(Simulation.DOPES[k].label); }
        if (k === 'bronchospasm') { this.p.rInsp *= 1.5; this.p.rExp *= 1.8; this.p.rReversible = Math.max(this.p.rReversible ?? 0, 0.45); return note('Bronchospasmus'); }
        if (k === 'vasoplegia') { this.p.svrFactor *= 0.7; return note('Vasoplegie (SVR −30 %)'); }
        if (k === 'extubation') { if (this.airway !== 'tube') return fail('Nur bei liegendem Tubus'); this.airway = 'none'; this.settings = { ...this.settings, mode: 'OFF' }; this._startVentEmergency('dislocation'); return note('Akzidentelle Extubation'); }
        return fail('Unbekanntes Trainer-Ereignis');
      }
      case 'sugammadex': {
        // Enkapsulierung von Rocuronium: Relaxierung innerhalb von ca. 2 min aufgehoben (vereinfacht)
        if (this.drugs.rocuronium.ce < 0.05 && this.drugs.rocuronium.cp < 0.05) return ok('Sugammadex gegeben – keine relevante Relaxierung vorhanden');
        this.drugs.rocuronium.cp = 0;
        this.drugs.rocuronium.ce = Math.min(this.drugs.rocuronium.ce, 0.3);
        return ok('Sugammadex i. v. – Rocuronium-Wirkung aufgehoben');
      }
      case 'sedation': {
        if (Number(a.level) >= 0.5) this._hands('S');
        const lvl = Number(a.level);
        if (!(lvl >= 0 && lvl <= 1)) return fail('Ungültiger Sedierungsgrad');
        this.sedationLevel = lvl;
        const txt = lvl === 0 ? 'Sedierung beendet (Aufwachversuch)' : lvl <= 0.3 ? 'Sedierung reduziert (leicht, RASS −1 bis −2 angestrebt)' : 'Sedierung tief (Standard nach Intubation)';
        return ok(txt);
      }
      case 'extubate': {
        if (this.airway !== 'tube') return fail('Patient ist nicht intubiert');
        // Extubationskriterien (vereinfacht): wach/kooperativ, kein relevantes Sekret, RSBI < 105, Oxygenierung ausreichend, Kreislauf stabil
        const v = this._vigilance();
        const last = this.resp.last;
        const spont = !this.ventilated && last;
        const rsbi = spont ? 60 / Math.max(last.dur, 0.5) / Math.max(last.vtOut, 0.05) : null;
        const pf = this.gas.pao2 / this.fio2;
        const problems = [];
        if (this.paralyzed || this.drugs.propofol.ce + this.drugs.ketamine.ce > 0.35) problems.push('noch sediert/relaxiert');
        if (!spont) problems.push('kein Spontanatmungsversuch unmittelbar vor Extubation');
        else if (rsbi > 105) problems.push(`RSBI ${Math.round(rsbi)} > 105`);
        if (this.resp.rAdd > 0) problems.push('Sekretverhalt');
        if (pf < 150 || this.settings.peep > 8 || this.fio2 > 0.5) problems.push(`Oxygenierung nicht ausreichend (P/F ${Math.round(pf)}, PEEP ${this.settings.peep}, FiO2 ${this.fio2.toFixed(2)})`);
        if (this.drugs.norepinephrine.rate > 0.2 || this.circ.map < 65) problems.push('Kreislauf instabil');
        this.airway = 'none'; this.airwayAdjunct = false;
        this.settings = { ...this.settings, mode: 'OFF' };
        this.o2Device = 'mask10';
        this.sedationLevel = 0;
        if (problems.length) this._recordError('prematureExtubation', problems.join('; '));
        return ok(`Extubiert, Sauerstoff über Maske 10 l/min${problems.length ? ` – Kriterien nicht erfüllt: ${problems.join('; ')}` : ' – Extubationskriterien erfüllt'}`);
      }
      case 'requestProne': {
        if (this.airway !== 'tube') return fail('Bauchlagerung setzt einen gesicherten Atemweg voraus');
        if (this.arrest.active) return fail('Nicht während der Reanimation');
        if (this.prone.on) return fail('Patient liegt bereits in Bauchlage');
        if (this.escalation.proneRequestedAt === null) this.escalation.proneRequestedAt = this.t;
        const pf = this.gas.pao2 / this.fio2;
        const pr = this.prone;
        pr.on = true;
        pr.turns++;
        pr.since = this.t;
        pr.turningUntil = this.t + 90; // Drehmanöver mit Team (Kalibrierung)
        if (pr.responder === null) pr.responder = this.rng() < 0.75; // nicht jeder Patient verbessert die Oxygenierung (Kalibrierung)
        // Risiko beim Drehen: Tubusdislokation (Kalibrierung, abhängig von der Stufe)
        if (this.rng() < 0.01 * this.difficulty.id) {
          this.airway = 'none'; this.airwayAdjunct = false;
          this.settings.mode = 'OFF';
          this._log('event', 'Beim Drehen: Tubus disloziert – keine Beatmung möglich');
        }
        return ok(`Bauchlagerung mit Team (ca. 90 s), P/F vor Lagerung ca. ${Math.round(pf)} mmHg`);
      }
      case 'supine': {
        if (!this.prone.on) return fail('Patient liegt bereits auf dem Rücken');
        this.prone.on = false;
        this.prone.turningUntil = this.t + 60;
        return ok('Zurück in Rückenlage gedreht');
      }
      case 'vigilanceCheck': {
        const v = this._vigilance();
        const txt = v.note ? v.note : `${v.label}, GCS ca. ${v.gcs}`;
        this._log('exam', 'Vigilanz geprüft', { findings: [txt], action: a });
        return { ok: true, message: txt, vigilance: v };
      }
      case 'ecg12': {
        if (this.als.cpr && this.t >= this.als.pauseUntil) return fail('12-Kanal-EKG unter laufenden Thoraxkompressionen nicht verwertbar – Rhythmus in der Analysepause beurteilen');
        const spec = this._ecg12Spec();
        (this.ecgs ??= []).push(spec);
        this._log('exam', '12-Kanal-EKG geschrieben', { findings: spec.measure, action: a, ecg: spec.n });
        return { ok: true, message: '12-Kanal-EKG geschrieben', ecg: spec };
      }
      case 'sono': {
        this._hands('D');
        const proto = a.protocol === 'rush' ? 'rush' : 'efast';
        const f = this.sonography(proto);
        this.sonoDone ??= {};
        this.sonoDone[proto] ??= this.t;
        this._log('exam', proto === 'rush' ? 'Sonographie RUSH' : 'Sonographie eFAST', { findings: f, action: a });
        return { ok: true, message: `${proto === 'rush' ? 'RUSH' : 'eFAST'} durchgeführt – Befund unter „Untersuchen“`, findings: f };
      }
      case 'examine': {
        const names = { A: 'Atemweg', B: 'Atmung', C: 'Kreislauf', D: 'Neurologie', E: 'Exposition/Temperatur' };
        const f = this.examine(a.region);
        if (!f) return fail('Unbekannte Untersuchungsregion');
        this._log('exam', `Untersuchung ${names[a.region]}`, { findings: f, action: a });
        return { ok: true, message: f.join(' · '), findings: f };
      }
      case 'prep': {
        // SOAP ME – Vorbereitung der Notfallintubation (Suction, Oxygen, Airway-Plan, Position, Medication, Equipment/etCO2)
        const items = { S: 'Absaugung bereit und getestet', A: 'Atemwegsplan A-B-C besprochen (Videolaryngoskop, supraglottischer Atemweg, Koniotomie-Set)', P: 'Lagerung: Oberkörper 20–30° hoch, Kopf in Schnüffelposition', M: 'Medikamente aufgezogen: Hypnotikum, Relaxans, Katecholamin (Push-dose/Perfusor) bereit', E: 'Equipment geprüft: Tubus mit Führungsstab, Cuff-Spritze, Beatmungsgerät, Kapnographie (etCO2)' };
        const k = a.item;
        if (!items[k]) return fail('Unbekannter Vorbereitungspunkt');
        if (this.soapme[k] === null) this.soapme[k] = this.t;
        if (k === 'P') this.positioned = true;
        return ok(`SOAP ME – ${k}: ${items[k]}`);
      }
      case 'handBag': {
        // HANDS „H“: vom Respirator trennen, mit Beutel und FiO2 1,0 von Hand beatmen; hören, sehen, fühlen
        if (this.airway !== 'tube') return fail('Handbeatmung über Tubus nur bei liegendem Tubus – sonst Beutel-Masken-Beatmung');
        this._hands('H');
        this.settings = { ...this.settings, mode: 'BVM', fio2: 1, pinsp: this.settings.pinsp ?? 15, rr: Math.min(this.settings.rr ?? 12, 12) };
        const f = this.ventFault?.kind, find = [];
        if (this.resp.rAdd > 0) find.push('Beutel geht schwer, kaum Thoraxhebung, Rasseln über der Trachea');
        if (this.ptx.active) find.push('einseitig abgeschwächtes Atemgeräusch, Beutel zunehmend schwer');
        if (f === 'stomach') find.push('Beutel geht schwer, Abdomen gebläht und tympanitisch');
        if (f === 'pressing') find.push('Patient presst und hustet gegen den Beutel, Abwehrbewegungen');
        if (f === 'equipment') find.push('Beutel geht leicht, Thorax hebt sich seitengleich – SpO2 erholt sich unter Handbeatmung: Ursache eher am Gerät');
        if (!find.length) find.push('Beutelbeatmung unauffällig, seitengleiches Atemgeräusch');
        return ok(`Handbeatmung über Tubus mit FiO2 1,0: ${find.join('; ')}`);
      }
      case 'gastricTube': {
        this._hands('A');
        if (this.gastricTube) return ok('Magensonde liegt bereits');
        this.gastricTube = true;
        const had = this.ventFault?.kind === 'stomach';
        if (had) this.ventFault = null;
        return ok(had ? 'Magensonde gelegt: reichlich Luft entweicht, Abdomen weicher' : 'Magensonde gelegt: wenig Luft, kein relevanter Befund');
      }
      case 'ventCheck': {
        // HANDS „N“: Gerät, Schläuche, Gasversorgung und Einstellungen prüfen
        this._hands('N');
        const st = this.settings, l = this.resp.last;
        const set = `${st.mode}${st.vt ? `, VT ${Math.round(st.vt * 1000)} ml` : ''}${st.pinsp ? `, Pinsp ${st.pinsp}` : ''}, AF ${st.rr}, PEEP ${st.peep}, FiO2 ${(+st.fio2).toFixed(2)}${l ? `, PEEPi ${(l.autoPeep ?? 0).toFixed(0)} cmH2O` : ''}`;
        if (this.ventFault?.kind === 'equipment') { this.ventFault = null; return ok(`Gerät geprüft: O2-Druckgasversorgung ausgefallen (Anschluss/Zentralversorgung) – auf O2-Flasche umgestellt. Einstellungen: ${set}`); }
        const ap = (l?.autoPeep ?? 0) > 5 ? ' – Air-Trapping: Exspirationszeit verlängern (AF ↓, Ti ↓)' : '';
        return ok(`Gerät, Schläuche und Gasversorgung unauffällig. Einstellungen: ${set}${ap}`);
      }
      case 'suction': {
        if (this.airway !== 'tube') return fail('Endotracheales Absaugen nur bei liegendem Tubus');
        const open = a.system === 'open';
        const r = this.resp;
        // Absaugen erzeugt Unterdruck und (offen) PEEP-Verlust durch Diskonnektion → Derekrutierung rekrutierbarer Lunge
        const lossFrac = this.p.recruitable > 0 ? (open ? 0.45 : 0.12) : 0;
        r.recruitFrac = Math.max(0, r.recruitFrac * (1 - lossFrac));
        if (open) r.disconnectUntil = this.t + 12;
        this._hands('A');
        const had = r.rAdd > 0;
        r.rAdd = had ? Math.max(0, r.rAdd - (open ? 14 : 10)) : 0;
        const sec = had ? (r.rAdd > 0 ? 'Sekret teilweise entfernt – ggf. wiederholen' : 'zähes Sekret entfernt, Tubus frei') : 'kaum Sekret';
        const side = lossFrac > 0 ? (open ? '; Diskonnektion mit PEEP-Verlust → Derekrutierung möglich' : '; leichte Derekrutierung möglich') : '';
        return ok(`Endotracheal abgesaugt (${open ? 'offen' : 'geschlossenes System'}): ${sec}${side}`);
      }
      case 'airwayManeuver': {
        if (this.airway === 'tube') return ok('Atemweg ist bereits durch den Tubus gesichert');
        this.airwayAdjunct = true;
        return ok('Atemweg freigemacht (Esmarch-Handgriff, Guedel-/Wendl-Tubus) – schützt nicht vor Aspiration');
      }
      case 'decompress': {
        if (!this.ptx.active) return ok('Entlastung durchgeführt – kein Spannungspneumothorax nachweisbar');
        if (this.ptx.decompressing >= 0) return ok('Entlastung läuft bereits');
        this.ptx.decompressing = this.t + 10;
        const pe = this.crit.ptx[this.crit.ptx.length - 1];
        if (pe && pe.decompressAt === null) pe.decompressAt = this.t;
        return ok('Thoraxentlastung begonnen');
      }
      case 'bleedingControl': {
        if (this.p.bleeding <= 0) return ok('Keine aktive Blutungsquelle im Szenario');
        this.bleedingControlAt = this.t + 300;
        this.residualBleeding = this.p.residualBleedingAfterControl ?? 0.05;
        return ok('Blutungskontrolle eingeleitet (wirksam in ca. 5 min)');
      }
      case 'arterialLine': {
        if (this.artLine.placed || this.artLine.readyAt >= 0) return fail('Arterielle Kanüle bereits angelegt');
        this.artLine.readyAt = this.t + 90;
        return ok('Anlage arterielle Kanüle begonnen');
      }
      case 'nibp': {
        this._measureNibp();
        return ok('NIBP gemessen');
      }
      case 'setNibpInterval': {
        this.nibp.intervalSec = clamp(Number(a.seconds) || 180, 60, 900);
        return ok(`NIBP-Intervall ${this.nibp.intervalSec / 60} min`);
      }
      case 'coagLab': {
        if (!this.coag) return fail('Gerinnungslabor in diesem Fall nicht vorgesehen');
        const delay = this.scenario.coagulation.labDelaySec ?? 1200;
        this.labs.pending.push({ kind: 'coag', drawnAt: this.t, readyAt: this.t + delay, values: this._coagLabValues() });
        return ok(`Gerinnungslabor abgenommen (Quick/INR, aPTT, Fibrinogen nach Clauss, Thrombozyten) – Ergebnis in ca. ${Math.round(delay / 60)} min`);
      }
      case 'warming': {
        // passiv: Wärmeerhalt (Decken, Raumtemperatur, Infusionswärmer) – stoppt die Auskühlung; aktiv: Warmluftdecke – ca. +1 °C/h
        const active = a.mode === 'active';
        if (!this.coag) return ok(active ? 'Aktive Erwärmung (Warmluftdecke)' : 'Wärmeerhalt (Decken, Raumtemperatur, Infusionswärmer)');
        this.coag.warming = true; this.coag.warmFluids = true;
        if (active) this.coag.activeWarming = true;
        return ok(active ? 'Aktive Erwärmung: Warmluftdecke (zusätzlich zum Wärmeerhalt)' : 'Wärmeerhalt: Decken, Raumtemperatur erhöht, Infusionswärmer für alle Infusionen und Blutprodukte – verhindert weiteres Auskühlen');
      }
      case 'setAlarmLimits': {
        const changed = [];
        for (const [k, lim] of Object.entries(a.limits ?? {})) {
          if (!ALARM_PARAMS[k]) continue;
          const num = (x) => (x === '' || x === null || x === undefined ? null : Number(x));
          const lo = num(lim.lo), hi = num(lim.hi);
          if ((lo !== null && !Number.isFinite(lo)) || (hi !== null && !Number.isFinite(hi))) return fail(`${ALARM_PARAMS[k].label}: ungültiger Wert`);
          if (lo !== null && hi !== null && lo >= hi) return fail(`${ALARM_PARAMS[k].label}: untere Grenze muss unter der oberen liegen`);
          const old = this.alarmLimits[k];
          if (old.lo !== lo || old.hi !== hi) { this.alarmLimits[k] = { lo, hi }; changed.push(k); }
        }
        if (!changed.length) return ok('Alarmgrenzen unverändert');
        this.alarmLog.changes++;
        // Zielwerte, die einer Monitorgröße entsprechen, folgen den Alarmgrenzen
        const quiz = this._targetQuiz().filter((q) => q.alarm && changed.includes(q.alarm));
        if (quiz.length) {
          const vals = { ...(this.learnerTargets?.values ?? {}) };
          for (const q of quiz) { const l = this.alarmLimits[q.alarm]; vals[q.id] = { min: q.ref.min !== undefined ? l.lo : null, max: q.ref.max !== undefined ? l.hi : null }; }
          this.learnerTargets = { at: this.t, values: vals };
        }
        return ok(`Alarmgrenzen: ${changed.map((k) => { const l = this.alarmLimits[k]; return `${ALARM_PARAMS[k].label} ${l.lo ?? '–'}–${l.hi ?? '–'} ${ALARM_PARAMS[k].unit}`; }).join(', ')}`);
      }
      case 'setTargets': {
        const quiz = this._targetQuiz();
        if (!quiz.length) return fail('Für diesen Fall/Stufe keine eigenen Zielwerte vorgesehen');
        const t = {};
        for (const q of quiz) {
          const v = a.targets?.[q.id];
          if (!v) continue;
          const min = v.min === '' || v.min === undefined || v.min === null ? null : Number(v.min);
          const max = v.max === '' || v.max === undefined || v.max === null ? null : Number(v.max);
          if ((min !== null && !Number.isFinite(min)) || (max !== null && !Number.isFinite(max))) return fail(`${q.label}: ungültiger Wert`);
          if (min !== null || max !== null) t[q.id] = { min, max };
        }
        this.learnerTargets = { at: this.t, values: { ...(this.learnerTargets?.values ?? {}), ...t } };
        // Zielwerte mit Monitorbezug setzen die Alarmgrenzen
        for (const q of quiz) if (q.alarm && t[q.id]) {
          const l = this.alarmLimits[q.alarm];
          this.alarmLimits[q.alarm] = { lo: q.ref.min !== undefined ? t[q.id].min : l.lo, hi: q.ref.max !== undefined ? t[q.id].max : l.hi };
        }
        return ok(`Eigene Zielwerte festgelegt (${Object.keys(t).length} von ${quiz.length})`);
      }
      case 'abg': {
        this._hands('D');
        const values = this._abgValues();
        this.labs.pending.push({ kind: 'abg', drawnAt: this.t, readyAt: this.t + this.difficulty.labDelaySec, values });
        return ok('BGA abgenommen');
      }
      case 'inspHold': {
        if (!this.ventilated || this.settings.mode === 'BVM' || !this.resp.last) return fail('Inspirationshalt nur unter kontrollierter Beatmung am Respirator');
        this.resp.holdRequest = 'insp';
        return ok('Inspirationshalt (2 s) beim nächsten Atemzug angefordert');
      }
      case 'expHold': {
        if (!this.ventilated || this.settings.mode === 'BVM' || !this.resp.last) return fail('Exspirationshalt nur unter kontrollierter Beatmung am Respirator');
        this.resp.holdRequest = 'exp';
        return ok('Exspirationshalt (3 s) am Ende der Exspiration angefordert');
      }
      default:
        return fail(`Unbekannte Aktion: ${a.type}`);
    }
  }

  _checkIntubation() {
    const ib = this.intubation;
    if (!ib.inProgress || this.t < ib.endsAt) return;
    ib.inProgress = false;
    if (this._pendingIntubation) {
      this.airway = 'tube';
      this.atIntubation = this.lastSpontaneous ?? this.preIntubation ?? { paco2: this.gas.paco2, ph: this.met.ph, hco3: this.met.hco3, ve: this.resp.spont?.ve ?? null, t: this.t };
      ib.intubatedAt = this.t;
      this.settings = { ...this.settings, mode: 'VC', vt: 0.5, rr: 14, peep: 5, fio2: 1.0, ti: 1.0, pause: 0 };
      this.resp.cycleT = 999;
      this._log('action', 'Intubation erfolgreich – Beatmungsgerät startet mit Standardeinstellung (VC, VT 500 ml, AF 14, PEEP 5, FiO2 1,0)');
    } else {
      this.crit.failedIntubations.push(this.t);
      this._log('warning', 'Intubationsversuch erfolglos – Oxygenierung sichern, erneuter Versuch möglich');
    }
  }

  /**
   * Elektrolyte der BGA. Ausgangswerte je Fall (Falldesign, `params.lytes`); Kalium steigt bei Azidose (Shift: 0,15 mmol/l je 0,1 pH-Abfall
   * plus 0,05 je mmol/l Basendefizit – metabolische Azidose verschiebt stärker als respiratorische) und sinkt unter β2-Mimetika; ionisiertes Calcium steigt bei Azidose leicht (0,04 je 0,1 pH).
   * Beim Trauma (Stufe 3–4) stammt iCa aus dem Gerinnungsmodell. Alle Koeffizienten: Kalibrierung.
   */
  _electrolytes(n) {
    const L = { na: 140, k: 4.1, cl: 104, ica: 1.18, ...(this.scenario.lytes ?? {}) };
    const dpH = (7.4 - this.met.ph) / 0.1;
    if (this.p.metabolicModel) {
      const m = this.met;
      // Kalium: Zustandsgröße plus Verschiebung durch die Azidose plus laufende Kaliumgabe.
      // Der sonst zusätzliche Basendefizit-Term entfällt hier, er würde die pH-Verschiebung doppelt zählen.
      const k = clamp(m.kState + (this.drugs.kcl?.effect ?? 0) + 0.15 * dpH + n(0.05), 1.5, 8);
      const na = Math.round(m.na + n(0.6));
      const cl = Math.round(m.cl + n(0.6));
      const ica = clamp(L.ica + 0.04 * dpH, 0.8, 1.5);
      return { na, k: +k.toFixed(1), cl, ica: +(ica + n(0.01)).toFixed(2), ag: Math.round(na - cl - m.hco3) };
    }
    const k = clamp(L.k + (this.drugs.kcl?.effect ?? 0) + 0.15 * dpH + 0.05 * Math.max(0, -this.met.be) - 0.25 * Math.min(this.drugs.broncho?.beta ?? 0, 1.5) + n(0.05), 2, 8);
    const ica = this.coag ? this.coag.ica : clamp(L.ica + 0.04 * dpH, 0.8, 1.5);
    // Chlorid aus Elektroneutralität: Cl = Na − HCO3 − AG, AG = 10 + (Laktat − 1). So steigt die Anionenlücke nur durch Laktat,
    // chronische Hyperkapnie senkt Cl (Chloridverschiebung). AG 10 kalibriert an eICU-Demo (ODbL): Aufnahme-Na/Cl/HCO3 bei Sepsis ≈ AG 11, AECOPD ≈ 9.
    // Grenze: Hyperchlorämie nach großen NaCl-Mengen ist nicht modelliert. Ein fester Falldesign-Wert (`lytes.clFixed`) hat Vorrang.
    const na = Math.round(L.na + n(0.6));
    const clCalc = L.clFixed ?? (na - this.met.hco3 - (10 + Math.max(0, this.met.lactate - 1)));
    const cl = Math.round(clCalc + n(0.6));
    return { na, k: +k.toFixed(1), cl, ica: +(ica + n(0.01)).toFixed(2), ag: Math.round(na - cl - this.met.hco3) };
  }

  _abgValues() {
    const g = this.gas;
    const m = this.met;
    const n = (sd) => gaussian(this.rng) * sd;
    return {
      ph: +(m.ph + n(0.005)).toFixed(2),
      paco2: Math.round(g.paco2 + n(0.8)),
      pao2: Math.round(g.pao2 + n(2)),
      hco3: +(m.hco3 + n(0.3)).toFixed(1),
      be: +(m.be + n(0.3)).toFixed(1),
      lactate: +(m.lactate + n(0.1)).toFixed(1),
      hb: +(this.p.hb + n(0.1)).toFixed(1),
      sao2: Math.round(g.sao2 * 100),
      fio2: +this.fio2.toFixed(2),
      pfRatio: Math.round(g.pao2 / this.fio2),
      ...(this.p.metabolicModel
        ? { glucose: +(m.glucose + n(0.4)).toFixed(1), ketones: +Math.max(0, m.ketones + n(0.15)).toFixed(1) }
        : {}),
      ...this._electrolytes((sd) => gaussian(this.labRng) * sd),
    };
  }

  // ------------------------------------------------------------------ Ausgabe
  snapshot() {
    const last = this.resp.last;
    const c = this.circ;
    const g = this.gas;
    const noise = this.difficulty.monitorNoise;
    let spo2 = this.arrest.active ? null : Math.round(clamp(this._noisy(this.monitor.spo2Lag * 100, 0.6), 40, 100));
    if (this.difficulty.artifacts && (c.map < 55 || this.drugs.norepinephrine.ce > 0.3) && this.rng() < 0.35) spo2 = null;
    const ventilated = this.ventilated;
    return {
      t: this.t,
      soapme: { S: this.soapme.S, A: this.soapme.A, P: this.soapme.P, M: this.soapme.M, E: this.soapme.E, preoxSec: Math.round(this.errorTimers._preoxSec ?? 0) },
      gastricTube: this.gastricTube,
      tasks: this._checklist().filter((c) => c.applicable).map((c) => ({ ...c, withinSec: this.scenario.completion.checklist.find((x) => x.id === c.id)?.withinSec ?? null })),
      nrs: Math.round(this.nrs),
      access: { required: this.access.required, lines: this.access.lines.map((l) => l.kind), lineNames: this.access.lines.map((l) => this._lineName(l)), capacityMlH: Math.round(this._accessCapacityMlH()), demandMlH: Math.round(this._demandMlH().total), limited: this.access.limited, pressureBag: this.access.pressureBag, pending: this.access.pending ? { kind: this.access.pending.kind, leftSec: Math.max(0, this.access.pending.doneAt - this.t) } : null, failed: this.access.attempts.filter((x) => !x.ok).length },
      scenario: { id: this.scenario.id, title: this.scenario.title },
      difficulty: { id: this.difficulty.id, name: this.difficulty.name },
      patient: { ...this.patient, pbw: +this.pbw.toFixed(1) },
      airway: this.airway,
      intubating: this.intubation.inProgress,
      arrest: this.arrest.active,
      prone: { on: this.prone.on, turning: this.t < this.prone.turningUntil },
      als: {
        cpr: this.als.cpr,
        compressing: this.als.cpr && this.t >= this.als.pauseUntil,
        quality: this.als.quality,
        arrestFor: this.arrest.active ? this.t - this.arrest.since : 0,
        ccf: this.als.arrestSec > 0 ? this.als.cprSec / Math.max(this.als.arrestSec - (this.als.stackSec ?? 0), 1) : null,
        shocks: this.als.shocks,
        algShocks: this.als.algShocks ?? 0,
        stack: this.als.stack ? { on: this.als.stack.on, n: this.als.stack.n } : null,
        adrenaline: this.als.adrenaline.length,
        lastAdrenalineAgo: this.als.adrenaline.length ? this.t - this.als.adrenaline[this.als.adrenaline.length - 1] : null,
        amiodaroneMg: this.als.amiodaroneMg,
      },
      o2Device: this.o2Device,
      fio2: this.fio2,
      settings: { ...this.settings },
      monitor: {
        hr: this._ecg().rate === null ? null : Math.round(this._noisy(this._ecg().rate, 1)),
        ecg: this._ecg(),
        spo2,
        etco2: this.capnography ? Math.round(this._etco2()) : null,
        rr: Math.round(ventilated ? this.settings.rr : this.resp.timeSinceBreath > 10 || this.arrest.active ? 0 : this._devRate() ?? this.resp.spont.rr),
        abp: this.artLine.placed ? { sys: Math.round(c.sys), dia: Math.round(c.dia), map: Math.round(c.map) } : null,
        // Pulsdruckvariation: wie am realen Monitor nur mit arterieller Kurve; aussagekräftig nur unter kontrollierter Beatmung
        // ohne Eigenatmung, Sinusrhythmus, VT ≥ 8 ml/kg (Grenzen werden mitgeliefert)
        ppv: this.artLine.placed && this.airway === 'tube' && ['VC', 'PC'].includes(this.settings.mode) && !this.arrest.active
          ? { value: Math.round(c.ppv), valid: this.paralyzed || this._spontaneousDrive() < 0.1, vtKg: +((this.settings.mode === 'VC' ? this.settings.vt * 1000 : (this.resp.last?.vtOut ?? 0) * 1000) / this.pbw).toFixed(1) }
          : null,
        nibp: this.nibp.value,
        alarms: this._monitorAlarms(),
        alarmLimits: JSON.parse(JSON.stringify(this.alarmLimits)),
        temperature: +this.met.temp.toFixed(1),
        vigilance: this._vigilance(),
      },
      ventilator: (ventilated || this.supported || (this.airway === 'tube' && this.settings.mode === 'OFF')) && last
        ? (() => {
          // NIV/PSV: Frequenz, VTe und AMV wie am Gerät aus den abgegebenen Hüben der letzten ca. 30 s
          const dl = this.supported && !(this.niv && this.settings.nivMode === 'CPAP') && this.resp.dev ? this.resp.dev.list.filter((b) => this.t - b.t < 30) : [];
          const devOk = dl.length >= 2;
          if (this.arrest.active && !ventilated) return { mode: this.settings.mode, rrMeasured: 0, ps: null, nivMode: this.niv ? this.settings.nivMode : null, leak: this.niv ? Math.round(this._nivLeak() * 100) : null, backupShare: null, rsbi: null, vte: 0, vtPerKg: 0, mv: 0, ppeak: this.settings.peep, pmean: this.settings.peep, pplat: null, peep: this.settings.peep, cdyn: null, breathDur: null };
          const durM = devOk ? dl.reduce((a, b) => a + b.dur, 0) / dl.length : last.dur;
          const vtM = devOk ? dl.slice(-3).reduce((a, b) => a + b.vtOut, 0) / Math.min(3, dl.length) : last.vtOut;
          const mvM = devOk ? (dl.reduce((a, b) => a + b.vtOut, 0) * 60) / dl.reduce((a, b) => a + b.dur, 0) : (last.vtOut * 60) / Math.max(last.dur, 0.5);
          return {
            mode: this.settings.mode,
            rrMeasured: Math.round(60 / Math.max(durM, 0.5)),
            backupShare: devOk ? Math.round((dl.filter((b) => b.timed).length / dl.length) * 100) : null,
            ps: this.supported ? (this.niv && this.settings.nivMode === 'CPAP' ? 0 : this.settings.pinsp) : null,
            nivMode: this.niv ? this.settings.nivMode : null,
            leak: this.niv ? Math.round(this._nivLeak() * 100) : null,
            // Rapid Shallow Breathing Index (f/VT, Atemzüge/min/l) bei Spontanatmung
            rsbi: !ventilated ? Math.round(60 / Math.max(last.dur, 0.5) / Math.max(last.vtOut, 0.05)) : null,
            vte: Math.round(vtM * 1000),
            vtPerKg: +((vtM * 1000) / this.pbw).toFixed(1),
            mv: +mvM.toFixed(1),
            ppeak: +last.ppeak.toFixed(1),
            pmean: +last.pmean.toFixed(1),
            pplat: last.pplatMeasured !== null ? +last.pplatMeasured.toFixed(1) : this.mechanics?.pplat !== undefined && this.t - this.mechanics.t < 120 ? +this.mechanics.pplat.toFixed(1) : null,
            peep: this.settings.peep,
            // dynamische Compliance wie am Respirator: VTe / (Ppeak − PEEP), enthält Widerstandsanteil
            cdyn: ventilated && this.settings.mode !== 'BVM' ? Math.round((last.vtOut * 1000) / Math.max(last.ppeak - this.settings.peep, 1)) : null,
            breathDur: last.dur,
          };
        })()
        : null,
      waves: this.waves,
      waveDt: DT * WAVE_EVERY,
      alarms: this._alarms(),
      mechanics: this.mechanics ? { ...this.mechanics } : null,
      holdActive: this.resp.hold ? this.resp.hold.kind : this.resp.holdRequest ? `${this.resp.holdRequest}-pending` : null,
      log: this.log,
      labs: this.labs.results,
      labsPending: this.labs.pending.length,
      infusions: this.drugs.fluids.map((f) => ({
        id: f.id,
        type: f.type,
        volumeMl: Math.round((f.volume ?? f.remaining) * 1000),
        rateMlH: Math.round(f.rate * 1000 * 60),
        remainingMl: Math.round(f.remaining * 1000),
        remainingSec: Math.round((f.remaining / Math.max(f.eff ?? f.rate, 1e-6)) * 60),
        effMlH: Math.round((f.eff ?? f.rate) * 60000),
      })),
      visible: this._visibleSigns(),
      labsPendingSec: this.labs.pending.length ? Math.max(0, Math.round(Math.min(...this.labs.pending.map((l) => l.readyAt)) - this.t)) : null,
      perfusors: Object.keys(PERFUSORS)
        .filter((id) => this.drugs[id].rate > 0)
        .map((id) => ({
          id,
          label: PERFUSORS[id].label,
          concentration: this.drugs[id].concentration ?? PERFUSORS[id].defaultConcentration,
          ...perfusorEquivalents(this.drugs[id].rate, this.patient.weightKg, this.drugs[id].concentration ?? PERFUSORS[id].defaultConcentration),
        })),
      activeTherapies: {
        opioid: +this.opioid.toFixed(2),
        naloxone: +this.drugs.naloxone.cp.toFixed(2),
        bronchodilation: +this.bronchodilation.toFixed(2),
        antipyretic: +clamp(this.drugs.antipyretic.ce, 0, 1).toFixed(2),
        norepinephrineBolus: +this.drugs.norepinephrine.bolus.toFixed(3),
        epinephrineBolus: +this.drugs.epinephrine.bolus.toFixed(3),
      },
      // "Wahrheit" für Auswertung und Entwicklung – nicht für die Lernenden anzeigen
      truth: {
        paco2: g.paco2,
        pao2: g.pao2,
        sao2: g.sao2,
        shunt: g.shunt,
        va: g.va,
        co: c.co,
        map: c.map,
        hr: c.hr,
        rap: c.rap,
        svr: c.svr,
        msfp: c.msfp,
        ppv: c.ppv,
        sv: c.sv,
        do2: g.do2,
        vo2: g.vo2,
        svo2: g.svo2,
        lactate: this.met.lactate,
        ph: this.met.ph,
        hco3: this.met.hco3,
        hb: this.p.hb,
        recruitFrac: this.resp.recruitFrac,
        compliance: this._compliance(),
        palvMax: last?.palvMax ?? null,
        peeTotal: last?.peeTotal ?? null,
        autoPeep: last?.autoPeep ?? 0,
        drivingPressure: last ? last.palvMax - last.peeTotal : null,
        fatigue: this.met.fatigue,
        vigilanceComponents: { ...this.neuro.components },
        temperature: this.met.temp,
        vo2Demand: this.met.vo2Demand,
        vco2: this.met.vco2,
        metabolicBreakdown: { ...this.met.breakdown },
        rInsp: this._rInsp(),
        rExp: this._rExp(),
        spont: this.resp.spont,
        tensionPneumothorax: this.ptx.active,
        noise,
      },
      metrics: { ...this.metrics },
      completion: this.scenario.completion
        ? {
            status: this.outcome.status,
            at: this.outcome.at,
            reason: this.outcome.reason,
            showLive: this.difficulty.showGoalsLive,
            stableFor: this.completionState.stableSince === null ? 0 : this.t - this.completionState.stableSince,
            stableSeconds: this.scenario.completion.stableSeconds,
            timeLimitSec: this.difficulty.timeLimit ? this.scenario.completion.timeLimitSec : null,
            eventsSettled: this.completionState.eventsSettled,
            criteria: this.completionState.criteria,
            errorCount: this.errors.length,
          }
        : null,
    };
  }

  debrief() {
    const m = this.metrics;
    const tg = this.scenario.targets ?? {};
    const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')} min`;
    const items = [];
    items.push({ label: `Zeit mit SpO2 < ${tg.spo2Min ?? 90} %`, value: fmt(m.spo2Below), ok: m.spo2Below < 60 });
    if (tg.spo2Max) items.push({ label: `Zeit mit SpO2 > ${tg.spo2Max + 2} %`, value: fmt(m.spo2Above), ok: m.spo2Above < 120 });
    items.push({ label: `Zeit mit MAP < ${tg.mapMin ?? 65} mmHg`, value: fmt(m.mapBelow), ok: m.mapBelow < 120 });
    if (this.intubation.intubatedAt >= 0 || m.vtHigh > 0) {
      items.push({ label: `Beatmung mit VT > ${tg.vtPerKgMax ?? 8} ml/kg PBW`, value: fmt(m.vtHigh), ok: m.vtHigh < 60 });
      items.push({ label: `Plateaudruck > ${tg.pplatMax ?? 30} cmH2O`, value: fmt(m.pplatHigh), ok: m.pplatHigh < 60 });
      items.push({ label: `Driving Pressure > ${tg.drivingPressureMax ?? 15} cmH2O`, value: fmt(m.dpHigh), ok: m.dpHigh < 60 });
      items.push({ label: `Auto-PEEP > ${tg.autoPeepMax ?? 5} cmH2O`, value: fmt(m.autoPeepHigh), ok: m.autoPeepHigh < 60 });
    }
    if (this.intubation.attempts > 0) items.push({ label: 'Intubationsversuche', value: String(this.intubation.attempts), ok: this.intubation.attempts <= 2 });
    if (this.arrest.active) items.push({ label: 'Kreislaufstillstand', value: fmt(this.arrest.since), ok: false });
    const events = this.log.filter((l) => l.type === 'event').map((l) => ({ t: l.t, text: l.text }));
    return {
      duration: fmt(m.secondsElapsed),
      outcome: { ...this.outcome },
      diagnosis: this.scenario.title,
      teaching: this.scenario.teaching ?? [],
      als: this.als.episodes
        ? {
            episodes: this.als.episodes,
            cause: this.arrest.cause ? ARREST_CAUSES[this.arrest.cause] : null,
            timeToCpr: this.als.firstCprAt !== null ? this.als.firstCprAt - this.arrestHistoryStart() : null,
            ccf: this.als.arrestSec > 0 ? Math.round((100 * this.als.cprSec) / Math.max(this.als.arrestSec - (this.als.stackSec ?? 0), 1)) : null,
            shocks: this.als.shocks,
            algShocks: this.als.algShocks ?? 0,
            stackedShocks: this.crit.arrests.length ? (this.als.stackMax ?? 0) : 0,
            inappropriateShocks: this.als.inappropriateShocks,
            adrenaline: this.als.adrenaline.map((t) => t),
            amiodaroneMg: this.als.amiodaroneMg,
            rosc: this.als.rosc.map((t) => t),
            arrestSec: Math.round(this.als.arrestSec),
          }
        : null,
      escalation: this.escalation.proneIndicatedAt !== null
        ? {
            indicated: true,
            at: this.escalation.proneIndicatedAt,
            requestedAt: this.escalation.proneRequestedAt,
            minPF: this.escalation.minPF !== null ? Math.round(this.escalation.minPF) : null,
            text: 'Schweres ARDS nach PROSEVA-Kriterien (P/F < 150 mmHg bei FiO2 ≥ 0,6, PEEP ≥ 5, VT um 6 ml/kg): Dieser Patient würde von frühzeitiger, prolongierter Bauchlage (≥ 16 h) profitieren. Konventionell ist er mit lungenprotektiver Beatmung allein nicht stabil zu oxygenieren – die Grenzen der Beatmung zu erkennen und zu eskalieren ist hier der Lernpunkt.',
          }
        : { indicated: false },
      trend: this.history.map((h) => ({ t: h.t, spo2: h.spo2, map: h.map, paco2: h.paco2 })),
      score: this.scenario.completion ? this.score() : null,
      criteria: this._evaluateCriteria(),
      errors: this.errors.map((e) => ({ ...e })),
      checklist: this._checklist(),
      items,
      events,
      actions: this.log.filter((l) => l.type === 'action'),
      critical: this._criticalAnalysis(),
      adjustedTargets: this.outcome.adjusted ?? this._evaluateCriteria().filter((c) => c.adjusted).map((c) => ({ label: c.label, originalLabel: c.adjusted.originalLabel, reason: c.adjusted.reason })),
      bestPossible: this.outcome.status === 'solved' && !this.errors.length,
      targetQuiz: this._targetQuizResult(),
      ecgs: (this.ecgs ?? []).map((e) => ({ n: e.n, t: e.t, key: e.key })),
      access: this.access.required ? { lines: this.access.lines.map((l) => ({ kind: l.kind, at: l.at, initial: !!l.initial })), attempts: this.access.attempts } : null,
      guideline: this._guidelineResult(),
      soapme: this._soapmeResult(),
      dopes: this._dopesResult(),
      alarms: { changes: this.alarmLog.changes, limits: JSON.parse(JSON.stringify(this.alarmLimits)), outside: Object.fromEntries(Object.entries(this.alarmLog.outside).map(([k, v]) => [k, Math.round(v)])), params: ALARM_PARAMS },
      coag: this.coag ? { components: { ...this.coag.components }, txaAt: this.coag.txaAt, given: { ...this.coag.given }, warming: this.coag.warming, injuryAgoMin: this.coag.injuryAgoMin } : null,
    };
  }

  /**
   * Leitliniengerechte Therapie als sekundäre Lernpunkte (ab Szenario-Mindeststufe): wirken nicht auf die akute
   * Stabilisierung im Modell, werden aber im Debriefing mit Zeitpunkt und Quelle bewertet.
   */
  /** SOAP ME vor dem ersten Intubationsversuch (Merkhilfe nach notfallguru.de). */
  _soapmeResult() {
    const a = this.soapme.atIntubation;
    if (!a) return null;
    const lbl = { S: 'Suction – Absaugung bereit', O: 'Oxygen – Präoxygenierung (≥ 2 min FiO2 ≥ 0,9 oder alveolärer PO2 ≥ 300)', A: 'Airway – Plan A-B-C', P: 'Position – Lagerung', M: 'Medication – Narkose und Katecholamin bereit', E: 'Equipment + etCO2' };
    const items = Object.keys(lbl).map((k) => ({ k, label: lbl[k], done: a[k] !== null && a[k] !== undefined }));
    return { at: a.t, items, missing: items.filter((x) => !x.done).map((x) => x.k), source: 'Merkhilfe SOAP ME (notfallguru.de, Atemwegsmanagement + Notfallnarkose)' };
  }

  /** Beatmungsnotfall: Ursache nach DOPES, Vorgehen nach HANDS (Merkhilfen nach notfallguru.de). */
  _dopesResult() {
    const v = this.ventEmerg;
    if (!v) return null;
    const c = Simulation.DOPES[v.kind];
    const lbl = { H: 'Hand: Handbeatmung FiO2 1,0 – hören, sehen, fühlen', A: 'Absaugen (ggf. Magensonde)', N: 'Neueinstellung/Prüfung Beatmungsgerät', D: 'Diagnostik (Sono, BGA)', S: 'Sedierung (Bolus)' };
    const steps = Object.keys(lbl).map((k) => ({ k, label: lbl[k], rel: v.steps[k] !== undefined ? v.steps[k] - v.at : null }));
    const fix = { dislocation: 'Reintubation (Tubuslage mit Kapnographie bestätigen)', obstruction: 'Absaugen', patient: 'Entlastung des Pneumothorax', equipment: 'Gerät prüfen (Druckgasversorgung) – bis dahin Handbeatmung', stomach: 'Magensonde', pressing: 'Sedierungsbolus und Sedierung fortführen (Perfusor war leer)' };
    return { letter: c.letter, cause: c.label, at: v.at, resolvedAt: v.resolvedAt, minSpo2: v.minSpo2 ?? null, fix: fix[v.kind], steps, source: 'Merkhilfen DOPES/HANDS (notfallguru.de, Beatmungsnotfall)' };
  }

  _guidelineResult() {
    const g = this.scenario.guideline;
    if (!g || this.difficulty.id < (g.minLevel ?? 99)) return null;
    const mm = (t) => `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}`;
    const acts = this.log.filter((l) => (l.type === 'action' || l.type === 'exam') && l.data?.action);
    const firstAct = (pred) => acts.find((l) => pred(l.data.action))?.t ?? null;
    const abgs = this.labs.results.filter((l) => l.kind !== 'coag');
    const kg = this.patient.weightKg;
    const crystMl = acts.filter((l) => l.data.action.type === 'fluid' && (l.data.action.fluid ?? 'crystalloid') === 'crystalloid' && l.t <= 10800).reduce((a, l) => a + Number(l.data.action.volumeMl ?? 0), 0);
    const ev = {
      lactate: () => ({ at: abgs[0]?.drawnAt ?? null }),
      lactateRepeat: () => { const l0 = abgs[0]?.values.lactate; if (l0 === undefined) return { na: false, at: null, note: 'erste Messung fehlt' }; if (l0 <= 2) return { na: true, note: `Laktat initial ${l0} mmol/l` }; return { at: abgs[1]?.drawnAt ?? null, note: `Laktat initial ${l0} mmol/l` }; },
      cultures: () => { const abx = firstAct((a) => a.type === 'med' && ['piptaz_iv', 'meropenem_iv'].includes(a.id)); const bc = this.bloodCulturesAt ?? null; return { at: bc, bad: bc !== null && abx !== null && bc > abx, note: bc !== null && abx !== null && bc > abx ? 'nach Antibiotikagabe abgenommen' : '' }; },
      antibiotics: () => ({ at: firstAct((a) => a.type === 'med' && ['piptaz_iv', 'meropenem_iv'].includes(a.id)) }),
      fluids30: () => { const ind = this.history.some((h) => h.t < 900 && (h.map < 65 || h.lactate >= 4)); const at = firstAct((a) => a.type === 'fluid' && (a.fluid ?? 'crystalloid') === 'crystalloid'); return { na: !ind, at, note: `${Math.round(crystMl)} ml in 3 h = ${(crystMl / kg).toFixed(0)} ml/kg (Leitlinie: mindestens 30 ml/kg = ${30 * kg} ml)` }; },
      vasopressor: () => { const ind = this.history.some((h) => h.map < 65 && h.t > 600); return { na: !ind, at: firstAct((a) => (a.type === 'infusion' && a.id === 'norepinephrine' && [a.rateUgKgMin, a.rateMlH, a.rate].some((x) => Number(x) > 0)) || (a.type === 'med' && a.id === 'norepinephrine_push')) }; },
      steroid: () => ({ at: firstAct((a) => a.type === 'med' && ['prednisolone_iv', 'hydrocortisone_iv'].includes(a.id)) }),
      bronchodilator: () => ({ at: firstAct((a) => a.type === 'nebulize' || (a.type === 'med' && ['salbutamol_neb', 'combo_neb', 'ipratropium_neb'].includes(a.id))) }),
      noHyperoxia: () => { const hi = this.history.filter((h) => h.spo2 > 96).length * (this.history.length > 1 ? this.history[1].t - this.history[0].t : 10); return { at: hi <= 300 ? 0 : null, note: `SpO2 > 96 % für ${mm(hi)} min` }; },
      aspirin: () => ({ at: firstAct((a) => a.type === 'med' && a.id === 'aspirin_iv') }),
      heparin: () => {
        // ESC 2023 (doi:10.1093/eurheartj/ehad191), Dosistabelle: UFH 70–100 IE/kg i. v. als Bolus
        const l = acts.find((x) => x.data.action?.type === 'med' && x.data.action.id === 'heparin_iv');
        if (!l) return { at: null };
        const ie = Number(l.data.action.dose ?? drugById('heparin_iv').std), perKg = ie / this.patient.weightKg, lo = 70 * this.patient.weightKg, hi = 100 * this.patient.weightKg;
        const ok = perKg >= 70 - 1e-6 && perKg <= 100 + 1e-6;
        return { at: l.t, bad: !ok, note: `${Math.round(ie)} IE = ${Math.round(perKg)} IE/kg${ok ? '' : ` – ESC 2023: 70–100 IE/kg (hier ${Math.round(lo / 500) * 500}–${Math.round(hi / 500) * 500} IE)`}` };
      },
      pci: () => ({ at: this.consults?.pci ?? null }),
      ecg12: () => ({ at: (this.ecgs ?? []).find((e) => this.als.rosc.length && e.t >= this.als.rosc[0])?.t ?? null }),
    };
    return {
      title: g.title, source: g.source, note: g.note,
      items: g.items.map((it) => {
        const r = ev[it.check]?.() ?? { at: null };
        const ref = it.from === 'rosc' ? this.als.rosc[0] ?? null : 0;
        if (it.from === 'rosc' && ref === null) return { id: it.id, label: it.label, status: 'na', note: 'kein ROSC' };
        if (r.na) return { id: it.id, label: it.label, status: 'na', note: r.note ?? '' };
        const at = r.at;
        const status = at === null ? 'missing' : r.bad ? 'wrong' : it.withinSec !== undefined && at - ref > it.withinSec ? 'late' : 'done';
        return { id: it.id, label: it.label, status, at, rel: at === null ? null : at - ref, note: r.note ?? '' };
      }),
    };
  }

  /** Eigene Zielwerte (ab Szenario-Mindeststufe): Liste der abgefragten Parameter mit Leitlinienwert und Quelle. */
  _targetQuiz() {
    const tq = this.scenario.targetQuiz;
    if (!tq || this.difficulty.id < (tq.minLevel ?? 99)) return [];
    return tq.items;
  }

  /** Vergleich: eigene Zielwerte ↔ Leitlinie, dazu der erreichte Wert am Ende. */
  _targetQuizResult() {
    const items = this._targetQuiz();
    if (!items.length) return null;
    const own = this.learnerTargets?.values ?? {};
    const near = (a, b, tol) => a !== null && a !== undefined && b !== null && b !== undefined && Math.abs(a - b) <= tol + 1e-9;
    return {
      setAt: this.learnerTargets?.at ?? null,
      citations: this.scenario.targetQuiz.citations ?? [],
      items: items.map((q) => {
        const o = own[q.id] ?? null;
        let verdict = 'missing';
        if (o) {
          const okMin = q.ref.min === undefined || (q.accept?.min ? o.min !== null && o.min >= q.accept.min[0] - 1e-9 && o.min <= q.accept.min[1] + 1e-9 : near(o.min, q.ref.min, q.tol ?? 0));
          const okMax = q.ref.max === undefined || (q.accept?.max ? o.max !== null && o.max >= q.accept.max[0] - 1e-9 && o.max <= q.accept.max[1] + 1e-9 : near(o.max, q.ref.max, q.tol ?? 0));
          verdict = okMin && okMax ? 'ok' : 'off';
        }
        const v = this._metric(q.metric);
        const val = typeof v === 'number' ? +v.toFixed(q.dec ?? 1) : null;
        const inOwn = !q.threshold && o && val !== null ? (o.min === null || val >= o.min) && (o.max === null || val <= o.max) : null;
        return { id: q.id, label: q.label, unit: q.unit, own: o, ref: q.ref, refText: q.refText, source: q.source, note: q.note, verdict, value: val, inOwn };
      }),
    };
  }

  /**
   * Aufschlüsselung kritischer Ereignisse für das Debriefing: Auslöser, Verlauf mit Modellwerten, erkennbare
   * Warnzeichen, eigene Reaktion und Lernpunkt. Texte sind didaktische Zusammenfassungen des Modells.
   */
  _criticalAnalysis() {
    const H = this.history;
    const mm = (t) => `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}`;
    const at = (t) => H.reduce((b, h) => (Math.abs(h.t - t) < Math.abs(b.t - t) ? h : b), H[0] ?? { t: 0 });
    const between = (a, b) => H.filter((h) => h.t >= a && h.t <= b);
    const firstAfter = (a, b, f) => between(a, b).find(f);
    const r0 = (x) => Math.round(x);
    const exams = (region, a, b) => this.log.filter((l) => l.type === 'exam' && l.data?.action?.region === region && l.t >= a && l.t <= b).map((l) => l.t);
    const acts = (pred, a, b) => this.log.filter((l) => l.type === 'action' && l.t >= a && l.t <= b && l.data?.action && pred(l.data.action));
    const side = this.p.ptxSide ?? 'rechts';
    const out = [];
    const end = this.t;

    // 1) Spannungspneumothorax
    for (const p of this.crit.ptx) {
      const arr = this.crit.arrests.find((a) => a.t >= p.t && a.cause === 'tension');
      const stop = p.decompressAt ?? arr?.t ?? end;
      const chain = [];
      if (p.ctx.kind === 'barotrauma') {
        const c = p.ctx;
        const set = c.mode === 'VC' ? `VC, VT ${r0((c.vt < 5 ? c.vt * 1000 : c.vt))} ml, AF ${c.rr}, Ti ${c.ti} s, PEEP ${c.peep}` : `${c.mode}, Pinsp ${c.pinsp}, AF ${c.rr}, Ti ${c.ti} s, PEEP ${c.peep}`;
        chain.push(`${mm(p.t - c.seconds)}–${mm(p.t)}: Beatmung ${set}. Bei AF ${c.rr} bleibt pro Atemzug nur ca. ${(60 / c.rr - c.ti).toFixed(1)} s Exspiration – zu kurz für die obstruktive Lunge. Die Luft staut sich (dynamische Überblähung): intrinsischer PEEP ${c.autoPeep.toFixed(0)} cmH2O, Alveolardruck ${r0(c.palv)} cmH2O.`);
        chain.push(`${mm(p.t)}: Die überdehnte Lunge reißt ein – Spannungspneumothorax ${side} (Barotrauma).`);
      } else if (p.ctx.kind === 'trauma') chain.push(`${mm(p.t)}: Spannungspneumothorax ${side} als Verletzungsfolge.`);
      else chain.push(`${mm(p.t)}: Spannungspneumothorax ${side} (vom Trainer ausgelöst).`);
      const h0 = at(p.t), h2 = at(Math.min(p.t + 120, stop));
      chain.push(`Der Druck im Thorax steigt, das Blut kommt nicht mehr zum Herzen zurück: MAP ${r0(h0.map)} → ${r0(h2.map)} mmHg, HF ${r0(h0.hr)} → ${r0(h2.hr)}/min innerhalb von ${mm(Math.min(120, stop - p.t))} min.`);
      if (p.decompressAt !== null) chain.push(`${mm(p.decompressAt)}: Entlastung – ${mm(p.decompressAt - p.t)} min nach Beginn.`);
      if (arr) chain.push(`${mm(arr.t)}: Kreislaufstillstand (PEA) – ${mm(arr.t - p.t)} min nach Beginn, ohne Entlastung.`);
      const ex = exams('B', p.t, stop);
      const signs = [
        `Untersuchung Atmung (B): Seitendifferenz – Atemgeräusch ${side} aufgehoben, hypersonorer Klopfschall, asymmetrische Thoraxbewegung${p.ctx.kind === 'barotrauma' ? ', Hautemphysem' : ''}; spät Trachealverlagerung.`,
        'Untersuchung Kreislauf (C): gestaute Halsvenen, Tachykardie, fallender Blutdruck.',
        ...(p.ctx.kind === 'barotrauma' ? ['Beatmung: Spitzendruck steigt sprunghaft, VTe und etCO2 fallen.'] : []),
      ];
      const own = ex.length ? `Atmung untersucht um ${ex.map(mm).join(', ')} – der Befund war dort sichtbar.` : 'Die Atmung (B) wurde nach Beginn nicht untersucht – dort stand der Befund.';
      const lesson = p.ctx.kind === 'barotrauma'
        ? 'Obstruktive Lunge beatmen: niedrige Frequenz (ca. 10–14/min), kurze Inspiration, lange Exspiration (I:E 1:3 bis 1:4), intrinsischen PEEP mit dem Exspirationshalt messen. Ein erhöhter PaCO2 wird toleriert (Ziel ist der Ausgangswert des Patienten, nicht 40 mmHg). Bei plötzlichem Druckanstieg und Kreislaufeinbruch unter Beatmung an den Spannungspneu denken und sofort entlasten.'
        : 'Der Spannungspneumothorax ist eine klinische Diagnose: Atemgeräusch, Klopfschall, Halsvenen und Kreislauf genügen. Sofort entlasten, nicht auf Bildgebung warten.';
      out.push({ t: p.t, title: `Spannungspneumothorax ${side}`, chain, signs, own, lesson });
    }

    // 2) Fehlgeschlagene Intubation mit Desaturierung
    for (const tf of this.crit.failedIntubations) {
      const w = between(tf, tf + 240);
      if (!w.length) continue;
      const min = w.reduce((b, h) => (h.spo2 < b.spo2 ? h : b), w[0]);
      if (min.spo2 >= 90) continue;
      const bvm = acts((a) => a.type === 'setVentilator' && ['BVM', 'NIV'].includes(a.mode), tf, min.t);
      const retry = acts((a) => a.type === 'intubate', tf, tf + 600)[0];
      out.push({
        t: tf,
        title: 'Misslungener Intubationsversuch mit Sättigungsabfall',
        chain: [`${mm(tf)}: Intubationsversuch erfolglos. Der Patient ist relaxiert und atmet nicht – Sauerstoff kommt nur, wenn jemand beatmet.`,
          `Der Sauerstoffspeicher der Lunge reicht nur begrenzt; danach fällt die Sättigung auf dem steilen Teil der Bindungskurve sehr schnell: tiefster Wert SpO2 ${r0(min.spo2)} % um ${mm(min.t)}.`],
        signs: ['Meldung „Intubationsversuch erfolglos“', 'SpO2 bleibt erst stabil und fällt dann innerhalb von 1–2 min stark ab'],
        own: bvm.length ? `Zwischenbeatmung begonnen um ${mm(bvm[0].t)}.` : `Keine Masken- oder NIV-Beatmung zwischen den Versuchen${retry ? ` (nächster Versuch ${mm(retry.t)})` : ''}.`,
        lesson: 'Nach einem misslungenen Versuch sofort oxygenieren (Beutel-Maske mit PEEP, ggf. Larynxmaske), erst dann erneut versuchen. Gut präoxygenieren und Versuchsanzahl begrenzen.',
      });
    }

    // 3) Kreislaufabfall nach Narkoseeinleitung
    const hyp = ['propofol', 'ketamine', 'etomidate', 'midazolam', 'thiopental', 'esketamine'];
    for (const l of acts((a) => a.type === 'drug' && hyp.includes(a.id), 0, end)) {
      // Nur die ersten 3 min nach Gabe; überlagernde Ursachen (Spannungspneu, Stillstand, Fehlintubation) ausschließen
      const before = at(l.t - 10), w = between(l.t, l.t + 180);
      const confound = this.crit.ptx.some((p) => p.t > l.t - 60 && p.t < l.t + 180) || this.crit.arrests.some((a) => a.t > l.t && a.t < l.t + 180) || w.some((h) => h.spo2 < 80);
      if (!w.length || confound) continue;
      const min = w.reduce((b, h) => (h.map < b.map ? h : b), w[0]);
      if (!(min.map < 55 || min.map < before.map * 0.7)) continue;
      const vaso = acts((a) => (a.type === 'bolus' || a.type === 'infusion') && /nor|epi|akrinor|cafedrin|phenyl/i.test(a.id ?? ''), l.t - 120, min.t);
      out.push({
        t: l.t,
        title: 'Blutdruckabfall nach Narkoseeinleitung',
        chain: [`${mm(l.t)}: ${l.text.replace(/\.$/, '')}.`, `Das Hypnotikum senkt Gefäßtonus und Sympathikusaktivität; dazu kommen Überdruckbeatmung (weniger venöser Rückstrom) und ggf. Volumenmangel. MAP ${r0(before.map)} → ${r0(min.map)} mmHg um ${mm(min.t)}.`],
        signs: ['Ausgangslage vorher: Schockindex, Tachykardie, Volumenstatus, Sepsis/Blutung'],
        own: vaso.length ? `Vasopressor gegeben um ${mm(vaso[0].t)}.` : 'Kein Vasopressor vor oder unmittelbar nach der Einleitung.',
        lesson: 'Bei instabilem Kreislauf: kreislaufschonendes Hypnotikum in reduzierter Dosis, Vasopressor vorbereitet bzw. laufend, Volumen nach Bedarf, Beatmung nach Intubation mit moderatem Druck beginnen.',
      });
    }

    // 4) Ventilatorisches Versagen ohne Atemwegssicherung (Hyperkapnie)
    {
      const spont = H.filter((h) => !h.tube && !h.arrest);
      if (spont.length > 6) {
        let minI = 0, onset = null;
        for (let i = 0; i < spont.length; i++) {
          if (spont[i].paco2 < spont[minI].paco2) minI = i;
          if (spont[i].paco2 - spont[minI].paco2 >= 15 && spont[i].ph < 7.25) { onset = { lo: spont[minI], hi: spont[i] }; break; }
        }
        if (onset) {
          const lo = onset.lo, last = spont[spont.length - 1];
          const peakVe = Math.max(...between(lo.t, last.t).map((h) => h.ve ?? 0));
          const hiFio2 = between(lo.t, last.t).filter((h) => h.fio2 >= 0.5 && h.spo2 > 96).length * 10;
          const chain = [`Ab ${mm(lo.t)} steigt der PaCO2 trotz Therapie: ${r0(lo.paco2)} → ${r0(onset.hi.paco2)} mmHg um ${mm(onset.hi.t)} (pH ${onset.hi.ph.toFixed(2)})${last.t > onset.hi.t ? `, zuletzt ${r0(last.paco2)} mmHg (pH ${last.ph.toFixed(2)})` : ''}.`,
            `Ursache: Die Atemmuskulatur erschöpft sich. Atemzüge werden flacher, ein immer größerer Teil ist Totraum – die alveoläre Ventilation sinkt von ${lo.va.toFixed(1)} auf ${last.va.toFixed(1)} l/min${peakVe > 0 && last.ve !== null ? ` (Atemminutenvolumen ${peakVe.toFixed(1)} → ${last.ve.toFixed(1)} l/min)` : ''}. Steigendes CO2 dämpft zusätzlich Atemantrieb und Bewusstsein (CO2-Narkose).`];
          if (hiFio2 >= 120) chain.push(`Die Sättigung lag dabei ${mm(hiFio2)} min über 96 % bei FiO2 ≥ 0,5: Sie zeigte eine gute Oxygenierung, sagt aber nichts über die Ventilation. Bei COPD verstärkt hoher Sauerstoff die Hyperkapnie zusätzlich.`);
          const intub = this.intubation.intubatedAt;
          out.push({
            t: lo.t,
            title: last.niv || H.some((h) => h.niv) ? 'Ventilatorisches Versagen unter NIV' : 'Ventilatorisches Versagen (Hyperkapnie)',
            chain,
            signs: ['PaCO2 steigt und pH fällt in der BGA', 'Atemfrequenz und Atemzugvolumen (VTe am NIV-Gerät) fallen, Atemminutenvolumen sinkt', 'Vigilanz nimmt ab (Vigilanzprüfung, Neurologie D)', 'Paradoxe Bauchatmung als Erschöpfungszeichen'],
            own: intub >= 0 ? `Intubiert um ${mm(intub)}.` : 'Keine Intubation trotz steigendem PaCO2.',
            lesson: 'NIV-Erfolg an PaCO2, pH, Atemmuster und Vigilanz messen, nicht an der Sättigung. Bessern sich pH und PaCO2 nicht oder verschlechtern sich Vigilanz, Atemzugvolumen und Atemminutenvolumen (Alarme am NIV-Gerät): NIV-Versagen erkennen und rechtzeitig intubieren. Bei Bewusstlosigkeit bis dahin Atemweg freihalten (Esmarch, Guedel). Sauerstoff bei COPD auf SpO2 88–92 % titrieren.',
          });
        }
      }
    }

    // 5) Kreislaufstillstand
    for (const a of this.crit.arrests) {
      if (a.trainer) continue;
      const v = a.v, lab = ARREST_CAUSES[a.cause];
      const chain = [`${mm(a.t)}: ${RHYTHMS[a.rhythm]}. Werte unmittelbar davor: SaO2 ${r0(v.sao2 * 100)} %, MAP ${r0(v.map)} mmHg, pH ${v.ph.toFixed(2)}, PaCO2 ${r0(v.paco2)} mmHg${v.autoPeep > 3 ? `, intrinsischer PEEP ${v.autoPeep.toFixed(0)} cmH2O` : ''}.`];
      const ago = between(Math.max(0, a.t - 900), a.t);
      if (a.cause === 'tension') chain.push('Auslöser: Spannungspneumothorax (siehe dort).');
      else if (a.cause === 'hypoxia') {
        const ok90 = [...ago].reverse().find((h) => h.spo2 >= 90), lo80 = firstAfter(ok90?.t ?? 0, a.t, (h) => h.spo2 < 80);
        chain.push(`Auslöser: Sauerstoffmangel. SpO2 ≥ 90 % bis ${ok90 ? mm(ok90.t) : '–'}${lo80 ? `, unter 80 % ab ${mm(lo80.t)}` : ''}; Sauerstoffmangel des Herzmuskels führt zu Bradykardie und Stillstand.`);
        const coma = [...ago].reverse().find((h) => h.paco2 > 90 && h.spo2 >= 90);
        if (coma && !v.tube) chain.push(`Vorausgegangen: hyperkapnisches Koma (um ${mm(coma.t)} PaCO2 ${r0(coma.paco2)} mmHg, pH ${coma.ph.toFixed(2)} bei noch guter Sättigung). Atemantrieb und Schutzreflexe erlöschen, die oberen Atemwege verlegen sich – erst dann fällt die Sättigung.`);
        if (v.va < 1) chain.push(`Die alveoläre Ventilation war praktisch null (${v.va.toFixed(1)} l/min): Apnoe, Atemwegsverlegung bzw. nur Totraumventilation.`);
      } else if (a.cause === 'hypercapnia') chain.push(`Auslöser: Hypoventilation mit schwerer respiratorischer Azidose (PaCO2 ${r0(v.paco2)} mmHg, pH ${v.ph.toFixed(2)}) – siehe „Ventilatorisches Versagen“.`);
      else if (a.cause === 'hyperinflation') chain.push(`Auslöser: dynamische Überblähung – der hohe intrinsische PEEP drückt auf Herz und Hohlvenen, der venöse Rückstrom bricht ein. Sofortmaßnahme: Beatmung kurz diskonnektieren, Thorax ausatmen lassen, danach mit niedriger Frequenz weiter.`);
      else if (a.cause === 'hypovolemia') chain.push('Auslöser: zu wenig zirkulierendes Blutvolumen (Blutung/Volumenmangel) – das Herz kann nicht mehr füllen.');
      else if (a.cause === 'vasoplegia') chain.push('Auslöser: ausgeprägte Gefäßweitstellung (distributiver Schock) trotz Therapie.');
      else if (a.cause === 'acidosis') chain.push('Auslöser: schwere metabolische Azidose – Herz und Gefäße sprechen kaum noch auf Katecholamine an.');
      else chain.push('Auslöser: Kreislaufversagen aus mehreren Faktoren ohne führende Einzelursache.');
      const warn = [];
      const f = (pred, txt) => { const h = ago.find(pred); if (h) warn.push({ t: h.t, s: `${mm(h.t)}: ${txt(h)}` }); };
      f((h) => h.map < 65, (h) => `MAP unter 65 mmHg (${r0(h.map)})`);
      f((h) => h.hr > 120, (h) => `Herzfrequenz über 120/min (${r0(h.hr)})`);
      f((h) => h.spo2 < 90, (h) => `SpO2 unter 90 % (${r0(h.spo2)})`);
      f((h) => h.ph < 7.2, (h) => `pH unter 7,20 (${h.ph.toFixed(2)})`);
      f((h) => h.autoPeep > 8 && h.tube, (h) => `intrinsischer PEEP über 8 cmH2O (${h.autoPeep.toFixed(0)})`);
      out.push({
        t: a.t,
        title: `Kreislaufstillstand – Ursache im Modell: ${lab}`,
        chain,
        signs: warn.length ? warn.sort((x, y) => x.t - y.t).map((w) => w.s) : ['Keine Warnwerte in den 15 min davor erfasst'],
        own: this.als.firstCprAt !== undefined && this.als.firstCprAt !== null && this.als.firstCprAt >= a.t ? `Herzdruckmassage nach ${r0(this.als.firstCprAt - a.t)} s.` : 'Keine Herzdruckmassage erfasst.',
        lesson: 'Reversible Ursachen (4 H / HITS) gezielt suchen und behandeln; die Warnzeichen oben zeigen, wo der Verlauf noch abzufangen gewesen wäre.',
      });
    }
    // 7) Gefäßzugang (ab Stufe 3)
    if (this.access.required) {
      const failedPvk = this.access.attempts.filter((x) => x.kind === 'pvk' && !x.ok);
      const first = this.access.lines.find((l) => !l.initial);
      const hadInitial = this.access.lines.some((l) => l.initial);
      const blocked = this.log.filter((l) => l.type === 'warning' && /^Kein Gefäßzugang/.test(l.text));
      if (!hadInitial && (failedPvk.length >= 2 || (first && first.at > 300) || (!first && blocked.length))) {
        const chain = this.access.attempts.map((x) => `${mm(x.at)}: ${ACCESS_KINDS[x.kind].name} – ${x.ok ? 'erfolgreich' : 'frustran'}${x.shock ? ' (im Schock)' : ''}`);
        if (blocked.length) chain.push(`${blocked.length}× wurde eine i.v.-Maßnahme ohne Zugang versucht (zuerst ${mm(blocked[0].t)}).`);
        out.push({
          t: this.access.attempts[0]?.at ?? 0,
          title: first ? `Gefäßzugang verzögert (erst nach ${mm(first.at)} min)` : 'Kein Gefäßzugang etabliert',
          chain,
          signs: ['Schock: zentralisiert, periphere Venen kollabiert – periphere Punktion gelingt oft nicht', 'Jede Minute ohne Zugang verzögert Volumen, Blutprodukte und Medikamente'],
          own: `${failedPvk.length} frustrane periphere Punktion(en); ${this.access.attempts.some((x) => x.kind === 'io') ? 'i.o.-Zugang versucht' : 'kein i.o.-Zugang versucht'}.`,
          lesson: 'Im Schock nach erfolglosen peripheren Versuchen früh auf den intraossären Zugang wechseln (gelingt schnell und zuverlässig). Ein ZVK dauert für die Akutphase zu lange; er kommt später für Katecholamine und Monitoring.',
        });
      }
    }
    // 6) Atemweg nach ROSC: Intubation nur bei fortbestehendem Koma bzw. unzureichender Atmung nötig
    this.crit.roscs.forEach((r) => {
      if (r.tube) return; // schon während der Reanimation intubiert: keine Entscheidung nach ROSC
      const next = this.crit.arrests.find((a) => a.t > r.t)?.t ?? end;
      const ib = this.intubation.intubatedAt;
      const intubAfter = ib >= r.t && ib <= next ? ib : null;
      const wake = r.wakeAt !== null && r.wakeAt <= next ? r.wakeAt - r.t : null;
      const doseTxt = `Stillstand mit ca. ${r0(r.dose)} s effektiver Ischämiezeit (No-Flow + ½ CPR-Zeit)`;
      if (wake !== null && wake <= 300) {
        const chain = [`${mm(r.t)}: ROSC nach ${doseTxt}.`, `${mm(r.wakeAt)}: wieder wach (GCS ≥ 13) – ${r0(wake)} s nach ROSC. Nach kurzem Stillstand erholt sich das Gehirn rasch; Schutzreflexe und Spontanatmung kehren zurück.`];
        if (intubAfter !== null) chain.push(`${mm(intubAfter)}: Intubation${intubAfter >= r.wakeAt ? ' – zu diesem Zeitpunkt war der Patient bereits wieder wach' : ' – während der Patient bereits aufwachte'}.`);
        out.push({
          t: r.t, positive: intubAfter === null,
          title: intubAfter === null ? 'Nach ROSC rasch wach – keine Intubation nötig (richtig entschieden)' : 'Intubation nach ROSC vermutlich nicht notwendig',
          chain,
          signs: ['Vigilanz nach ROSC wiederholt prüfen (Neurologie D): Augenöffnen, Ansprache, Abwehr', 'Suffiziente Spontanatmung: Atemfrequenz, SpO2 unter O2, etCO2/BGA', 'Schutzreflexe: Husten, Schlucken, kein Schnarchen/Stridor'],
          own: intubAfter === null ? 'Keine Intubation – Atemweg mit O2-Gabe und Überwachung geführt.' : `Intubiert um ${mm(intubAfter)}.`,
          lesson: 'Nach kurzem Stillstand mit rascher Wiederkehr des Bewusstseins ist eine Intubation meist nicht nötig: O2 nach SpO2 titrieren (Ziel 94–98 %), engmaschig überwachen, Ursache behandeln (z. B. ACS → Koronarangiographie). Eine Narkoseeinleitung bringt hier eher Risiken – Blutdruckabfall beim noch „gestunnten“ Herzen, Verzögerung der Diagnostik. Intubieren, wenn der Patient komatös bleibt (GCS ≤ 8), die Atmung unzureichend ist oder der Atemweg gefährdet ist.',
        });
      } else if (intubAfter === null && next - r.t >= 300) {
        out.push({
          t: r.t,
          title: 'Fortbestehendes Koma nach ROSC ohne Atemwegssicherung',
          chain: [`${mm(r.t)}: ROSC nach ${doseTxt}.`, `Auch ${Math.round(Math.min(next - r.t, 600) / 60)} min später kein Erwachen (GCS < 13) – Hinweis auf hypoxisch-ischämische Hirnschädigung.`],
          signs: ['Keine Reaktion auf Ansprache, Schmerzreiz', 'Schnarchende Atmung, Atemwegsverlegung', 'Aspirationsgefahr bei fehlenden Schutzreflexen'],
          own: 'Keine Intubation.',
          lesson: 'Bleibt der Patient nach ROSC komatös, gehören Atemwegssicherung und kontrollierte Beatmung (Normoxie, Normokapnie) zur Postreanimationsbehandlung.',
        });
      }
    });
    return out.sort((x, y) => x.t - y.t);
  }
}

export function createSimulation(scenarioId, level = 1, options = {}) {
  return new Simulation(scenarioId, level, options);
}
