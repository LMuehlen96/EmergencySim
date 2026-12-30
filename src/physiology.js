// Physiologische Grundgleichungen – reine Funktionen ohne Zustand.
// Jede Gleichung ist in docs/MODELL.md mit Quelle bzw. als Annahme gekennzeichnet.

export const CMH2O_TO_MMHG = 0.7356;
export const P_ATM = 760; // mmHg, Meereshöhe
export const P_H2O = 47; // mmHg, Wasserdampfdruck bei 37 °C

export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const lerp = (a, b, t) => a + (b - a) * t;

/** Predicted body weight nach ARDSNet (kg). */
export function predictedBodyWeight(sex, heightCm) {
  const base = sex === 'f' ? 45.5 : 50;
  return base + 0.91 * (heightCm - 152.4);
}

/** Halbsättigungsdruck unter Standardbedingungen (pH 7,40, 37 °C), mmHg. */
export const P50_STD = 26.9;

/**
 * Halbsättigungsdruck bei abweichendem pH (Bohr-Effekt).
 * Bohr-Koeffizient d log P50 / d pH = −0,48 (Severinghaus, J Appl Physiol 1966;21:1108–1116).
 * Azidose verschiebt die Kurve nach rechts: P50 steigt, die Sättigung bei gleichem PO2 fällt.
 * `dpgLog` verschiebt log P50 zusätzlich – negativ nach links. Damit lässt sich ein erniedrigtes
 * 2,3-Diphosphoglycerat abbilden (z. B. bei der diabetischen Ketoazidose).
 */
export function p50(ph, dpgLog = 0) {
  return P50_STD * Math.pow(10, -0.48 * (ph - 7.4) + dpgLog);
}

/**
 * O2-Sättigung aus PO2 (mmHg), Severinghaus 1979.
 * Ohne `ph` gilt die Standardkurve. Mit `ph` wird der PO2 vor dem Einsetzen auf
 * Standardbedingungen umgerechnet (Methode des virtuellen PO2 nach Siggaard-Andersen):
 * PO2virt = PO2 · P50std / P50(pH).
 */
export function satFromPO2(po2, ph, dpgLog = 0) {
  const shift = ph === undefined ? 1 : P50_STD / p50(ph, dpgLog);
  const p = Math.max(po2 * shift, 0.1);
  return 1 / (23400 / (p * p * p + 150 * p) + 1);
}

/** O2-Gehalt (ml O2/dl Blut). */
export function o2Content(po2, hb, ph, dpgLog = 0) {
  return 1.34 * hb * satFromPO2(po2, ph, dpgLog) + 0.003 * po2;
}

/** Inverse von o2Content per Bisektion (monoton steigend). */
export function po2FromContent(content, hb, ph, dpgLog = 0) {
  let lo = 0.1;
  let hi = 700;
  if (content <= o2Content(lo, hb, ph, dpgLog)) return lo;
  if (content >= o2Content(hi, hb, ph, dpgLog)) return hi;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (o2Content(mid, hb, ph, dpgLog) < content) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Inspiratorischer O2-Partialdruck. */
export function pio2(fio2) {
  return fio2 * (P_ATM - P_H2O);
}

/**
 * Arterielle Oxygenierung aus alveolärem PO2, Shunt und Low-V/Q-Anteil.
 * Mischungsmodell mit drei Kompartimenten: normal belüftet, Low-V/Q, Shunt (V/Q = 0).
 * VO2 in ml/min, CO in l/min, Hb in g/dl.
 */
export function solveOxygenation({ pao2Alv, shunt, lowVQ, lowVQFactor, hb, co, vo2, ph, dpgLog = 0 }) {
  const coSafe = Math.max(co, 0.3);
  const avDiff = vo2 / (10 * coSafe); // ml/dl
  const ccNormal = o2Content(pao2Alv, hb, ph, dpgLog);
  let cv = ccNormal - avDiff - 1;
  let ca = ccNormal;
  for (let i = 0; i < 40; i++) {
    const pvo2 = po2FromContent(Math.max(cv, 0.5), hb, ph, dpgLog);
    const pLow = pvo2 + (pao2Alv - pvo2) * lowVQFactor;
    const ccLow = o2Content(Math.max(pLow, pvo2), hb, ph, dpgLog);
    const fNormal = Math.max(0, 1 - shunt - lowVQ);
    const caNew = fNormal * ccNormal + lowVQ * ccLow + shunt * cv;
    ca = 0.5 * ca + 0.5 * caNew;
    cv = ca - avDiff;
  }
  const pao2 = po2FromContent(Math.max(ca, 0.5), hb, ph, dpgLog);
  const pvo2 = po2FromContent(Math.max(cv, 0.5), hb, ph, dpgLog);
  return {
    pao2,
    sao2: satFromPO2(pao2, ph, dpgLog),
    cao2: ca,
    cvo2: Math.max(cv, 0),
    pvo2,
    svo2: satFromPO2(pvo2, ph, dpgLog),
    p50: ph === undefined ? P50_STD : p50(ph, dpgLog),
  };
}

/** Henderson-Hasselbalch (pH aus HCO3- in mmol/l und PaCO2 in mmHg). */
export function phFrom(hco3, paco2) {
  return 6.1 + Math.log10(Math.max(hco3, 1) / (0.0307 * Math.max(paco2, 5)));
}

/** Basenüberschuss, vereinfachte Van-Slyke-Gleichung. */
export function baseExcess(hco3, ph) {
  return 0.93 * (hco3 - 24.4 + 14.8 * (ph - 7.4));
}

/**
 * Herz-Kreislauf-Gleichgewicht nach Guyton: Schnittpunkt von venösem Rückstrom
 * und Herzfunktionskurve. Liefert RAP (mmHg) und Herzzeitvolumen (l/min).
 */
export function solveCirculation({ msfp, rvr, hr, svMax, contractility, pit, pHalf }) {
  const heartCO = (rap) => {
    const ptm = Math.max(rap - pit, 0);
    const hrPenalty = hr > 120 ? clamp(1 - (hr - 120) / 150, 0.4, 1) : 1;
    return (hr * svMax * contractility * hrPenalty * ptm) / (ptm + pHalf);
  };
  // Venenkollaps: unterhalb RAP 0 steigt der Rückstrom nicht weiter (Plateau der Rückstromkurve nach Guyton)
  const venousReturn = (rap) => (msfp - Math.max(rap, 0)) / rvr;
  let lo = Math.min(pit, msfp) - 20;
  let hi = msfp;
  if (venousReturn(hi) - heartCO(hi) > 0) hi = msfp + 1;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (venousReturn(mid) - heartCO(mid) > 0) lo = mid;
    else hi = mid;
  }
  const rap = (lo + hi) / 2;
  const co = Math.max(heartCO(rap), 0);
  return { rap, co, sv: hr > 0 ? co / hr : 0 };
}

/** Emax-Dosis-Wirkungs-Funktion. */
export function emax(dose, ec50) {
  return dose <= 0 ? 0 : dose / (dose + ec50);
}

/** Deterministischer Zufallsgenerator (mulberry32) für reproduzierbare Läufe. */
export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gaussian(rng) {
  const u = Math.max(rng(), 1e-9);
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
