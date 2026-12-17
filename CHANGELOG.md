# Änderungsprotokoll

## 0.18.2 – 17.12.2026
- **Cycling nach Literatur kalibriert:** Neurale Inspirationszeit unter invasiver PSV durch den Dehnungsreflex verkürzt (Di Mussi 2016). Mehr Druckunterstützung verlängert jetzt die Zyklusverzögerung statt zu frühem Abbruch (Spahija 2010, Zhang 2020); Verzögerungen in der Größenordnung von Tassaux 2005 (COPD, PS 18, ETS 10 %: 1,27 s).
- **Neue Kennzahl** `peepiEndExpMean` (endexspiratorischer PEEPi aller Patientenzyklen).
- **Fehler behoben:** Dauerapnoe bei Überunterstützung, wenn keine Anstrengung mehr triggerte (Pmus-Amplitude eingefroren).
- 3 neue Tests (Spahija-Richtung, Tassaux bei Überunterstützung, keine Dauerapnoe). Offene Grenzen in MODELL.md 2.17c.

## 0.18.1 – 12.12.2026
- **Referenzdaten Atemmechanik** aus VitalDB (3.415 beatmete OP-Fälle) und eICU-Demo (163 beatmete Intensivpatienten): `docs/referenzdaten-beatmung.md`, Skript `tools/referenzdaten_beatmung.py`.
- **Fall Kammerflimmern:** Compliance 80 → 45 ml/cmH2O (beatmete Intensivpatienten nach Herzstillstand/Infarkt: Median 43, IQR 31–50).
- Neuer Test: Szenario-Compliance im Bereich beatmeter Intensivpatienten (eICU P5–P95; COPD als dokumentierte Ausnahme).
- Offen: kein Narkose-Effekt auf die Compliance; COPD-Compliance über den Intensivdaten (Untergruppe zu klein).

## 0.18.0 – 09.12.2026
- **Verspätetes Inspirationsende unter PSV:** Läuft die Druckunterstützung über die Einatmung des Patienten hinaus, aktiviert er die Exspirationsmuskulatur. Das bremst den Fluss und erzeugt eine sichtbare **Druckspitze am Hubende**; ab +3 cmH2O beendet der Respirator den Hub druckgesteuert (Modellannahme, siehe MODELL.md 2.17c). Ein höherer Exspirationstrigger verringert Verzögerung und Druckspitze (Richtung wie Tassaux 2005). Bei NIV vorerst nicht aktiv.
- **Ti max** (maximale Inspirationszeit flussgesteuerter Hübe) für PSV und NIV S/ST einstellbar (0,8–3 s); Ti min in der Engine (0,2–1,5 s).
- **Asynchronie-Kennzahlen** in der Engine (`snapshot().ventilator.async`): Zyklusverzögerung, zu frühes/verspätetes Inspirationsende, ineffektive Anstrengungen, Doppel-/Autotrigger pro Minute, intrinsischer PEEP beim Trigger. Grundlage für das Lernmodul „Master of Air“.
- **Lernhinweise** (Stufe 1–2) bei verspätetem oder zu frühem Inspirationsende und bei ineffektiven Atemanstrengungen.
- Neurale Inspirationszeit je Szenario einstellbar (`params.tiTtot`, Standard 0,4).
- Bekannte offene Abweichungen dokumentiert (intrinsischer PEEP reagiert kaum auf den Exspirationstrigger; zu frühes Cycling bei stark dyspnoeischem COPD-Patienten unter hoher Druckunterstützung).

