// 12-Kanal-EKG: synthetische Ableitungen aus Herzvektoren (Lehrmodell, kein diagnostisches EKG).
// Jede Welle (P, q, R, S, ST, T, U) ist ein räumlicher Vektor (x = links, y = kaudal, z = anterior), der auf die
// Ableitungsachsen projiziert wird; Zeitverlauf als Gauß-Kurven. Befundmuster (STEMI, P pulmonale, Lagetyp,
// Niedervoltage, Kaliumeffekte …) kommen aus der Szenario-Konfiguration `ecg12` und aus dem Modellzustand.
// Alle Amplituden/Zeiten sind Kalibrierung zur Darstellung typischer Lehrbefunde.

export const ECG_LEADS = ['I', 'II', 'III', 'aVR', 'aVL', 'aVF', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6'];

const rad = (d) => (d * Math.PI) / 180;
// Frontalebene: Winkel nach Cabrera-Konvention (0° = I nach links, +90° = aVF nach kaudal)
const FRONT = { I: 0, II: 60, III: 120, aVR: -150, aVL: -30, aVF: 90 };
// Brustwand: Richtung in der Horizontalebene (x links, z anterior), leicht kaudal
const PRECORD = { V1: [-0.35, 0.94], V2: [-0.05, 1], V3: [0.35, 0.94], V4: [0.68, 0.73], V5: [0.9, 0.42], V6: [1, 0.05] };

function leadVector(lead) {
  if (lead in FRONT) { const a = rad(FRONT[lead]); return [Math.cos(a), Math.sin(a), 0, 1]; }
  const [x, z] = PRECORD[lead];
  return [x, 0.15, z, 1.6]; // Brustwandableitungen: größere Amplituden (Nähe zum Herzen)
}

const dot = (v, l) => (v[0] * l[0] + v[1] * l[1] + v[2] * l[2]) * l[3];

// Frontalen Anteil eines Vektors um `deg` drehen (Lagetyp)
function rotFront(v, deg) {
  const a = rad(deg), c = Math.cos(a), s = Math.sin(a);
  return [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]];
}

/** Aus Spezifikation (Engine) die Komponenten eines Schlags je Ableitung berechnen. */
export function beatModel(spec) {
  const f = spec.features ?? {};
  const volt = f.lowVoltage ? 0.55 : 1;
  const axisShift = (f.axisDeg ?? 50) - 50; // normaler QRS-Hauptvektor ca. +50°
  const rot = (v) => rotFront(v, axisShift);
  const pAmp = f.pPulmonale ? 0.28 : 0.13;
  const k = spec.k ?? 4.2;
  const tScale = (k > 5.5 ? 1 + (k - 5.5) * 0.9 : 1) * (k < 3.6 ? 0.6 : 1) * (f.hyperacuteT ? 1.6 : 1);
  const tWidth = k > 5.5 ? 0.6 : 1;
  const uAmp = k < 3.6 ? 0.06 + (3.6 - k) * 0.08 : 0.02;
  const qrsW = (spec.qrs ?? 0.09) / 0.09;
  const comp = {
    P: { v: rotFront([0.55, 0.75, f.pPulmonale ? 0.25 : 0.1], f.pPulmonale ? 20 : 0), a: pAmp },
    q: { v: rot([-0.5, 0.1, 0.85]), a: 0.12 * volt },
    R: { v: rot([0.85, 0.55, -0.45]), a: 1.25 * volt * (f.poorRProgression ? 0.8 : 1) },
    S: { v: rot([-0.25, -0.35, -0.9]), a: 0.55 * volt },
    T: { v: rot([0.65, 0.45, 0.35]), a: 0.3 * tScale * volt },
    U: { v: [0.5, 0.4, 0.6], a: uAmp },
    ST: { v: f.st?.vector ?? [0, 0, 0], a: f.st?.mV ?? 0 },
    J: { v: [0.6, 0.5, 0.4], a: spec.temp !== undefined && spec.temp < 32.5 ? (32.5 - spec.temp) * 0.12 : 0 },
  };
  return ECG_LEADS.map((lead) => {
    const l = leadVector(lead);
    const amp = Object.fromEntries(Object.entries(comp).map(([kk, c]) => [kk, dot(c.v, l) * c.a]));
    return { lead, amp, qrsW, tWidth };
  });
}

