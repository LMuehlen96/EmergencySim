// Schwierigkeitsstufen. Gleiches Szenario, aber:
//  severity      0..1  – interpoliert die Krankheitsparameter des Szenarios (leicht → schwer)
//  progression   Faktor – Tempo der spontanen Verschlechterung
//  reserve       Faktor – Kompensationsfähigkeit (Barorezeptor, Atemreserve)
//  labDelaySec   Laufzeit der BGA (Point of Care)
//  monitorNoise  Rauschen der Monitorwerte
//  artifacts     SpO2-Signalverlust bei schlechter Perfusion
//  hints         Hinweise im Verlauf ein/aus
//  intubation    Dauer eines Intubationsversuchs (Apnoezeit) und Fehlschlagwahrscheinlichkeit
//  minEventLevel Szenario-Ereignisse mit level <= dieser Stufe werden aktiv (siehe scenarios.js)

export const DIFFICULTY_LEVELS = {
  1: {
    id: 1,
    timeLimit: false, // Zeitlimit des Szenarios aktiv (nur höhere Stufen)
    errorTolerance: 1.5, // Faktor auf die Zeitfenster der Fehlererkennung
    showGoalsLive: true, // Zielstatus live anzeigen oder erst im Debriefing
    name: 'Einsteiger',
    description: 'Mildes Krankheitsbild, langsamer Verlauf, viel Reserve, Hinweise aktiv.',
    severity: 0,
    progression: 0.5,
    reserve: 1.0,
    labDelaySec: 90,
    monitorNoise: 0.3,
    artifacts: false,
    hints: true,
    intubation: { durationSec: 30, failProbability: 0 },
  },
  2: {
    id: 2,
    timeLimit: false, // Zeitlimit des Szenarios aktiv (nur höhere Stufen)
    errorTolerance: 1.0, // Faktor auf die Zeitfenster der Fehlererkennung
    showGoalsLive: true, // Zielstatus live anzeigen oder erst im Debriefing
    name: 'Fortgeschritten',
    description: 'Mittelschwer, realistisches Tempo, Hinweise aktiv, erste Komplikationen.',
    severity: 0.35,
    progression: 1.0,
    reserve: 0.85,
    labDelaySec: 120,
    monitorNoise: 0.6,
    artifacts: false,
    hints: true,
    intubation: { durationSec: 40, failProbability: 0.1 },
  },
  3: {
    id: 3,
    timeLimit: true, // Zeitlimit des Szenarios aktiv (nur höhere Stufen)
    errorTolerance: 0.75, // Faktor auf die Zeitfenster der Fehlererkennung
    showGoalsLive: false, // Zielstatus live anzeigen oder erst im Debriefing
    name: 'Erfahren',
    description: 'Schwer, schnellerer Verlauf, geringere Reserve, keine Hinweise, Messartefakte.',
    severity: 0.7,
    progression: 1.4,
    reserve: 0.65,
    labDelaySec: 180,
    monitorNoise: 1.0,
    artifacts: true,
    hints: false,
    intubation: { durationSec: 50, failProbability: 0.2 },
  },
  4: {
    id: 4,
    timeLimit: true, // Zeitlimit des Szenarios aktiv (nur höhere Stufen)
    errorTolerance: 0.5, // Faktor auf die Zeitfenster der Fehlererkennung
    showGoalsLive: false, // Zielstatus live anzeigen oder erst im Debriefing
    name: 'Experte',
    description: 'Maximale Schwere, schneller Verlauf, kaum Reserve, zusätzliche Komplikationen, schwieriger Atemweg.',
    severity: 1.0,
    progression: 2.0,
    reserve: 0.45,
    labDelaySec: 240,
    monitorNoise: 1.3,
    artifacts: true,
    hints: false,
    intubation: { durationSec: 60, failProbability: 0.35 },
  },
};

export function getDifficulty(level) {
  const d = DIFFICULTY_LEVELS[level];
  if (!d) throw new Error(`Unbekannte Schwierigkeitsstufe: ${level}`);
  return d;
}