## 0.17.0 – 06.12.2026
- **Layout:** Monitor links, fortlaufender Verlauf (Dokumentation) daneben auf Monitorhöhe (PC-Ansicht); Untersuchungsbefunde in eigener Spalte „Befunde“ rechts neben den Bedienreitern.
- **Monitor zeilenweise wie am Gerät:** EKG ↔ HF, ABP-Kurve ↔ Blutdruckwerte, Pleth ↔ SpO2, Paw ↔ etCO2/AF, Flow ↔ Vigilanz, Volumen ↔ Temperatur. Ohne Arterie zeigt die ABP-Zeile „keine invasive Messung – NIBP“.
- **Leiste unter dem Monitor:** Zugangsübersicht (z. B. „PVK 18 G · i.o. Humerus · 3600/5400 ml/h“) und Maßnahmen mit Zeitvorgabe als Chips: Countdown, gelb bei < 2 min, grün mit Minute wenn erledigt, rot wenn zu spät. Stufe 1–2 alle Maßnahmen, ab Stufe 3 nur erledigte.
- **Reiter nach System:** Untersuchung nach ABCDE (neu: Atemweg A, „ABCDE komplett“); Kreislauf mit Zugängen, Arterie, NIBP, Blutung, Wärme; neuer Reiter „Labor & Diagnostik“ (BGA, Gerinnungslabor, Blutkulturen, 12-Kanal-EKG, Sono). Beatmungsgerät und Reanimation bleiben eigene Schnellzugriffe (Tasten 4 und 7).
- **Wärme:** „Wärmeerhalt“ (stoppt die Auskühlung, Infusionswärmer) und „Aktive Erwärmung“ (Warmluftdecke, ca. +1 °C/h) getrennt.
- **Schmerz:** NRS je Fall in Untersuchung E; Schmerz erhöht HF und SVR; Opioide wirken erst atemdepressiv, wenn der Schmerz behandelt ist. Analgetische Wirkung für Paracetamol, Metamizol, Morphin, Fentanyl (neu) und Ketamin analgetisch (neu im Ampullarium).
- **Narkose** wahlweise in mg/kg oder mg absolut (mit Umrechnung).
- **Kaliumchlorid** im Ampullarium (Kurzinfusion über 60 min, nie als Bolus).
- **Schockserie:** Beim am Monitor beobachteten Stillstand mit sofort verfügbarem Defibrillator (VF/ACS) bis zu 3 Schocks in Folge ohne CPR-Fehler; die Serie zählt im ALS-Algorithmus als 1. Schock (ERC 2025). CPR und Adrenalin in der Checkliste nur, wenn indiziert.
- **Sono:** Pleura rechts und links jeweils angegeben.
- **12-Kanal-EKG:** Kopfzeile ohne Fallbezeichnung/Diagnose.
- **Citrat neu kalibriert:** EK senken iCa wenig, FFP und TK deutlich (vorher alle Blutprodukte gleich stark).

## 0.16.1 – 06.12.2026
- Gefäßzugang auf **allen Stufen** eine Aufgabe (i.v.-Maßnahmen erst nach Anlage), gestaffelt:
  - Stufe 1: Standard-PVK 18 G (grün), gelingt immer.
  - Stufe 2: Standard-PVK 18 G; im Schock nur 50 % Erfolg → erneuter Versuch oder i.o.-Zugang.
  - Stufe 3–4: zusätzlich Kanülengröße, i.o.-Ort und ZVK wählbar.
  - Durchflussgrenzen gelten auf allen Stufen (Stufe 1–2 entsprechend 18 G bzw. i.o.).

## 0.16.0 – 06.12.2026
- **Maximaler Durchfluss je Zugang:** Summe aller Laufraten (Infusionen, Blutprodukte, Perfusoren) kann die Kapazität der liegenden Zugänge nicht überschreiten. Perfusoren haben Vorrang; Infusionen laufen anteilig langsamer, mit Warnung im Verlauf und „läuft nur X von Y ml/h“ in der Infusionsliste.
  - PVK wählbar 14/16/18/20/22 G (≈ 240/180/90/60/35 ml/min), i.o. Humerus/Tibia (ohne Druckbeutel 84/73, mit 153/165 ml/min, Ong et al. 2009), ZVK 3-lumig (52 + 26 + 26 ml/min). Werte für Wasser unter Schwerkraft.
  - Druckbeutel (300 mmHg) als Schalter; Faktor 1,5 für PVK/ZVK ist eine Annahme.
  - Mehrere Zugänge addieren sich; Anzeige „max. … ml/h, angefordert … ml/h“. Stufe 1–2: ein PVK 18 G.