const g = (t, mu, sd) => Math.exp(-0.5 * ((t - mu) / sd) ** 2);

/** Spannung (mV) einer Ableitung zur Zeit t innerhalb eines Schlags (t ab P-Beginn). */
function beatVoltage(m, t, spec) {
  const pr = spec.pr ?? 0.16, qt = spec.qt ?? 0.38, w = m.qrsW;
  const a = m.amp;
  const q0 = pr; // QRS-Beginn
  let v = a.P * g(t, 0.05, 0.022);
  v += a.q * g(t, q0 + 0.012 * w, 0.006 * w);
  v += a.R * g(t, q0 + 0.035 * w, 0.011 * w);
  v += a.S * g(t, q0 + 0.06 * w, 0.01 * w);
  v += a.J * g(t, q0 + 0.09 * w, 0.012);
  // ST-Strecke: Plateau zwischen J-Punkt und T-Gipfel
  const j = q0 + 0.085 * w, tPeak = q0 + qt * 0.72;
  if (t > j - 0.01 && t < tPeak + 0.06) v += a.ST * Math.min(1, Math.max(0, (t - (j - 0.01)) / 0.02)) * Math.min(1, Math.max(0, (tPeak + 0.06 - t) / 0.08));
  v += a.T * g(t, tPeak, 0.045 * m.tWidth);
  v += a.U * g(t, q0 + qt + 0.09, 0.035);
  return v;
}

/** Deterministischer Zufall für Rauschen/Kammerflimmern (gleiche Kurve bei gleichem Seed). */
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

/**
 * Spannungsverlauf einer Ableitung über `dur` Sekunden ab `t0` (Abtastrate `fs`).
 * Rhythmen: SR/ST (Sinus), VF, pVT, ASY, PEA (organisiert, langsam).
 */
export function leadSignal(spec, lead, t0, dur, fs = 250) {
  const model = beatModel(spec).find((x) => x.lead === lead);
  const n = Math.round(dur * fs), out = new Float32Array(n);
  const r = rng((spec.seed ?? 1) * 31 + ECG_LEADS.indexOf(lead) * 7);
  const lv = leadVector(lead);
  const rhythm = spec.rhythm;
  if (rhythm === 'VF') {
    // Überlagerung unregelmäßiger Schwingungen 4–7 Hz, Amplitude aus der Engine (Spitze-Spitze)
    const pp = spec.vfPP ?? 1.2, ph = [r() * 6, r() * 6, r() * 6], fr = [4.3 + r(), 5.6 + r(), 6.4 + r()];
    for (let i = 0; i < n; i++) { const t = t0 + i / fs; out[i] = (pp / 2.4) * (Math.sin(2 * Math.PI * fr[0] * t + ph[0]) + 0.7 * Math.sin(2 * Math.PI * fr[1] * t + ph[1]) * Math.sin(0.7 * t) + 0.4 * Math.sin(2 * Math.PI * fr[2] * t + ph[2])) * (0.6 + 0.4 * Math.abs(lv[0] + lv[2])); }
    return out;
  }
  if (rhythm === 'ASY') { for (let i = 0; i < n; i++) out[i] = 0.02 * Math.sin(i / fs * 1.3) + (r() - 0.5) * 0.02; return out; }
  const rate = rhythm === 'pVT' ? 190 : Math.max(20, spec.hr ?? 75);
  const rr = 60 / rate;
  for (let i = 0; i < n; i++) {
    const t = t0 + i / fs;
    const tb = ((t % rr) + rr) % rr;
    if (rhythm === 'pVT') {
      // breite, monomorphe Komplexe ohne P-Wellen
      out[i] = 1.4 * (lv[0] * 0.8 - lv[2] * 0.6) * Math.sin(2 * Math.PI * tb / rr) * (lead in FRONT ? 1 : 1.3);
    } else {
      // Vorschlag vorheriger Schlag (T/U-Welle reicht bei hoher Frequenz in den nächsten Schlag)
      out[i] = beatVoltage(model, tb, spec) + (tb < 0.2 ? beatVoltage(model, tb + rr, spec) : 0);
      if (rhythm === 'PEA') out[i] *= 0.7;
    }
    out[i] += (r() - 0.5) * 0.015; // geringes Rauschen
  }
  return out;
}

