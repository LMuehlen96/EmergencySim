// Ampullarium: Medikamentenkatalog des Simulators.
// Dosierungen und Zubereitungen sind typische Erwachsenen-Standards (Orientierung an Fachinformationen und Leitlinien);
// sie sind vor Lehrveröffentlichung fachlich zu prüfen und an lokale Standards anzupassen. Wirkungen im Modell sind
// vereinfacht (siehe docs/MODELL.md, Abschnitt Medikamente). `model` beschreibt, was der Simulator tatsächlich abbildet.

export const DRUG_GROUPS = [
  { id: 'resp', label: 'Atemwege / Bronchodilatation' },
  { id: 'steroid', label: 'Glukokortikoide' },
  { id: 'analg', label: 'Analgesie / Antagonisten' },
  { id: 'circ', label: 'Kreislauf' },
  { id: 'abx', label: 'Antiinfektiva' },
  { id: 'misc', label: 'Antipyrese' },
];

export const DRUG_CATALOG = [
  // --- Atemwege
  { id: 'salbutamol_neb', group: 'resp', name: 'Salbutamol', route: 'vernebelt', unit: 'mg', std: 2.5, min: 1.25, max: 5, step: 1.25,
    prep: 'Fertiginhalat 2,5 mg/2,5 ml', onset: '5 min, Maximum 15–30 min, Dauer 3–4 h',
    info: 'Kurzwirksames β2-Sympathomimetikum (SABA). Erstlinie bei Exazerbation von COPD und Asthma, Wiederholung nach Wirkung.',
    model: 'Bronchodilatation (senkt den reversiblen Atemwegswiderstand), leichte Tachykardie, geringer Laktatanstieg.' },
  { id: 'ipratropium_neb', group: 'resp', name: 'Ipratropiumbromid', route: 'vernebelt', unit: 'mg', std: 0.5, min: 0.25, max: 0.5, step: 0.25,
    prep: 'Fertiginhalat 0,5 mg/2 ml', onset: '15 min, Maximum 1–2 h, Dauer 4–6 h',
    info: 'Kurzwirksames Anticholinergikum (SAMA), meist kombiniert mit Salbutamol.',
    model: 'Bronchodilatation ohne systemische β-Wirkung.' },
  { id: 'combo_neb', group: 'resp', name: 'Salbutamol + Ipratropium', route: 'vernebelt', unit: 'Dosis', std: 1, min: 1, max: 1, step: 1,
    prep: 'Salbutamol 2,5 mg + Ipratropium 0,5 mg', onset: '5–15 min',
    info: 'Übliche Kombination bei COPD-Exazerbation (SABA + SAMA).',
    model: 'Stärkere Bronchodilatation als die Einzelsubstanzen.' },
  { id: 'terbutaline_sc', group: 'resp', name: 'Terbutalin', route: 's. c.', unit: 'mg', std: 0.25, min: 0.25, max: 0.5, step: 0.25,
    prep: '1 Ampulle = 0,5 mg/1 ml', onset: '5–15 min, Dauer ca. 4 h',
    info: 'Systemisches β2-Sympathomimetikum. Vor allem beim schweren Asthma, wenn die Inhalation nicht möglich ist oder nicht ausreicht. Bei COPD keine Routineempfehlung (Leitlinien setzen auf inhalative Therapie). Nebenwirkungen: Tachykardie, Tremor, Hypokaliämie, Laktatanstieg. Wiederholung frühestens nach 15–30 min, max. 0,5 mg je Gabe.',
    model: 'Bronchodilatation mit verzögertem Beginn; deutlichere Tachykardie und mehr Laktat als inhalativ.' },
  { id: 'magnesium_iv', group: 'resp', name: 'Magnesiumsulfat', route: 'i. v. über 20 min', unit: 'g', std: 2, min: 1, max: 2, step: 1,
    prep: '2 g in 50–100 ml NaCl 0,9 %', onset: 'während der Infusion, Dauer Stunden',
    info: 'Beim schweren Asthmaanfall als Zusatztherapie empfohlen. Bei COPD-Exazerbation nur geringe und uneinheitliche Evidenz. Nebenwirkungen: Flush, Blutdruckabfall.',
    model: 'Geringe zusätzliche Bronchodilatation, leichter SVR-Abfall.' },
  // --- Glukokortikoide
  { id: 'prednisolone_iv', group: 'steroid', name: 'Prednisolon', route: 'i. v.', unit: 'mg', std: 50, min: 25, max: 250, step: 25,
    prep: 'Trockensubstanz 50 mg / 100 mg / 250 mg', onset: 'Wirkbeginn nach Stunden; klinischer Nutzen über Tage',
    info: 'Systemisches Glukokortikoid bei COPD-Exazerbation: verkürzt Erholung, verbessert Lungenfunktion und Oxygenierung, senkt Rückfallrisiko (Leitlinie: ca. 40 mg Prednison-Äquivalent über 5 Tage). Beim Asthmaanfall ebenfalls Standard. Keine Akutwirkung in Minuten.',
    model: 'Leichte Abnahme des Atemwegswiderstands und Bremsung der Erschöpfung, beginnend nach ca. 30 min, zunehmend über ca. 2 h (zeitlich verdichtet).' },
  { id: 'hydrocortisone_iv', group: 'steroid', name: 'Hydrocortison', route: 'i. v.', unit: 'mg', std: 100, min: 50, max: 200, step: 50,
    prep: 'Trockensubstanz 100 mg', onset: 'Stunden',
    info: 'Bei septischem Schock mit anhaltendem Vasopressorbedarf (z. B. Noradrenalin ≥ 0,25 µg/kg/min) empfohlen: 200 mg/Tag (Surviving Sepsis Campaign 2021).',
    model: 'Verbessert über ca. 1 h langsam das Ansprechen auf Vasopressoren (Gefäßtonus +5–8 %).' },
  // --- Analgesie
  { id: 'morphine_iv', group: 'analg', name: 'Morphin', route: 'i. v.', unit: 'mg', std: 2, min: 1, max: 10, step: 1,
    prep: '10 mg/1 ml, auf 10 ml verdünnt (1 mg/ml)', onset: '5–10 min, Dauer 3–4 h',
    info: 'Opioid. Titriert in 1–2-mg-Schritten. Atemdepression, besonders bei Hyperkapnie.',
    model: 'Analgesie/Stressminderung, dosisabhängige Atemdepression.' },
  { id: 'naloxone_iv', group: 'analg', name: 'Naloxon', route: 'i. v.', unit: 'mg', std: 0.4, min: 0.04, max: 2, step: 0.04,
    prep: '0,4 mg/1 ml', onset: '1–2 min, Dauer 30–60 min (kürzer als Morphin!)',
    info: 'Opioidantagonist, titriert (z. B. 0,04–0,1 mg) bis zur ausreichenden Atmung. Remorphinisierung möglich.',
    model: 'Hebt die Opioidwirkung kürzer auf, als Morphin wirkt.' },
  // --- Kreislauf
  { id: 'norepinephrine_push', group: 'circ', name: 'Noradrenalin (Push-dose)', route: 'i. v.', unit: 'µg', std: 10, min: 5, max: 100, step: 5,
    prep: '1 mg auf 100 ml = 10 µg/ml', onset: '30–60 s, Maximum ca. 1,5 min, Dauer ca. 5 min',
    info: 'Kurzfristige Blutdruckstabilisierung (z. B. bei Narkoseeinleitung), Überbrückung bis zum Perfusor.',
    model: 'Vasokonstriktion, MAP-Anstieg.' },
  { id: 'epinephrine_push', group: 'circ', name: 'Adrenalin (Push-dose)', route: 'i. v.', unit: 'µg', std: 10, min: 5, max: 100, step: 5,
    prep: '1 mg auf 100 ml = 10 µg/ml', onset: '30–60 s, Dauer ca. 5 min',
    info: 'Wie Noradrenalin, zusätzlich inotrop und chronotrop.',
    model: 'MAP- und HF-Anstieg.' },
  { id: 'atropine_iv', group: 'circ', name: 'Atropin', route: 'i. v.', unit: 'mg', std: 0.5, min: 0.5, max: 3, step: 0.5,
    prep: '0,5 mg/1 ml', onset: '1 min, Dauer 30–60 min',
    info: 'Symptomatische Bradykardie: 0,5 mg, wiederholbar bis max. 3 mg (ERC).',
    model: 'Anhebung der Herzfrequenz (vagolytisch), abklingend über ca. 45 min.' },
  // --- Antiinfektiva
  { id: 'piptaz_iv', group: 'abx', name: 'Piperacillin/Tazobactam', route: 'i. v. Kurzinfusion', unit: 'g', std: 4.5, min: 4.5, max: 4.5, step: 4.5,
    prep: '4 g/0,5 g Trockensubstanz', onset: 'klinische Wirkung nach Stunden bis Tagen',
    info: 'Breitspektrum-β-Laktam. Bei Sepsis/septischem Schock: Antibiose innerhalb von 1 h nach Erkennen, Blutkulturen vorher, wenn ohne Verzögerung möglich (Surviving Sepsis Campaign 2021). Auswahl nach lokalem Erregerspektrum.',
    model: 'Keine messbare Wirkung innerhalb der Fallzeit; wird als Maßnahme gewertet.' },
  { id: 'meropenem_iv', group: 'abx', name: 'Meropenem', route: 'i. v. Kurzinfusion', unit: 'g', std: 1, min: 1, max: 2, step: 1,
    prep: '1 g Trockensubstanz', onset: 'klinische Wirkung nach Stunden bis Tagen',
    info: 'Carbapenem, z. B. bei Risiko multiresistenter Erreger. Bei Sepsis innerhalb von 1 h.',
    model: 'Keine messbare Wirkung innerhalb der Fallzeit; wird als Maßnahme gewertet.' },
  // --- Antipyrese
  { id: 'paracetamol_iv', group: 'misc', name: 'Paracetamol', route: 'i. v. über 15 min', unit: 'g', std: 1, min: 1, max: 1, step: 1,
    prep: '1 g/100 ml', onset: '15–30 min', info: 'Antipyretikum/Analgetikum; max. 4 g/Tag (≥ 50 kg).', model: 'Senkt das Fieber und damit O2-Bedarf und CO2-Produktion.' },
  { id: 'metamizole_iv', group: 'misc', name: 'Metamizol', route: 'i. v. Kurzinfusion', unit: 'g', std: 1, min: 0.5, max: 1, step: 0.5,
    prep: '1 g/2 ml, in 100 ml verdünnt', onset: '15–30 min', info: 'Antipyretisch/analgetisch; Blutdruckabfall bei rascher Gabe möglich.', model: 'Antipyrese, vorübergehender SVR-Abfall.' },
];

export const drugById = (id) => DRUG_CATALOG.find((d) => d.id === id);