## 0.15.0 – 06.12.2026
- **Gefäßzugang als Aufgabe (Stufe 3–4, alle Fälle):** Ohne Zugang werden i.v.-Maßnahmen (Infusionen, Blutprodukte, Perfusoren, i.v.-Medikamente, Narkose, Reanimationsmedikamente) abgelehnt; Inhalation, O2, s.c.-Gaben gehen weiter.
  - Peripherer Zugang (PVK): 1–2 min, Erfolg 90 %, im Schock (RR sys < 90 oder MAP < 65 mmHg oder Stillstand) 50 %; danach erneuter Versuch, i.o.-Zugang (ca. 1 min, 95 %) oder ZVK (ca. 15 min, 95 %). Nur eine Punktion gleichzeitig.
  - VF/ACS (innerklinischer Stillstand): peripherer Zugang liegt bereits (Falldesign). Stufe 1–2: Zugang vorhanden.
  - Statusleiste „kein Gefäßzugang“, Debriefing mit allen Punktionen und Lernpunkt „Gefäßzugang verzögert“ (früh auf i.o. wechseln).
- **Leitliniengerechte Therapie als sekundäre Lernpunkte (Stufe 3–4)** – ohne Einfluss auf die akute Stabilisierung, im Debriefing mit Zeitpunkt und Quelle:
  - Sepsis: Hour-1-Bundle der Surviving Sepsis Campaign (Laktat, Kontrolle bei > 2 mmol/l, Blutkulturen vor Antibiotikum, Antibiotikum, 30 ml/kg bei Hypotonie/Laktat ≥ 4, Vasopressor). Neuer Button „Blutkulturen“.
  - COPD: Bronchodilatator, systemisches Glukokortikoid, keine Hyperoxie.
  - VF/ACS: 12-Kanal-EKG nach ROSC, Herzkatheter anmelden (neuer Button), ASS, Heparin (neue Ampullarium-Gruppe „Antithrombotika (ACS)“).

## 0.14.0 – 04.12.2026
- **12-Kanal-EKG in allen Fällen:** Button „12-Kanal-EKG“ unter „Untersuchen“. Standardausdruck 3 × 4 Ableitungen plus Rhythmusstreifen II, 25 mm/s, 10 mm/mV, Millimeterraster; digitale Anzeige mit Auswahl früherer EKGs, „Drucken / als PDF“ im A4-Querformat; im Verlauf „EKG anzeigen“.
  - Synthese aus Herzvektoren (P, QRS, ST, T, U projiziert auf die Ableitungsachsen, neues Modul `src/ecg12.js`). Rhythmus und Frequenz aus dem Modell (Sinus, Kammerflimmern, pVT, Asystolie, PEA), QT nach Bazett, Kaliumzeichen (Hyper-/Hypokaliämie) aus den Elektrolyten, Osborn-Welle bei Hypothermie < 32,5 °C.
  - Befundmuster je Fall über `ecg12` in der Szenario-Konfiguration (für künftige Fälle wiederverwendbar): VF/ACS Vorderwand-STEMI mit reziproken Senkungen; COPD P pulmonale, Rechtslage, Niedervoltage; Sepsis/Trauma Sinustachykardie.
  - Automatische Messung (HF, PQ, QRS, QT/QTc, Achse) ohne Interpretation; Auflösung im Debriefing. Unter laufenden Kompressionen abgelehnt.
  - VF/ACS: Checklistenpunkt „12-Kanal-EKG nach ROSC“.

## 0.13.0 – 04.12.2026
- **Alarmgrenzen am Monitor (alle Fälle, alle Stufen):** Grenzen für HF, SpO2, RR systolisch, MAP, etCO2, AF und Temperatur jederzeit anpassbar (Button „Grenzen“, Taste A). Außerhalb der Grenzen blinkt der Wert, mit Ton ertönt ein Alarm mittlerer Priorität (zwei Töne, alle 12 s); kritische Werte weiter mit dem bisherigen Alarm. Die Grenzen stehen klein an den Monitorwerten. Voreinstellungen sind Beispielwerte.
- Eigene Zielwerte mit Monitorbezug (z. B. Trauma: RR systolisch, Temperatur; COPD/Reanimation: SpO2; Sepsis/Reanimation: MAP) und Alarmgrenzen sind gekoppelt; Laborziele sind im selben Dialog während des Falls änderbar. Debriefing: Grenzen am Ende, Anzahl Anpassungen, Zeit außerhalb der eigenen Grenzen.
- **Sonographie:** eFAST und RUSH (Pumpe – Tank – Gefäße) unter „Untersuchen“, Befunde aus dem Modellzustand (Kontraktilität, rechtsatrialer Druck → V. cava, Pneumothorax vor/nach Entlastung, Lungenbild des Falls) plus Fallbefunde (Trauma: freie Flüssigkeit im Becken mit Hinweis auf Grenzen der FAST bei retroperitonealer Blutung; Sepsis: B-Linien; VF/ACS: Wandbewegungsstörung). Checkliste Trauma: eFAST innerhalb von 10 min.
- **BGA mit Elektrolyten in allen Fällen:** Na⁺, K⁺, Cl⁻, iCa²⁺ und Anionenlücke. Kalium mit Azidose-Shift und β2-Mimetika-Effekt, iCa mit pH-Abhängigkeit bzw. aus dem Gerinnungsmodell (Trauma Stufe 3–4). Laborrauschen aus eigenem Zufallsstrom, damit der Physiologieverlauf gleich bleibt.

