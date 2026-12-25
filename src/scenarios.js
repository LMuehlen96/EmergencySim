// Szenarien. Parameter als [leicht, schwer] werden je nach Schwierigkeitsstufe interpoliert.
// Einheiten: Compliance l/cmH2O, Resistance cmH2O/(l/s), Volumina l, VO2/VCO2 ml/min,
// Hb g/dl, HCO3 mmol/l, Laktat mmol/l, Laktatbildung mmol/l/min, Kapillarleck l/h, Blutung l/min.
// Alle Zahlen sind Lehr-Kalibrierungen (siehe docs/MODELL.md) und keine klinischen Referenzen.

export const BASE_PARAMS = {
  complianceOpen: 0.08,
  recruitable: 0,
  pClose50: 5,
  openingOffset: 15,
  rInsp: 3,
  rExp: 3,
  frc: 2.5,
  // Zusätzliche Verschiebung von log P50 (negativ = Linksverschiebung, höhere Sauerstoffaffinität),
  // für ein verändertes 2,3-Diphosphoglycerat. 0 = nur der pH wirkt (Bohr-Effekt).
  dpgLogShift: 0,
  shuntFixed: 0.03,
  shuntRecruitable: 0,
  lowVQ: 0.05,
  lowVQFactor: 0.7,
  vdAlvFrac: 0.05,
  etco2VdShare: 1, // Anteil des alveolären Totraums, der als PaCO2−etCO2-Differenz sichtbar wird
  o2VdSensitivity: 0,
  vco2: 200,
  vo2: 250,
  hb: 14,
  hco3Base: 24,
  lactate0: 1.0,
  lactateProduction: 0,
  svrFactor: 1,
  contractility: 1,
  stressedVolume: 1.0,
  capillaryLeak: 0,
  bleeding: 0,
  veMax: 40,
  hrExtra: 0,
  temperature: 37.0,
  paco2Initial: 40,
  co2Setpoint: 40,
  rrBase: 12,
  fluidLungSensitivity: 0,
  rReversible: 0,
  crackles: false, // Auskultationsbefund feinblasige Rasselgeräusche (Pneumonie/ARDS)
  pimax: 90, // maximaler Inspirationsdruck in cmH2O (Kalibrierung; gesunde Erwachsene ca. 80–120)
  ptxSide: 'rechts', // Seite eines (Spannungs-)Pneumothorax für den Untersuchungsbefund
  pCrit: 0, // kritischer Verschlussdruck der kleinen Atemwege (exspiratorische Flusslimitierung, „Wasserfall“)
  hrStress: 0,
  stressMet: 0,
  encephalopathy: 0,

  // --- Rhythmusmodul (Vorhofflimmern mit schneller Überleitung). Nur aktiv bei rhythmModel: true;
  // sonst bleibt der Rhythmus wie bisher Sinus bzw. Sinustachykardie und alle Werte sind wirkungslos.
  rhythmModel: false,
  rhythm0: 'sinus', // 'sinus' oder 'af'
  hrMax: 175, // obere Grenze der Kammerfrequenz (Vorhofflimmern mit schneller Überleitung geht darüber)
  // Verlust des Vorhofbeitrags zur Kammerfüllung bei Vorhofflimmern (Anteil des Schlagvolumens).
  // MODELLANNAHME: Die Größenordnung (etwa 15–20 % beim gesunden, mehr beim steifen Ventrikel) ist
  // Lehrbuchwissen ohne eigene geprüfte Quelle im Projekt und deshalb als [M] gekennzeichnet.
  afAtrialLoss: 0.15,
  // Streubreite der RR-Abstände (Variationskoeffizient) bei der Bezugsfrequenz 120/min.
  afRrCv: 0.30,
  // --- Lungenödemmodul (hydrostatisch). Nur aktiv bei edemaModel: true; sonst bleiben Shunt und
  // Compliance fest wie bisher. Zustandsgröße ist der linksatriale Füllungsdruck (lap, mmHg) und
  // daraus das Lungenwasser (0..1, dimensionslos).
  edemaModel: false,
  lap0: 10, // linksatrialer Druck zu Beginn (mmHg)
  lapThreshold: 18, // ab hier übersteigt die Filtration den Lymphabfluss (Starling; Lehrkalibrierung)
  lapPerLiter: 6, // Anstieg je Liter zugeführtem Kristalloid (mmHg/l)
  lapPerRate: 0, // Anstieg je 10/min Kammerfrequenz über hrRef (mmHg) – kurze Diastole, unvollständige Entleerung
  hrRef: 100, // Ausgangsfrequenz, auf die sich lapPerRate bezieht
  cArt: 1.6, // arterielle Compliance in ml/mmHg (kleiner = steifere Gefäße = größere Blutdruckamplitude)
  peepAfterloadRelief: 0, // Zunahme der effektiven Kontraktilität je cmH2O Überdruck (nur insuffizienter Ventrikel)
  hrExtraSinus: null, // Frequenzantrieb nach erfolgreicher Kardioversion (null = unverändert)
  lapNitrate: 0, // maximale Senkung durch Nitrat (mmHg)
  lapDiuretic: 0, // maximale Senkung durch ein Schleifendiuretikum (mmHg)
  edemaGain: 0.02, // Bildung des Lungenwassers je mmHg über der Schwelle und Minute
  edemaClear: 0.04, // Abfluss je Minute (Anteil des vorhandenen Wassers)
  water0: 0, // Lungenwasser zu Beginn
  shuntDry: 0.03, // Shunt ohne Ödem
  shuntPerWater: 0.45, // zusätzlicher Shunt bei vollem Lungenwasser
  complianceDry: 0.08, // Compliance ohne Ödem (l/cmH2O)
  compliancePerWater: 0.5, // relativer Complianceverlust bei vollem Lungenwasser

  // --- Stoffwechselmodul (Ketoazidose). Nur aktiv bei metabolicModel: true; sonst sind alle Werte wirkungslos
  // und die Säure-Basen-Rechnung läuft wie bisher über hco3Base und Laktat.
  metabolicModel: false,
  ketones0: 0, // β-Hydroxybutyrat zu Fallbeginn, mmol/l
  glucose0: 5.0, // Glukose zu Fallbeginn, mmol/l
  na0: 140, // Natrium (gemessen) zu Fallbeginn, mmol/l
  cl0: 104, // Chlorid zu Fallbeginn, mmol/l
  k0: 4.1, // Kalium ohne pH-Verschiebung, mmol/l (gemessenes Kalium = k0 + 0,15 je 0,1 pH-Einheit unter 7,40)
  agBase: 10, // Eigenanionen der Anionenlücke (Fenves/Emmett 2021: Ausgangswert 10, Normbereich 8–12)
  ketoAGPerKetone: 3.0, // Anionenlücke je mmol/l β-OHB (Kalibrierung; gemessen wird nur β-OHB, Acetoacetat zählt zur Lücke mit)
  ketoProduction: 0, // Ketonbildung ohne Insulin, mmol/l/min
  ketoClearance: 0, // Ketonabbau bei 0,1 U/kg/h Insulin, mmol/l/min
  glucoseProduction: 0, // Glukoseanstieg ohne Insulin, mmol/l/min
  glucoseClearance: 0, // Glukoseabfall bei 0,1 U/kg/h Insulin, mmol/l/min
  insulinKShift: 0, // Kaliumverschiebung nach intrazellulär bei 0,1 U/kg/h, mmol/l/min
  co2SetpointOffset: 0, // Versatz des CO2-Sollwerts gegenüber dem nach Winter erwarteten PaCO2, mmHg
};

