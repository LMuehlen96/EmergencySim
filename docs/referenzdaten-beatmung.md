# Referenzdaten Atemmechanik (Auswertung 12.12.2026)

Skript: `tools/referenzdaten_beatmung.py` (lief lokal auf den Daten der externen Platte). Werte: Median (IQR) bzw. Perzentilen je Fall/Patient.

## Quellen
- **VitalDB** Open Dataset, CC BY 4.0 (Lee HC et al., Sci Data 2022;9:279): 3.551 geladene OP-Fälle, davon 3.415 mit stabiler kontrollierter Beatmung (Dräger Primus; TV 200–1200 ml, AF 6–30, Pplat > PEEP, mind. 30 gültige Zeitpunkte).
- **eICU-CRD Demo 2.0.1**, ODbL 1.0 (doi:10.13026/4mxk-na84): beatmete Intensivpatienten, Pflegedokumentation `respiratoryCharting`; 163 Patienten mit Plateaudruck.

## Ergebnisse

| Größe | VitalDB, Narkose (Rückenlage, offen, BMI 18,5–30; n = 911) | eICU-Demo, Intensiv (n = 163) |
|---|---|---|
| Statische Compliance (ml/cmH2O) | 36,2 (30,7–42,7); P5–P95 23,1–53,9 | 39,9 (29,9–48,5); P5–P95 22,7–66,4 |
| Compliance je kg PBW | 0,6 (0,5–0,7) | – |
| Driving Pressure (cmH2O) | 11 (10–13) | 13 (10–17) |
| PIP − Pplat (cmH2O) | 1 (0–1) | 4 (2–6,4) |
| PEEP (cmH2O) | 0 (0–5) | 5 (5–5) |
| VT/PBW (ml/kg) | 6,7 (6,0–7,6) | 7,8 (6,8–9,0), dokumentiert |
| Druckunterstützung (cmH2O) | – | 10 (5–10), P10–P90 0–13,9 (n = 212) |
| etCO2 (mmHg) | 34 (33–35) | – |
| PaCO2 − etCO2 (mmHg) | 5 (3–8) (BGA-Auswertung 11.12.2026) | – |

Untergruppen: Compliance in VitalDB bei laparoskopischen Eingriffen 28,6, in Seitenlage 24–27, bei BMI 25–30 28,5 ml/cmH2O. eICU nach Aufnahmediagnose: Pneumonie/Sepsis/ARDS 40,8 (n = 46), COPD/Asthma 39,0 (n = 9), Herzstillstand/Infarkt/Atemstillstand 42,7 (31,0–50,0; n = 27).

## Abgleich mit der Engine (Stand 0.18.0)

| Größe | Engine | Daten | Folge |
|---|---|---|---|
| Compliance Basis (gesund, auch Fall Kammerflimmern) | 80 ml/cmH2O | beatmet 36–40 | **Fall Kammerflimmern auf 45 ml/cmH2O gesetzt** (0.18.1). Basiswert bleibt für wache Spontanatmung; ein Narkose-Effekt (Atelektasen, FRC-Verlust) fehlt im Modell – offen. |
| Compliance ARDS / Trauma | 45–30 / 60–45 | 41 (27–45) / 44 (n = 4) | im Bereich, keine Änderung |
| Compliance COPD | 70–60 | 39 (n = 9) | über P95 der Intensivdaten; Untergruppe zu klein für eine Änderung – offen |
| PIP − Pplat gesund, VC 500 ml, Ti 1 s | 5 cmH2O | OP 1, Intensiv 4 | plausibel (höherer Fluss als in der Narkose) |
| PaCO2 − etCO2 gesund beatmet | 3 mmHg | 5 (3–8) | im IQR, keine Änderung |
| Voreinstellung Druckunterstützung | 10 cmH2O | Median 10 | passt |

## Grenzen
- VitalDB: elektive OP-Patienten (Korea), Primus-Werte ganzzahlig; Widerstand nur grob schätzbar (≈ 2,9 cmH2O/(l/s) aus PIP − Pplat und Fluss, 38 % der Fälle PIP = Pplat).
- eICU-Demo: Pflegedokumentation, Zeitpunkte und Beatmungsmodus uneinheitlich, kleine Untergruppen; „Exhaled TV“ bevorzugt, sonst eingestelltes VT.
- Für Exspirationstrigger, Zyklusverzögerung und Asynchronien (Master of Air) enthalten beide Datensätze nichts: keine Flusskurven, keine Druckunterstützung in VitalDB.