## 0.12.0 – 04.12.2026
- **Gerinnungsmanagement beim Polytrauma (Stufe 3–4)** nach der Europäischen Leitlinie (6. Aufl. 2023):
  - Modell der traumainduzierten Koagulopathie: Fibrinogen, Thrombozyten, Quick, ionisiertes Calcium, Temperatur, pH und (Stufe 4) Hyperfibrinolyse. Verbrauch über die Blutung, Verdünnung durch Kristalloide und EK, Citrat aus Blutprodukten senkt iCa, kalte Infusionen kühlen aus. Die Gerinnungsstörung verstärkt die Blutung; nach Blutungskontrolle bestimmt sie die diffuse Restblutung.
  - Neue Maßnahmen: Gerinnungslabor (Quick/INR, aPTT, Fibrinogen nach Clauss, Thrombozyten; Ergebnis nach ca. 20 min), Wärmeerhalt mit Infusionswärmer, FFP und Thrombozytenkonzentrat als Blutprodukte, im Ampullarium Gruppe „Gerinnung“ (Tranexamsäure, Fibrinogenkonzentrat, PPSB, Calciumchlorid, Calciumgluconat). iCa in der BGA.
  - Neue Fallziele ab Stufe 3: Fibrinogen > 1,5 g/l, iCa ≥ 1,1 mmol/l, Temperatur ≥ 36 °C oder steigend unter Wärmung. Checkliste: Tranexamsäure früh, Gerinnungslabor, Wärmeerhalt, Fibrinogen bzw. Calcium bei Indikation.
  - Befund E: diffuses Nachsickern und Kältezittern als sichtbare Zeichen. Debriefing-Abschnitt „Gerinnungsmanagement“.
  - Bisheriges pauschales Stufe-4-Ereignis „Koagulopathie“ (feste Restblutung 30 %) durch das Modell ersetzt.
- **Eigene Zielwerte (Stufe 3–4, alle Fälle):** In der Fallvignette legen Lernende ihre Zielwerte fest (z. B. Trauma: SBP, Hb, Fibrinogen-Schwelle, Thrombozyten, iCa, Temperatur). Das Debriefing vergleicht sie mit der Leitlinie (mit Quelle und Empfehlungsnummer) und zeigt, ob der Endwert im eigenen Ziel lag.

## 0.11.1 – 04.12.2026
- Erwachen nach ROSC realistischer: Bisher blieb nach jedem Stillstand, auch nach wenigen Sekunden, eine Vigilanzminderung von mindestens 0,2 (GCS höchstens 13) dauerhaft bestehen, und die Erholung lief immer mit τ 150 s. Jetzt hängen bleibende Minderung und Aufwachgeschwindigkeit von der Ischämie-Dosis der Episode ab (No-Flow + ½ CPR-Zeit); unter 60 s keine bleibende Minderung.
- Lernpunkt „Atemweg nach ROSC“ im Debriefing: Wird der Patient nach kurzem Stillstand innerhalb von 5 min wieder wach, wird der Verzicht auf eine Intubation als richtige Entscheidung bestätigt bzw. eine Intubation als vermutlich nicht notwendig erklärt (Risiken: Hypotonie bei Stunning, Verzögerung der Diagnostik). Bleibt er komatös ohne Atemwegssicherung, erscheint „Fortbestehendes Koma nach ROSC“.
- Hinweis „Atemweg sichern?“ nicht mehr während des Stillstands und nicht in den ersten 2 min nach kurzem Stillstand (Aufwachen abwarten).
- VF/ACS: Checklistenpunkt „Atemweg/Beatmung im Stillstand“ entfällt, wenn jeder Stillstand mit unter 60 s Ischämiezeit beendet wurde.
- UI: Atemweg/O2-Reiter aufgeräumt (O2-Kacheln mit Flowbereich, Flow-Stepper, Atemweg-Buttons im Raster, Beutel-Maske als Umschalter); Kachel „NIV-Maske“ startet NIV und springt zum Beatmungsgerät.