export const SCENARIOS = {
  sepsis_ards: {
    id: 'sepsis_ards',
    title: 'Pneumogene Sepsis mit ARDS',
    caseTitle: 'Fieber, Atemnot und Hypotonie', // neutrale Bezeichnung ohne Diagnose (Stufe 3–4)
    teaching: [ // Kernaussagen fürs Debriefing – fachlich zu prüfen
      'Septischer Schock: frühe Volumengabe und Vasopressor (Noradrenalin) mit MAP-Ziel ≥ 65 mmHg.',
      'Nicht jedes ARDS muss intubiert werden: Bei leichter bis mittlerer Oxygenierungsstörung kann NIV genügen. Versagenszeichen sind u. a. VTe > 9,5 ml/kg PBW bei P/F ≤ 200, hohe Atemfrequenz, zunehmende Erschöpfung oder Vigilanzminderung – dann nicht verzögert intubieren.',
      'Narkoseeinleitung beim hypotensiven, hypoxämischen Patienten ist eine Hochrisikophase: Präoxygenierung (z. B. NIV), Kreislauf vorher stabilisieren, kreislaufschonende Induktion, Vasopressor bereit.',
      'Lungenprotektive Beatmung: VT 6 ml/kg PBW, Pplat ≤ 30 cmH2O, Driving Pressure möglichst ≤ 15 cmH2O.',
      'PEEP wirkt zweischneidig: Rekrutierung verbessert die Oxygenierung, senkt aber venösen Rückstrom und HZV – besonders bei Hypovolämie.',
      'Bei schwerem ARDS (P/F < 150) wäre Bauchlage indiziert – in diesem Prototyp noch nicht modelliert.',
    ],
    summary:
      '62-jähriger Patient mit Pneumonie, zunehmender Atemnot, Hypotonie und Hypoxämie trotz O2-Gabe.',
    // Fokus und Lernziele nur für Trainer-Fenster und Debriefing (verraten sonst den Lösungsweg)
    focus: 'Stabilisierung. Atemunterstützung nur so viel wie nötig: O2, NIV oder Intubation je nach Verlauf; falls beatmet, lungenprotektiv.',
    patient: { sex: 'm', heightCm: 178, weightKg: 85, age: 62 },
    vignette: {
      setting: 'Zentrale Notaufnahme, Übergabe durch den Rettungsdienst',
      text: [
        '62-jähriger Mann, seit vier Tagen Husten mit gelblichem Auswurf und Fieber bis 39 °C, seit heute Morgen zunehmende Luftnot. Die Ehefrau berichtet, er sei „seit Mittag irgendwie neben der Spur“.',
        'Vorerkrankungen: arterielle Hypertonie, Diabetes mellitus Typ 2. Hausmedikation: Ramipril, Metformin. Keine Allergien bekannt.',
        'Befund bei Übergabe: Patient wach, aber verlangsamt; Tachypnoe mit Einsatz der Atemhilfsmuskulatur, warme Haut, rechtsbasal feinblasige Rasselgeräusche. Der Rettungsdienst hat O2 über Nasenbrille begonnen und einen peripheren Zugang gelegt. Aktuelle Vitalparameter: siehe Monitor.',
      ],
    },
    initial: { o2Device: 'nasal4' },
    sono: {
      lung: ['Lunge beidseits: Lungengleiten vorhanden, multiple B-Linien (konfluierend), subpleurale Konsolidierungen dorsobasal'],
      lvNote: 'bei septischer Kardiomyopathie Funktion wiederholt beurteilen',
    },
    lytes: { na: 133, k: 4.8 }, // Elektrolyte zu Fallbeginn (Falldesign)
    ecg12: { features: { axisDeg: 50 }, key: 'keine ischämietypischen Veränderungen' },
    guideline: {
      minLevel: 3,
      title: 'Hour-1-Bundle (Surviving Sepsis Campaign)',
      source: 'Levy MM, Evans LE, Rhodes A. The Surviving Sepsis Campaign Bundle: 2018 Update. Crit Care Med 2018;46:997–1000 / Intensive Care Med 2018;44:925–928',
      note: 'Start der Zeitzählung: Fallbeginn (Erkennen der Sepsis). Die SSC-Leitlinie 2021 empfiehlt die Antibiotikagabe beim septischen Schock innerhalb von 1 h und schlägt mindestens 30 ml/kg Kristalloid in den ersten 3 h vor (schwache Empfehlung).',
      items: [
        { id: 'lac', label: 'Laktat gemessen', check: 'lactate', withinSec: 3600 },
        { id: 'lac2', label: 'Laktat erneut gemessen, wenn initial > 2 mmol/l', check: 'lactateRepeat' },
        { id: 'bc', label: 'Blutkulturen vor Antibiotikagabe', check: 'cultures', withinSec: 3600 },
        { id: 'abx', label: 'Breitspektrum-Antibiotikum', check: 'antibiotics', withinSec: 3600 },
        { id: 'fl', label: 'Zügig 30 ml/kg Kristalloid bei Hypotonie oder Laktat ≥ 4 mmol/l (Beginn)', check: 'fluids30', withinSec: 3600 },
        { id: 'vp', label: 'Vasopressor bei Hypotonie während/nach Volumengabe (Ziel-MAP ≥ 65 mmHg)', check: 'vasopressor', withinSec: 3600 },
      ],
    },
    pain: { nrs0: 3, where: 'atemabhängig rechter Thorax' },
    params: {
      crackles: true,
      complianceOpen: [0.045, 0.03],
      recruitable: [0.45, 0.3],
      pClose50: [8, 12],
      shuntFixed: [0.08, 0.12],
      shuntRecruitable: [0.2, 0.26],
      lowVQ: [0.15, 0.2],
      lowVQFactor: [0.5, 0.4],
      vdAlvFrac: [0.15, 0.25],
      rInsp: [4, 6],
      rExp: [5, 8],
      frc: [1.6, 1.2],
      vco2: [240, 280],
      vo2: [300, 340],
      hb: [12.5, 11],
      hco3Base: [22, 20],
      lactate0: [2.5, 4.5],
      lactateProduction: [0.02, 0.06],
      svrFactor: [0.55, 0.5],
      contractility: [0.95, 0.8],
      stressedVolume: [0.85, 0.7],
      capillaryLeak: [0.1, 0.25],
      veMax: [24, 16],
      fluidLungSensitivity: [0.01, 0.025],
      rReversible: 0.1,
      hrStress: 8,
      stressMet: [0.05, 0.08],
      encephalopathy: [0.08, 0.18],
      hrExtra: [15, 25],
      temperature: [38.6, 39.4],
      paco2Initial: [33, 31],
    },
    progression: {
      // Änderung pro Minute bei Progressionsfaktor 1, jeweils mit Grenze
      shuntRecruitable: { perMin: 0.002, limit: 0.42 },
      svrFactor: { perMin: -0.004, limit: 0.35 },
    },
    events: [
      {
        id: 'tube_obstruction',
        minLevel: 4,
        trigger: { type: 'afterIntubation', minutes: 6 },
        title: 'Sekretverlegung des Tubus',
        effect: { rAdd: 14 },
        resolvedBy: 'suction',
      },
    ],
    targets: { spo2Min: 88, mapMin: 65, vtPerKgMax: 8, pplatMax: 30, drivingPressureMax: 15 },
    targetQuiz: {
      minLevel: 3,
      items: [
        { id: 'map', label: 'MAP-Ziel im septischen Schock (mindestens)', unit: 'mmHg', metric: 'map', alarm: 'map', ref: { min: 65 }, tol: 0, dec: 0, refText: '≥ 65 mmHg', source: 'Surviving Sepsis Campaign 2021' },
        { id: 'vt', label: 'Tidalvolumen bei ARDS (höchstens)', unit: 'ml/kg PBW', metric: 'vtPerKg', ref: { max: 6 }, accept: { max: [6, 6.5] }, refText: '6 ml/kg PBW (Bereich 4–8)', source: 'Lungenprotektive Beatmung (ARDSNet; ATS/ESICM/SCCM 2017)' },
        { id: 'pplat', label: 'Plateaudruck (höchstens)', unit: 'cmH2O', metric: 'pplat', ref: { max: 30 }, tol: 0, dec: 0, refText: '≤ 30 cmH2O', source: 'ATS/ESICM/SCCM 2017' },
        { id: 'dp', label: 'Driving Pressure (höchstens)', unit: 'cmH2O', metric: 'drivingPressure', ref: { max: 15 }, tol: 0, dec: 0, refText: '≤ 15 cmH2O (anzustreben)', source: 'Amato et al., NEJM 2015 (Beobachtungsdaten)' },
      ],
    },
    completion: {
      stableSeconds: 300,
      timeLimitSec: 5400, // 90 min, nur Stufe 3–4
      criteria: [
        { id: 'airway', label: 'Atmung stabil – spontan (O2/NIV) ohne Versagenszeichen oder intubiert', hint: 'Versagenszeichen: AF > 30, VTe > 9,5 ml/kg PBW bei P/F ≤ 200, zunehmende Erschöpfung, GCS < 13, SpO2 < 88 %', metric: 'respStable', equals: true },
        { id: 'spo2', label: 'SpO2 ≥ 88 %', metric: 'spo2', min: 88,
          byLevel: { 4: { when: 'proneNonResponder', min: 84, label: 'SpO2 ≥ 84 % (refraktäre Hypoxämie)', reason: 'Trotz FiO2 1,0, angepasstem PEEP, lungenprotektiver Beatmung und Bauchlage bessert sich die Oxygenierung bei diesem Patienten nicht (Bauchlage-Non-Responder). Mehr ist mit den im Simulator verfügbaren Maßnahmen nicht erreichbar; das Ziel wurde deshalb abgesenkt.' } } },
        { id: 'map', label: 'MAP ≥ 65 mmHg', metric: 'map', min: 65 },
        { id: 'vt', label: 'VT ≤ 8 ml/kg PBW', metric: 'vtPerKg', max: 8 },
        { id: 'pplat', label: 'Pplat ≤ 30 cmH2O', metric: 'pplat', max: 30 },
        { id: 'dp', label: 'Driving Pressure ≤ 15 cmH2O', metric: 'drivingPressure', max: 15 },
        { id: 'lactate', label: 'Laktat nicht mehr steigend (≥ 10 % Clearance, Plateau) oder < 2 mmol/l', metric: 'lactateImproving', equals: true },
      ],
      checklist: [
        { id: 'abg', label: 'BGA abgenommen', action: 'abg' },
        { id: 'fluid', label: 'Volumengabe', action: 'fluid' },
        { id: 'vaso', label: 'Vasopressor (Perfusor oder Push-dose)', action: ['infusion', 'bolus'] },
        { id: 'art', label: 'Arterielle Druckmessung', action: 'arterialLine' },
        { id: 'abx', label: 'Breitspektrum-Antibiose (innerhalb 1 h)', action: 'med', ids: ['piptaz_iv', 'meropenem_iv'], withinSec: 3600 },
        { id: 'resp', label: 'Atemunterstützung (NIV oder Intubation), weil die Basistherapie nicht stabilisiert hat', action: ['setVentilator', 'intubate'], anyMode: ['NIV', 'VC', 'PC', 'BVM'], onlyIfIndication: 'respSupport' },
        { id: 'preox', label: 'Präoxygenierung vor Intubation (nur wenn intubiert)', action: 'setVentilator', mode: 'NIV', onlyIfIntubated: true },
        { id: 'prone', label: 'Indikation zur Bauchlage erkannt (nur bei schwerem ARDS)', action: 'requestProne', onlyIfIndication: 'prone' },
      ],
      criticalErrors: ['intubationWithoutPreox', 'paralysisWithoutHypnosis', 'apneaUnventilated', 'severeHypoxemia', 'sustainedHypotension', 'injuriousVentilation', 'delayedIntubation'],
    },
    goals: [
      'Hypoxämie und Schock erkennen und priorisieren',
      'Atemunterstützung nach Verlauf wählen: so wenig wie möglich, so viel wie nötig (O2 → NIV → Intubation); bei Intubation Kreislauf bei der Einleitung stabilisieren',
      'Lungenprotektive Beatmung: VT 6 ml/kg PBW, Pplat ≤ 30, Driving Pressure ≤ 15 cmH2O',
      'PEEP-Wirkung auf Oxygenierung und Kreislauf verstehen',
    ],
  },

  copd_hypercapnia: {
    dopes: 'stomach', // Beatmungsnotfall auf Stufe 4 (DOPES/HANDS), 6 min nach Intubation
    id: 'copd_hypercapnia',
    title: 'COPD-Exazerbation mit hyperkapnischem Versagen',
    caseTitle: 'Zunehmende Atemnot und Somnolenz', // neutrale Bezeichnung ohne Diagnose (Stufe 3–4)
    teaching: [ // Kernaussagen fürs Debriefing – fachlich zu prüfen
      'Zielsättigung 88–92 % bei Hyperkapnie-Risiko; unnötig hohe FiO2 kann die Hyperkapnie verstärken.',
      'NIV ist Erstlinientherapie der akuten hyperkapnischen Exazerbation mit respiratorischer Azidose.',
      'Intrinsischer PEEP bei Flusslimitierung: EPAP unterhalb des Verschlussdrucks senkt die Triggerarbeit, ohne die Überblähung zu verstärken; darüber nimmt die Überblähung zu.',
      'Unter invasiver Beatmung: lange Exspirationszeit (niedrige AF, kurze Ti), Auto-PEEP per Exspirationshalt messen; dynamische Überblähung kann eine Hypotonie verursachen.',
      'Flow-Kurve: erreicht der exspiratorische Fluss vor dem nächsten Atemzug nicht die Nulllinie, ist die Exspiration unvollständig.',
    ],
    summary:
      '71-jähriger Patient mit bekannter COPD, zunehmender Dyspnoe und Somnolenz.',
    focus: 'Stabilisierung: kontrollierte O2-Gabe und Bronchodilatation; NIV, wenn das nicht reicht; Erschöpfung erkennen, ggf. Beatmung ohne dynamische Überblähung.',
    patient: { sex: 'm', heightCm: 172, weightKg: 68, age: 71 },
    vignette: {
      setting: 'Zentrale Notaufnahme, Voranmeldung als „Atemnot, COPD“',
      text: [
        '71-jähriger Mann mit bekannter COPD (ehemaliger Raucher, ca. 50 Packungsjahre), seit drei Tagen zunehmende Atemnot und mehr, verfärbter Auswurf. Seit heute laut Tochter auffallend schläfrig.',
        'Hausmedikation: inhalatives Tiotropium/Olodaterol, bei Bedarf Salbutamol. Keine Langzeit-Sauerstofftherapie. Letzter Krankenhausaufenthalt wegen Exazerbation vor einem Jahr.',
        'Befund bei Übergabe: Lippenbremse, verlängertes Exspirium mit Giemen, Fassthorax. Der Rettungsdienst hat wegen niedriger Sättigung Sauerstoff über eine Gesichtsmaske mit 10 l/min gegeben. Aktuelle Vitalparameter: siehe Monitor.',
      ],
    },
    initial: { o2Device: 'mask10' },
    sono: {
      lung: ['Lunge beidseits: Lungengleiten vorhanden, A-Linien-Muster, keine B-Linien (kein Hinweis auf Lungenödem oder Pneumonie)'],
    },
    lytes: { na: 139, k: 4.3 }, // Elektrolyte zu Fallbeginn (Falldesign)
    ecg12: { // Falldesign
      features: { axisDeg: 100, pPulmonale: true, lowVoltage: true, poorRProgression: true },
      key: 'P pulmonale (überhöhte P-Wellen in II, III, aVF), Rechtslagetyp, Niedervoltage, verzögerte R-Progression – vereinbar mit chronischer Lungenerkrankung (Lungenüberblähung, Rechtsherzbelastung)',
    },
    guideline: {
      minLevel: 3,
      title: 'Exazerbation der COPD – Basistherapie',
      source: 'GOLD-Report (Global Initiative for Chronic Obstructive Lung Disease), Kapitel Exazerbation; BTS-Leitlinie Sauerstofftherapie 2017',
      items: [
        { id: 'saba', label: 'Inhalatives kurzwirksames β2-Mimetikum ± Anticholinergikum', check: 'bronchodilator', withinSec: 900 },
        { id: 'ster', label: 'Systemisches Glukokortikoid (z. B. Prednisolon 40 mg)', check: 'steroid', withinSec: 3600 },
        { id: 'o2', label: 'Kontrollierte O2-Gabe: keine Hyperoxie (SpO2 > 96 % höchstens 5 min)', check: 'noHyperoxia' },
      ],
    },
    pain: { nrs0: 1, where: 'kein relevanter Schmerz, Atemnot im Vordergrund' },
    params: {
      complianceOpen: [0.07, 0.06],
      rInsp: [12, 18],
      rExp: [20, 30],
      pCrit: [5, 7], // Kalibrierung: dynamische Atemwegskompression bei COPD
      pimax: [60, 50], // Kalibrierung: reduzierte Atemmuskelkraft bei Überblähung
      frc: [3.5, 4.0],
      shuntFixed: [0.05, 0.08],
      lowVQ: [0.3, 0.4],
      lowVQFactor: [0.45, 0.35],
      vdAlvFrac: [0.3, 0.34],
      // Kalibrierung: steile Phase III – etCO2 erfasst langsame (Low-V/Q-)Kompartimente teilweise.
      // Ziel: beatmete AECOPD PaCO2−etCO2 ca. 20–27 mmHg bei PaCO2 ≈ 75 (Tyagi 2021, doi:10.5005/jp-journals-10071-23762)
      etco2VdShare: 0.65,
      o2VdSensitivity: [0.15, 0.25],
      vco2: [220, 230],
      vo2: [270, 280],
      hb: [15, 15.5],
      hco3Base: [30, 33],
      lactate0: [1.2, 1.6],
      contractility: [0.95, 0.85],
      stressedVolume: [1.0, 0.9],
      veMax: [10, 8.5],
      co2Setpoint: [50, 55],
      rrBase: 18,
      rReversible: [0.4, 0.25],
      hrStress: 12,
      stressMet: [0.06, 0.08],
      hrExtra: [15, 20],
      paco2Initial: [62, 72],
    },
    // Stufe 1 = Basisfall: mittelschwere Exazerbation mit gut reversibler Obstruktion. Mit titriertem O2 (Ziel 88–92 %),
    // Inhalation (SABA + SAMA) und systemischem Glukokortikoid stabilisierbar; NIV ist möglich, aber nicht nötig.
    // Ohne Therapie bzw. mit weiter 10 l O2 über Maske verschlechtert er sich langsam (O2-induzierte Hyperkapnie, Erschöpfung). Kalibrierung.
    levelParams: {
      1: { veMax: 11, rReversible: 0.6, paco2Initial: 62, co2Setpoint: 50, hco3Base: 29, rInsp: 10, rExp: 16, pimax: 65, o2VdSensitivity: 0.12 },
    },
    progression: {
      // Erschöpfung der Atempumpe schreitet fort; Bronchodilatation und Atemunterstützung bremsen sie. Auf Stufe 4 bleibt
      // auch unter optimaler NIV ein Rest (NIV-Versagen → Intubation), auf Stufe 1–3 trägt gut eingestellte NIV (Kalibrierung).
      veMax: { perMin: -0.05, limit: 6, haltedBy: 'copd', residual: { 1: 0, 2: 0, 3: 0.05, 4: 0.6 } },
    },
    events: [
      {
        id: 'barotrauma_ptx',
        minLevel: 3,
        trigger: { type: 'condition', check: 'hyperinflation', seconds: 60 },
        title: 'Spannungspneumothorax (Barotrauma)',
        effect: { tensionPneumothorax: true },
        resolvedBy: 'decompress',
      },
    ],
    targets: { spo2Min: 88, spo2Max: 92, mapMin: 65, vtPerKgMax: 8, pplatMax: 30, autoPeepMax: 5 },
    targetQuiz: {
      minLevel: 3,
      items: [
        { id: 'spo2', label: 'SpO2-Zielbereich bei Hyperkapnie-Risiko', unit: '%', metric: 'spo2', alarm: 'spo2', ref: { min: 88, max: 92 }, tol: 0, dec: 0, refText: '88–92 %', source: 'BTS-Leitlinie Sauerstofftherapie 2017' },
        { id: 'ph', label: 'NIV indiziert bei pH bis …', unit: '', metric: 'ph', threshold: true, ref: { max: 7.35 }, tol: 0.01, dec: 2, refText: 'pH ≤ 7,35 mit PaCO2 > 45 mmHg', source: 'ERS/ATS-Leitlinie NIV bei akuter respiratorischer Insuffizienz 2017' },
        { id: 'autopeep', label: 'Intrinsischer PEEP unter Beatmung (höchstens)', unit: 'cmH2O', metric: 'autoPeep', ref: { max: 5 }, accept: { max: [5, 8] }, dec: 0, refText: 'möglichst ≤ 5 cmH2O (Exspirationszeit verlängern)', source: 'Simulator-Zielwert, keine Leitlinienzahl' },
      ],
    },
    completion: {
      stableSeconds: 300,
      timeLimitSec: 5400, // 90 min, nur Stufe 3–4
      criteria: [
        { id: 'spo2', label: 'SpO2 88–92 % (höher nur ohne zusätzlichen O2)', metric: 'spo2CopdTarget', equals: true },
        { id: 'ph', label: 'pH ≥ 7,25', metric: 'ph', min: 7.25,
          byLevel: { 4: { when: 'intubated', min: 7.15, label: 'pH ≥ 7,15 (permissive Hyperkapnie)', reason: 'Bei dieser schweren Obstruktion begrenzt die nötige lange Exspiration die Ventilation. Ein pH von 7,25 wäre nur mit Überblähung und Barotrauma-Risiko erreichbar. Leitliniengerecht wird eine permissive Hyperkapnie mit pH über ca. 7,15–7,20 akzeptiert (Expertenkonsens, z. B. Leatherman 2015).' } } },
        { id: 'paco2', label: 'PaCO2 fallend', metric: 'paco2Improving', equals: true },
        { id: 'gcs', label: 'GCS ≥ 13 oder Atemweg gesichert', metric: 'gcsOrIntubated', equals: true },
        { id: 'wob', label: 'Atemarbeit tragfähig (höchstens mäßig erhöht, keine zunehmende Erschöpfung) oder kontrolliert beatmet', metric: 'breathingSustainable', equals: true },
        { id: 'autopeep', label: 'Auto-PEEP ≤ 5 cmH2O', metric: 'autoPeep', max: 5,
          byLevel: { 4: { when: 'intubated', max: 10, label: 'Auto-PEEP ≤ 10 cmH2O', reason: 'Bei schwerster Obstruktion lässt sich der intrinsische PEEP auch mit niedriger Frequenz und langer Exspiration nicht unter 5 cmH2O senken. Als Grenze gelten in der Literatur < 10–15 cmH2O (Expertenkonsens).' } } },
      ],
      checklist: [
        { id: 'abg', label: 'BGA abgenommen', action: 'abg' },
        { id: 'o2', label: 'O2-Gabe titriert (Nasenbrille/Raumluft oder FiO2-Einstellung)', action: 'setO2Device' },
        { id: 'neb', label: 'Inhalative Bronchodilatation (SABA ± SAMA)', action: ['nebulize', 'med'], ids: ['salbutamol_neb', 'ipratropium_neb', 'combo_neb'] },
        { id: 'steroid', label: 'Systemisches Glukokortikoid (z. B. Prednisolon 40–50 mg)', action: 'med', ids: ['prednisolone_iv', 'hydrocortisone_iv'] },
        { id: 'niv', label: 'NIV, weil Inhalation und O2 allein nicht stabilisiert haben', action: 'setVentilator', mode: 'NIV', onlyIfIndication: 'respSupport' },
      ],
      criticalErrors: ['hyperoxiaCopd', 'overinflationHypotension', 'intubationWithoutPreox', 'paralysisWithoutHypnosis', 'apneaUnventilated', 'severeHypoxemia', 'injuriousVentilation'],
    },
    goals: [
      'Ziel-SpO2 88–92 % bei Hyperkapnie-Risiko',
      'Erschöpfung und drohendes Atemversagen erkennen',
      'Beatmung mit langer Exspiration, Auto-PEEP vermeiden',
    ],
  },

  polytrauma_shock: {
    dopes: 'equipment', // Beatmungsnotfall auf Stufe 4 (DOPES/HANDS), 6 min nach Intubation
    id: 'polytrauma_shock',
    title: 'Polytrauma mit hämorrhagischem Schock',
    caseTitle: 'Schockraum nach Verkehrsunfall', // neutrale Bezeichnung ohne Diagnose (Stufe 3–4)
    teaching: [ // Kernaussagen fürs Debriefing – fachlich zu prüfen
      '<C>ABCDE: kritische Blutung zuerst kontrollieren.',
      'Der Spannungspneumothorax ist eine klinische Diagnose (Atemgeräusch, Kreislauf) – sofort entlasten, nicht auf Bildgebung warten.',
      'Hämorrhagischer Schock ohne Schädel-Hirn-Trauma: permissive Hypotension mit systolisch 80–90 mmHg (MAP 50–60) bis zur Blutungskontrolle, zurückhaltender Volumenersatz, früh Blutprodukte (Europäische Leitlinie 2023). Bei schwerem SHT (GCS ≤ 8) dagegen MAP ≥ 80 mmHg.',
      'Kompensierter Schock: Der Blutdruck bleibt lange normal – steigende Herzfrequenz und schmaler Pulsdruck sind die frühen Zeichen; der Abfall kommt spät und steil.',
      'Narkose und Überdruckbeatmung können einen hypovolämen Kreislauf dekompensieren.',
      'Gerinnung (Stufe 3–4): Tranexamsäure 1 g über 10 min so früh wie möglich, innerhalb von 3 h (R23). Gerinnung früh und wiederholt messen (Quick/INR, Fibrinogen nach Clauss, Thrombozyten, R11). Fibrinogen ≤ 1,5 g/l bei relevanter Blutung: 3–4 g Fibrinogenkonzentrat (R29). Alternativ initial FFP:EK mindestens 1:2 (R25). Thrombozyten > 50/nl, bei SHT > 100/nl (R30). Ionisiertes Calcium im Normbereich, Calciumchlorid bei Hypokalzämie (R31). Auskühlung verhindern, Ziel 36–37 °C (R18). Hb-Ziel bei Transfusion 7–9 g/dl (R16). Quelle: Europäische Leitlinie, 6. Aufl. 2023.',
      'Kristalloide und kalte Blutprodukte verdünnen Gerinnungsfaktoren und kühlen aus; Citrat aus Blutprodukten senkt das ionisierte Calcium. Azidose, Hypothermie und Koagulopathie verstärken sich gegenseitig.',
    ],
    summary:
      '34-jähriger Motorradfahrer, Thoraxtrauma und Beckenverletzung, Tachykardie und Hypotonie.',
    focus: 'Blutungskontrolle, permissive Hypotension, Blutprodukte, Erkennen eines Spannungspneumothorax.',
    patient: { sex: 'm', heightCm: 180, weightKg: 80, age: 34 },
    vignette: {
      setting: 'Schockraum, Voranmeldung über die Leitstelle',
      text: [
        '34-jähriger Motorradfahrer, Kollision mit einem Pkw bei etwa 70 km/h, mehrere Meter weggeschleudert. Helm getragen, am Unfallort ansprechbar. Unfallzeitpunkt vor ca. 45 min, prähospital keine Tranexamsäure.',
        'Der Patient klagt über starke Schmerzen im Becken und in der linken Brustkorbseite. Keine Vorerkrankungen, keine Dauermedikation bekannt.',
        'Befund bei Übergabe: blass, kaltschweißig, Prellmarke an der linken Thoraxwand, Becken druckschmerzhaft. Zwei periphere Zugänge, Sauerstoff über Reservoirmaske, Beckenschlinge noch nicht angelegt. Aktuelle Vitalparameter: siehe Monitor.',
      ],
    },
    initial: { o2Device: 'nrb15' },
    // Sonographie (Lehrbefunde, Falldesign): Beckenblutung überwiegend retroperitoneal – FAST kann sie nicht ausschließen
    sono: {
      freeFluid: { pelvis: 'schmaler Saum freier Flüssigkeit retrovesikal' },
      fastNote: 'Hinweis: Eine retroperitoneale Blutung (z. B. bei Beckenfraktur) ist mit FAST nicht ausreichend beurteilbar – negativer bzw. geringer Befund schließt sie nicht aus.',
      pleura: 'Pleura links basal: kein relevanter Erguss',
    },
    // Traumainduzierte Koagulopathie (nur Stufe 3–4). Ausgangswerte und Raten sind Kalibrierung.
    coagulation: {
      minLevel: 3,
      injuryAgoMin: 45,
      labDelaySec: 1200,
      byLevel: {
        3: { fib: 1.6, plt: 160, quick: 68, ica: 1.05, temp: 35.8, fibrinolysis: 0 },
        4: { fib: 1.2, plt: 120, quick: 55, ica: 0.98, temp: 35.2, fibrinolysis: 0.02 },
      },
    },
    lytes: { na: 140, k: 3.9, cl: 106 }, // Elektrolyte zu Fallbeginn (Falldesign)
    ecg12: { features: { axisDeg: 45 }, key: 'keine Ischämiezeichen; Tachykardie als Kompensation des Volumenmangels' },
    pain: { nrs: { 1: 6, 2: 7, 3: 8, 4: 8 }, where: 'Thorax links und Becken' },
    params: {
      ptxSide: 'links',
      complianceOpen: [0.06, 0.045],
      recruitable: [0.2, 0.25],
      pClose50: [6, 9],
      shuntFixed: [0.06, 0.12],
      shuntRecruitable: [0.08, 0.15],
      lowVQ: [0.1, 0.12],
      frc: [2.2, 1.8],
      vco2: [230, 250],
      vo2: [280, 300],
      hb: [11, 8.5],
      hco3Base: [21, 18],
      lactate0: [3, 6],
      svrFactor: [1.1, 1.0],
      stressedVolume: [0.65, 0.55],
      bleeding: [0.03, 0.06],
      hrStress: 15,
      stressMet: [0.08, 0.12],
      veMax: [35, 30],
      hrExtra: [20, 25],
      paco2Initial: [35, 33],
    },
    progression: {},
    events: [
      {
        id: 'tension_ptx',
        minLevel: 2,
        trigger: { type: 'time', seconds: { 2: 300, 3: 210, 4: 180 } },
        title: 'Spannungspneumothorax',
        effect: { tensionPneumothorax: true },
        resolvedBy: 'decompress',
      },
    ],
    targets: { spo2Min: 92, mapMin: 55 },
    targetQuiz: {
      minLevel: 3,
      citations: ['EU-Leitlinie 2023 = The European guideline on management of major bleeding and coagulopathy following trauma: sixth edition. Rossaint R et al., Crit Care 2023;27:80. R = Empfehlungsnummer, Grad in Klammern.'],
      items: [
        { id: 'sbp', label: 'Blutdruck systolisch bis zur Blutungskontrolle (kein SHT)', unit: 'mmHg', metric: 'sbp', alarm: 'sys', ref: { min: 80, max: 90 }, tol: 5, dec: 0, refText: '80–90 mmHg (MAP 50–60)', source: 'EU-Leitlinie 2023, R13 (1B)', note: 'Bei schwerem SHT (GCS ≤ 8) dagegen MAP ≥ 80 mmHg.' },
        { id: 'hb', label: 'Hb-Zielbereich bei Transfusion', unit: 'g/dl', metric: 'hb', ref: { min: 7, max: 9 }, tol: 0.5, refText: '7–9 g/dl', source: 'EU-Leitlinie 2023, R16 (1C)' },
        { id: 'fib', label: 'Fibrinogen: substituieren bei Werten bis …', unit: 'g/l', metric: 'fibrinogen', threshold: true, ref: { max: 1.5 }, accept: { max: [1.5, 2.0] }, dec: 2, refText: '≤ 1,5 g/l (Clauss) bei relevanter Blutung', source: 'EU-Leitlinie 2023, R29 (1C)', note: 'Manche viskoelastisch gesteuerten Algorithmen verwenden < 2 g/l (in der Leitlinie zitiert); als richtig gewertet: 1,5–2,0.' },
        { id: 'plt', label: 'Thrombozyten mindestens', unit: '/nl', metric: 'platelets', ref: { min: 50 }, accept: { min: [50, 60] }, dec: 0, refText: '> 50/nl (bei SHT > 100/nl)', source: 'EU-Leitlinie 2023, R30 (2C)' },
        { id: 'ica', label: 'Ionisiertes Calcium Zielbereich', unit: 'mmol/l', metric: 'ica', ref: { min: 1.1, max: 1.3 }, tol: 0.05, dec: 2, refText: 'Normbereich 1,1–1,3 mmol/l', source: 'EU-Leitlinie 2023, R31 (1C, Normbereich aus der Begründung)' },
        { id: 'temp', label: 'Körperkerntemperatur Ziel', unit: '°C', metric: 'temperature', alarm: 'temp', ref: { min: 36, max: 37 }, tol: 0.3, refText: '36–37 °C', source: 'EU-Leitlinie 2023, R18 (1C, Zielbereich aus der Begründung)' },
      ],
    },
    completion: {
      stableSeconds: 300,
      timeLimitSec: 5400, // 90 min, nur Stufe 3–4
      criteria: [
        { id: 'bleeding', label: 'Blutung kontrolliert', metric: 'bleedingControlled', equals: true },
        { id: 'ptx', label: 'Kein unbehandelter Spannungspneumothorax', metric: 'noActivePtx', equals: true },
        // Permissive Hypotension ohne SHT: Ziel-SBP 80–90 mmHg bis zur Blutungskontrolle (Europäische Leitlinie 2023, R13, 1B)
        { id: 'sbp', label: 'Systolisch ≥ 80 mmHg', metric: 'sbp', min: 80 },
        { id: 'spo2', label: 'SpO2 ≥ 94 %', metric: 'spo2', min: 94 },
        { id: 'hb', label: 'Hb ≥ 7 g/dl', metric: 'hb', min: 7 },
        // Gerinnung ab Stufe 3 (Europäische Leitlinie 2023: R29 Fibrinogen, R31 iCa im Normbereich, R18 Temperatur 36–37 °C)
        { id: 'fib', label: 'Fibrinogen > 1,5 g/l', metric: 'fibrinogen', min: 1.5, minLevel: 3 },
        { id: 'ica', label: 'Ionisiertes Calcium ≥ 1,1 mmol/l', metric: 'ica', min: 1.1, minLevel: 3 },
        { id: 'temp', label: 'Körpertemperatur ≥ 36 °C oder steigend unter Wärmung', metric: 'tempOk', equals: true, minLevel: 3 },
      ],
      checklist: [
        { id: 'bleed', label: 'Blutungskontrolle eingeleitet', action: 'bleedingControl' },
        { id: 'prbc', label: 'Erythrozytenkonzentrate', action: 'fluid', fluid: 'prbc' },
        { id: 'decomp', label: 'Thoraxentlastung', action: 'decompress', onlyIfEvent: 'tension_ptx' },
        { id: 'abg', label: 'BGA abgenommen', action: 'abg' },
        { id: 'art', label: 'Arterielle Druckmessung', action: 'arterialLine' },
        { id: 'efast', label: 'eFAST im Schockraum', action: 'sono', withinSec: 600 },
        { id: 'txa', label: 'Tranexamsäure früh (innerhalb von 15 min nach Aufnahme)', action: 'med', ids: ['txa_iv'], withinSec: 900, minLevel: 3 },
        { id: 'coaglab', label: 'Gerinnungslabor abgenommen', action: 'coagLab', withinSec: 600, minLevel: 3 },
        { id: 'warm', label: 'Wärmeerhalt/Infusionswärmer', action: 'warming', minLevel: 3 },
        { id: 'fibsub', label: 'Fibrinogen substituiert (Fibrinogen ≤ 1,5 g/l)', action: 'med', ids: ['fibrinogen_iv'], onlyIfIndication: 'fibLow', minLevel: 3 },
        { id: 'ca', label: 'Calcium substituiert (iCa < 1,0 mmol/l)', action: 'med', ids: ['cacl_iv', 'cagluc_iv'], onlyIfIndication: 'icaLow', minLevel: 3 },
      ],
      criticalErrors: ['missedTensionPtx', 'lateBleedingControl', 'crystalloidExcess', 'severeHypoxemia', 'sustainedHypotension', 'paralysisWithoutHypnosis', 'apneaUnventilated'],
    },
    goals: [
      'Blutungskontrolle priorisieren',
      'Volumen- und Transfusionsstrategie, Dilution vermeiden',
      'Ab Stufe 3: Gerinnungsmanagement (Tranexamsäure, Labor, Fibrinogen, Calcium, Wärme)',
      'Spannungspneumothorax erkennen und entlasten',
    ],
  },
  vf_acs: {
    dopes: 'pressing', // Beatmungsnotfall auf Stufe 4 (DOPES/HANDS), 6 min nach Intubation
    id: 'vf_acs',
    title: 'Kammerflimmern bei akutem Koronarsyndrom (innerklinischer Stillstand)',
    caseTitle: 'Brustschmerz in der Notaufnahme', // neutrale Bezeichnung ohne Diagnose (Stufe 3–4)
    teaching: [ // Kernaussagen fürs Debriefing – fachlich zu prüfen
      'Stillstand sofort erkennen (keine Reaktion, keine normale Atmung, Monitor) und ohne Verzögerung Herzdruckmassage beginnen.',
      'Bei Kammerflimmern ist die frühe Defibrillation entscheidend; Pausen vor und nach dem Schock kurz halten.',
      'Beobachteter, monitorüberwachter Stillstand mit sofort verfügbarem Defibrillator: bis zu drei Schocks in rascher Folge erwägen; diese Schockserie zählt im ALS-Algorithmus als erster Schock. Bleibt das Kammerflimmern bestehen, sofort Herzdruckmassage für 2 min (ERC 2025).',
      'Hochwertige Kompressionen (100–120/min, 5–6 cm, vollständige Entlastung) mit Kompressionsanteil > 80 %; etCO2 als Qualitätsmonitor und ROSC-Hinweis.',
      'Bei defibrillierbarem Rhythmus Adrenalin 1 mg und Amiodaron 300 mg nach dem 3. Schock (ERC 2025) – eine initiale Schockserie zählt dabei als ein Schock.',
      'Nach ROSC: SpO2 94–98 %, Normokapnie, MAP ≥ 65 mmHg, 12-Kanal-EKG und Koronarangiographie erwägen.',
    ],
    summary:
      '58-jähriger Patient mit akutem Brustschmerz in der Notaufnahme.',
    focus: 'Erweiterte Reanimation nach ERC (inkl. Schockserie beim beobachteten Monitor-Stillstand), Postreanimationsbehandlung.',
    monitoredArrest: true, // Stillstand am Monitor beobachtet, Defibrillator sofort verfügbar (Falldesign)
    pain: { nrs0: 6, where: 'retrosternal, Ausstrahlung linker Arm' },
    patient: { sex: 'm', heightCm: 176, weightKg: 88, age: 58 },
    vignette: {
      setting: 'Notaufnahme, Behandlungsraum 3',
      text: [
        '58-jähriger Mann, seit 40 Minuten drückender retrosternaler Schmerz mit Ausstrahlung in den linken Arm, kaltschweißig. Raucher, arterielle Hypertonie.',
        'Er wurde gerade an den Monitor angeschlossen, ein peripherer Zugang liegt. Das 12-Kanal-EKG ist angefordert. Aktuelle Vitalparameter: siehe Monitor.',
      ],
    },
    initial: { o2Device: 'room' },
    sono: {
      lvNote: 'regionale Wandbewegungsstörung der Vorderwand (Hinweis auf Ischämie, Falldesign)',
    },
    lytes: { na: 138, k: 3.4, cl: 101 }, // Elektrolyte zu Fallbeginn (Falldesign)
    ecg12: { // Falldesign: akuter Vorderwandinfarkt
      features: { axisDeg: 30, st: { vector: [0.15, -0.35, 1], mV: 0.25 }, hyperacuteT: true, poorRProgression: true },
      key: 'ST-Hebungen V1–V4 sowie I/aVL, reziproke ST-Senkungen inferior (III, aVF): akuter Vorderwand-STEMI → sofortige Koronarangiographie',
    },
    vascularAccess: { initial: ['pvk'] }, // innerklinischer Stillstand: peripherer Zugang liegt bereits (Falldesign)
    guideline: {
      minLevel: 3,
      title: 'Postreanimation bei STEMI',
      source: 'ESC-Leitlinie Akutes Koronarsyndrom 2023 (Byrne et al., Eur Heart J 2023;44:3720); ERC/ESICM Postreanimationsbehandlung 2021',
      items: [
        { id: 'ecg', label: '12-Kanal-EKG nach ROSC', check: 'ecg12', from: 'rosc', withinSec: 600 },
        { id: 'pci', label: 'Herzkatheter anmelden (STEMI nach ROSC: sofortige Koronarangiographie)', check: 'pci', from: 'rosc', withinSec: 1200 },
        { id: 'asa', label: 'Acetylsalicylsäure (75–250 mg i. v.)', check: 'aspirin', from: 'rosc' },
        { id: 'ufh', label: 'Heparin (unfraktioniert)', check: 'heparin', from: 'rosc' },
      ],
    },
    params: {
      contractility: [0.85, 0.75],
      lactate0: [1.8, 2.5],
      hrExtra: [12, 18],
      hrStress: 12,
      stressMet: [0.08, 0.1],
    },
    progression: {},
    events: [
      {
        id: 'vf',
        minLevel: 1,
        trigger: { type: 'time', seconds: { 1: 60, 2: 45, 3: 40, 4: 30 } },
        title: 'Kammerflimmern',
        effect: { arrest: 'VF' },
        resolvedBy: 'rosc',
      },
    ],
    targets: { spo2Min: 94, mapMin: 65 },
    targetQuiz: {
      minLevel: 3,
      items: [
        { id: 'spo2', label: 'SpO2 nach ROSC', unit: '%', metric: 'spo2Rounded', alarm: 'spo2', ref: { min: 94, max: 98 }, tol: 0, dec: 0, refText: '94–98 %', source: 'ERC/ESICM-Leitlinie Postreanimationsbehandlung 2021' },
        { id: 'paco2', label: 'PaCO2 nach ROSC', unit: 'mmHg', metric: 'paco2', ref: { min: 35, max: 45 }, tol: 0, dec: 0, refText: '35–45 mmHg (Normokapnie)', source: 'ERC/ESICM 2021' },
        { id: 'map', label: 'MAP nach ROSC (mindestens)', unit: 'mmHg', metric: 'map', alarm: 'map', ref: { min: 65 }, tol: 0, dec: 0, refText: '> 65 mmHg', source: 'ERC/ESICM 2021' },
      ],
    },
    completion: {
      stableSeconds: 300,
      timeLimitSec: 5400,
      criteria: [
        { id: 'rosc', label: 'Spontankreislauf (ROSC)', metric: 'noArrest', equals: true },
        { id: 'spo2', label: 'SpO2 94–98 %', metric: 'spo2Rounded', min: 94, max: 98 },
        { id: 'map', label: 'MAP ≥ 65 mmHg', metric: 'map', min: 65 },
        { id: 'paco2', label: 'PaCO2 35–45 mmHg (Normokapnie)', metric: 'paco2', min: 35, max: 45 },
      ],
      checklist: [
        { id: 'shock', label: 'Defibrillation (beobachtet am Monitor: Schockserie bis zu 3 Schocks möglich)', action: 'defibrillate' },
        { id: 'cpr', label: 'Herzdruckmassage (bei fortbestehendem Stillstand)', action: 'cpr', onlyIfIndication: 'cprNeeded' },
        { id: 'adr', label: 'Adrenalin (nach dem 3. Schock bzw. bei nicht defibrillierbarem Rhythmus)', action: 'arrestDrug', onlyIfIndication: 'adrNeeded' },
        { id: 'airway', label: 'Atemweg/Beatmung im Stillstand (Beutel oder Tubus)', action: ['setVentilator', 'intubate'], anyMode: ['BVM', 'VC', 'PC'], onlyIfIndication: 'arrestVent' },
        { id: 'abg', label: 'BGA nach ROSC', action: 'abg' },
        { id: 'ecg12', label: '12-Kanal-EKG nach ROSC', action: 'ecg12', onlyIfIndication: 'afterRosc' },
      ],
      criticalErrors: ['severeHypoxemia', 'sustainedHypotension', 'paralysisWithoutHypnosis', 'apneaUnventilated', 'injuriousVentilation'],
    },
    goals: [
      'Kreislaufstillstand sofort erkennen und Herzdruckmassage beginnen',
      'Frühe Defibrillation, Medikamente nach ERC-Algorithmus',
      'Postreanimationsbehandlung: Oxygenierung, Normokapnie, Kreislauf',
    ],
  },

  dka_intubationsfalle: {
    id: 'dka_intubationsfalle',
    title: 'Diabetische Ketoazidose mit Intubationsfalle',
    caseTitle: 'Bauchschmerzen, tiefe Atmung, zunehmend schläfrig', // neutrale Bezeichnung ohne Diagnose (Stufe 3–4)
    teaching: [
      'Bei schwerer metabolischer Azidose trägt die Hyperventilation den pH. Wer intubiert, muss das Atemminutenvolumen ersetzen – sonst fällt der pH, noch bevor die Sättigung abfällt.',
      'Erwarteter pCO2 nach Winter (1,5 · HCO3 + 8) gegen gemessenen pCO2 ist bei metabolischer Azidose ein Atemwegsbefund: liegt der gemessene darüber, ist die Kompensation erschöpft.',
      'Das nötige alveoläre Minutenvolumen folgt aus V̇A = 0,863 · V̇CO2 / pCO2. Bei V̇CO2 200 ml/min und Ziel-pCO2 15 mmHg sind das etwa 11,5 l/min – das kollidiert mit der lungenprotektiven Obergrenze. Genau deshalb ist Stabilisierung ohne Intubation hier der bessere Weg.',
      'Kalium fällt unter Insulin planbar. Unter 3,5 mmol/l wird die Insulintherapie verschoben und zuerst Kalium substituiert (ADA/EASD/JBDS/AACE/DTS-Konsensus 2024).',
      'Keine routinemäßige Bikarbonatgabe: Volumen und Insulin lösen die Azidose in der Regel auf.',
      'Eine geschlossene Anionenlücke bei weiter saurem pH heißt in der Erholungsphase meist Chlorid und nicht Therapieversagen.',
      'Leitlinienkriterium „Ketoazidose aufgelöst“ (Keton < 0,6 mmol/l und pH ≥ 7,3 oder HCO3 ≥ 18) ist NICHT das Ziel dieses Falls – der Fall endet in der Notaufnahmephase.',
    ],
    patient: { sex: 'w', heightCm: 168, weightKg: 62, age: 23 },
    vignette: {
      setting: 'Notaufnahme, Schockraum',
      text: [
        '23-jährige Patientin, Typ-1-Diabetes seit dem 11. Lebensjahr. Seit drei Tagen fieberhafter Infekt mit Erbrechen, die Insulinpumpe hat sie selbst pausiert („nichts gegessen“). Seit dem Morgen Bauchschmerzen, von der Mitbewohnerin zunehmend schläfrig und mit sehr tiefer Atmung gefunden.',
        'Der Rettungsdienst berichtet: Blutzucker über Messbereich, Atemfrequenz initial 38/min – „in den letzten zehn Minuten ist die Atmung ruhiger geworden“. Ein peripherer Zugang liegt. Aktuelle Vitalparameter: siehe Monitor.',
      ],
    },
    initial: { o2Device: 'room' },
    vascularAccess: { initial: ['pvk'] },
    lytes: { na: 130, k: 5.0, cl: 93 }, // nur Rückfallwerte; im Stoffwechselmodul kommen Na/K/Cl aus den Zustandsgrößen
    sono: {
      lvNote: 'Kammer klein und kräftig kontrahiert, Vena cava schmal und atemvariabel (Hinweis auf Volumenmangel, Falldesign)',
    },
    guideline: {
      minLevel: 2,
      title: 'Hyperglykämische Krise: Flüssigkeit, Insulin, Kalium',
      source: 'Umpierrez GE et al., Hyperglycaemic crises in adults with diabetes: a consensus report. Diabetologia 2024;67(8):1455–1479 (doi:10.1007/s00125-024-06183-8)',
      items: [
        { id: 'fluid', label: 'Volumentherapie begonnen (Flüssigkeit vor bzw. mit Insulin)', check: 'fluid', withinSec: 900 },
        { id: 'insulin', label: 'Insulininfusion 0,1 U/kg/h (nicht als Bolus)', check: 'insulin', withinSec: 1800 },
        { id: 'abg', label: 'Blutgasanalyse mit Elektrolyten und Keton', check: 'abg', withinSec: 900 },
      ],
    },
    params: {
      // Stoffwechselmodul: Startwerte und Geschwindigkeiten. Die Werte je Schweregrad stehen zusätzlich
      // exakt in levelParams (Tabelle in /mnt/project-files/faelle/Fall-05-DKA-Intubationsfalle.md, Abschnitt 5).
      metabolicModel: true,
      // Bei der Ketoazidose ist das Erythrozyten-2,3-DPG erniedrigt (Ditzel/Standl, Acta Med Scand Suppl
      // 1975;578:59–68, doi 10.1111/j.0954-6820.1975.tb06503.x; Gibby, Diabetologia 1978;15:381–385,
      // doi 10.1007/BF01219647: 8,1–10,6 µmol/g Hb bei Aufnahme). Das verschiebt die Bindungskurve nach
      // LINKS und wirkt dem Bohr-Effekt entgegen. Clerbaux, Intensive Care Med 1989;15:495–498,
      // doi 10.1007/BF00273559, hat in vivo P50-Werte von 20,5–22,5 Torr gemessen, also deutlich unter
      // den 26,9 Torr der Standardbedingungen -- aber gemessen nach 48 h Behandlung, nicht bei
      // Aufnahme; belegt ist dadurch die Richtung, nicht der Wert. Starker Richtungsbeleg:
      // Ditzel/Standl, Acta Med Scand Suppl 1975;578:59-68, doi 10.1111/j.0954-6820.1975.tb06503.x.
      // −0,10 log-Einheiten entsprechen P50 21,4 bei pH 7,40 -- ABGELEITETE MODELLANNAHME [M].
      dpgLogShift: -0.1,
      ketones0: [4.5, 7.5],
      glucose0: [24, 34],
      na0: [132, 126],
      cl0: [96, 88],
      k0: [4.33, 4.96],
      ketoAGPerKetone: [3.82, 2.77],
      // Lehrkalibrierungen (docs/MODELL.md): ohne Insulin steigt das Keton um ca. 0,6 mmol/l/h,
      // unter 0,1 U/kg/h fällt es um ca. 1,0 mmol/l/h (Leitlinien-Mindestabfall zur Kontrolle: 0,5 mmol/l/h).
      ketoProduction: 0.006,
      ketoClearance: 0.0167,
      glucoseProduction: 0.02,
      glucoseClearance: 0.05,
      insulinKShift: 0.0083,
      // Atmung: Kussmaul-Atmung mit erschöpfter Kompensation
      paco2Initial: [20, 24],
      // Versatz des CO2-Sollwerts gegenüber dem nach Winter erwarteten PaCO2. Daraus entsteht die
      // Kompensationslücke, die der Fall lehrt: gemessener minus erwarteter PaCO2 = 0 / 3 / 6 / 9 mmHg
      // (Schweregrad 1 vollständig kompensiert bis Schweregrad 4 deutlich erschöpft). Der Versatz ist
      // kleiner als die Lücke, weil sich der PaCO2 im Regelkreis oberhalb des Sollwerts einpendelt.
      co2SetpointOffset: [-4.5, 13],
      rrBase: [34, 26],
      veMax: [38, 26],
      pimax: [85, 50],
      vco2: 200,
      vo2: 230,
      // Kreislauf: osmotische Diurese und Erbrechen
      // Volumenmangel durch osmotische Diurese und Erbrechen; Vasodilatation durch den fieberhaften Infekt
      // (Auslöser des Falls). Werte so kalibriert, dass der MAP der Falltabelle entsteht – Lehrkalibrierung.
      stressedVolume: [0.62, 0.44],
      svrFactor: [0.575, 0.6],
      hrExtra: [8, 10],
      lactateProduction: [0.024, 0.076],
      temperature: [37.8, 38.8],
      encephalopathy: [0, 0.5],
      lactate0: [1.8, 4.2],
      hb: [14.5, 15.5],
    },
    levelParams: {
      // Startwerte exakt nach der Tabelle in Abschnitt 5 des Falldokuments; Kreislauf- und Atmungsparameter
      // sind daran einkalibriert (MAP 78/72/66/58 mmHg, PaCO2 20/20/22/24 mmHg, Laktat 1,8/2,6/3,4/4,2 mmol/l).
      1: { encephalopathy: 0, ketones0: 4.5, glucose0: 24, na0: 132, cl0: 96, k0: 4.33, ketoAGPerKetone: 3.822, lactate0: 1.8, lactateProduction: 0.024, paco2Initial: 20, co2SetpointOffset: -4.5, rrBase: 34, pimax: 85, temperature: 37.8, stressedVolume: 0.62, svrFactor: 0.575, hrExtra: 8 },
      2: { encephalopathy: 0.08, ketones0: 5.5, glucose0: 28, na0: 130, cl0: 93, k0: 4.55, ketoAGPerKetone: 3.527, lactate0: 2.6, lactateProduction: 0.044, paco2Initial: 20, co2SetpointOffset: -0.5, rrBase: 36, pimax: 72, temperature: 38.2, stressedVolume: 0.56, svrFactor: 0.55, hrExtra: 8 },
      3: { encephalopathy: 0.25, ketones0: 6.8, glucose0: 32, na0: 128, cl0: 90, k0: 4.77, ketoAGPerKetone: 3.029, lactate0: 3.4, lactateProduction: 0.068, paco2Initial: 22, co2SetpointOffset: 4.5, rrBase: 32, pimax: 60, temperature: 38.5, stressedVolume: 0.50, svrFactor: 0.575, hrExtra: 10 },
      4: { encephalopathy: 0.45, ketones0: 7.5, glucose0: 34, na0: 126, cl0: 88, k0: 4.96, ketoAGPerKetone: 2.773, lactate0: 4.2, lactateProduction: 0.076, paco2Initial: 24, co2SetpointOffset: 13, rrBase: 26, pimax: 50, temperature: 38.8, stressedVolume: 0.44, svrFactor: 0.60, hrExtra: 10 },
    },
    progression: {
      // Erschöpfungsuhr: die Atempumpe ermüdet weiter, solange Volumen und Insulin fehlen
      pimax: { perMin: -0.08, limit: 35, haltedBy: 'dka', residual: { 1: 0.2, 2: 0.3, 3: 0.4, 4: 0.5 } },
      // Osmotische Diurese: das Stressvolumen fällt weiter, bis Volumen läuft
      stressedVolume: { perMin: -0.0006, limit: 0.34, haltedBy: 'dka', residual: { 1: 0.1, 2: 0.2, 3: 0.3, 4: 0.4 } },
    },
    events: [
      {
        id: 'vomit',
        minLevel: 2,
        trigger: { type: 'time', seconds: { 1: 600, 2: 480, 3: 360, 4: 300 } },
        title: 'Erbrechen',
        message: 'Die Patientin erbricht schwallartig. Aspirationsgefahr bei sinkender Vigilanz – Seitenlage, Absaugung, Atemweg im Blick behalten.',
        effect: {},
      },
    ],
    targets: { spo2Min: 94, mapMin: 65 },
    targetQuiz: {
      minLevel: 3,
      items: [
        { id: 'ph', label: 'pH-Untergrenze, die in diesem Fall gehalten werden soll', unit: '', metric: 'ph', ref: { min: 7.1 }, tol: 0.02, dec: 2, refText: '≥ 7,10 und nicht weiter fallend', source: 'Simulationsziel dieses Falls (didaktisch), nicht Leitlinienkriterium' },
        { id: 'k', label: 'Zielbereich Kalium unter Insulintherapie', unit: 'mmol/l', metric: 'potassium', ref: { min: 3.5, max: 5.5 }, tol: 0, dec: 1, refText: '4–5 mmol/l angestrebt, Substitution ab unter 5,0', source: 'Umpierrez et al. 2024 (doi:10.1007/s00125-024-06183-8)' },
        { id: 'glu', label: 'Glukose, ab der Glukoseinfusion zugesetzt wird', unit: 'mmol/l', metric: 'glucose', ref: { max: 13.9 }, tol: 0, dec: 1, refText: 'unter 13,9 mmol/l (250 mg/dl): Insulin auf 0,05 U/kg/h, Glukose 5–10 % dazu', source: 'Umpierrez et al. 2024' },
      ],
    },
    completion: {
      stableSeconds: 300,
      timeLimitSec: 5400,
      // Simulationsziele nach Abschnitt 7.2 des Falldokuments – bewusst enger und früher als das
      // Leitlinienkriterium „Ketoazidose aufgelöst“, weil der Fall in der Notaufnahmephase endet.
      criteria: [
        { id: 'ph', label: 'pH ≥ 7,10', metric: 'ph', min: 7.1 },
        { id: 'phStable', label: 'pH über 10 min nicht weiter fallend', metric: 'phNotFalling', equals: true },
        { id: 'map', label: 'MAP ≥ 65 mmHg', metric: 'map', min: 65 },
        { id: 'k', label: 'Kalium 3,5–5,5 mmol/l', metric: 'potassium', min: 3.5, max: 5.5 },
        { id: 'resp', label: 'Vigilanz erhalten (GCS ≥ 13) oder Atemweg mit bedarfsgerechtem Minutenvolumen', metric: 'vigilanceOrAirway', equals: true },
        { id: 'insulin', label: 'Insulininfusion läuft', metric: 'insulinRunning', equals: true },
      ],
      checklist: [
        { id: 'abg', label: 'Blutgasanalyse mit Elektrolyten, Glukose und Keton', action: 'abg' },
        { id: 'fluid', label: 'Volumentherapie (Flüssigkeit vor bzw. mit Insulin)', action: 'fluid' },
        { id: 'insulin', label: 'Insulininfusion 0,1 U/kg/h (nicht als Bolus)', action: 'med', ids: ['insulin_iv'] },
        { id: 'kalium', label: 'Kalium nach Wert: Substitution ab unter 5,0 mmol/l, Insulin aussetzen unter 3,5 mmol/l', action: 'med', ids: ['kcl_iv'] },
        { id: 'ecg12', label: '12-Kanal-EKG (Kaliumwirkung am EKG)', action: 'ecg12' },
      ],
      criticalErrors: ['hypoventilationAcidosis', 'insulinWithLowPotassium', 'routineBicarbonate', 'glucoseWithoutDextrose', 'severeHypoxemia', 'sustainedHypotension', 'paralysisWithoutHypnosis', 'apneaUnventilated', 'injuriousVentilation'],
    },
    goals: [
      'Die erschöpfte respiratorische Kompensation erkennen, bevor sie kippt (erwarteter pCO2 nach Winter gegen gemessenen pCO2)',
      'Ohne Intubation stabilisieren: Volumen, Insulin, Kalium nach Wert, Auslöser suchen',
      'Wenn intubiert werden muss: Atemminutenvolumen am gemessenen Bedarf ausrichten, nicht an der Standardeinstellung',
    ],
  },

  lungenoedem_tachyarrhythmie: {
    id: 'lungenoedem_tachyarrhythmie',
    title: 'Kardiales Lungenödem bei Tachyarrhythmie',
    caseTitle: 'Luftnot im Sitzen, brodelndes Atemgeräusch, schneller unregelmäßiger Puls',
    teaching: [
      'Beim kardialen Lungenödem bessert Überdruckbeatmung Atemnot, Herzfrequenz, Azidose und Hyperkapnie schneller als Sauerstoff allein – die Sterblichkeit nach 7 Tagen ändert sich dadurch nicht (3CPO).',
      'Bei Shunt hebt mehr FiO2 die Sättigung kaum. Was fehlt, ist Druck: CPAP/EPAP eröffnet überflutete Alveolen und senkt die Vorlast.',
      'Ist die schnelle Kammerfrequenz Ursache oder Folge? Zeichen der Lebensgefahr nach ERC/GRC 2025 sind Schock, Synkope, myokardiale Ischämie und schwere Herzinsuffizienz mit Lungenödem – dann synchronisierte Kardioversion. Bei Sinustachykardie ausdrücklich nicht.',
      'Vorhofflimmern kostet den Vorhofbeitrag zur Füllung, und kurze RR-Abstände kosten Schlagvolumen. Deshalb ist die am Monitor gezählte Frequenz höher als der tastbare Puls (Pulsdefizit).',
      'Vorlastsenkung richtet sich nach dem Blutdruck: Vasodilatatoren sind im Lungenödem-Algorithmus erst ab systolisch 110 mmHg vorgesehen, Schleifendiuretika in jedem Ast.',
      'Volumen ist hier kein Mittel der Wahl: jede Kristalloidgabe hebt den Füllungsdruck und damit das Lungenwasser.',
      'Ein erhöhtes Troponin ist zunächst eine akute Myokardschädigung. Ohne Ischämiezeichen ist es kein Infarkt; die Begriffe „Typ 1“ und „Typ 2“ gibt es seit der Fünften Universellen Definition 2026 nicht mehr.',
    ],
    patient: { sex: 'm', heightCm: 174, weightKg: 82, age: 78 },
    vignette: {
      setting: 'Notaufnahme, Schockraum',
      text: [
        '78-jähriger Patient, bekannte Herzinsuffizienz und seit Jahren Vorhofflimmern unter Antikoagulation. Seit zwei Tagen zunehmende Luftnot, seit heute Nacht nur sitzend möglich. Die Ehefrau berichtet, die Wassertablette sei vergessen worden, seit die Enkel da waren.',
        'Beim Eintreffen sitzend, nass geschwitzt, spricht in Zwei-Wort-Sätzen, brodelndes Atemgeräusch bis ans Bett hörbar. Der Rettungsdienst hat zwei Hübe Nitro-Spray und eine Maske mit Reservoir 15 l/min gegeben. Aktuelle Vitalparameter: siehe Monitor.',
      ],
    },
    initial: { o2Device: 'nrb' },
    vascularAccess: { initial: ['pvk'] },
    lytes: { na: 138, k: 4.0, cl: 102 },
    sono: {
      lvNote: 'Linker Ventrikel deutlich eingeschränkt, Vorhof groß, Vena cava weit und kaum atemvariabel; beidseits dichte B-Linien (Falldesign)',
    },
    guideline: {
      minLevel: 2,
      title: 'Akutes kardiales Lungenödem: Sauerstoff, Überdruck, Vorlast',
      source: 'DGK Master Pocket-Leitlinie Akutversorgung 2026/2027, S. 20 (Algorithmus Lungenödem); ERC/GRC 2025 Peri-Arrest-Tachykardien; ESC Vorhofflimmern 2024 (deutsche Pocket-Fassung S. 37)',
      items: [
        { id: 'niv', label: 'Atmungsunterstützung mit Überdruck (Empfehlungsgrad IIa)', check: 'setVentilator', mode: 'NIV', withinSec: 900 },
        { id: 'diuretic', label: 'Schleifendiuretikum (Empfehlungsgrad I in jedem Ast)', check: 'med', ids: ['furosemide_iv'], withinSec: 1200 },
        { id: 'abg', label: 'Blutgasanalyse (Zielbereich der Sättigung neu bewerten)', check: 'abg', withinSec: 900 },
      ],
    },
    params: {
      // Rhythmus- und Lungenödemmodul. Alle Startwerte stehen zusätzlich exakt in levelParams
      // (Tabelle in /mnt/project-files/faelle/Fall-06-Lungenoedem-Tachyarrhythmie.md, Abschnitt 4).
      rhythmModel: true,
      rhythm0: 'af',
      hrMax: 195,
      afAtrialLoss: [0.16, 0.2],
      afRrCv: 0.30,
      edemaModel: true,
      lapThreshold: 18,
      lapPerLiter: 6,
      // Ab Schweregrad 3 ist die Kammerfrequenz Mittreiber: kurze Diastole, unvollständige Entleerung
      // des Vorhofs, steigender Füllungsdruck. Schweregrad 1–2 ohne diese Kopplung (Frequenz = Folge).
      lapPerRate: [0, 1.0],
      lapNitrate: 7,
      lapDiuretic: 6,
      // Bildung und Abfluss des Lungenwassers so aufeinander abgestimmt, dass der Startzustand steht
      // (lap0 = 18 + 13,33 · water0) und eine Druckänderung in etwa 30 min wirkt.
      edemaGain: 0.0015,
      edemaClear: 0.02,
      shuntDry: 0.03,
      shuntPerWater: 0.45,
      complianceDry: 0.075,
      compliancePerWater: 0.45,
      // Arterielle Compliance beim 78-Jährigen geringer als im Modellstandard (steifere Gefäße)
      cArt: 1.1,
      // Überflutete Alveolen öffnen schon bei moderatem Druck wieder (CPAP) und fallen ohne PEEP
      // rasch zu: niedrige Schwelle, kleiner Öffnungsaufschlag. Lehrkalibrierung.
      pClose50: 8,
      openingOffset: 6,
      // Nachlastentlastung durch Überdruck beim insuffizienten Ventrikel (Lehrkalibrierung)
      peepAfterloadRelief: 0.035,
      // Nach erfolgreicher Kardioversion bleibt eine Sinustachykardie, aber keine 165/min
      hrExtraSinus: 25,
      // Atmung: Orthopnoe mit hoher Atemarbeit, erhöhter Totraum, erschöpfte Pumpe
      vco2: 220,
      vo2: 270,
      hb: 13.5,
    },
    levelParams: {
      // Startwerte gegen Abschnitt 4 des Falldokuments kalibriert (Messwerte nach dem Einschwingen in
      // docs/MODELL.md). lap0 folgt aus water0, damit das Lungenwasser im Startzustand im Gleichgewicht ist.
      1: { water0: 0.791, lap0: 26.9, hrRef: 125, hrExtra: 80.5, contractility: 0.856, svrFactor: 1.25, stressedVolume: 1.15, afAtrialLoss: 0.16, lapPerRate: 0, shuntPerWater: 0.45, vdAlvFrac: 0.03, veMax: 24, pimax: 66, rrBase: 22.5, co2Setpoint: 48, paco2Initial: 48, hco3Base: 23.3, lactate0: 2.44, lactateProduction: 0.0075, encephalopathy: 0 },
      2: { water0: 0.836, lap0: 29.1, hrRef: 145, hrExtra: 77.7, contractility: 0.61, svrFactor: 1.2, stressedVolume: 1.12, afAtrialLoss: 0.17, lapPerRate: 0, shuntPerWater: 0.45, vdAlvFrac: 0.071, veMax: 22, pimax: 62, rrBase: 24.4, co2Setpoint: 51, paco2Initial: 51, hco3Base: 21.3, lactate0: 3.41, lactateProduction: 0.001, encephalopathy: 0 },
      3: { water0: 0.9, lap0: 30.0, hrRef: 165, hrExtra: 66, contractility: 0.508, svrFactor: 1.1, stressedVolume: 1.1, afAtrialLoss: 0.19, lapPerRate: 1.5, shuntPerWater: 0.50, vdAlvFrac: 0.058, veMax: 20, pimax: 56, rrBase: 23.8, co2Setpoint: 55, paco2Initial: 55, hco3Base: 22.6, lactate0: 3.26, lactateProduction: 0.0005, encephalopathy: 0 },
      4: { water0: 0.95, lap0: 30.7, hrRef: 180, hrExtra: 72, contractility: 0.615, svrFactor: 1, stressedVolume: 1.05, afAtrialLoss: 0.2, lapPerRate: 1, shuntPerWater: 0.50, vdAlvFrac: 0.22, veMax: 13.5, pimax: 50, rrBase: 24, co2Setpoint: 62, paco2Initial: 62, hco3Base: 20.5, lactate0: 5.6, lactateProduction: 0.0135, encephalopathy: 0 },
    },
    progression: {
      // Erschöpfungsuhr: die Atempumpe ermüdet weiter, solange der Überdruck fehlt
      pimax: { perMin: -0.08, limit: 32, haltedBy: 'edema', residual: { 1: 0.2, 2: 0.3, 3: 0.4, 4: 0.5 } },
    },
    events: [],
    targets: { spo2Min: 94, spo2Max: 98, mapMin: 65 },
    targetQuiz: {
      minLevel: 3,
      items: [
        { id: 'spo2', label: 'Ziel-Sättigung in der kardialen Akutversorgung', unit: '%', metric: 'spo2', ref: { min: 94, max: 98 }, tol: 0, dec: 0, refText: '94–98 %', source: 'DGK-Pocket-Leitlinie kardiogener Schock 2020, S. 30 (SaO2 94–98 %)' },
        { id: 'map', label: 'MAP-Untergrenze dieses Falls', unit: 'mmHg', metric: 'map', ref: { min: 65 }, tol: 0, dec: 0, refText: '≥ 65 mmHg', source: 'Simulationsziel dieses Falls (Projektfestlegung)' },
        { id: 'ph', label: 'pH, ab dem der Fall als stabilisiert gilt', unit: '', metric: 'ph', ref: { min: 7.25 }, tol: 0.02, dec: 2, refText: '≥ 7,25 und Laktat fallend', source: 'Simulationsziel dieses Falls (Projektfestlegung)' },
      ],
    },
    completion: {
      stableSeconds: 300,
      timeLimitSec: 5400,
      criteria: [
        { id: 'spo2', label: 'SpO2 94–98 % (kardiale Akutversorgung; FiO2 zurücknehmen)', metric: 'spo2', min: 94, max: 98 },
        { id: 'map', label: 'MAP ≥ 65 mmHg', metric: 'map', min: 65 },
        { id: 'ph', label: 'pH ≥ 7,25 bei fallendem Laktat', metric: 'ph', min: 7.25 },
        { id: 'lactate', label: 'Laktat nicht mehr steigend', metric: 'lactateImproving', equals: true },
      ],
      checklist: [
        { id: 'niv', label: 'CPAP/NIV begonnen', action: 'setVentilator', mode: 'NIV' },
        { id: 'diuretic', label: 'Schleifendiuretikum gegeben', action: 'med', ids: ['furosemide_iv'] },
        { id: 'abg', label: 'Blutgasanalyse', action: 'abg' },
        { id: 'ecg12', label: '12-Kanal-EKG (Rhythmus und Ischämiezeichen)', action: 'ecg12' },
      ],
      criticalErrors: ['cardioversionWhenStable', 'unsynchronizedCardioversion', 'oxygenOnlyDespiteFailure', 'crystalloidInEdema', 'vasodilatorBelowThreshold', 'severeHypoxemia', 'sustainedHypotension', 'intubationWithoutPreox', 'paralysisWithoutHypnosis', 'apneaUnventilated', 'injuriousVentilation'],
    },
    goals: [
      'Oxygenierung und Atemarbeit zuerst: Überdruck vor Tubus, Sauerstoff nach Zielbereich',
      'Vorlast nach Blutdruck senken und entwässern',
      'Dann erst die Rhythmusentscheidung: Ist die Frequenz Ursache oder Folge?',
    ],
  },
};

/** Löst die Szenarioparameter für eine Schwere 0..1 auf. */
export function resolveParams(scenario, severity, level) {
  const p = { ...BASE_PARAMS };
  for (const [key, value] of Object.entries(scenario.params)) {
    p[key] = Array.isArray(value) ? value[0] + (value[1] - value[0]) * severity : value;
  }
  // stufenspezifische Abweichungen (z. B. leichter Basisfall auf Stufe 1)
  Object.assign(p, scenario.levelParams?.[level] ?? {});
  return p;
}

export function listScenarios() {
  return Object.values(SCENARIOS).map(({ id, title, summary, goals }) => ({ id, title, summary, goals }));
}