/**
 * Standard-12-Kanal-Ausdruck als SVG: 3 × 4 Ableitungen à 2,5 s plus Rhythmusstreifen II über 10 s,
 * 25 mm/s, 10 mm/mV, Millimeterraster.
 */
export function renderEcg12Svg(spec, opts = {}) {
  const mm = opts.pxPerMm ?? 4;
  const W = 250, rowH = 37.5, H = 4 * rowH + 12; // in mm
  const x0 = 0, y0 = 12;
  const px = (v) => +(v * mm).toFixed(2);
  let grid = '';
  for (let x = 0; x <= W; x += 1) grid += `<line x1="${px(x)}" y1="${px(y0)}" x2="${px(x)}" y2="${px(H)}" class="${x % 5 ? 'gmin' : 'gmaj'}"/>`;
  for (let y = y0; y <= H + 0.01; y += 1) grid += `<line x1="0" y1="${px(y)}" x2="${px(W)}" y2="${px(y)}" class="${Math.round(y - y0) % 5 ? 'gmin' : 'gmaj'}"/>`;
  const layout = [['I', 'aVR', 'V1', 'V4'], ['II', 'aVL', 'V2', 'V5'], ['III', 'aVF', 'V3', 'V6']];
  const fs = 250;
  const path = (sig, xStart, yBase) => {
    let d = '';
    for (let i = 0; i < sig.length; i++) { const x = xStart + (i / fs) * 25, y = yBase - sig[i] * 10; d += `${i ? 'L' : 'M'}${px(x)},${px(y)}`; }
    return `<path d="${d}" class="trace"/>`;
  };
  // Eichzacke 1 mV
  const cal = (yBase) => `<path d="M0,${px(yBase)} L${px(1)},${px(yBase)} L${px(1)},${px(yBase - 10)} L${px(4)},${px(yBase - 10)} L${px(4)},${px(yBase)} L${px(5)},${px(yBase)}" class="trace"/>`;
  let traces = '';
  layout.forEach((row, ri) => {
    const yBase = y0 + rowH * ri + rowH * 0.6;
    traces += cal(yBase);
    row.forEach((lead, ci) => {
      const tStart = ci * 2.5;
      const sig = leadSignal(spec, lead, tStart, 2.5, fs);
      const xs = 5 + ci * 61.25;
      traces += path(sig, xs, yBase);
      traces += `<text x="${px(xs + 1)}" y="${px(yBase - 12)}" class="lbl">${lead}</text>`;
      if (ci) traces += `<line x1="${px(xs)}" y1="${px(yBase - 3)}" x2="${px(xs)}" y2="${px(yBase + 3)}" class="sep"/>`;
    });
  });
  const yR = y0 + rowH * 3 + rowH * 0.6;
  traces += cal(yR) + path(leadSignal(spec, 'II', 0, 9.8, fs), 5, yR) + `<text x="${px(6)}" y="${px(yR - 12)}" class="lbl">II</text>`;
  const hdr = opts.header ?? '';
  return `<svg xmlns="http://www.w3.org/2000/svg" class="ecg12" viewBox="0 0 ${px(W)} ${px(H)}" width="${px(W)}" height="${px(H)}">
<style>.gmin{stroke:#f6c9c9;stroke-width:0.5}.gmaj{stroke:#ec9a9a;stroke-width:1}.trace{fill:none;stroke:#111;stroke-width:1.3;stroke-linejoin:round}.lbl{font:bold ${px(3)}px sans-serif;fill:#111}.sep{stroke:#111;stroke-width:1}.hdr{font:${px(2.8)}px sans-serif;fill:#111}</style>
<rect width="100%" height="100%" fill="#fff"/>${grid}
<text x="${px(1)}" y="${px(4)}" class="hdr">${hdr}</text><text x="${px(1)}" y="${px(8.5)}" class="hdr">25 mm/s · 10 mm/mV · Simulation – kein Patienten-EKG</text>
${traces}</svg>`;
}