## 0.11.0 – 04.12.2026
- **Bedienung wie am Gerät:**
  - Reiter „Atemweg/O2“: Sauerstoffgabe mit Gerät (Raumluft, Nasenbrille 1–6 l/min, einfache Maske 5–10 l/min, Maske mit Reservoir 10–15 l/min) und frei wählbarem Flow, mit FiO2-Faustregel. Dazu Atemweg freimachen, Beutel-Maske, Intubieren/Extubieren, Absaugen, Thoraxentlastung.
  - Reiter „Beatmungsgerät“: ein Gerät für NIV (Maske: CPAP, S, S/T, T) und invasive Beatmung (Tubus: VC-CMV, PC-CMV, CPAP/ASB, T-Stück). Invasive Modi sind erst nach Intubation wählbar, NIV-Modi nur ohne Tubus.
  - Je Modus nur die passenden Drehregler; Übernehmen und Standby; noch nicht übernommene Änderungen gelb markiert; Ti oder I:E wählbar.
- **Befund und Fallziel stimmen überein:** Atemarbeit, Erschöpfungstrend und das Ziel „Atemarbeit tragfähig“ beruhen auf derselben Einschätzung (neu: Stufe „mäßig erhöht – tragfähig“).
- **Blickdiagnose in der Statusleiste:** sichtbare Zeichen erscheinen als kleines Pop-up und bleiben als Hinweis stehen, solange sie bestehen. Dazu gehören Einziehungen, Atemhilfsmuskulatur, paradoxe Atmung, Zyanose, Schnarchen, Somnolenz, Marmorierung, Schwitzen und „reagiert nicht“.
- **Narkose/Relaxierung:**
  - Die Statusleiste nutzt dieselben Kriterien wie die Intubation: „narkotisiert + relaxiert – intubationsbereit“ bzw. Warnung „relaxiert, aber nicht narkotisiert“.
  - Bei Ablehnung der Intubation wird der fehlende Teil genannt.
- **PPV am Monitor** bei arterieller Kurve und kontrollierter Beatmung, mit Hinweis auf eingeschränkte Verwertbarkeit (Eigenatmung, VT < 8 ml/kg).

## 0.10.0 – 04.12.2026
- **COPD Stufe 1 als Basisfall:** mittelschwere Exazerbation (Start pH ca. 7,31, PaCO2 ca. 57) mit gut reversibler Obstruktion.
  - Mit titriertem O2 (88–92 %) und Inhalation (SABA + SAMA) ohne NIV in ca. 15–20 min stabilisierbar.
  - Ohne Therapie verschlechtert sich der Patient (nach 30 min pH ca. 7,17, GCS ca. 10).
  - Mit weiter 10 l O2 über Maske ist der Fall nicht lösbar (O2-induzierte Hyperkapnie, Fehler „Hyperoxie“).
- **Ampullarium** (Reiter „Medikamente“, `src/drugs.js`): Katalog mit Gruppen, Suche und Detailkarte. Je Medikament Dosis (Standard, Bereich), Zubereitung, Wirkbeginn, Hinweise und die tatsächliche Wirkung im Modell; Einzelhöchstdosen werden abgelehnt. Neue Medikamente:
  - **Prednisolon:** verzögerte Wirkung (Widerstand ↓, bremst die Erschöpfung; Beginn ca. 30 min, zeitlich verdichtet).
  - **Terbutalin s. c.:** Resorption τ 8 min, Bronchodilatation, deutlich systemische β2-Wirkung; Hinweis, dass bei COPD keine Routineempfehlung besteht.
  - **Magnesiumsulfat:** gering bronchodilatierend, leichter SVR-Abfall; Hinweis auf geringe Evidenz bei COPD.
  - **Hydrocortison:** langsam besseres Vasopressor-Ansprechen.
  - **Atropin.**
  - **Piperacillin/Tazobactam und Meropenem:** ohne Modellwirkung, werden als Maßnahme gewertet.
- **Checkliste:**
  - COPD: „Systemisches Glukokortikoid“ ergänzt.
  - Sepsis: „Breitspektrum-Antibiose innerhalb 1 h“ ergänzt (später gegeben → „zu spät“).
  - Der Punkt NIV/Atemunterstützung zählt erst, wenn der pH sich unter Basistherapie 5 min nicht bessert, und entfällt, wenn der Fall ohne Atemunterstützung stabilisiert wurde.

## 0.9.0 – 03.12.2026
Bedienung:
- **BGA:**
  - Einheiten und Referenzbereiche; auffällige Werte rot mit ↑/↓, Trend ▲/▼ zur vorherigen BGA.
  - Neues BGA-Feld über den Fallzielen; die BGA-Taste zeigt den Countdown bis zum Ergebnis.
  - Bei fertigem Ergebnis erscheint ein auffälliges Ergebnisfenster oben in der Mitte (OK oder Esc), und das BGA-Feld blinkt.
- **Infusionen:**
  - Volumen und Laufrate in ml/h frei wählbar, mit Anzeige der Dauer; Schnellwahl für Bolus, Erhaltung, EK und Druckinfusion.
  - Laufende Infusionen mit Restvolumen, „Rate ändern“ und „stoppen“ (neue Aktionen `fluidRate`, `fluidStop`).
- **Beatmung:** Zeitsteuerung wahlweise über Ti oder über das I:E-Verhältnis. Bei I:E folgt Ti der Atemfrequenz; die Gegengröße wird angezeigt.
- **Monitor-Töne (Taste T):** Pulston mit SpO2-abhängiger Tonhöhe (ca. 1 Halbton je %-Punkt) und Alarmton bei SpO2 < 85 %, HF < 40 oder > 150, MAP < 55 sowie im Kreislaufstillstand.
- **NIBP:** Das Alter der Messung steht jetzt auch in der kompakten Leiste (Handy). Ab 90 s wird die Messung als „veraltet“ gekennzeichnet.

Physiologie und Didaktik:
- **Stabilisierung ist das Ziel:** Das Kriterium „Atmung stabil“ ist auch ohne NIV/Intubation erfüllt, wenn keine Versagenszeichen bestehen.
- **Checkliste Atemunterstützung:** Der Punkt „Atemunterstützung/NIV“ zählt nur, wenn die Basistherapie ≥ 3 min nicht stabilisiert hat. Beispiel: Sepsis Stufe 1–2 ist mit Volumen, Noradrenalin und Reservoirmaske lösbar.
- **Katecholamine wirken realistischer verzögert:** Perfusor mit Plasma-τ 2,5 min (vorher volle Wirkung nach ca. 30 s). Push-dose mit Wirkbeginn nach 15–30 s, Maximum nach ca. 1,5 min und Abklingen über ca. 5 min.
- **EKG:** wird mit 250 Hz und zeitbasierten Wellen gezeichnet. Die scheinbar schwankende R-Zacken-Höhe war ein Abtastfehler und ist behoben.
- **Intubation:** Folgeversuche gelingen häufiger (Fehlversuchswahrscheinlichkeit halbiert sich je Versuch).

## 0.8.1 – 03.12.2026
- **Erreichbare Zielwerte je Stufe:** Ist ein Ziel auch mit bestmöglicher Therapie nicht erreichbar, wird es auf das Erreichbare gesenkt und begründet.
  - COPD Stufe 4 intubiert: pH ≥ 7,15 (permissive Hyperkapnie), Auto-PEEP ≤ 10 cmH2O.
  - Sepsis Stufe 4 bei Bauchlage-Non-Respondern: SpO2 ≥ 84 %, mit Hinweis auf ECMO.
- **Debriefing:** neuer Abschnitt „An den Schweregrad angepasste Zielwerte“ (Original → angepasst, Begründung) und Hinweis „Bestmögliches Ergebnis – du hast alles Mögliche richtig gemacht“.
- **Expertenstrategien** (`tools/expert.mjs`, `tools/expert-lib.mjs`): Alle 4 Fälle × 4 Stufen × 3 Seeds sind lösbar, als Regressionstest abgesichert.
- **COPD:** Bronchodilatation und Atemunterstützung bremsen das Fortschreiten der Erschöpfung. Auf Stufe 3 trägt gut eingestellte NIV jetzt; vorher war der Fall unter NIV nicht lösbar.
- **Fehlerwertung fairer:**
  - Keine „schwere Hypoxämie“ bei sofortiger Oxygenierung nach einem zufällig misslungenen Intubationsversuch.
  - Keine „anhaltende Hypotonie“ während des Kreislaufstillstands.
  - Folgeversuch der Intubation nach 60 s Zwischenoxygenierung ohne Präoxygenierungsfehler.

## 0.8.0 – 03.12.2026
Physiologie, nach Literaturrecherche neu kalibriert (Quellen 32–43 in docs/MODELL.md):
- **CO2:** zwei Speicher (Blut/Lunge und Gewebe). In der Apnoe steigt der PaCO2 in der ersten Minute um ca. 10 mmHg, danach um 3–5 mmHg/min. Beim Abatmen halbiert sich die Abweichung nach ca. 3,3 min (vorher über 10 min), beim Hypoventilieren nach ca. 8 min.
- **O2:** Massenfluss (apnoische Oxygenierung) ergänzt. Unter Sauerstoff bleibt die Sättigung bei Hypoventilation jetzt realistisch lange gut. Der späte, unrealistisch abrupte Sättigungseinbruch unter NIV mit hoher FiO2 ist behoben.
- **Vigilanz:** Die CO2-Narkose richtet sich nach dem pH statt nach dem PaCO2 (GCS ≤ 8 um pH 7,13). Der GCS fällt bei fallendem pH, die Erholung braucht länger als die Verschlechterung.
- **Atemantrieb:** Die Azidose dämpft ihn jenseits des Maximums bis zur Apnoe.
- **Atemwegsverlegung im Koma:** neu, mit Befund „schnarchende Atmung“ und der neuen Maßnahme „Atemweg freimachen“ (Esmarch/Guedel/Wendl). Ablauf des hyperkapnischen Stillstands: Hypoventilation → CO2-Narkose → Koma mit Verlegung → Hypoxie.

Befunde:
- Unter Beutel-Maske „Thorax hebt sich“ statt Spontanatemfrequenz; unter NIV-Backup ohne Eigenatmung keine „Apnoe“ mehr.
- Atemmuster bei Hypoventilation „langsam, flach“ statt „ruhig“; erschöpfte Atmung unter Unterstützung als solche beschrieben.
- Neu: Zyanose der Haut, Rekapillarisierungszeit grenzwertig ab MAP < 62, Pupillen im Stillstand, Hinweis auf Aspirationsgefahr bei Koma unter NIV.

Alarme:
- „Exspiration unvollständig – Air-Trapping?“
- „Spitzendruck hoch“
- unter NIV „VTe niedrig“ und „Atemminutenvolumen niedrig“ – sie warnen vor dem NIV-Versagen, bevor der Patient komatös wird.

Fehlerbehebung:
- Mehrfaches Klicken auf „Thoraxentlastung“ setzte den Timer zurück, der Pneu wurde nie entlastet.

Debriefing:
- Der Stillstand nach einem hyperkapnischen Koma wird als Kette erklärt.
- Lernpunkt NIV-Versagen ergänzt um die Alarme am NIV-Gerät und das Freihalten des Atemwegs.

Werkzeuge:
- `tools/examaudit.mjs` (Befund-Plausibilität) und `tools/courses.mjs` (Verläufe aller Fälle).
- 3 neue Regressionstests (insgesamt 61).

## 0.7.1 – 03.12.2026
- Debriefing: neuer Abschnitt „Kritische Ereignisse – wie es dazu kam“. Er schlüsselt jedes Ereignis mit Modellwerten auf: was passiert ist, woran man es erkennen konnte, die eigene Reaktion und den Lernpunkt. Abgedeckt sind Spannungspneu (Trauma oder Barotrauma mit Beatmungseinstellung, intrinsischem PEEP und Alveolardruck), ventilatorisches Versagen unter NIV, misslungene Intubation mit Desaturierung, Blutdruckabfall nach Einleitung und Kreislaufstillstand mit den Warnwerten davor.
- Untersuchung: Der Spannungspneu steht jetzt als erster Befund unter B („Seitendifferenz“: Thoraxbewegung, aufgehobenes Atemgeräusch, Klopfschall, unter Beatmung Hautemphysem, spät Trachealverlagerung). Unter C sind die Halsvenen gestaut, bzw. bei Volumenmangel „trotz Schock nicht kollabiert“. Ein älterer Befund (> 1 min) wird als veraltet markiert.
- Intubation im Kreislaufstillstand ohne Narkose und Relaxierung möglich; dabei kein Präoxygenierungsfehler.
- Stillstandsursache: neu „Hyperkapnie mit respiratorischer Azidose“ und „Kreislaufversagen ohne eindeutige Einzelursache“. „Hypoxie“ nur noch bei SaO2 < 80 %.

## 0.7.0 – 03.12.2026
- Beatmung unter Reanimation korrigiert: Beutel-Masken-Beatmung jetzt direkt in der Reanimationskarte (10/min, FiO2 1,0) mit Statusanzeige; wird in Checkliste und Debriefing gewertet.
- Beutelhub auf ca. 6,5 ml/kg PBW (max. 600 ml) begrenzt; vorher bis > 1 l durch die vereinfachte Druckvorgabe.
- NIV im Kreislaufstillstand: keine Ventilation mehr. Das Gerät zeigt keine veralteten Werte mehr (zuvor AF 12, VTe 585). Hinweis auf Beutel-Maske oder Atemweg. NIV zählt nicht mehr als Atemwegsmaßnahme in der Reanimations-Checkliste.

## 0.6.9 – 03.12.2026
- Fehler NIV S/T behoben: Bei Patientenfrequenz unter der Backup-Frequenz wurden die Backup-Hübe zwar abgegeben, aber Monitor und Gerät zeigten die Patientenfrequenz; ein laufender Backup-Hub konnte abbrechen. Frequenz, VTe und AMV jetzt aus den abgegebenen Hüben, Anzeige des Backup-Anteils.

## 0.6.8 – 03.12.2026
- Tastenkürzel V: Vigilanz prüfen (Stufe 3–4). Zeitraffer 2× und 16× ergänzt, Tasten + / − schalten das Tempo stufenweise.

## 0.6.7 – 03.12.2026
- Lernziele und Lösungsfokus nicht mehr in der Fallanzeige (verrieten z. B. die Intubation); jetzt im Trainer-Fenster und im Debriefing. Fallbeschreibungen nur noch mit Patientenschilderung.

## 0.6.6 – 03.12.2026
- Logo (Richtung „Herz-Lunge“) im Kopf und als Favicon; SVG-Dateien in `assets/logo/`.
- Feedback-Knopf im Simulator (GitHub-Formular mit Fallkontext oder Text zum Kopieren); Testanleitung.

## 0.6.5 – 02.12.2026
- Spannungspneumothorax stufenabhängig (Stufe 4: Stillstand nach ca. 4–5 min ohne Entlastung), rascher ROSC nach Entlastung.
- Trauma-Zielkriterium systolisch ≥ 80 mmHg (permissive Hypotension, Europäische Leitlinie 2023).
- VF-EKG nur noch aus PhysioNet-Daten (ODC-By).

## 0.6.4 – 02.12.2026
- Abgleich mit Rohdaten: reale VF-Abschnitte, CPAP-Spontanatmung (Canterbury), Blutverlust gegen LBNP (Mayo). Füllungsreflex, Venenkollaps, postinspiratorische Bremsung, Geräteimpedanz.

## 0.6.3 – 02.12.2026
- Fallauswahl vor der Vignette; NIV-Modi CPAP/S/ST/T mit Trigger, Backup, Rampe.
