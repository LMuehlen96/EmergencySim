# Physiologie-Engine Beatmung & Kreislauf – Modellbeschreibung

Stand: 03.12.2026 · Version 0.17.0 (Prototyp)

> Lehr- und Forschungsmodell. Keine Medizinprodukt-Software, nicht für klinische Entscheidungen oder Dosierungen. Alle Werte mit dem Vermerk **Kalibrierung** sind Annahmen des Modells, die so gewählt wurden, dass sich das Verhalten qualitativ plausibel ergibt. Sie sind **keine** Literaturwerte und müssen vor einem Produkteinsatz fachlich geprüft werden.

## 1. Überblick

Die Engine ist eine eigenständige Neuentwicklung aus Lehrbuchphysiologie (kein Code und keine Parameter aus fremden Simulatoren). Sie läuft in JavaScript ohne Abhängigkeiten, im Browser wie in Node.js.

| Teilsystem | Modell | Zeitschritt |
|---|---|---|
| Atemmechanik | Einkompartiment-Bewegungsgleichung mit nichtlinearer Überdehnung und Rekrutierung mit Hysterese | 5 ms |
| Beatmungsmodi | VC-CMV, PC-CMV, Beutel-Masken-Beatmung, NIV (EPAP + Druckunterstützung), Spontanatmung, Apnoe | 5 ms |
| Gasaustausch | O2- und CO2-Massenbilanz, Drei-Kompartiment-Mischung (normal, Low-V/Q, Shunt) | 50 ms |
| Kreislauf | Guyton-Gleichgewicht (venöser Rückstrom × Herzfunktionskurve), Barorezeptor, intrathorakaler Druck | 50 ms |
| Stoffwechsel | Lieferabhängiger O2-Verbrauch, Laktat, Säure-Base | 50 ms |
| Pharmakologie | Effektkompartiment-Modell erster Ordnung, Emax-Wirkung | 50 ms |
| Szenario/Didaktik | Krankheitsparameter je Schwierigkeitsstufe, Progression, Ereignisse, Hinweise, Debriefing | – |

## 2. Gleichungen und Quellen

### 2.1 Atemmechanik
- Bewegungsgleichung: `Paw = R · V̇ + Pel(V)`; Euler-Integration.
- Elastischer Druck: `Pel(V) = V/C + 300 · (V − C·26)²` für V > C·26. Der Überdehnungsterm setzt ab ca. 26 cmH2O elastischem Druck ein (**Kalibrierung**).
- Compliance: `C = C_offen · (1 − r · (1 − f))`, mit r = rekrutierbarer Anteil und f = rekrutierter Anteil.
- Rekrutierung mit Hysterese (**Kalibrierung**):
  - Offenhalten über den endexspiratorischen Druck: `f_halt = σ((Pee − P_close50)/3)`.
  - Eröffnung über den Spitzen-Alveolardruck: `f_auf = σ((Palv,max − (P_close50 + 15))/3)`.
  - Ziel: `f = min(max(f, f_auf), f_halt)`. Zeitkonstanten: 20 s für Rekrutierung, 10 s für Derekrutierung.
- Auto-PEEP entsteht implizit, wenn die Exspirationszeit im Verhältnis zur Zeitkonstante R·C zu kurz ist.
- **Spontanatmung und NIV (neu in 0.5):** gleiche Bewegungsgleichung mit Atemmuskeldruck: `Paw + Pmus = Pel(V) + R·V̇`. Pmus steigt über die neurale Inspirationszeit (40 % des Atemzyklus) sinusförmig an und relaxiert danach mit τ = 0,3 s (postinspiratorische Aktivität). Die Pmus-Amplitude wird Atemzug für Atemzug so nachgeführt, dass das vom Atemantrieb geforderte VT erreicht wird; Obergrenze 45 cmH2O (**Kalibrierung**). Dadurch zeigen Spontan- und NIV-Kurven die tatsächlichen Widerstände und die Compliance, und intrinsischer PEEP entsteht auch ohne Beatmung. Die Pmus-Amplitude ist ein Maß der Atemarbeit (Untersuchungsbefund B).
- **Postinspiratorische Aktivität und Geräteimpedanz (neu in 0.6.4):** Pmus relaxiert nach der Inspiration mit τ = 0,15 · Atemzykluszeit (0,3–0,75 s): bei ruhiger Atmung wird die frühe Exspiration gebremst, bei hohem Antrieb kaum. Ohne laufende Druckunterstützung fällt Paw an Maske/Tubus bei Einatmung unter EPAP und steigt bei Ausatmung darüber (Impedanz 3 cmH2O/(l/s) für NIV, 1 über Tubus). Beides kalibriert an den Canterbury-CPAP-Daten (6.4).
- **NIV-Druckunterstützung:** Flow-Trigger bei ca. 2 l/min, Druckanstieg in 150 ms, Flow-Cycling bei 25 % des Spitzenflusses (maximal 2 s). Bei intrinsischem PEEP muss der Patient erst diesen Druck überwinden, bevor Fluss entsteht und getriggert wird (verzögerter Trigger).
- **Exspiratorische Flusslimitierung („Wasserfall“, neu in 0.5):** Der Gegendruck in der Exspiration ist `max(Paw, Pcrit)`. Pcrit ist der kritische Verschlussdruck der kleinen Atemwege (COPD 5–7 cmH2O, sonst 0; **Kalibrierung**). Externer PEEP/EPAP unterhalb von Pcrit verstärkt die Überblähung nicht, senkt aber die Triggerarbeit; darüber steigt die Überblähung. Das entspricht dem Wasserfall-Konzept von Tobin und Lodato [12].
- Unter Druckunterstützung verschiebt sich das Atemmuster zu größerem VT und niedrigerer Frequenz (**Kalibrierung**).

### 2.1a Manöver und Pflege (neu in 0.5)
- **Inspirationshalt (2 s):** Ventile werden am Ende der Inspiration geschlossen, Paw gleicht sich in ca. 0,15 s dem Alveolardruck an (sichtbares Plateau). Gemessen werden Ppeak, Pplat, `Cstat = VT/(Pplat − PEEPtotal)`, unter VC zusätzlich `Raw = (Ppeak − Pplat)/V̇` und `τ = Raw·Cstat`.
- **Exspirationshalt (3 s):** Okklusion am Ende der Exspiration, Paw steigt auf den PEEPtotal; `PEEPi = PEEPtotal − PEEP`.
- Die Messwerte entsprechen den Modellparametern (Test), sodass Lernende Compliance und Widerstand selbst bestimmen können.
- **Endotracheales Absaugen:** entfernt Sekret (Widerstandszunahme durch das Ereignis „Sekretverlegung“). Geschlossenes System: Derekrutierung von 12 % der rekrutierten Lunge; offenes System: 45 % plus 12 s Diskonnektion ohne PEEP und Ventilation (**Kalibrierung**). Nur bei rekrutierbarer Lunge (ARDS) relevant.
- Tubus: zusätzlicher Widerstand von 4 cmH2O/(l/s) (**Kalibrierung**).

### 2.2 Totraum und Ventilation
- Anatomischer Totraum: 2,2 ml/kg PBW (Lehrbuchwert). Bei Intubation ×0,6 (der Tubus überbrückt die oberen Atemwege), plus 50 ml Gerätetotraum (**Kalibrierung**).
- Alveolärer Totraum: als Anteil am Tidalvolumen je Szenario. Unter Intubation/Narkose +0,05 (Atelektasen, V/Q-Verschiebung). Kalibriert an VitalDB (CC BY 4.0; OP-Patienten, kontrolliert beatmet, ohne Thoraxchirurgie, n = 6.282 BGAs): PaCO2 − etCO2 Median 6 mmHg (IQR 4–9, P95 14). Modell lungengesund, VT 6–8 ml/kg: 6,5–8,1 mmHg (vorher 3,1–3,9). Prüfskript `tools/gradient.mjs`, Datenskript `Analysen/bga_vitaldb_v2.py` (lokal). Bei COPD wird nur der Anteil `etco2VdShare` = 0,65 des alveolären Totraums als etCO2-Differenz sichtbar (steile Phase III; **Kalibrierung**). Ergebnis beatmete COPD: 23 mmHg (Stufe 1) bzw. 34 mmHg (Stufe 3); Referenz Tyagi D et al., Indian J Crit Care Med 2021;25:305–9, doi:10.5005/jp-journals-10071-23762 (n = 100 beatmete AECOPD: PaCO2 75,5 ± 21,9, etCO2 48,7 ± 15,6 mmHg). Physiologischer Totraumanteil beatmeter AECOPD nach Bohr 0,21–0,76 (Farah 2009, doi:10.2147/copd.s7509). Er steigt bei Pplat > 30 cmH2O, niedrigem HZV und bei COPD mit der FiO2 (Aufhebung der hypoxischen Vasokonstriktion, **Kalibrierung**).
- PBW nach ARDSNet: Männer 50 + 0,91·(Größe − 152,4), Frauen 45,5 + 0,91·(Größe − 152,4) [1].

### 2.3 CO2
- **Zwei Speicher (neu in 0.8):** schnelles Kompartiment (Blut/Lunge, 0,4 ml/mmHg/kg) und langsames Kompartiment (Gewebe, 0,6 ml/mmHg/kg), die mit τ 10 min austauschen. Der metabolische CO2-Anfall geht ins schnelle Kompartiment; der PaCO2 ist dessen Druck. Bilanz: `Cf·dPaCO2/dt = V̇CO2 + k·(Ps − PaCO2) − V̇A·PaCO2/0,863`, `Cs·dPs/dt = −k·(Ps − PaCO2)`. Alle Werte sind **Modellannahmen**, gewählt so, dass die Simulation folgende Literaturwerte trifft [32–35]:
  - Apnoe: +10 mmHg in der ersten Minute, danach ca. 3–5 mmHg/min (Literatur: +10–12, danach 3,4 mmHg/min).
  - Verdopplung der Ventilation: PaCO2-Halbwertszeit ca. 3,3 min (Literatur ca. 3 min; Schweinemodell 3,3 ± 1,0 min).
  - Halbierung der Ventilation: Halbwertszeit ca. 8 min (Schweinemodell 8,2 ± 1,3 min; beim Menschen eher länger, bis ca. 15 min).
  - Die Konstante 0,863 folgt aus der Gleichung der alveolären Ventilation (PaCO2 = 0,863 · V̇CO2 / V̇A) [2].
  - Schnelle Komponente: Fällt die Ventilation abrupt weg, gleicht sich der PaCO2 mit τ 0,5 min um bis zu 7 mmHg dem gemischt-venösen Wert an (**Kalibrierung**).
  - Im Kreislaufstillstand begrenzt die Lungendurchblutung den CO2-Abtransport (Faktor HZV/4, **Kalibrierung**).
  - Obergrenze PaCO2 300 mmHg (numerische Begrenzung).
- V̇CO2 und V̇O2 werden laufend aus dem Stoffwechselmodell berechnet (siehe 2.9).

### 2.4 Sauerstoff
- Alveolärer PO2 als Massenbilanz über das endexspiratorische Lungenvolumen: `dPAO2/dt = [V̇A·(PIO2 − PAO2) − 0,863·V̇O2] / EELV`, mit `PIO2 = FiO2·(760 − 47)`.
  - Im Gleichgewicht entspricht das näherungsweise der Alveolargasgleichung [2].
  - Bei Apnoe ergibt sich ein Abfall, der umgekehrt proportional zur FRC ist. Das bildet die schnelle Entsättigung beim ARDS ab.
  - **Massenfluss (neu in 0.8):** Die Lunge nimmt mehr O2 auf, als sie CO2 in die Alveolen abgibt; die Differenz `q = (0,863·V̇O2 − V̇A·PaCO2)/713` (l/min BTPS) strömt bei offenem Atemweg mit inspiratorischer Zusammensetzung nach (Prinzip der apnoischen Oxygenierung [36]). Bilanz: `EELV·dPAO2/dt = (V̇A + q)·PIO2 − V̇A·PAO2 − 0,863·V̇O2`. Offen gilt der Atemweg bei Tubus, Spontanatmung und Beutel-Masken-Beatmung; beim relaxierten Patienten unter der Maske ohne Beatmung gilt er als verlegt (wie in den Modellen von Benumof [37]). Folge: Unter Sauerstoff bleibt die Sättigung bei Hypoventilation lange gut, die Hyperkapnie steht im Vordergrund. Prüfwert: gesunder Erwachsener nach Präoxygenierung, relaxiert, ohne Beatmung: SaO2 < 90 % nach 7,5 min (Literatur 6,1 gemessen [38] bzw. ca. 8 min modelliert [37]).
- O2-Bindungskurve nach Severinghaus [3]. O2-Gehalt: `1,34·Hb·SO2 + 0,003·PO2`.
- Arterieller Gehalt als Mischung aus normal belüfteten Einheiten, Low-V/Q-Einheiten (PO2 zwischen gemischtvenösem und alveolärem Wert) und Shunt; der gemischtvenöse Gehalt ergibt sich aus der Fick-Gleichung (iterativ gelöst).
- Der Shunt besteht aus einem fixen und einem rekrutierbaren Anteil; ein Spannungspneumothorax kommt additiv hinzu.
- O2-Angebot: `DO2 = HZV · CaO2 · 10`. Unterhalb von DO2crit = 330 ml/min/m² [4] wird V̇O2 lieferabhängig und Laktat entsteht. Körperoberfläche nach Mosteller [5].

### 2.5 Kreislauf
- **Venöser Rückstrom nach Guyton:** `VR = (MSFP − RAP) / RVR`. Dabei gilt `MSFP = V_stressed / C_sys` mit C_sys = 0,12 l/mmHg und RVR = 1,2 mmHg·min/l (**Kalibrierung**, so gewählt, dass gesund MSFP ≈ 8 mmHg, RAP ≈ 2 mmHg und HZV ≈ 5 l/min).
- **Herzfunktionskurve:** `HZV = HF · SVmax · Kontraktilität · Ptm/(Ptm + 4)`, mit `Ptm = RAP − P_it`. Oberhalb einer HF von 120/min nimmt das Schlagvolumen ab (Füllungszeit, **Kalibrierung**).
- **Intrathorakaler Druck:**
  - Spontanatmung: −3 mmHg.
  - Positivdruckbeatmung: `−2 + τ·Paw` mit τ = 0,25–0,6 abhängig von der Compliance (steife Lunge überträgt weniger Druck, **Kalibrierung**).
  - Ein Spannungspneumothorax steigert den Druck stufenabhängig (geändert in 0.6.5): Stufe 1–2 bis 22 mmHg über 8 min, Stufe 3–4 bis 18 mmHg über 6 min. Ohne Entlastung (Blutung behandelt) Kreislaufstillstand nach ca. 8 / 6 / 4,7 min (Stufe 2 / 3 / 4); Compliance und Shunt verschlechtern sich mit demselben Fortschritt. **Kalibrierung** nach Vorgabe des Projektverantwortlichen (Stufe 4: 4–5 min).
- **Pulsdruckvariation** entsteht implizit aus dem atemzyklischen P_it, ist also kein vorgegebener Wert.
- **Barorezeptor:** Abweichung des MAP vom Sollwert 90 mmHg steuert HF, SVR und die Mobilisierung von unstressed volume (bis 0,8 l). Die Verstärkung wird mit der Reserve der Schwierigkeitsstufe skaliert (**Kalibrierung**).
- **Füllungssignal (neu in 0.6.4):** Zusätzlich zum MAP treibt ein sinkender mittlerer Füllungsdruck den Reflex (kardiopulmonale Rezeptoren, Pulsdruck): `e = (90 − MAP)/90 + 0,8 · tanh(eFill/0,2) · Gate`, `eFill = (8 − MSFP)/8`; das Gate schaltet das Füllungssignal ab, sobald der MAP über 95 mmHg liegt (keine reflektorische Hypertonie). Damit bleibt der MAP bei Blutverlust lange stabil, die HF steigt, und kurz vor Erschöpfung der Kompensation fällt der MAP steil ab – wie in den LBNP-Daten (Abschnitt 6.4). **Kalibrierung.**
- **Venenkollaps (neu in 0.6.4):** Rückstromkurve mit Plateau unterhalb RAP 0 (`VR = (MSFP − max(RAP, 0))/RVR`, Guyton [11]). Zuvor konnte ein negativer Vorhofdruck bei extremer Hypovolämie ein HZV „ansaugen“; dadurch blieb ein unbehandelter Blutverlust ab ca. 27 % ohne weitere Verschlechterung stehen (Fehler behoben).
- **Hypoxie und Azidose:** SaO2 < 60 % oder pH < 7,2 vermindert Kontraktilität und Vasopressorwirkung (**Kalibrierung**).
- **Blutdruck:** `MAP = HZV · SVR + RAP`. Pulsdruck = SV / arterielle Compliance (1,6 ml/mmHg, **Kalibrierung**).

### 2.6 Säure-Base
- `HCO3 = HCO3,basis − ΔLaktat + 0,1·ΔPaCO2` (akute respiratorische Pufferung, ca. 1 mmol/l pro 10 mmHg).
- pH nach Henderson-Hasselbalch. BE nach vereinfachter Van-Slyke-Gleichung: `0,93·(HCO3 − 24,4 + 14,8·(pH − 7,4))`.
- Laktat-Clearance 3,5 %/min, skaliert mit dem HZV (**Kalibrierung**).

### 2.7 Atemantrieb und Erschöpfung
- **Ventilationsbedarf:**
  - Grundbedarf: `V̇E,0 · (V̇CO2/200)`.
  - Zuschläge: +2 l/min pro mmHg PaCO2 über dem Sollwert, +0,3 l/min pro mmHg PaO2 unter 60, +20 l/min pro pH-Einheit unter 7,35.
  - Sedierung senkt den Bedarf.
  - Der CO2-Sollwert ist bei COPD erhöht (**Kalibrierung**).
- **Kapazität:** `V̇E,max · Erschöpfungsfaktor · (1 + PS/15)`. Die NIV-Druckunterstützung entlastet (**Kalibrierung**).
- **Erschöpfung:** schreitet fort, solange der Bedarf mehr als 60 % der Kapazität beträgt; das Tempo hängt von der Schwierigkeitsstufe ab.
- **Zwerchfellbelastung (neu in 0.6):** Tension-Time-Index `TTdi = Pmus/Pimax · Ti/Ttot` (Ti/Ttot 0,4). Oberhalb des kritischen Werts 0,15 [17] nimmt die Erschöpfung zusätzlich zu. Pimax gesund 90, COPD 60–50 cmH2O, sinkt mit zunehmender Erschöpfung (**Kalibrierung**). Erholung unter NIV/PSV nur bei TTdi < 0,12. Damit senken EPAP und Druckunterstützung über die Pmus-Amplitude messbar die Ermüdung.

### 2.8 Monitoring
- etCO2 wird nur angezeigt, wenn eine Kapnographie plausibel vorhanden ist: Tubus, NIV-Maske oder Beutel-Maske. Berechnung: `etCO2 = PaCO2 · (1 − VD,alv/VT,alv) · √(HZV/3)` (Totraum und Lungenperfusion; **Kalibrierung**).
- Laufende Infusionen melden Restvolumen und Restlaufzeit.
- Beatmungswerte (VTe, VT/kg PBW, gemessene AF, Atemminutenvolumen, Ppeak, Pmean, PEEP) werden unter VC, PC, Beutel-Maske und NIV angezeigt; unter NIV zusätzlich die Druckunterstützung.

### 2.9 Stoffwechsel (O2-Bedarf und CO2-Produktion)
- `V̇O2 = V̇O2,basal · (1 + Fieber + Stress + β-Mimetika) + V̇O2,Atemarbeit` und `V̇CO2 = V̇CO2,basal · (1 + …) + 0,8 · V̇O2,Atemarbeit`.
  - **Fieber:** +10 % pro °C über 37 °C (**Kalibrierung**).
  - **Stress** (Schmerz, Angst, Sympathikus): szenarioabhängig +5 bis 12 %. Opioide senken ihn um bis zu 70 %, Hypnose um bis zu 50 % (**Kalibrierung**).
  - **β-Mimetika:** Salbutamol bis +9 %, Adrenalin bis +10 % (**Kalibrierung**).
- **Atemarbeit:** `0,25 · V̇E^1,5 · √(R/6) · √(0,08/C)` ml O2/min (**Kalibrierung**; ergibt beim Gesunden ca. 2–3 %, bei schwerer Atemnot 10–20 % des Gesamtverbrauchs).
  - Sie entfällt bei kontrollierter Beatmung oder Relaxierung; eine Intubation senkt also den O2-Bedarf.
  - NIV-Druckunterstützung und Bronchodilatation verringern sie.
- **Temperatur:** nähert sich mit τ = 25 min dem Fieber-Sollwert. Ein Antipyretikum senkt den Sollwert um bis zu 80 % der Fieberhöhe.
- Die Folgen ergeben sich aus dem übrigen Modell: Niedrigerer V̇CO2 senkt PaCO2 und Atembedarf, niedrigerer V̇O2 erhöht SvO2 und PaO2 bei Shunt, weniger Fieber senkt die HF.

### 2.10 Vigilanz (GCS-Schätzung)
- Fünf Störgrößen, jeweils 0–1 (**Kalibrierung**):
  - **CO2-Narkose:** PaCO2 mehr als 15 mmHg über dem individuellen CO2-Sollwert, voll ausgeprägt bei +60 mmHg; pH unter 7,25 trägt zusätzlich bei.
  - **Hypoxämie:** SaO2 unter 85 %, voll ausgeprägt bei 50 %.
  - **Hirnperfusion:** MAP unter 60 mmHg, voll ausgeprägt bei 30 mmHg.
  - **Medikamente:** Propofol, Ketamin, Opioide.
  - **Enzephalopathie:** szenarioabhängiger Grundwert (septisch) bzw. nach Kreislaufstillstand (s. u.).
- Kombination: `1 − Π(1 − i)`. Physiologische Größen wirken verzögert (τ 30 s Verschlechterung, 150 s Erholung), Medikamente direkt über ihr Effektkompartiment.
- **Nach Kreislaufstillstand (ROSC)** (**Kalibrierung**, keine Prognoseaussage):
  - Ischämie-Dosis der Episode = No-Flow-Zeit + ½ · CPR-Zeit.
  - Bleibende Vigilanzminderung erst ab einer Dosis von 60 s: Störung = (Dosis − 60 s) / 600 s, höchstens 0,85. Ein sofort defibrillierter Stillstand von wenigen Sekunden hinterlässt keine.
  - Erwachen mit τ = 10 s + Dosis/2 (10–150 s): nach 15 s Kammerflimmern wach (GCS ≥ 14) nach etwa 30 s, nach 30 s Stillstand nach etwa 1–2 min; nach 4 min Stillstand mit CPR bleibt GCS etwa 11.
  - Debriefing „Atemweg nach ROSC“: wach (GCS ≥ 13) binnen 5 min → Intubation nicht notwendig (Lernpunkt); kein Erwachen ohne Atemwegssicherung → Hinweis auf Postreanimationsbehandlung. Fachlich zu prüfen.
- Ausgabe:
  - geschätzter GCS-Wert `15 − 12 · Störung`;
  - Vigilanzstufe (wach/orientiert, wach/verlangsamt, somnolent, soporös, komatös);
  - führende Ursache;
  - Hinweis, wenn die Vigilanz klinisch nicht beurteilbar ist (relaxiert, intubiert, sediert).
- Die Zuordnung von GCS zu Vigilanzstufe ist eine didaktische Näherung, keine validierte Umrechnung.
- **CO2-Narkose über den pH (neu in 0.8):** Die Vigilanz korreliert besser mit dem pH als mit dem PaCO2 [39, 40]. Stützstellen (pH → Störung): 7,30 → 0; 7,25 → 0,1; 7,20 → 0,25; 7,13 → 0,58 (≈ GCS 8); 7,05 → 0,85; ≤ 6,98 → 1. Angelehnt an Díaz 2005 (hyperkapnisches Koma GCS ≤ 8 bei pH 7,13 ± 0,06, PaCO2 99 ± 19 mmHg) und Scala 2005 (Kelly-Score > 3 bei pH ≈ 7,22). Chronisch kompensierte Patienten bleiben dadurch trotz hohem PaCO2 wach. Die Streuung der Literatur ist groß (PaCO2 60–166 mmHg bei Koma); die Stützstellen sind **Modellannahmen**.
- **Erholung langsamer als Verschlechterung:** τ 30 s bei Verschlechterung, 150 s bei Erholung (klinisch Stunden, z. B. ca. 4 h bis GCS 15 unter NIV [39]; hier zeitlich verdichtet).
- **Rückkopplung auf den Atemantrieb:** Jenseits des maximalen Antriebs dämpft die Azidose die Atmung bis zur Apnoe (pH 7,15 → 0; 7,05 → 0,35; 6,95 → 0,8; 6,9 → 1; **Modellannahme**, keine belastbaren Primärdaten).
- **Atemwegsverlegung im Koma (neu in 0.8):** Ohne Tubus verlegen sich die oberen Atemwege ab GCS ≤ 8 zunehmend (zusätzlicher Widerstand bis 25 cmH2O/l/s, **Modellannahme**). Unter NIV/Beutel halbiert, mit „Atemweg freimachen“ (Esmarch, Guedel/Wendl) auf 15 %. Ablauf des hyperkapnischen Stillstands damit: Hypoventilation → CO2-Narkose → Koma mit Verlegung/Apnoe → Hypoxie. Ohne O2 tritt die Hypoxie früher ein, unter O2 später.
- **Hinweise:** bei GCS ≤ 8 ohne gesicherten Atemweg sowie bei abnehmender Vigilanz unter NIV.

### 2.11 Pharmakologie (nur Simulation)

| Substanz | Simuliertes Verhalten (**Kalibrierung**) |
|---|---|
| Propofol | Plasma τ 4 min, Effekt τ 1 min. Hypnose, Atemdepression, SVR −25 %, Kontraktilität −15 %, Venodilatation |
| Ketamin | Plasma τ 8 min. Hypnose, geringe Atemdepression, HF +15/min, SVR +10 % |
| Rocuronium | Plasma τ 30 min, Effekt τ 0,6 min. Relaxierung, wenn der Effektwert > 0,4 |
| Noradrenalin | Emax-Wirkung (EC50 0,2 µg/kg/min): SVR bis +150 %, Kontraktilität +15 %, Venokonstriktion |
| Adrenalin | Emax-Wirkung: Kontraktilität, HF, SVR; zusätzliche Laktatbildung |
| Kristalloid | Intravasal verbleibend 50 %, bei Kapillarleck 30 %; Hb-Dilution |
| Erythrozytenkonzentrat | Volumen und Hb-Anstieg (Hb im Konzentrat 20 g/dl angenommen) |
| Morphin (mg i. v.) | Plasma τ 150 min, Effekt τ 6 min; 0,1 mg/kg ≙ Effekt 1. CO2-Antwort −50 %, Ventilation −30 %, Sedierung, Stress-HF und -Stoffwechsel ↓, SVR −8 %, Venodilatation |
| Naloxon (mg i. v.) | Antagonisiert 0,4 mg ≙ Effekt 1; τ 45 min, also kürzer als Morphin (Remorphinisierung möglich) |
| Inhalation | Salbutamol, Ipratropium oder beides senken den reversiblen Anteil des Atemwegswiderstands (COPD 25–40 %), Effekt τ 5 min, Dauer τ 180 min; Salbutamol zusätzlich HF +8/min, Stoffwechsel ↑, etwas Laktat. Bronchodilatation erhöht die ventilatorische Kapazität |
| Paracetamol 1 g | Antipyrese, Effekt τ 15 min |
| Metamizol 1 g | Antipyrese wie Paracetamol, zusätzlich vorübergehend SVR −12 % (Blutdruckabfall, τ 30 min) |

**Ampullarium (seit 0.10.0, `src/drugs.js`):** Je Medikament sind Standarddosis, Bereich, Einzelhöchstdosis, Zubereitung, Wirkbeginn, Hinweise und die Modellwirkung hinterlegt. Die Dosierungen sind typische Erwachsenen-Standards und vor einer Lehrveröffentlichung fachlich zu prüfen.

| Medikament | Modellwirkung (Kalibrierung) |
|---|---|
| Salbutamol / Ipratropium / Kombination vernebelt | Bronchodilatation +0,5 / +0,35 / +0,7; β-Wirkung bei Salbutamol (HF, Laktat) |
| Terbutalin s. c. 0,25–0,5 mg | Depot mit Resorption τ 8 min; 0,25 mg ≈ +0,4 Bronchodilatation, stärkere systemische β-Wirkung |
| Magnesiumsulfat 2 g über 20 min | +0,15 Bronchodilatation, SVR −6 %, Abklingen τ 4 h |
| Prednisolon 50 mg | Wirkort τ 60 min: bis +0,12 Bronchodilatation und Bremsung der Erschöpfungsprogression um bis zu 30 % (klinisch Stunden bis Tage; zeitlich verdichtet) |
| Hydrocortison 100 mg | Wirkort τ 60 min: SVR +7 % (verbessertes Vasopressor-Ansprechen) |
| Atropin 0,5 mg | HF +12/min, Abbau τ 45 min |
| Piperacillin/Tazobactam, Meropenem | keine Modellwirkung in der Fallzeit; Checkliste Sepsis „innerhalb 1 h“ |

**COPD Stufe 1 (Basisfall):** Stufenspezifische Parameter (`levelParams`): VEmax 11 l/min, reversibler Widerstandsanteil 0,6, geringere O2-Totraum-Empfindlichkeit. Geprüft: Mit O2-Titration und Inhalation ohne NIV gelöst (ca. 17–19 min); unbehandelt nach 30 min pH ca. 7,17.

**Push-dose (Bolus) Noradrenalin/Adrenalin:**
- 1–100 µg i. v.
- Der Bolus wird als infusionsäquivalente Konzentration modelliert: `2 · Dosis / (kg · 2,5 min)`. Er gelangt mit τ 0,4 min (Zuleitung, Kreislaufzeit) in den Plasmaspiegel, wird mit τ 2,5 min abgebaut und wirkt über das Effektkompartiment (τ 0,7 min). Faktor 2 und Zeitkonstanten sind **Kalibrierung** (seit 0.9.0; vorher Wirkeintritt praktisch sofort).
- Ergebnis seit 0.9.0 (Sepsis Stufe 3, Noradrenalin 20 µg): MAP +4 nach 15 s, Maximum ca. +25 nach 1,5 min, abklingend über ca. 5 min.
- Ergebnis in der Sepsis (Stufe 2): Noradrenalin 10 µg hebt den MAP um ca. 10 mmHg, 20 µg um ca. 15 mmHg, abklingend über ca. 5–8 min. Adrenalin 10 µg: MAP ca. +6 mmHg, HF ca. +6/min.
- Wirkt additiv zu einem laufenden Perfusor.
- Reanimationsdosen sind nicht abgebildet.

**Perfusoren:**
- Laufraten können in µg/kg/min, µg/min, mg/h oder ml/h eingegeben werden; bei ml/h mit Konzentration in mg/ml.
- Umrechnung: `µg/kg/min = ml/h · mg/ml · 1000 / 60 / kg`.
- Die Voreinstellung 0,1 mg/ml (5 mg/50 ml) ist nur ein Ausgangswert und an den lokalen Standard anzupassen.
- Alle Einheiten werden parallel angezeigt.
- Kinetik (seit 0.9.0): Der Plasmaspiegel folgt der Laufrate mit τ 2,5 min (Halbwertszeit der Katecholamine ca. 2–3 min), die Wirkung folgt mit τ 0,7 min. Nach Start oder Änderung der Laufrate ist ca. 2/3 der Wirkung nach 2–3 min erreicht (**Kalibrierung**).

**Infusionen (seit 0.9.0):** Kristalloid oder EK mit Volumen (ml) und Laufrate (10–6000 ml/h); laufende Infusionen lassen sich in der Rate ändern oder stoppen. Ab ca. 3000 ml/h wird das als Druckinfusion angezeigt.

Nach erfolgreicher Intubation wird eine laufende Analgosedierung als Mindest-Propofoleffekt von 0,5 angenommen.

### 2.12 Klinische Untersuchung (neu in 0.5)
Befunde werden auf Anforderung aus dem Modellzustand abgeleitet (B Atmung, C Kreislauf, D Neurologie, E Exposition). Sie sind qualitativ formuliert, die Schwellen sind didaktische **Kalibrierungen**:
- B: Atemfrequenz; Atemarbeit aus der Pmus-Amplitude (> 8 / > 12 / > 22 cmH2O); paradoxe Atmung bei Erschöpfung; Zyanose bei SaO2 < 85 %; Auskultation: Spannungspneumothorax (einseitig aufgehobenes Atemgeräusch, hypersonorer Klopfschall), Bronchospasmus (Giemen, verlängertes Exspirium, „silent chest“ bei niedrigem Atemminutenvolumen und hohem reversiblem Widerstand), Rasselgeräusche bei Pneumonie/ARDS, Sekret.
- C: Pulsqualität (MAP, Pulsdruck), Haut (vasodilatiert-warm bei niedrigem SVR und erhaltenem HZV, kühl-marmoriert bei niedrigem Herzindex oder Laktat > 4), Rekapillarisierungszeit, Halsvenen (ZVD), sichtbare Blutung.
- D: GCS-Schätzung, Asterixis bei PaCO2 > 70 mmHg, Miosis unter Opioid, Unruhe bei Hypoxämie/Hypotonie.
- E: Temperatur, Schwitzen bei Hyperkapnie, Prellmarken beim Trauma.

### 2.13 Reanimation (neu in 0.6)
- **Auslöser:** MAP < 30 mmHg, SaO2 < 40 % oder pH < 6,85 über 60 s (bei SaO2 < 25 % doppelt so schnell). Ursache (Spannungspneumothorax, Hypoxie, Überblähung, Hypovolämie, Vasoplegie, Azidose) wird aus dem Zustand bestimmt; Anfangsrhythmus PEA, bei Hypoxie/Azidose ab Stufe 3 in 15 % Kammerflimmern. Szenario „Kammerflimmern bei ACS“ und Trainer-Ereignis lösen primär kardiales VF aus (kein Lernenden-Fehler).
- **Herzdruckmassage:** HZV 1,3 l/min bei guter (≈ 25 %), 0,6 l/min bei schlechter Qualität, reduziert bei Hypovolämie und durch Spannungspneumothorax (×0,4). Perfusionsdruck über einen CPR-Gefäßwiderstand, den Adrenalin (α-Effekt) erhöht. etCO2 = PaCO2 · (HZV/5)^0,7 → gute CPR ca. 15–25, schlechte < 15 mmHg; bei ROSC Sprung > 50 mmHg (vgl. [18]). Alle Zahlen **Kalibrierung**.
- **EKG:** synthetisch (Sinus, PEA mit breiten Komplexen und abnehmender Frequenz, pVT, Asystolie), unter Kompressionen mit Artefakt; die Rhythmusanalyse erfordert eine Pause (≤ 8 s).
- **Kammerflimmern aus realen EKG-Abschnitten (neu in 0.6.4, Quellen geändert in 0.6.5):** 12 Abschnitte à 4 s (50 Hz): 6 grobe (Spitze-Spitze 1,6–3,1 mV) aus der CU Ventricular Tachyarrhythmia Database [26] und 6 feine (0,3–0,8 mV) aus CUDB und der MIT-BIH Malignant Ventricular Ectopy Database [31], alle ODC-By 1.0. Sie werden mit Überblendung aneinandergereiht, je nach Modellamplitude grob/fein gemischt und auf die Modellamplitude skaliert. Amplitude (Spitze-Spitze) `max(0,3; 2,2 · e^(−VF-No-Flow-Zeit/420 s))` mV; CPR verlangsamt den Abfall. Kalibrierung siehe 6.4.
- **Rhythmusverlauf:** PEA → Asystolie nach > 4 min No-Flow oder 15 min; VF → Asystolie nach 10 min unbehandelt.
- **Defibrillation:** Erfolg = 0,85 · e^(−VF-No-Flow-Zeit/8 min) · (×1,15 mit Amiodaron); CPR verlangsamt den Verfall. Nach Terminierung ROSC (75 % bei behobener Ursache) oder PEA. Schock bei PEA/Asystolie wird als Fehler gewertet.
- **ROSC nach Entlastung eines Spannungspneumothorax (neu in 0.6.5):** obstruktive PEA, Ursache behoben → ROSC-Rate 4/min unter CPR (Modelltest Stufe 4: ROSC 11–81 s nach Entlastung, MAP danach ca. 91 mmHg). **Kalibrierung.**
- **ROSC bei PEA/Asystolie:** Rate pro Minute 0,35 (PEA) bzw. 0,08 (Asystolie), ×(1 + 1,2 · Adrenalineffekt), ×0,4 bei schlechter CPR, ×0,3 ohne Oxygenierung; bei nicht behobener Ursache nur 0,01/min. Reversible Ursachen müssen also behandelt werden (Entlastung, Beatmung mit O2, Volumen/Blutungskontrolle, Vasopressor, Exspirationszeit).
- **Nach ROSC:** myokardiales Stunning (Kontraktilität 55 %, Erholung über ca. 15 min) und hypoxisch-ischämische Vigilanzminderung abhängig von der No-/Low-Flow-Zeit.
- **Medikamente:** Adrenalin 1 mg (über das Adrenalin-Kompartiment, daher nach ROSC Tachykardie/Hypertonie), Amiodaron 300/150 mg.
- **Abbruch:** ohne ROSC nach 20 min endet der Fall (Simulationsregel, keine Empfehlung zur Therapiebegrenzung).
- **Bewertung:** Zeit bis CPR, Kompressionsanteil (Ziel > 80 %), Schocks, Adrenalin-Zeitpunkte, ROSC; Fehler: verzögerte CPR (> 60 s × Toleranz), Kompressionsanteil < 80 %, Schock bei nicht defibrillierbarem Rhythmus, CPR bei erhaltenem Kreislauf; ein vermeidbarer Stillstand selbst zählt als schwerer Fehler. Algorithmus nach ERC 2025 Adult ALS [19].

### 2.14 Bauchlage (neu in 0.6)
- Drehen mit Team 90 s, Tubusdislokation mit 1 % pro Stufe (**Kalibrierung**). Wirkung: fixer Shunt −35 %, rekrutierbarer Shunt −45 % bei Respondern (75 %, **Kalibrierung**), Nicht-Responder 30 % der Wirkung; Aufbau τ 20 min, Abbau τ 5 min. Bei Stillstand Notfall-Rückdrehung (30 s). Indikation nach PROSEVA [15].

### 2.15 Assistierte Beatmung, Weaning, Extubation (neu in 0.6)
- **PSV/CPAP über Tubus** mit der Pmus-Mechanik (Flow-Trigger, Cycling bei 25 % Spitzenfluss), T-Stück = Tubus ohne Unterstützung. Apnoe > 20 s → Backup-Beatmung (PC, AF 12).
- **Sedierung** steuerbar (tief/leicht/aus); **Sugammadex** hebt Rocuronium auf.
- **RSBI** (f/VT) wird unter Spontanatmung angezeigt; Schwelle 105 nach Yang & Tobin [20].
- **Extubation:** Kriterien wach (nicht sediert/relaxiert), Spontanatmungsversuch mit RSBI < 105, P/F ≥ 150 bei PEEP ≤ 8 und FiO2 ≤ 0,5, Kreislauf stabil, kein Sekret. Nicht erfüllte Kriterien = Fehler mit Begründung. Danach entscheidet die Physiologie (Erschöpfung, Hyperkapnie), ob eine Reintubation oder NIV nötig wird.

### 2.16 Respiratoralarme (neu in 0.6, erweitert in 0.8)
- Neu in 0.8: „Spitzendruck hoch“ (> 40 cmH2O); „Exspiration unvollständig – Air-Trapping?“ unter VC/PC bei intrinsischem PEEP > 5 cmH2O (am realen Gerät an der nicht auf null zurückkehrenden Flusskurve erkennbar); unter NIV S/S-T/T „VTe niedrig“ (< 5 ml/kg PBW) und „Atemminutenvolumen niedrig“ (< 5 l/min), gemittelt über 30 s. Schwellen sind didaktische Festlegungen.
Pmax (Standard 40 cmH2O, einstellbar): Bei Erreichen bricht der Respirator die VC-Inspiration ab – das VT sinkt (z. B. bei Tubusverlegung). Weitere Alarme: VTe niedrig, Atemminutenvolumen niedrig, Atemfrequenz hoch, Apnoe (NIV/PSV), Diskonnektion.

### 2.17 Trainer-Fenster (neu in 0.6)
Ein zweites Fenster im selben Browser (Knopf „Trainer-Fenster“) zeigt Zustand, Maßnahmen und Fehler und löst Ereignisse aus: Kammerflimmern, Spannungspneumothorax, Tubusverlegung, Bronchospasmus, Vasoplegie, neue Blutung, akzidentelle Extubation; dazu Tempo/Pause und Debriefing. Kommunikation über BroadcastChannel – lokal, ohne Server, ohne Datenübertragung nach außen. Für getrennte Geräte (Trainer-Tablet, Monitor-Bildschirm) wäre ein Server oder Peer-to-Peer-Kanal nötig.

### 2.17a Kurven-Messkette und Prüfung der Beatmungskurven (neu in 0.6.2)
- **Messung nur mit Gerät:** Paw-, Flow- und Volumenkurven sowie Loops gibt es nur mit Respirator (VC/PC/PSV über Tubus) oder NIV-Gerät. Ohne Gerät (Spontanatmung, O2-Maske, Beutel, T-Stück) zeigt der Monitor „keine Messung“.
- **Volumenkurve wie am Respirator:** Integral des gemessenen Flusses, zurückgesetzt bei Beginn jedes Maschinenhubs (VC/PC) bzw. beim Trigger (NIV/PSV); keine negativen Werte. Air-Trapping zeigt sich als Volumen, das vor dem nächsten Hub nicht auf null zurückkehrt.
- **NIV-Leckage:** 3–30 % des Exspirationsflusses, steigend mit dem Maskendruck (**Kalibrierung**); dadurch kehrt die Volumenkurve unter NIV nicht ganz auf null zurück.
- **Flusslimitierung mit Knick (COPD):** In den ersten ca. 0,12 s der Exspiration entleeren sich die zentralen Atemwege über einen kleineren Widerstand (kurze Spitze), danach begrenzt der Verschlussdruck den Fluss (typischer „Knick“, danach langsamer Abfall mit τ = Rexp·C).
- **Trigger und Cycling (NIV/PSV):** Flow-Trigger ca. 2 l/min; vor dem Trigger fällt Paw um bis zu 1 cmH2O unter EPAP. Neu einstellbar: **Rampe** (Druckanstiegszeit 0,05–0,4 s) und **Exspirationstrigger** (5–70 % des Spitzenflusses). Endet die Unterstützung deutlich vor der Patientenanstrengung (vorzeitiges Cycling bei niedriger Zeitkonstante, z. B. ARDS), kann ein zweiter Hub ausgelöst werden (**Doppeltrigger**: Pmus > 3 cmH2O, verbleibende neurale Inspirationszeit > 0,3 s, Refraktärzeit 0,3 s – **Kalibrierung**). Alarm „Asynchronie: Doppeltrigger“; auf Stufe 1–2 mit Hinweis. Ein niedrigerer Exspirationstrigger (z. B. 10 %) oder eine längere Rampe beheben das im Modell – wie in der Praxis empfohlen.
- **Prüfung (`node tools/curves.mjs`):** Kennwerte aus hochaufgelösten Kurven gegen die Bewegungsgleichung. Sie belegt, dass Darstellung und Modell übereinstimmen und die Manöver korrekt messen; sie ersetzt keinen Abgleich mit Patientendaten. Grafik: `docs/beatmungskurven.png`.

| Fall | Größe | Modell | Erwartung | |
|---|---|---|---|---|
| VC gesund | Ppeak − Palv bei Spitze (resistiver Anteil) | 5.0 cmH2O | R·V̇ = 5.0 | ✓ |
| VC gesund | Plateau: Fluss 0, Paw = Palv | Pplat 11.3, Plateaudauer 0.30 s | Paw fällt auf Palv; Dauer = eingestellte Pause (0,3 s) | ✓ |
| VC gesund | Druckanstieg in der Inspiration (≈ V̇/C, bei Überdehnung steiler) | 8.9 cmH2O/s | V̇/C = 8.9 cmH2O/s | ✓ |
| VC gesund | exspiratorischer Spitzenfluss | -54 l/min | −(Pplat − PEEP)/Rexp = -54 l/min | ✓ |
| VC gesund | exspiratorische Zeitkonstante | 0.56 s | Rexp·C = 0.56 s | ✓ |
| VC gesund | Fluss am Ende der Exspiration | -0.1 l/min | ≈ 0 | ✓ |
| VC gesund | Volumenkurve: Start 0, Ende | Start 4 ml, Ende 0 ml | Start 0; Ende ≈ 0 bzw. > 0 bei Air-Trapping | ✓ |
| VC ARDS (Stufe 2) | Ppeak − Palv bei Spitze (resistiver Anteil) | 6.4 cmH2O | R·V̇ = 6.4 | ✓ |
| VC ARDS (Stufe 2) | Plateau: Fluss 0, Paw = Palv | Pplat 24.0, Plateaudauer 0.30 s | Paw fällt auf Palv; Dauer = eingestellte Pause (0,3 s) | ✓ |
| VC ARDS (Stufe 2) | Druckanstieg in der Inspiration (≈ V̇/C, bei Überdehnung steiler) | 23.4 cmH2O/s | V̇/C = 23.4 cmH2O/s | ✓ |
| VC ARDS (Stufe 2) | exspiratorischer Spitzenfluss | -84 l/min | −(Pplat − PEEP)/Rexp = -84 l/min | ✓ |
| VC ARDS (Stufe 2) | exspiratorische Zeitkonstante | 0.31 s | Rexp·C = 0.32 s | ✓ |
| VC ARDS (Stufe 2) | Fluss am Ende der Exspiration | -0.1 l/min | ≈ 0 | ✓ |
| VC ARDS (Stufe 2) | Volumenkurve: Start 0, Ende | Start 4 ml, Ende 0 ml | Start 0; Ende ≈ 0 bzw. > 0 bei Air-Trapping | ✓ |
| VC COPD (Stufe 2) | Ppeak − Palv bei Spitze (resistiver Anteil) | 12.9 cmH2O | R·V̇ = 12.9 | ✓ |
| VC COPD (Stufe 2) | Plateau: Fluss 0, Paw = Palv | Pplat 15.3, Plateaudauer 0.30 s | Paw fällt auf Palv; Dauer = eingestellte Pause (0,3 s) | ✓ |
| VC COPD (Stufe 2) | Druckanstieg in der Inspiration (≈ V̇/C, bei Überdehnung steiler) | 10.7 cmH2O/s | V̇/C = 10.7 cmH2O/s | ✓ |
| VC COPD (Stufe 2) | exspiratorische Spitze und Knick (Flusslimitierung) | Spitze -50 l/min, nach 0,2 s -18 l/min | nach dem Knick (Pel − Pcrit)/Rexp = -18 l/min; Spitze deutlich höher | ✓ |
| VC COPD (Stufe 2) | Zeitkonstante nach dem Knick | 1.83 s | Rexp·C = 1.83 s | ✓ |
| VC COPD (Stufe 2) | Fluss am Ende der Exspiration | -4.5 l/min | erreicht Null nicht → intrinsischer PEEP | ✓ |
| VC COPD (Stufe 2) | Volumenkurve: Start 0, Ende | Start 4 ml, Ende 0 ml | Start 0; Ende ≈ 0 bzw. > 0 bei Air-Trapping | ✓ |
| PC ARDS (Stufe 2) | Druckanstiegszeit / Paw-Plateau | Paw max 25.0, Spitzenfluss bei 0.10 s | Paw = PEEP + Pinsp = 25; Rampe 0,1 s | ✓ |
| PC ARDS (Stufe 2) | dezelerierender Fluss: Zeitkonstante | 0.28 s | R·C ≈ 0.28 s (bei Überdehnung kürzer) | ✓ |
| PC ARDS (Stufe 2) | VT | 463 ml | C·ΔP·(1 − e^(−(Ti−0,05)/τ)) ≈ 464 ml (lineare Näherung) | ✓ |
| PC gesund | Druckanstiegszeit / Paw-Plateau | Paw max 17.0, Spitzenfluss bei 0.10 s | Paw = PEEP + Pinsp = 17; Rampe 0,1 s | ✓ |
| PC gesund | dezelerierender Fluss: Zeitkonstante | 0.56 s | R·C ≈ 0.56 s (bei Überdehnung kürzer) | ✓ |
| PC gesund | VT | 835 ml | C·ΔP·(1 − e^(−(Ti−0,05)/τ)) ≈ 837 ml (lineare Näherung) | ✓ |
| NIV COPD (Stufe 2) | Exspirationstrigger (Cycling) | bei 24 % des Spitzenflusses | 25 % (Einstellung) | ✓ |
| NIV COPD (Stufe 2) | Atemanstrengungen vs. getriggerte Hübe | 6 Anstrengungen, 5 unterstützte Hübe | bei hohem PEEPi ineffektive Anstrengungen möglich | ✓ |
| NIV COPD (Stufe 2) | Volumenkurve mit Maskenleckage | Leckage 11 % | Volumen kehrt nicht ganz auf 0 zurück, Reset beim Trigger | ✓ |
| NIV ARDS (Stufe 1) | Exspirationstrigger (Cycling) | bei 27 % des Spitzenflusses | 25 % (Einstellung) | ✓ |
| NIV ARDS (Stufe 1) | Atemanstrengungen vs. getriggerte Hübe | 3 Anstrengungen, 8 unterstützte Hübe | bei hohem PEEPi ineffektive Anstrengungen möglich | ✓ |
| NIV ARDS (Stufe 1) | Volumenkurve mit Maskenleckage | Leckage 12 % | Volumen kehrt nicht ganz auf 0 zurück, Reset beim Trigger | ✓ |


### 2.17b NIV-Gerät: Modi und Einstellungen (neu in 0.6.3)
Abgebildet sind die an NIV-Geräten üblichen Grundeinstellungen (geräteneutral, keine herstellerspezifische Logik):
- **Modus CPAP:** konstanter Druck, keine Druckunterstützung. Rekrutiert und hält offen, entlastet die Atemarbeit bei Hyperkapnie aber kaum (Modelltest COPD: PaCO2 81 vs. 53 mmHg unter S, Pmus 14,5 vs. 7,8 cmH2O).
- **Modus S (spontan):** jeder Hub patientengetriggert (Flow-Trigger), flowgesteuert beendet. In Apnoe keine Hübe.
- **Modus S/T:** wie S, zusätzlich zeitgesteuerte, druckkontrollierte Hübe (Backup-Frequenz, Backup-Ti), sobald seit dem letzten Hub das Backup-Intervall verstrichen ist. Nutzbar für Hypoventilation und für die Narkoseeinleitung: Präoxygenierung mit NIV senkt die Hypoxämierate bei Notfallintubation gegenüber der O2-Maske (PREOXI, n = 1301 [24]); im Modell überbrückt der S/T-Backup zusätzlich die Apnoe bis zur Laryngoskopie. Ob dieses Weiterbeatmen klinisch dem Studienprotokoll entspricht, ist im Modell nicht geprüft.
- **Modus T:** nur zeitgesteuerte Hübe; Patientenanstrengungen lösen keine Hübe aus (Asynchronie bei wachem Patienten möglich).
- **Beatmung im Kreislaufstillstand (0.7.0):** Wirksam ventilieren nur Beutel-Maske und Respirator (VC/PC). Beim Beutel wird der Hub bei ca. 6,5 ml/kg PBW (höchstens 600 ml) beendet. Das ist eine Kalibrierungsannahme, angelehnt an die ERC-Vorgabe „sichtbare Thoraxhebung“ (ca. 6–7 ml/kg) und nicht aus Messdaten abgeleitet. NIV erzeugt im Stillstand keine Ventilation; Messwerte des Geräts stehen dann auf 0. Kompressionsbedingte Ventilation unter Thoraxkompression ist nicht modelliert.
- **Gemessene Werte unter NIV/PSV (korrigiert in 0.6.9):** Atemfrequenz, VTe und Atemminutenvolumen werden wie am Gerät aus den tatsächlich abgegebenen Hüben der letzten 30 s berechnet (patientengetriggert, zeitgesteuert, Autotrigger), nicht mehr aus dem Atemzyklus des Patienten; zusätzlich wird der Anteil der Backup-Hübe angezeigt. Ein laufender Backup-Hub wird nicht mehr abgebrochen, wenn der Patient einen neuen Atemzyklus beginnt, und für die alveoläre Ventilation zählt der Totraum je abgegebenem Hub. Zuvor zeigte der Monitor bei S/T die (niedrigere) Patientenfrequenz an, obwohl das Gerät Backup-Hübe abgab.
- **IPAP/EPAP:** Eingabe absolut; Druckunterstützung = IPAP − EPAP. Hinweis bei IPAP > 20 cmH2O (Mageninsufflation).
- **Inspirationstrigger (0,5–10 l/min):** Schwelle für den Flow-Trigger. Unter 1 l/min bei Leckage Autotriggerung (Alarm „Autotriggerung“); hohe Werte verzögern den Trigger und erhöhen die Triggerarbeit (Druckeinbruch unter EPAP vor dem Hub).
- **Rampe (0,05–0,4 s)** und **Exspirationstrigger (5–70 % des Spitzenflusses)** wie bisher.
- **Grenze des Modells:** Die Ventilation der zeitgesteuerten Hübe in Apnoe folgt der Bewegungsgleichung: bei ARDS (Crs ≈ 28 ml/cmH2O) liefert PS 8 cmH2O nur ca. 0,5 l/min alveoläre Ventilation, PS 12 ca. 1,8, PS 15 ca. 2,8 l/min. Das ist physiologisch konsistent (VT ≈ Crs × ΔP, abzüglich Totraum), heißt aber: S/T ersetzt bei niedriger Compliance nur mit ausreichender Druckdifferenz eine Maskenbeatmung. Mageninsufflation wird nur als Hinweis, nicht als Aspirationsrisiko modelliert.

### 2.18 Bedienoberfläche (Stand 0.6.3)
- **Fallauswahl zuerst (neu in 0.6.3):** Beim Öffnen erscheint ein Auswahlfenster mit neutralen Falltiteln und Einsatzort (z. B. „Fall A: Fieber, Atemnot und Hypotonie“), dazu die vier Stufen mit Kurzbeschreibung. Die Diagnose wird dort bewusst nicht genannt; die Vignette zeigt sie auf Stufe 1–2 nach dem Start, auf Stufe 3–4 erst im Debriefing. Ein Fallwechsel während eines laufenden Falls erfordert eine Bestätigung. Ausnahme: die Voranmeldung „Atemnot, COPD“ nennt eine bekannte Vorerkrankung (realistische Übergabeinformation, nicht die Arbeitsdiagnose).
- Monitor, Respiratorleiste und Statuszeile bleiben auf großen Bildschirmen beim Scrollen fixiert; darunter die Bedienbereiche als Reiter in ABCDE-Reihenfolge (Untersuchen, Atemweg/NIV, Narkose, Beatmung mit Loops, Kreislauf, Reanimation, Medikamente, „Alle“). Die Reiterleiste haftet unter dem Monitor; der Loop-Bereich bleibt neben den Beatmungseinstellungen sichtbar.
- Auf kleinen Bildschirmen haftet stattdessen eine kompakte Vitalleiste (HF, SpO2, RR, etCO2, AF, Zeit).
- Jede Maßnahme meldet ihr Ergebnis kurz am unteren Bildrand (Fehler rot), zusätzlich im Verlauf.
- Geänderte, noch nicht übernommene Beatmungs-/NIV-Werte werden orange markiert, der Übernehmen-Knopf pulsiert.
- Respiratoralarme und (auf Stufe 1–2) ein Kreislaufstillstand markieren den jeweiligen Reiter.
- Tastenkürzel: Leertaste Pause/weiter, 1–7 Bereiche, 0 alle Bereiche, B BGA, D Debriefing, Esc schließt Fenster. Kurzanleitung über „?“.
- Neustart während eines laufenden Falls erfordert einen zweiten Klick.

## 3. Schwierigkeitsstufen

Jedes Szenario definiert seine Krankheitsparameter als Spanne `[leicht, schwer]`. Die Stufe legt die Position in dieser Spanne fest und steuert zusätzlich weitere Größen:

| Stufe | Schwere | Verlaufstempo | Reserve | BGA-Laufzeit | Hinweise | Artefakte | Intubation (Apnoe, Fehlschlag) | Zusatzereignisse |
|---|---|---|---|---|---|---|---|---|
| 1 Einsteiger | 0 | ×0,5 | 100 % | 90 s | ja | nein | 30 s, 0 % | – |
| 2 Fortgeschritten | 0,35 | ×1,0 | 85 % | 120 s | ja | nein | 40 s, 10 % | z. B. Spannungspneumothorax (Trauma) |
| 3 Erfahren | 0,7 | ×1,4 | 65 % | 180 s | nein | ja | 50 s, 20 % | + Barotrauma-PTX (COPD) |
| 4 Experte | 1,0 | ×2,0 | 45 % | 240 s | nein | ja | 60 s, 35 % | + Tubusverlegung (ARDS), Koagulopathie (Trauma) |

Damit wird dasselbe Szenario auf höherer Stufe schwerer, schneller und weniger fehlertolerant. Zudem gibt es weniger Hilfestellung und mehr Störfaktoren.

### 3.1 Informationsfreigabe für Lernende (neu in 0.5)
Grundsatz: Lernende sehen nur, was gemessen oder untersucht wurde. Bewertung und Erklärung kommen im Debriefing.

| Information | Stufe 1–2 | Stufe 3–4 |
|---|---|---|
| Szenarioname/Diagnose | sichtbar | neutraler Falltitel („Fall B: Zunehmende Atemnot und Somnolenz“), Diagnose erst im Debriefing |
| Lernziele | vorab sichtbar | erst im Debriefing |
| Zielkriterien live | ✓/✗ mit Werten | nur Stabilitätsbalken |
| Hinweise im Verlauf | ja | nein |
| Ereignismeldungen (z. B. „Spannungspneumothorax“) | ja | nein – Erkennung über Monitor und Untersuchung |
| Schwere Fehler im Verlauf | sofort | erst im Debriefing |
| Vigilanz auf dem Monitor | dauerhaft (Modellschätzung) | auf Abruf („Vigilanz prüfen“) für 10 s, wird protokolliert; zusätzlich Untersuchung D |
| Lesehilfe Loops | ja | nein |
| Zeitlimit | keins | 90 min |
| Fehlertoleranz (Zeitfenster) | ×1,5 / ×1,0 | ×0,75 / ×0,5 |
| Immer verfügbar | Monitor (nur gemessene Werte), Fallvignette, Untersuchung, BGA mit Laufzeit, Atemmechanik-Messungen, Trainer-Ansicht (zugeklappt) |  |

## 4. Szenarien

1. **Pneumogene Sepsis mit ARDS:** Hypoxämie durch rekrutierbaren Shunt, Vasoplegie, Kapillarleck, Fieber. Lernziele: NIV oder Intubation, Kreislauf bei Narkoseeinleitung, lungenprotektive Beatmung, PEEP-Wirkung.
2. **COPD-Exazerbation:** hoher exspiratorischer Widerstand, Low-V/Q, erhöhter CO2-Sollwert, begrenzte Ventilationsreserve, O2-induzierte Totraumzunahme. Lernziele: Ziel-SpO2 88–92 % [6], NIV, Beatmung ohne Auto-PEEP.
3. **Polytrauma mit hämorrhagischem Schock:** laufende Blutung, Lungenkontusion, zeitgesteuerter Spannungspneumothorax (links, passend zur Vignette). Lernziele: Blutungskontrolle, Transfusion, Entlastung.
4. **Kammerflimmern bei akutem Koronarsyndrom (neu in 0.6):** Stillstand nach 30–60 s (je nach Stufe). Ziele: ROSC, danach 5 min SpO2 94–98 %, MAP ≥ 65, PaCO2 35–45 mmHg. Checkliste: CPR, Defibrillation, Adrenalin, Atemweg/Beatmung, BGA.
5. **Diabetische Ketoazidose mit Intubationsfalle (neu in 0.20.0):** erschöpfte respiratorische Kompensation bei schwerer metabolischer Azidose. Lernziele: Stabilisierung ohne Intubation; wenn intubiert wird, Atemminutenvolumen am gemessenen Bedarf statt an der Standardeinstellung; Kalium unter Insulin; keine routinemäßige Bikarbonatgabe; Hyperchlorämie der Erholungsphase. Falldokument mit allen Quellen: `/mnt/project-files/faelle/Fall-05-DKA-Intubationsfalle.md`.
6. **Kardiales Lungenödem bei Tachyarrhythmie (neu in 0.21.0):** Vorhofflimmern mit schneller Überleitung bei einem 78-Jährigen, hydrostatisches Lungenödem mit überwiegend rekrutierbarem Shunt. Lernziele: Überdruck vor Tubus und vor mehr FiO2; Vorlast senken statt Volumen geben; Sättigungsziel 94–98 % in der kardialen Akutversorgung; die Rhythmusentscheidung zuletzt und nur bei Instabilität. Falldokument mit allen Quellen: `/mnt/project-files/faelle/Fall-06-Lungenoedem-Tachyarrhythmie.md`.

### Fallvignetten
Jedes Szenario beginnt mit einer kurzen, fiktiven Fallvignette (Übergabe, Anamnese, Befund). Die Vitalparameter stehen bewusst nicht in der Vignette, sondern kommen vom Monitor, weil sie je nach Schwierigkeitsstufe verschieden sind.

## 5. Fallabschluss, Bewertung und Debriefing (neu in 0.5)

**Gelöst**, wenn alle Zielkriterien des Szenarios 5 min ununterbrochen erfüllt sind (Gnadenfrist 30 s pro Kriterium gegen Grenzwert-Flattern) und alle für die Stufe vorgesehenen Ereignisse eingetreten und behandelt sind. **Nicht bestanden** bei Kreislaufstillstand oder (Stufe 3–4) nach 90 min; ein Stillstand nach zunächst gelöstem Fall ändert die Bewertung nachträglich.

Zielkriterien (Platzhalter, fachlich festzulegen):
- Sepsis/ARDS (geändert in 0.6.2): Atmung gesichert – **intubiert oder stabil unter NIV** (keine NIV-Versagenszeichen: AF ≤ 30, VTe ≤ 9,5 ml/kg PBW bei P/F ≤ 200 [21], keine zunehmende Erschöpfung, GCS ≥ 13, SpO2 ≥ 88 %), SpO2 ≥ 88 %, MAP ≥ 65, VT ≤ 8 ml/kg PBW, Pplat ≤ 30, Driving Pressure ≤ 15, Laktat nicht mehr steigend (≥ 10 % unter Maximum, Plateau oder < 2 mmol/l).
- COPD: SpO2 88–92 % (höher nur ohne Zusatz-O2), pH ≥ 7,25, PaCO2 fallend, GCS ≥ 13 oder intubiert, Atemarbeit tragfähig (Erschöpfungstrend über 3 min nicht fallend) oder kontrolliert beatmet, Auto-PEEP ≤ 5.
- Trauma (geändert in 0.6.5): Blutung kontrolliert, kein aktiver Spannungspneumothorax, **systolisch ≥ 80 mmHg** (permissive Hypotension ohne SHT: Ziel-SBP 80–90 mmHg bzw. MAP 50–60 mmHg bis zur Blutungskontrolle, Europäische Leitlinie 2023, Empfehlung 13, Grad 1B [30]; bei schwerem SHT MAP ≥ 80 mmHg, Grad 1C – im Szenario kein SHT), SpO2 ≥ 94 %, Hb ≥ 7. Debriefing-Grenze „Zeit mit MAP <“ für das Traumaszenario auf 55 mmHg gesenkt.

Punkte (didaktische Gewichtung): Stabilisierung 40 (nach Tempo 20–40), Zeit in Zielbereichen 25, zentrale Maßnahmen (Checkliste) 20, keine schweren Fehler 15 (−8 je Fehler). Note: ≥ 85 sehr gut, ≥ 70 gut, sonst bestanden; nicht gelöst = nicht bestanden.

NIV-Pfad bei Sepsis/ARDS: Im Modell gelingt die Stabilisierung unter NIV auf Stufe 1–2 (bei angepasster Druckunterstützung, damit das VTe ≤ 9,5 ml/kg bleibt); auf Stufe 3–4 versagt NIV und die Intubation ist nötig. Neuer schwerer Fehler „verzögerte Intubation“: unter NIV mindestens zwei Versagenszeichen gleichzeitig oder SpO2 < 85 % über 10 min (× Fehlertoleranz). Die Checkliste verlangt „Atemunterstützung (NIV oder Intubation)“; die Präoxygenierung wird nur gewertet, wenn intubiert wurde.

Schwere Fehler (Zeitfenster × Fehlertoleranz der Stufe): Intubation ohne Präoxygenierung (< 2 min FiO2 ≥ 0,9 und PAO2 < 300), Relaxierung ohne Hypnose (> 30 s), relaxierter Patient desaturiert ohne Beatmung (SpO2 < 90 % > 30 s), SaO2 < 80 % > 60 s, MAP < 50 > 180 s, VT > 10 ml/kg oder Pplat > 35 > 120 s, Hyperoxie bei COPD (SpO2 > 96 % mit Zusatz-O2, kumulativ > 10 min), Überblähung mit Hypotonie, Spannungspneumothorax > 5 min unbehandelt, keine Blutungskontrolle nach 10 min, > 2 l Kristalloid. Jeder Fehler wird im Debriefing mit einer kurzen Begründung erklärt.

Das Debriefing zeigt: Diagnose, Ergebnis, Punkte, Verlaufsgrafik SpO2/MAP mit Maßnahmen und Fehlern, Zielkriterien, Checkliste, Fehler mit Begründung, Kernaussagen zum Fall (fachlich zu prüfen), Verlaufskennzahlen und Maßnahmenprotokoll.

**Eskalation Bauchlage:** Intubiert, P/F < 150 mmHg bei FiO2 ≥ 0,6 und PEEP ≥ 5 cmH2O kumulativ 5 min (PROSEVA-Kriterien [15]; dort nach 12–24 h Stabilisierung, hier verdichtet – **Kalibrierung**) → Indikation zur Bauchlage. Die Aktion „Bauchlage anfordern“ wird gewertet (Checkliste), die Lagerung selbst ist noch nicht physiologisch modelliert. Endet ein Fall mit Zeitlimit, erfüllter Indikation, angeforderter Bauchlage und ohne schwere Fehler, lautet die Bewertung „nicht stabilisierbar – Eskalation richtig erkannt“. Für Sepsis Stufe 4 ist das der vorgesehene Lernpunkt: Die Grenzen der konventionellen Beatmung erkennen und eskalieren.

**Lösbarkeit (automatisierte Ablaufskizzen, Seed 4):** Alle drei Szenarien sind auf Stufe 1–3 mit leitliniennahem Vorgehen lösbar, COPD und Trauma auch auf Stufe 4 (COPD 4 nur mit rechtzeitiger Intubation). **Sepsis Stufe 4 ist konventionell nicht lösbar (gewollt, s. Eskalation):** Bei einer Compliance um 20 ml/cmH2O widersprechen sich SpO2 ≥ 88 %, Pplat ≤ 30 und Driving Pressure ≤ 15. Klinisch wäre hier Bauchlage indiziert. Entscheidung (01.12.2026): bleibt so; das Nicht-Lösen ist der Lernpunkt (Bauchlage-Indikation). Über 90 min bleibt der Patient hypoxämisch (SpO2 um 72 %), ohne Kreislaufstillstand.

### 5.1 Erreichbare Zielwerte je Stufe (neu in 0.8.1)
- Jedes Zielkriterium kann je Stufe einen angepassten Grenzwert mit Begründung haben (`byLevel` in `src/scenarios.js`), optional nur unter einer Bedingung (z. B. intubiert, Bauchlage-Non-Responder).
- **Grundsatz:** Ein Fall muss mit bestmöglicher, leitliniengerechter Therapie auf jeder Stufe lösbar sein. Wo das physiologisch nicht geht, wird das Ziel auf das Erreichbare gesenkt, statt die Lernenden scheitern zu lassen.
- **Prüfung:** `node tools/expert.mjs` spielt für jeden Fall, jede Stufe und drei Seeds eine Expertenstrategie (`tools/expert-lib.mjs`). Ein Regressionstest stellt sicher, dass alle Fälle so gelöst werden.
- **Stand 0.8.1:**
  - COPD Stufe 4 (intubiert): pH ≥ 7,15 statt 7,25 (permissive Hyperkapnie) und Auto-PEEP ≤ 10 statt 5 cmH2O.
  - Sepsis/ARDS Stufe 4 bei fehlendem Ansprechen auf die Bauchlage: SpO2 ≥ 84 % statt 88 % (Ziel abgesenkt; ECMO bewusst nicht Teil des Simulators, Recherche offen).
- **Debriefing:** Die angepassten Ziele erscheinen mit Original, neuem Wert und Begründung. Bei Lösung ohne schwere Fehler steht dort „Bestmögliches Ergebnis“; bei angepassten Zielen zusätzlich, dass mehr nicht erreichbar war.
- **Therapieabhängige Progression:** Bei der COPD bremsen Bronchodilatation und Atemunterstützung das Fortschreiten der Atempumpenschwäche. Auf Stufe 1–3 trägt gut eingestellte NIV, auf Stufe 4 bleibt ein Rest; dort ist ein NIV-Versagen mit nachfolgender Intubation das Lernziel.
- **Fehlerwertung präzisiert:**
  - „Anhaltende schwere Hypoxämie“ zählt nicht während eines Intubationsversuchs oder kurz nach einem misslungenen Versuch, wenn sofort mit Beutel/NIV und FiO2 ≥ 0,9 oxygeniert wird.
  - „Anhaltende Hypotonie“ zählt nicht während eines Kreislaufstillstands.
  - Bei Folgeversuchen der Intubation genügen 60 s Zwischenoxygenierung.

## 5a. Debriefing-Metriken

Erfasst wird die Zeit außerhalb der Zielbereiche:
- SpO2 unter dem Szenarioziel; bei COPD zusätzlich über 94 %.
- MAP < 65 mmHg [7].
- VT > 8 ml/kg PBW und Pplat > 30 cmH2O [1].
- Driving Pressure > 15 cmH2O [8].
- Auto-PEEP > 5 cmH2O.

Dazu kommen die Zahl der Intubationsversuche, ein eventueller Kreislaufstillstand sowie ein Ereignis- und Maßnahmenprotokoll mit Zeitstempeln.

## 6. Plausibilitätsprüfung (automatisierte Tests, `npm test`)

| Test | Ergebnis Version 0.1 |
|---|---|
| Gesunder Erwachsener, Raumluft | PaO2 90, PaCO2 40, pH 7,39, MAP 92, HZV 5,2, HF 70, etCO2 37 |
| Verdopplung der Atemfrequenz | PaCO2-Verhältnis 1,7–2,3 (erwartet ≈ 2) |
| FiO2 bei Shunt vs. Low-V/Q | PaO2-Anstieg bei COPD > 1,5-fach des Anstiegs bei ARDS |
| PEEP 5 → 15 bei ARDS | Rekrutierung ↑, Shunt ↓, PaO2 > +30 % |
| PEEP 5 → 15, HZV | normovoläm −26 %, hypovoläm −37 %; PPV hypovoläm 16 → 27 % (vgl. Grenzwert > 13 % [9]) |
| COPD, AF 12 → 26 | Auto-PEEP < 2 → > 5 cmH2O |
| Apnoe nach Präoxygenierung bis SaO2 < 90 % | gesund 445 s (Literatur ca. 8 min [10]), ARDS deutlich kürzer |
| Noradrenalin bei Sepsis | MAP > +10 mmHg |
| Blutung / Blutungskontrolle + EK | HF ↑, MAP ↓ / MAP-Erholung |
| Stufe 4 vs. Stufe 1 | schlechtere Ausgangswerte, schnellerer Abfall |
| Gleicher Seed | identische Ergebnisse |
| etCO2 ohne Kapnographie | nicht angezeigt; unter NIV angezeigt |
| Infusion 500 ml / 10 min nach 5 min | Rest 250 ml, 5:00 min |
| Paracetamol bei Sepsis (45 min) | Temperatur, V̇O2, V̇CO2 und HF niedriger als ohne |
| Inhalation bei COPD | Rexp −15 % und mehr, β-mimetischer Mehrverbrauch |
| Morphin 15 mg, danach Naloxon | PaCO2 steigt um mehr als 5 mmHg, fällt nach Naloxon wieder |
| Vigilanz | gesund GCS 15; Propofol 2 mg/kg → GCS ≤ 5; COPD ohne Therapie nach 20 min führend CO2-bedingt, unter NIV GCS > 3 Punkte besser |
| Push-dose Noradrenalin 20 µg | MAP nach 90 s > +8 mmHg, nach 11,5 min wieder abgeklungen; > 100 µg abgelehnt |
| NIV-Anzeige | VTe, MV, AF und PS unter NIV vorhanden |
| Perfusor-Einheiten | 0,1 µg/kg/min = 8,5 µg/min = 0,51 mg/h = 5,1 ml/h (85 kg, 0,1 mg/ml); identische Wirkung |

Diese Tests prüfen das qualitative Verhalten. Eine quantitative Validierung, zum Beispiel gegen publizierte Falldaten oder einen physischen Lungensimulator, steht aus.

### 6.1 Physiologie-Audit gegen Referenzbereiche (`node tools/audit.mjs`, Stand 0.6)

| Thema | Modell | Referenzbereich | Quelle | |
|---|---|---|---|---|
| Normalwerte Raumluft | PaO2 90, PaCO2 40, SaO2 97 %, HZV 5.2 l/min, MAP 92, ZVD 2, HF 70 | PaO2 80–100, PaCO2 35–45, HZV 4–8, MAP 70–105, ZVD 0–8 mmHg | Lehrbuchnormwerte | ✓ |
| Spontanatmung gesund | AF 11, VT 569 ml, Pmus 7.3 cmH2O | AF 12–16, VT 6–8 ml/kg (≈ 450–600 ml), Pmus bei Ruheatmung wenige cmH2O | Lehrbuch | ✓ |
| Apnoe nach Präoxygenierung (FiO2 1,0) bis SaO2 90 % | 6.6 min | gesunder Erwachsener ca. 6–9 min (offene Atemwege ohne O2 deutlich kürzer) | Benumof 1997, Anesthesiology 87:979 (Modellrechnung) | ✓ |
| PaCO2-Anstieg in der Apnoe | 1. min +7 mmHg; danach 3.6 mmHg/min | ca. 8–16 mmHg in der 1. min, danach ca. 3–6 mmHg/min | Lehrbuchwert (Apnoe-Oxygenierungsstudien) | ✓ |
| Apnoe ohne Präoxygenierung (Raumluft) bis SaO2 90 % | 0.8 min | ca. 1–2 min | Benumof 1997; Farmery 2011 (Übersicht Modellrechnungen) | ✓ |
| Atemmechanik gesund, intubiert | Cstat 80 ml/cmH2O, Raw 7.0 cmH2O/l/s, τ 0.56 s | Crs 50–80 ml/cmH2O, Raw (inkl. Tubus) ca. 5–15, τ ca. 0,4–0,8 s | Lehrbuch Beatmung | ✓ |
| Atemmechanik COPD, intubiert, AF 18 | Raw 18.1 cmH2O/l/s, PEEPi 3.3 cmH2O | Raw deutlich erhöht (oft > 15–20), PEEPi häufig 5–15 cmH2O | Lehrbuch Beatmung | ✓ |
| Atemmechanik ARDS (Stufe 2) | Cstat 32 ml/cmH2O, Pplat 24, ΔP 14 cmH2O | ARDS typisch Crs 20–40 ml/cmH2O | ARDS-Literatur (Übersicht) | ✓ |
| Hoher Shunt: Antwort auf FiO2 1,0 (ARDS, PEEP 5) | Shunt 34 %, PaO2 47 mmHg | ab ca. 30 % Shunt nur noch geringer PaO2-Anstieg trotz FiO2 1,0 | Benatar, Hewlett, Nunn 1973 (Iso-Shunt-Linien) | ✓ |
| PEEP 5 → 15 (normovoläm) | HZV -29 %, PPV 13 % | HZV-Abfall durch verminderten venösen Rückstrom, stärker bei Hypovolämie | Guyton-Rückstromphysiologie | ✓ |
| PEEP 5 → 15 (hypovoläm) | HZV -36 %, PPV 18 % | HZV-Abfall durch verminderten venösen Rückstrom, stärker bei Hypovolämie | Guyton-Rückstromphysiologie | ✓ |
| VO2 bei Fieber (+2 °C) | +20 % | ca. +10–13 % pro °C | Lehrbuchwert (Q10-Effekt) | ✓ |
| COPD unter NIV: EPAP vs. Überblähung und Atemarbeit | EPAP 0: PEEPtot 8.9, Pmus 12.7 · EPAP 5: PEEPtot 9.1, Pmus 6.4 · EPAP 10: PEEPtot 13.6, Pmus 5.8 | externer PEEP bis ca. 80 % des PEEPi senkt die Atemarbeit ohne Zunahme der Überblähung; darüber steigt die Überblähung | Tobin & Lodato 1989 (Wasserfall-Konzept) | ✓ |
| Herzdruckmassage (gute vs. schlechte Qualität) | HZV 1.4 l/min (28 %), RR unter CPR 51/11, etCO2 21 vs. 13 mmHg | CPR ca. 25–33 % des normalen HZV; etCO2 bei guter CPR meist 10–20 mmHg, < 10 spricht für unzureichende Kompressionen | AHA/ERC-Empfehlungen; Murphy et al. 2016 (Prehosp Emerg Care) | ✓ |
| etCO2 bei ROSC | 21 → 64 mmHg | abrupter Anstieg, oft auf > 35–40 mmHg | ERC-Leitlinien 2025 (Kapnographie) | ✓ |
| Bauchlage bei schwerem ARDS (Responder, 60 min) | P/F 65 → 88 mmHg | Oxygenierung verbessert sich bei der Mehrheit der Patienten | Guérin et al. 2013 (PROSEVA) | ✓ |
| COPD: Zwerchfellbelastung (TTdi) mit/ohne NIV | O2: TTdi 0.14, Erschöpfung 38 % · NIV 6/12: TTdi 0.04, Erschöpfung 2 % | TTdi > 0,15 nicht dauerhaft tolerierbar; NIV senkt die Atemmuskelbelastung | Bellemare & Grassino 1982 | ✓ |

Anmerkungen: Der PaCO2-Anstieg der ersten Apnoeminute liegt mit ca. +7 mmHg am unteren Rand der Lehrbuchspanne; die Entsättigung ohne Präoxygenierung (0,8 min) ist eher kurz.

### 6.2 Kalibrierung der Atemmechanik gegen Literatur (`node tools/calib.mjs`, neu in 0.6.3)

| Kenngröße | Modell | Literatur | Bewertung |
|---|---|---|---|
| ARDS Crs (VT 6 ml/kg, PEEP 10), Stufe 1–4 | 35 / 31 / 28 / 23 ml/cmH2O | Median 30 (IQR 23–40) ml/cmH2O, n = 1117 (LUNG SAFE, Panwar 2020 [22]) | Stufen decken IQR ab ✓ |
| ARDS Driving Pressure, Stufe 1–4 | 13 / 14 / 16 / 19 cmH2O | „H-Phänotyp“ (Crs < 40): 17,3 ± 4,5 cmH2O [22]; Amato 2015 [8] | ✓ |
| COPD Raw insp. (ZEEP), Stufe 1–4 | 16–22 cmH2O/l/s | 20,7 ± 6,9 cmH2O/l/s [23] | ✓ |
| COPD Raw exsp. | 24–34 cmH2O/l/s | höher als inspiratorisch, große Streuung [23] | ✓ (qualitativ) |
| COPD PEEPi (ZEEP) | 6,2–9,1 cmH2O | 7,8 ± 3,6 cmH2O [23] | ✓ |

Die Werte sind Gruppenmittel publizierter Kohorten, keine Kurvenvalidierung. Eine Validierung der Kurvenform (Flow-/Druckverlauf, Triggerverzögerung, Leckage) gegen Rohdaten steht aus (siehe 6.3).

### 6.3 Offene Datensätze für Beatmungs- und Atemkurven (Recherche 12/2026)

| Datensatz | Inhalt | Zugang | Nutzen für das Modell |
|---|---|---|---|
| UC Davis Ventilator Waveform Data (ventMAP) | Druck/Flow 50 Hz, Puritan Bennett, VC/PC/PS/CPAP/PAV, 145 Intensivpatienten | öffentlich (laut Sekundärliteratur) | Vergleich Kurvenform invasiv, Asynchronien |
| PhysioNet: CPAP Pressure and Flow Data, 30 Erwachsene (Guy, Knopp, Chase) | Druck/Flow unter CPAP 4/7 cmH2O, verschiedene Atemmuster | Open Access | Spontanatmungsform unter CPAP, Pmus-Profil |
| PhysioNet: Pressure, flow, thoraco-abdominal circumferences under CPAP | ZEEP, PEEP 4/8 | Open Access | dito |
| PhysioNet: PEEP study with expiratory occlusion (inkl. EIT) | Druck/Flow/Volumen, exspiratorische Okklusion | Open Access | Okklusionsmanöver |
| PhysioNet: Temporal dataset for respiratory support (MIMIC-IV) | stündliche Einstellungen, keine Kurven | Credentialed Access | Plausibilität von Einstellungen/Verläufen, nicht Kurven |

**Stand:** Aus der Arbeitsumgebung sind PhysioNet und GitHub nicht erreichbar; es wurden keine Rohdaten geladen, die Kurvenform ist daher **nicht** gegen Messdaten validiert. Alle genannten Daten stammen von gesunden Probanden (CPAP) oder invasiv beatmeten Patienten; **frei verfügbare NIV-Kurven von Patienten mit Maskenleckage wurden nicht gefunden**. Vorgehen für eine Validierung: Open-Access-Datensätze lokal herunterladen und anhängen; das Skript `tools/curves.mjs` exportiert bereits CSVs für den Vergleich. Eigene Respiratorexporte nur anonymisiert und nach Klärung der Datenschutzgrundlage verwenden.

### 6.4 Abgleich mit Rohdaten (neu in 0.6.4)

Die Auswertung lief lokal auf dem Rechner des Projektverantwortlichen (Skripte, Tabellen und Grafiken im Projektordner `EmergencyMasters/Physiologie-Auswertung`). Es wurden keine Rohdaten in die Engine übernommen außer 12 VF-Abschnitten aus PhysioNet (Lizenz ODC-By 1.0, Namensnennung in der Kurzanleitung). Die Cardially-Abschnitte aus 0.6.4 wurden in 0.6.5 ersetzt, weil die Datenlizenz nicht bestätigt war; Cardially dient nur noch der Auswertung.

**Kammerflimmern.** Fenster à 4 s, Bandpass 1–30 Hz: CUDB (in der Klinik überwachtes VF, 911 Fenster) dominante Frequenz Median 3,75 Hz (IQR 2,25–4,5), Spitze-Spitze 2,1 mV (1,4–3,4); VFDB (419 Fenster) 3,5 Hz, 0,45 mV; Cardially (präklinisch, 260 Episoden, 9 s vor dem ersten Schock) 3,25 Hz (noROEA) bzw. 4,25 Hz (ROEA), 0,54 bzw. 0,91 mV. Schockerfolg (ROEA, Rückkehr organisierter Aktivität) 56 von 251 bewertbaren Episoden; Amplitude und AMSA trennen Erfolg/Misserfolg mäßig (AUC 0,76 bzw. 0,74). Innerhalb überwachter Episoden fällt die Amplitude in den ersten 2 min nur um ca. 10 %, nach 2–10 min um ca. 25 % (wenige Episoden). Folgen fürs Modell: VF-Darstellung aus realen Abschnitten (Hauptfrequenz zuvor 5,3 Hz, zu hoch); Amplitude und Abfall-Zeitkonstante 420 s bleiben, weil sie den Querschnitt früh (CUDB) gegen präklinisch (Cardially) abbilden. Die Defibrillationswahrscheinlichkeit wurde nicht geändert: ROEA ist nicht gleich Terminierung des VF; der Zusammenhang Amplitude → Erfolg steckt im Modell indirekt über die No-Flow-Zeit.

**Spontanatmung unter CPAP** (Canterbury, 30 gesunde Probanden, normale Atmung, CPAP 4 und 7 cmH2O; Medianwerte):

| Größe | Daten CPAP 4 / 7 | Modell 0.6.3 | Modell 0.6.4 |
|---|---|---|---|
| AF /min | 13,8 / 12,4 | 11,6 | 11,7 |
| Ti/Ttot | 0,39 / 0,37 | 0,41 | 0,41 |
| VT | 0,42 / 0,40 l (6,1 / 6,4 ml/kg PBW) | 0,58 l (8,2 ml/kg) | 0,58 l |
| insp. Spitzenfluss | 20,8 / 22,8 l/min | 24 l/min | 22,6 l/min |
| exsp. Spitzenfluss | 20,6 / 22,5 l/min | **47 l/min** | 21,6 l/min |
| Zeitpunkt des insp. Spitzenflusses (Anteil Ti) | 0,41 / 0,35 | ca. 0,3 | 0,43 |
| Druckschwankung an der Maske | 2,9 / 3,7 cmH2O | 1,0 | 2,2 |

Der exspiratorische Spitzenfluss war im Modell doppelt so hoch wie gemessen (passive Exspiration ohne Bremsung); behoben durch die frequenzabhängige postinspiratorische Aktivität und die Geräteimpedanz (2.1). Das Modell-VT liegt etwas über dem Median, im Interquartilbereich (4–11 ml/kg). Die Daten stammen von jungen Gesunden; für Patienten mit hohem Atemantrieb ist die Bremsung im Modell bewusst kürzer (nicht durch diese Daten belegt).

**PEEP-Studie mit Okklusion** (80 Probanden): ohne die MATLAB-Aufbereitung der Autoren nicht sinnvoll auswertbar (Fluss und Volumen enthalten Bias-Fluss bzw. Drift, VT-Werte von 1,2–2,2 l unplausibel). Nicht in die Kalibrierung eingegangen.

**Blutverlust gegen LBNP** (Mayo, Murphy et al. 2024 [28], 16 Probanden, Unterdruck in 15-mmHg-Stufen bis zum Abbruch; je Stufe die letzten 2 min): Der MAP bleibt bis zur vorletzten Stufe unverändert (Median ΔMAP −2 mmHg), die HF steigt stetig (+7, +17, +28 /min in den drei Stufen vor dem Abbruch); erst in der letzten Stufe fällt der MAP (Median −12 mmHg, IQR −21 bis −6). Modell 0.6.3 (unbehandelte Blutung 50 ml/min beim Gesunden) zeigte einen fast linearen MAP-Abfall ab dem ersten Milliliter (−10 mmHg bei 9 % Verlust) und ab 27 % Verlust einen falschen Stillstand der Verschlechterung (Venenkollaps fehlte). Modell 0.6.4: MAP 92 → 86 mmHg bis 25 % Verlust bei HF 70 → 139 /min, dann steiler Abfall und Kreislaufstillstand bei ca. 30 % (ATLS: Hypotonie typisch ab Klasse III, 30–40 % [29]). Grafik: `Physiologie-Auswertung/LBNP/lbnp_vs_modell.png`. Grenze: LBNP ist ein Modell der zentralen Hypovolämie bei Gesunden, kein Blutverlust (keine Gewebeschädigung, kein Hb-Abfall); die Zuordnung LBNP-Stufe ↔ Blutvolumen ist nicht eindeutig, deshalb wurde nur die Form des Verlaufs verglichen.

**Folgen fürs Polytrauma-Szenario:** Die Vorlaufzeit (15 min) zieht keinen Blutverlust mehr vom gestressten Volumen ab; der Ausgangszustand wird über `stressedVolume` [0,65; 0,55] l festgelegt. Start Stufe 1: HF 95, MAP 94; Stufe 4: HF 110, MAP 91, danach rasche Verschlechterung. Unbehandelt (0.6.5) Kreislaufstillstand nach ca. 9,7 (Stufe 2), 7,6 (Stufe 3) bzw. 6,0 min (Stufe 4); mit Blutungskontrolle + EK bis Minute 3–7 und Entlastung bis Minute 4–8 auf allen Stufen lösbar (Ablaufskizzen, Seed 4).

### 6.5 Befund- und Verlaufsprüfung (neu in 0.8)
- `node tools/examaudit.mjs`: Alle vier Fälle auf allen Stufen mit mehreren Behandlungsstrategien. Alle 30 s werden die Befunde B–E und der Monitor gegen den Modellzustand geprüft:
  - Zyanose passend zur Sättigung
  - GCS steigt nicht bei fallendem pH
  - Koma ohne gesicherten Atemweg nur mit Atemwegszeichen
  - Atemmuster passend zu pH und Sättigung
  - keine „Apnoe“ unter Beatmung
  - Pulsqualität und Rekapillarisierung passend zum MAP
  - Halsvenen und Seitendifferenz passend zum Pneu
  - Unruhe nur bei erhaltenem Bewusstsein
  
  Stand 0.8.0: Es bleiben nur Abweichungen der SpO2-Anzeige von > 12 Prozentpunkten bei sehr schneller Desaturierung (Messverzögerung des Pulsoxymeters von 12 s, gewollt).
- `node tools/courses.mjs`: Zeit bis zum Stillstand, Ursache und Endwerte, jeweils unbehandelt und mit einer Standardtherapie. Dabei gefunden und behoben: Wiederholtes Auslösen der Thoraxentlastung setzte den Entlastungs-Timer zurück, sodass der Pneu bei mehrfachem Klicken nie entlastet wurde.
- Sauerstoffinduzierte Hyperkapnie (COPD): FiO2 0,28 vs. 0,8 über 15 min ergibt +10 bis +15 mmHg PaCO2 (Stufen 1–3). Literatur: +23 ± 5 mmHg unter FiO2 1,0 gegenüber Raumluft [41]. Robinson zeigt, dass nicht alle Patienten so reagieren („Retainer“) [42]. Die Größenordnung stimmt, eher etwas schwächer.

## 7. Bekannte Grenzen

- Einkompartiment-Lunge: keine regionale Inhomogenität, keine Pendelluft, kein patientengetriggerter Atemzug unter VC/PC (Asynchronien nur indirekt über verzögerten NIV-Trigger).
- Keine Antibiotika/Fokussanierung (septische Laktatproduktion konstant), keine apnoeische Oxygenierung über Nasenbrille.
- Reanimation vereinfacht: keine Kompressionstiefe/-frequenz als Eingabe (nur gut/schlecht), keine mechanische Reanimationshilfe, keine eCPR, kein Kalium; Rhythmen schematisch.
- Kein rechtsventrikuläres Modell (PEEP-bedingte RV-Nachlast fehlt), keine Herzrhythmusstörungen außer Stillstand.
- Keine Kalium-, Glukose- oder Temperaturdynamik; HbO2-Kurve ohne Bohr-Effekt.
- Medikamentenwirkungen sind didaktisch skaliert und **keine** Dosisempfehlungen.
- Die Kalibrierungswerte sind Annahmen und müssen vor jedem Produkteinsatz klinisch begutachtet werden.

## 8. Einordnung gegenüber anderen Simulatoren (Stand 12/2026, nur öffentlich beschriebene Funktionen)

| | Diese Engine | Body Interact | Full Code | Xlung | Gaumard LungSim | Pulse (Engine) |
|---|---|---|---|---|---|---|
| Art | Physiologie-Engine + Web-Oberfläche | 3D-virtueller Patient | mobile Fallsimulation | virtueller Respirator | virtueller Respirator (Kopplung an Simulatorpuppen) | Open-Source-Physiologie-Engine |
| Physiologie | eigenes Lehrbuchmodell, Kalibrierungen offen dokumentiert | proprietärer physiologischer Algorithmus, Atmung/Beatmung/BGA verknüpft | „realistische Physiologiemodelle“ (keine Details veröffentlicht) | Atemmechanik, BGA | modellbasierte Echtzeitkurven | Kreislauf-/Lungen-Schaltkreismodelle, Validierungsberichte |
| Kurven/Loops | Paw, Flow, Volumen, EKG, ABP; P-V- und Flow-Volumen-Loop | k. A. | k. A. | Kurven | Kurven und mehrere Loops | Ausgabegrößen (ohne eigene Oberfläche) |
| Reanimation | ja (CPR-Qualität, Rhythmen, Defibrillation, ROSC) | ja | ja | nein | über Simulatorpuppe | Herzstillstand/CPR-Aktionen |
| Szenarien | 4 | > 200 | > 200 | Lungenerkrankungen | Lungenerkrankungen | Patientenzustände |
| Debriefing/Score | Score, Kriterien, Fehler mit Begründung, Verlaufsgrafik | zeitgestempelter Bericht | detaillierte Bewertung | Speichern der Simulation | Debriefing über Steuersoftware | – |
| Trainer-Steuerung | lokales Trainer-Fenster | Szenario-Editor, Lernmanagement | Dashboard für Lehrende | – | Trainer-Oberfläche im Browser | – |

Was diese Engine besonders macht: offen dokumentierte und testbare Physiologie (Audit-Tabelle), Messmanöver mit echtem Okklusionsverhalten, Informationsfreigabe nach Stufe, deutschsprachig und lokal lauffähig ohne Datenübertragung. Was fehlt gegenüber den kommerziellen Produkten: Fallanzahl, Szenario-Editor, Lernfortschritt/LMS, Pädiatrie, Anamnese-Dialog, validierte Studienlage. Quellen der Funktionsangaben: Herstellerseiten und ein Vergleichsreview virtueller Beatmungssimulatoren (Xlung) [16].

## 9. Verwendung (API)

```js
import { Simulation } from './src/engine.js';
const sim = new Simulation('sepsis_ards', 3, { seed: 7 }); // Szenario, Stufe 1–4
sim.apply({ type: 'setVentilator', mode: 'NIV', peep: 8, pinsp: 8, fio2: 1.0 });
sim.advance(60);                 // Sekunden simulieren
const s = sim.snapshot();        // monitor, ventilator, waves, log, labs, truth (Trainer)
sim.debrief();                   // Auswertung
```

**Aktionen** (`type`): `setO2Device`, `setVentilator` (mode OFF/NIV/BVM/VC/PC, vtMl, rr, peep, fio2, ti, pause, pinsp), `drug` (propofol/ketamine/rocuronium mit doseMgPerKg; morphine/naloxone mit doseMg), `bolus` (norepinephrine/epinephrine, doseUg), `infusion` (norepinephrine/epinephrine; rate + unit ugKgMin/ugMin/mgH/mlH + concentrationMgPerMl, alternativ rateUgKgMin), `nebulize` (salbutamol/ipratropium/combo), `antipyretic` (paracetamol/metamizole), `fluid` (crystalloid/prbc, volumeMl, durationMin), `intubate`, `suction` (system closed/open), `examine` (region B/C/D/E), `vigilanceCheck`, `requestProne`, `supine`, `cpr` (quality good/poor, on false), `rhythmCheck`, `defibrillate` (joules), `arrestDrug` (adrenaline/amiodarone), `sedation` (level), `sugammadex`, `extubate`, `trainerEvent` (kind vf/ptx/secretion/bronchospasm/vasoplegia/bleed/extubation), setVentilator zusätzlich mode PSV und pmax, `decompress`, `bleedingControl`, `arterialLine`, `nibp`, `setNibpInterval`, `abg`, `inspHold`, `expHold`.

## Quellen

1. ARDS Network. Ventilation with lower tidal volumes as compared with traditional tidal volumes for acute lung injury and ARDS. N Engl J Med 2000;342:1301–8.
2. West JB, Luks AM. West's Respiratory Physiology: The Essentials. Wolters Kluwer (Gleichung der alveolären Ventilation, Alveolargasgleichung).
3. Severinghaus JW. Simple, accurate equations for human blood O2 dissociation computations. J Appl Physiol 1979;46:599–602.
4. Shibutani K et al. Critical level of oxygen delivery in anesthetized man. Crit Care Med 1983;11:640–3.
5. Mosteller RD. Simplified calculation of body-surface area. N Engl J Med 1987;317:1098.
6. O'Driscoll BR et al. BTS guideline for oxygen use in adults in healthcare and emergency settings. Thorax 2017;72(Suppl 1).
7. Evans L et al. Surviving Sepsis Campaign: International Guidelines 2021. Crit Care Med 2021;49:e1063–e1143.
8. Amato MBP et al. Driving pressure and survival in the acute respiratory distress syndrome. N Engl J Med 2015;372:747–55.
9. Michard F et al. Relation between respiratory changes in arterial pulse pressure and fluid responsiveness in septic patients with acute circulatory failure. Am J Respir Crit Care Med 2000;162:134–8.
10. Benumof JL, Dagg R, Benumof R. Critical hemoglobin desaturation will occur before return to an unparalyzed state following 1 mg/kg intravenous succinylcholine. Anesthesiology 1997;87:979–82.
11. Guyton AC. Determination of cardiac output by equating venous return curves with cardiac response curves. Physiol Rev 1955;35:123–9.
12. Tobin MJ, Lodato RF. PEEP, auto-PEEP, and waterfalls. Chest 1989;96:449–51. doi:10.1378/chest.96.3.449
13. Benatar SR, Hewlett AM, Nunn JF. The use of iso-shunt lines for control of oxygen therapy. Br J Anaesth 1973;45:711–8. doi:10.1093/bja/45.7.711
14. Farmery AD. Simulating hypoxia and modelling the airway. Anaesthesia 2011;66 Suppl 2:11–8. doi:10.1111/j.1365-2044.2011.06929.x
15. Guérin C et al. Prone positioning in severe acute respiratory distress syndrome (PROSEVA). N Engl J Med 2013;368:2159–68. doi:10.1056/NEJMoa1214103
16. A Critical Review of Mechanical Ventilation Virtual Simulators: Is It Time to Use Them? JMIR Medical Education, 2016. doi:10.2196/mededu.5350
17. Bellemare F, Grassino A. Effect of pressure and timing of contraction on human diaphragm fatigue. J Appl Physiol 1982;53:1190–5. doi:10.1152/jappl.1982.53.5.1190
18. Murphy RA et al. Association between prehospital CPR quality and end-tidal carbon dioxide levels in out-of-hospital cardiac arrest. Prehosp Emerg Care 2016. doi:10.3109/10903127.2015.1115929
19. Soar J et al. European Resuscitation Council Guidelines 2025 Adult Advanced Life Support. Resuscitation 2025;215(Suppl 1):110769. doi:10.1016/j.resuscitation.2025.110769
20. Yang KL, Tobin MJ. A prospective study of indexes predicting the outcome of trials of weaning from mechanical ventilation. N Engl J Med 1991;324:1445–50. doi:10.1056/NEJM199105233242101
21. Carteaux G et al. Failure of Noninvasive Ventilation for De Novo Acute Hypoxemic Respiratory Failure: Role of Tidal Volume. Crit Care Med 2016;44:282–90. doi:10.1097/CCM.0000000000001379
22. Panwar R, Madotto F, Laffey JG et al. Compliance Phenotypes in Early Acute Respiratory Distress Syndrome before the COVID-19 Pandemic. Am J Respir Crit Care Med 2020;202:1244–52. doi:10.1164/rccm.202005-2046OC
23. Jolliet P et al. Comparative effects of helium-oxygen and external PEEP on respiratory mechanics, gas exchange, and ventilation-perfusion relationships in mechanically ventilated patients with COPD. Intensive Care Med 2003;29:1442–50. doi:10.1007/s00134-003-1864-2 (Erstautor aus Gedächtnis, DOI geprüft)
24. Gibbs KW et al. Noninvasive Ventilation for Preoxygenation during Emergency Intubation (PREOXI). N Engl J Med 2024;390:2165–77. doi:10.1056/NEJMoa2313680
25. Guy E, Knopp J, Chase JG. CPAP Pressure and Flow Data from a Local Trial of 30 Adults at the University of Canterbury. PhysioNet 2022. doi:10.13026/xfae-vv63
26. Nolle FM, Badura FK, Catlett JM, Bowser RW, Sketch MH. CREI-GARD, a new concept in computerized arrhythmia monitoring systems. Computers in Cardiology 1986;13:515–8. Datenbank: CU Ventricular Tachyarrhythmia Database, PhysioNet (Goldberger AL et al., Circulation 2000;101:e215–20), ODC-By 1.0.
27. Benini S, Ivanovic MD, Savardi M, Krsic J, Hadžievski L, Baronio F. ECG waveform dataset for predicting defibrillation outcome in out-of-hospital cardiac arrested patients. Data in Brief 2020. Daten: https://data.mendeley.com/datasets/wpr5nzyn2z/1
28. Murphy et al. LBNP-Studie (Mayo Clinic), Sci Rep 2024; Rohdaten: https://zenodo.org/records/10119428 (CC BY 4.0).
29. American College of Surgeons. Advanced Trauma Life Support (ATLS), 10. Aufl. 2018 – Klassifikation des hämorrhagischen Schocks.
30. Rossaint R, Afshari A, Bouillon B et al. The European guideline on management of major bleeding and coagulopathy following trauma: sixth edition. Crit Care 2023;27:80. doi:10.1186/s13054-023-04327-7
31. Greenwald SD. Development and analysis of a ventricular fibrillation detector. M.S. thesis, MIT 1986. Datenbank: MIT-BIH Malignant Ventricular Ectopy Database, PhysioNet, ODC-By 1.0.
32. Stock MC, Schisler JQ, McSweeney TD. The PaCO2 rate of rise in anesthetized patients with airway obstruction. J Clin Anesth 1989;1:328–32. (Werte laut Recherchebericht 12/2026, Volltext nicht selbst geprüft)
33. Eger EI, Severinghaus JW. The rate of rise of PaCO2 in the apneic anesthetized patient. Anesthesiology 1961;22:419–25. (laut Recherchebericht)
34. Giosa L et al. Mobilizing Carbon Dioxide Stores: An Experimental Study. Am J Respir Crit Care Med 2021. doi:10.1164/rccm.202005-1687OC (laut Recherchebericht)
35. Farhi LE, Rahn H. Dynamics of changes in carbon dioxide stores. Anesthesiology 1960;21:604–14; zitiert nach ATS-Übersicht zur Volumenkapnographie 2018 (Sekundärquelle).
36. Weingart SD, Levitan RM. Preoxygenation and prevention of desaturation during emergency airway management. Ann Emerg Med 2012;59:165–75. doi:10.1016/j.annemergmed.2011.10.002
37. Benumof JL, Dagg R, Benumof R. Critical hemoglobin desaturation will occur before return to an unparalyzed state following 1 mg/kg intravenous succinylcholine. Anesthesiology 1997;87:979–82.
38. Jense HG, Dubin SA, Silverstein PI, O'Leary-Escolas U. Effect of obesity on safe duration of apnea in anesthetized humans. Anesth Analg 1991;72:89–93.
39. Díaz GG, Alcaraz AC, Talavera JCP et al. Noninvasive positive-pressure ventilation to treat hypercapnic coma secondary to respiratory failure. Chest 2005;127:952–60.
40. Scala R, Naldi M, Archinucci I et al. Noninvasive positive pressure ventilation in patients with acute exacerbations of COPD and varying levels of consciousness. Chest 2005;128:1657–66.
41. Aubier M, Murciano D, Milic-Emili J et al. Effects of the administration of O2 on ventilation and blood gases in patients with chronic obstructive pulmonary disease during acute respiratory failure. Am Rev Respir Dis 1980;122:747–54.
42. Robinson TD, Freiberg DB, Regnis JA, Young IH. The role of hypoventilation and ventilation-perfusion redistribution in oxygen-induced hypercapnia during acute exacerbations of COPD. Am J Respir Crit Care Med 2000;161:1524–9.
43. Tuxen DV, Lane S. The effects of ventilatory pattern on hyperinflation, airway pressures, and circulation in mechanical ventilation of patients with severe air-flow obstruction. Am Rev Respir Dis 1987;136:872–9.

Hinweis zu 32–43: Bibliografische Angaben und Kennwerte stammen aus einer KI-gestützten Literaturrecherche (12/2026). Vor einer Veröffentlichung sind sie gegen die Originalarbeiten zu prüfen.


## Gerinnung beim Polytrauma (ab Version 0.12.0, Stufe 3–4)

Alle Raten und Ausgangswerte sind **Kalibrierung** (keine Validierung gegen Patientendaten). Therapieschwellen und -dosen folgen der Europäischen Leitlinie, 6. Aufl. (Rossaint et al., Crit Care 2023;27:80).

| Größe | Stufe 3 | Stufe 4 | Dynamik im Modell |
|---|---|---|---|
| Fibrinogen (g/l) | 1,6 | 1,2 | Verbrauch 0,45 × Blutungsrate (l/min) pro min; Hyperfibrinolyse Stufe 4: −0,02 g/l/min bis Tranexamsäure; Verdünnung; FFP 2,3 g/l; Konzentrat: 0,6 × Dosis / Plasmavolumen |
| Thrombozyten (/nl) | 160 | 120 | Verbrauch 20 × Blutungsrate; Verdünnung; TK ca. 900/nl im Beutel |
| Quick (%) | 68 | 55 | Verbrauch 12 × Blutungsrate; Verdünnung; FFP 90 %; PPSB +1 % pro IE/kg |
| iCa (mmol/l) | 1,05 | 0,98 | Citrat: −0,08 pro 300 ml Blutprodukt; Erholung Richtung 1,15 (τ 30 min, im Schock langsamer); CaCl₂ 10 ml +0,15 |
| Temperatur (°C) | 35,8 | 35,2 | ohne Wärmeerhalt −0,6 °C/h, mit +1 °C/h; Kristalloid 21 °C bzw. Blutprodukte 4 °C kühlen ohne Infusionswärmer |

- Gerinnungsstörung `1 − Π(1 − i)` aus Fibrinogen, Thrombozyten, Faktoren (Quick), iCa, Hypothermie, Azidose und Hyperfibrinolyse.
- Blutung vor Kontrolle × (1 + 0,8 × Störung); nach Kontrolle Restblutung = (0,03 + 0,6 × Störung) × Ausgangsblutung.
- Gerinnungslabor nach ca. 20 min (vereinfacht); INR aus Quick über eine vereinfachte Umrechnung.
- Leitlinienbezug der Lernziele: R11 (Monitoring), R13 (SBP 80–90 mmHg), R16 (Hb 7–9 g/dl), R18 (Wärme, 36–37 °C), R23 (Tranexamsäure 1 g/10 min, dann 1 g/8 h, innerhalb 3 h), R25 (FFP:EK ≥ 1:2 oder Fibrinogen), R27 (FFP nach PT/aPTT), R28 (PPSB), R29 (Fibrinogen ≤ 1,5 g/l → 3–4 g), R30 (Thrombozyten > 50/nl, SHT > 100/nl), R31 (iCa im Normbereich, CaCl₂).


## Elektrolyte, Sonographie, Alarmgrenzen (ab Version 0.13.0)

- **Elektrolyte** (Ausgangswerte je Fall = Falldesign): K⁺ = K₀ + 0,15 je 0,1 pH unter 7,40 + 0,05 je mmol/l Basendefizit − 0,25 × β2-Effekt; iCa²⁺ = iCa₀ + 0,04 je 0,1 pH unter 7,40 (Trauma Stufe 3–4: aus dem Gerinnungsmodell); Anionenlücke = Na⁺ − Cl⁻ − HCO₃⁻. Koeffizienten: **Kalibrierung**, Größenordnung angelehnt an die klassische Beobachtung, dass metabolische Azidosen Kalium stärker verschieben als respiratorische.
- **Sonographie:** Pumpe aus der Modell-Kontraktilität (< 0,65 deutlich, < 0,85 leicht–mäßig eingeschränkt; hyperdynam bei RAP < 3 mmHg und HF > 105). V. cava aus dem rechtsatrialen Druck (< 4 schmal/kollabierend, > 11 bzw. Spannungspneu plethorisch); unter Überdruckbeatmung als eingeschränkt verwertbar markiert. Lungen- und FAST-Befunde fallabhängig. Vereinfachte Lehrbefunde.
- **Alarmgrenzen:** geprüft gegen die angezeigten Werte ohne Messrauschen (RR aus Arterie bzw. letzter NIBP).


## 12-Kanal-EKG (ab Version 0.14.0)

Synthetisches Lehr-EKG (`src/ecg12.js`), kein diagnostisches Signal. Jede Welle ist ein räumlicher Vektor (x links, y kaudal, z anterior), projiziert auf die Ableitungsachsen (Extremitäten nach Cabrera-Winkeln, Brustwand in der Horizontalebene, Brustwandamplituden × 1,6); Zeitverlauf als Gauß-Kurven. Amplituden und Zeiten: **Kalibrierung** für typische Lehrbefunde.

Konfiguration je Szenario (`ecg12`):

| Feld | Bedeutung |
|---|---|
| `features.axisDeg` | QRS-Achse (Grad, Normal ca. +50°) |
| `features.st` | ST-Vektor `{ vector: [x, y, z], mV }` – Hebung in Ableitungen in Vektorrichtung, reziproke Senkung gegenüber |
| `features.hyperacuteT`, `pPulmonale`, `lowVoltage`, `poorRProgression`, `pr`, `qrs` | Morphologie |
| `key` | Befundtext für die Auflösung im Debriefing |

Aus dem Modell: Rhythmus/Frequenz, QT (QTc 420 ms, 460 ms bei K⁺ < 3,6, +40 ms bei < 34 °C), T-Wellen-Amplitude/Breite und U-Welle aus K⁺, Osborn-Welle < 32,5 °C, Kammerflimmer-Amplitude aus der VF-Dauer.


## Gefäßzugang und sekundäre Leitlinienpunkte (ab Version 0.15.0)

- Zugang auf allen Stufen (ab 0.16.1): Stufe 1 Standard-PVK 18 G, Erfolg immer; Stufe 2 Standard-PVK 18 G, im Schock 0,5; ab Stufe 3 Kanülengröße/i.o.-Ort/ZVK. `ACCESS_KINDS` in `src/engine.js` – PVK 60–120 s (Erfolg 0,9; im Schock 0,5 nach Vorgabe des Fallautors), i.o. 50–70 s (0,95), ZVK 840–960 s (0,95). Erfolgswahrscheinlichkeiten außer PVK-im-Schock sind **Kalibrierung**. Eigener Zufallsstrom, damit der Physiologieverlauf unverändert bleibt.
- Szenario-Konfiguration `vascularAccess.initial` (z. B. `['pvk']`) für Fälle, in denen bei Beginn schon ein Zugang liegt.
- Sekundäre Lernpunkte: Szenario-Feld `guideline` (`minLevel`, `title`, `source`, `items` mit `check`, optional `withinSec`, `from: 'rosc'`). Bewertung: erfüllt / zu spät / fehlt / falsche Reihenfolge / nicht indiziert. Ohne Einfluss auf die Physiologie.

- **Durchfluss (ab 0.16.0):** `ACCESS_FLOW` – PVK 14/16/18/20/22 G ≈ 240/180/90/60/35 ml/min (typische Herstellerangaben, Wasser, Schwerkraft; z. B. Wolters Kluwer IV Catheter Size and Flow Rate Reference 2026, BD Insyte); i.o. Humerus 84/153, Tibia 73/165 ml/min ohne/mit Druckbeutel (Ong ME et al., Am J Emerg Med 2009, EZ-IO, Erwachsene); ZVK 3-lumig distal 52, medial/proximal je 26 ml/min (Lippincott Nursing Pocket Card 2025). Druckbeutel-Faktor 1,5 für PVK/ZVK = Annahme. Viskosität von Blutprodukten nicht berücksichtigt (real: langsamer). Perfusoren werden zuerst bedient, Infusionen anteilig gedrosselt.


## Schmerz, Wärme, Schockserie (ab Version 0.17.0)

- **Schmerz:** NRS = Ausgangswert (Fall) × (1 − Analgesie); Analgesie = 1 − (1 − 0,85·Opioid)(1 − 0,35·Nichtopioid)(1 − 0,7·Ketamin/0,3 mg/kg). Opioid: Morphin 0,1 mg/kg ≙ 1, Fentanyl 1 µg/kg ≙ 1 (Wirkbeginn 1–2 min, τ 30 min). Nichtopioid: Paracetamol 1 g 0,6, Metamizol 1 g 0,8 (Wirkbeginn ca. 15–30 min). HF + 1,8/min je NRS-Punkt, SVR + 1,2 % je NRS-Punkt. Atemdepressiver Opioidanteil = Opioid × (1 − NRS/6). Alles **Kalibrierung**.
- **Wärme (Trauma Stufe 3–4):** ohne Maßnahme −0,6 °C/h, Wärmeerhalt 0 °C/h, aktive Erwärmung +1 °C/h (Kalibrierung).
- **Citrat:** iCa-Abfall je Einheit EK 0,02, FFP/TK 0,06 mmol/l (bei 4,5 l Blutvolumen; Kalibrierung). Richtung nach Literatur: Hypokalzämie am stärksten nach Plasma und Thrombozyten wegen höherem Citratgehalt. Calcium: 10 ml CaCl₂ 10 % ≈ +0,15, 10 ml Ca-Gluconat 10 % ≈ +0,05 mmol/l (Äquivalenz 3 g Gluconat ≈ 1 g Chlorid nach Elementarcalcium).
- **Schockserie:** Szenario-Feld `monitoredArrest`. Bis zu 3 Schocks ohne CPR, solange keine CPR begonnen wurde; zählt als 1. Algorithmus-Schock (ERC 2025 ALS). CPR-Verzögerung wird ab dem letzten Schock der Serie gemessen, Kompressionsanteil ohne die Serienzeit.
- **Kalium i. v.:** +0,1 mmol/l je 10 mmol über 60 min, langsam abklingend (Kalibrierung).


## Datenabgleich 12.12.2026 (lokale Auswertungen, keine Rohdaten im Repository)
- **VitalDB** (CC BY 4.0): PaCO2−etCO2 und P/F unter Narkose → Totraum unter Intubation (Abschnitt 2.2).
- **eICU-CRD Demo 2.0.1** (ODbL 1.0; nur abgeleitete Kennzahlen): Aufnahmewerte erste 6 h. Sepsis (n = 327 Aufenthalte): Laktat 2,0 [1,5–3,1], pH 7,34, HCO3 22,2, Na 138, Cl 105, K 4,05. AECOPD (n = 92): PaCO2 53 [40–71], HCO3 28,2, Cl 101. → Chloridmodell (AG 10). Intensiv-Aufnahme, nach Notaufnahme-Therapie; die Fälle des Simulators sind auf höheren Stufen bewusst schwerer.
- **Propofol:** Eleveld DJ et al., Br J Anaesth 2018, doi:10.1016/j.bja.2018.01.018 (Parameter wie im R-Paket tci 0.2.1 implementiert). Bolus 2 mg/kg, 35 J/70 kg: Ce ≥ C50 von ca. 2 bis 4,7 min; Simulator ce ≥ 0,4 von 34 s bis 4,7 min (Dauer passend; Wirkbeginn klinisch schneller als der BIS-basierte ke0). Neu: Altersfaktor exp(0,012·(Alter−35)).
- **Nicht verwendet:** CapnoBase (Lizenz laut README nur „free to use for research“ – kommerzielle Nutzung ungeklärt), Challenge 2015 (GPL-3), HF_Lung/CirCor (aktuell kein Modellbezug), EKG-Datenbanken (eigenes Projekt: Abgleich der 12-Kanal-Synthese).


## SOAP ME und DOPES/HANDS (0.19.0)
- Merkhilfen nach notfallguru.de (Atemwegsmanagement + Notfallnarkose; Beatmungsnotfall), vom Projektverantwortlichen vorgegeben. Didaktische Struktur, keine Leitlinie.
- SOAP ME wird beim ersten Intubationsversuch festgehalten; O (Präoxygenierung) wird gemessen (≥ 2 min FiO2 ≥ 0,9 oder PAO2 ≥ 300). Einzige physiologische Wirkung: Lagerung P → FRC ×1,1 bis zur Intubation (**Kalibrierung**, nicht gegen Studiendaten geprüft).
- DOPES-Ursachen und Modellwirkung (**Kalibrierung**): E – Respirator liefert FiO2 0,21, behoben durch „Gerät prüfen“; Handbeatmung überbrückt. S-Stomach – Compliance ×0,65, behoben durch Magensonde. S-Sedation – Zusatzwiderstand 12 cmH2O/(l/s) bei Hypnose < 0,6 ohne Relaxierung (Sedierungsperfusor leer), behoben durch Hypnotikum. D/O/P wie bisher (Extubation, Sekret, Spannungspneumothorax).
- Heparin: ESC 2023 Guidelines for the management of acute coronary syndromes, doi:10.1093/eurheartj/ehad191, Dosistabelle UFH 70–100 IE/kg i. v. Bolus.


## Stoffwechselmodul Ketoazidose (0.20.0, nur Szenarien mit `metabolicModel: true`)

Ohne dieses Flag bleibt alles wie bisher: HCO3 = `hco3Base` − (Laktat − Laktat₀) + 0,1 · (PaCO2 − PaCO2₀), Chlorid aus der Elektroneutralität. Mit dem Flag dreht sich die Rechenrichtung um.

**Zustandsgrößen** (in `met`): β-Hydroxybutyrat (`ketones`), Glukose (`glucose`), Natrium (`na`), Chlorid (`cl`) und Kalium (`kState`, ohne pH-Verschiebung). Daraus folgt

- Anionenlücke `ag` = `agBase` + `ketoAGPerKetone` · β-OHB + max(0, Laktat − 1)
- **HCO3 = Na − Cl − Anionenlücke**, pH nach Henderson-Hasselbalch
- gemessenes Kalium = `kState` + 0,15 je 0,1 pH-Einheit unter 7,40 + laufende Kaliumgabe

Damit wirken Insulin, Infusionszusammensetzung und Wasserverschiebung auf genau dem Weg, den der Master of Blood Gas lehrt. Der sonst zusätzliche Basendefizit-Term beim Kalium entfällt hier, er würde die pH-Verschiebung doppelt zählen.

`ketoAGPerKetone` ist je Schweregrad verschieden (3,82 / 3,53 / 3,03 / 2,77). Grund: gemessen wird nur β-Hydroxybutyrat, Acetoacetat und weitere Ketosäuren zählen zur Lücke mit, und ihr Anteil verschiebt sich mit der Schwere. Die Werte sind so gewählt, dass die Startwerte des Falldokuments exakt entstehen – **Kalibrierung**, keine gemessene Größe.

**Insulin** (`insulin_iv`, Laufrate in U/h, Bezugsdosis 0,1 U/kg/h nach Konsensus 2024): stoppt die Ketonbildung und fördert den Abbau (ca. −1,0 mmol/l/h bei 0,1 U/kg/h; die Leitlinie nennt 0,5 mmol/l/h als Mindestabfall zur Therapiekontrolle), senkt die Glukose um ca. 3 mmol/l/h und verschiebt Kalium um ca. 0,5 mmol/l/h nach intrazellulär. Richtungen **[G]**, Geschwindigkeiten **Kalibrierung**.

**Atemantrieb:** Der CO2-Sollwert folgt dem nach Winter erwarteten PaCO2 (1,5 · HCO3 + 8) plus einem Versatz je Schweregrad. Die daraus entstehende Lücke zwischen gemessenem und erwartetem PaCO2 (0 / 3 / 6 / 9 mmHg) ist der Lehrsatz des Falls: Liegt der gemessene darüber, ist die Kompensation erschöpft. Weil der Sollwert dem HCO3 folgt, normalisiert sich der PaCO2 unter Therapie von selbst, statt in eine Alkalose zu laufen.

**CO2-Narkose nur bei Hyperkapnie:** Die beiden pH-Kurven für Vigilanz und Atemantrieb bilden die respiratorische Azidose ab. Sie werden jetzt mit einem PaCO2-Tor skaliert (0 bei ≤ 45, 0,3 bei 55, 0,65 bei 70, 1 ab 85 mmHg), weil ein Patient mit Ketoazidose bei pH 6,98 und PaCO2 22 mmHg maximalen Atemantrieb hat und wach genug für GCS 12 ist. Die obere Grenze wurde mit 0.21.0 von 55 auf 85 mmHg angehoben: Ein PaCO2 von 60 mmHg allein macht niemanden komatös, und im Lungenödem (Schweregrad 4, PaCO2 61 mmHg bei pH 7,10) führte das alte Tor zu GCS 4 statt der dokumentierten 12. Für die COPD-Szenarien bleibt die Wirkung erhalten, weil dort PaCO2-Werte um 80–90 mmHg erreicht werden. Die Bewusstseinstrübung der Ketoazidose steht stattdessen als `encephalopathy` im Szenario und folgt der Glukose, bildet sich unter Therapie also zurück (Konsensus 2024, Schweregradtabelle: wach / wach-schläfrig / Stupor-Koma). **Modellannahme.**

**Infusionen:** Neue Typen `nacl09`, `glucose5`, `glucose10`; `crystalloid` heißt jetzt „Kristalloid (balanciert)". Zusammensetzung in mmol/l (Richtwerte handelsüblicher Lösungen, keine Produktangabe): balanciert Na 140 / Cl 110, NaCl 0,9 % Na 154 / Cl 154, Glukose 5 % = 278 mmol/l ohne Elektrolyte. Gemischt wird in ein Verteilungsvolumen von 0,2 l/kg. So entsteht die hyperchlorämische Azidose der Erholungsphase von selbst: Chlorid steigt stärker als Natrium, HCO3 fällt, die Anionenlücke bleibt normal. Im Lauf über 4 h mit 1 l/h NaCl 0,9 % gegen balanciert: Cl 108 gegen 96, HCO3 11 gegen 19 bei gleicher Ketonclearance.

**Osmotische Wasserverschiebung:** Fällt die Glukose, strömt Wasser in die Zellen zurück und alle Anionen des Extrazellulärraums steigen gemeinsam (Faktor aus der Natriumkorrektur 2,4 mmol/l je 5,6 mmol/l Glukose). Das gemessene Natrium steigt dadurch unter Therapie, ohne dass Natrium zugeführt wurde – genau die Lehraussage zur Natriumkorrektur.

**Natriumhydrogencarbonat** (`nahco3_iv`, 8,4 % = 1 mmol/ml): eine Natriumzufuhr ohne Chlorid, hebt das Bikarbonat über HCO3 = Na − Cl − AG um denselben Betrag (ca. +1 mmol/l je 14 mmol bei 70 kg). Das gepufferte H⁺ wird zu CO2 (1 mmol HCO3 ≙ 22,4 ml CO2, im Modell die Hälfte sofort) und erhöht die CO2-Produktion über wenige Minuten – bei erschöpfter Atempumpe die Falle. Der Konsensus 2024 empfiehlt keine routinemäßige Gabe.

**Neue schwere Fehler:** `hypoventilationAcidosis` (Leitfehler: PaCO2 nach Intubation mehr als 6 mmHg über dem spontan gehaltenen Wert bei HCO3 < 14, über 3 min und nur solange der PaCO2 nicht fällt), `insulinWithLowPotassium`, `routineBicarbonate`, `glucoseWithoutDextrose`. Vergleichswert für die Hypoventilation ist der PaCO2 **vor** dem Intubationsversuch, nicht der nach der Apnoe des Versuchs. Der Auswaschvorgang nach der Einleitung zählt nicht: liegt der PaCO2 zwar noch über dem Spontanwert, fällt aber unter der eingestellten Beatmung (mehr als 2 mmHg in 2 min), ist das kein Fehler. Damit trennt das Kriterium sauber zwischen 420 ml × 14/min (PaCO2 steigt auf 46, pH 6,86, Fehler nach 4–5 min) und 400 ml × 32/min (PaCO2 fällt auf 28, pH 7,09, kein Fehler) – geprüft über fünf Startwerte des Zufallsgenerators.

**Geprüfte Startwerte** (Abgleich gegen Abschnitt 5 des Falldokuments, Schweregrad 1–4): pH 7,22 / 7,11 / 6,98 / 6,87 (soll 7,22 / 7,10 / 6,98 / 6,84), HCO3 8 / 6 / 5 / 4, PaCO2 20 / 20 / 22 / 23, β-OHB, Glukose, Natrium, Chlorid und Kalium exakt, MAP 79 / 75 / 67 / 55 (soll 78 / 72 / 66 / 58), GCS 15 / 14 / 12 / 9 exakt. Laktat liegt 0,1–0,3 mmol/l unter der Tabelle.

**Geprüfter Verlauf:** Vorgesehener Weg (Volumen, Insulin 0,1 U/kg/h, Kalium ab unter 5,0 mmol/l, kein Tubus) löst Schweregrad 1–3 in 90 min mit 83–92 Punkten ohne schweren Fehler; Schweregrad 4 braucht mehr. Intubation mit Standardeinstellung (VT 420 ml, AF 14) nach Kreislaufstützung: pH fällt auf 6,91 und weiter, `hypoventilationAcidosis` wird ausgelöst. Dieselbe Intubation mit VT 400 ml und AF 32: pH hält 7,05–7,14, kein Fehler. Ohne vorherige Kreislaufstützung endet die Intubation auf Schweregrad 3 im Kreislaufstillstand – der pH fällt während der 50 s Apnoe des Versuchs von 6,99 auf 6,67, der im Falldokument gerechnete Wert.

**Offener Punkt für Lars (keine Modellfrage, eine didaktische):** Nach `solved` wertet die Engine keine schweren Fehler mehr aus (`_updateCompletion` bricht ab). Wer den Fall stabilisiert und ihn danach durch eine Hypoventilation nach Intubation oder eine Hypokaliämie wieder verschlechtert, bekommt dafür kein Feedback. Das betrifft alle Szenarien, nicht nur dieses. Eine Änderung wäre klein (Fehlerprüfung vor den Abbruch ziehen), ändert aber die Bewertung aller Fälle – deshalb nicht einseitig umgesetzt.

**Grenzen:** Die Geschwindigkeit, mit der Kalium unter Insulin fällt, ist eine Lehrkalibrierung; das Falldokument verdichtet den Verlauf stärker (K 5,4 → 3,1 in 30–60 min), das Modell bleibt bei etwa 0,5 mmol/l/h und erreicht das erst über Stunden. Phosphat, Harnstoff und Kreatinin sind nicht modelliert, die berechnete Osmolalität also nicht vollständig. Ketoanionenverlust über die Niere ist nicht abgebildet, die Hyperchlorämie entsteht im Modell allein aus der Infusionszusammensetzung.


## Bohr-Effekt der Sauerstoffbindungskurve (0.21.0, alle Szenarien)

Bis 0.20.0 rechnete die Engine die Sättigung immer mit der Standardkurve nach Severinghaus 1979, also für pH 7,40. Das ist beim azidotischen Patienten falsch: Azidose verschiebt die Bindungskurve nach rechts, die Sättigung liegt bei gleichem PaO2 tiefer.

Jetzt gilt P50(pH) = 26,9 mmHg · 10^(−0,48 · (pH − 7,40)), Bohr-Koeffizient **d log P50 / d pH = −0,48** nach Severinghaus, J Appl Physiol 1966;21:1108–1116 **[V]**. Eingesetzt wird die Methode des virtuellen PO2 (Siggaard-Andersen): Der PO2 wird vor dem Einsetzen in die Standardgleichung mit P50std/P50(pH) auf Standardbedingungen umgerechnet. Damit steigt P50 von 26,9 mmHg bei pH 7,40 auf 30,0 bei 7,30, 33,6 bei 7,20 und 37,9 bei 7,09.

Die Korrektur gilt für den gesamten Sauerstofftransport, also auch für Gehalt und Rückrechnung PO2 ← Gehalt im Mischungsmodell. Für das gemischtvenöse Blut wird derselbe (arterielle) pH eingesetzt; der venöse pH liegt real etwas tiefer, das ist **nicht** modelliert. Die Temperatur wirkt nicht auf die Kurve, obwohl die Engine eine Körpertemperatur führt — bewusst, weil dafür keine Kalibrierung gegen die Szenarien vorliegt.

**2,3-DPG als Szenarioparameter `dpgLogShift`** (Voreinstellung 0): verschiebt log P50 zusätzlich, negativ nach links. Nötig geworden durch einen Einwand aus dem Master-of-Blood-Gas-Thread, der sich an der Literatur bestätigt hat: Bei der **diabetischen Ketoazidose** ist das Erythrozyten-2,3-DPG erniedrigt und verschiebt die Kurve nach **links**, also gegen den Bohr-Effekt.

- Ditzel/Standl, Acta Med Scand Suppl 1975;578:59–68, doi 10.1111/j.0954-6820.1975.tb06503.x: 2,3-DPG bei Ketoazidose deutlich erniedrigt, enge Korrelation zwischen 2,3-DPG und P50 beim aktuellen pH. **[V]**
- Gibby, Diabetologia 1978;15:381–385, doi 10.1007/BF01219647: Ausgangswerte 8,1–10,6 µmol/g Hb. **[V]**
- Clerbaux, Intensive Care Med 1989;15:495–498, doi 10.1007/BF00273559: in vivo gemessene P50-Werte von 20,5–22,5 Torr, also klar **unter** den 26,9 Torr der Standardbedingungen. **[V]** Einschränkung, nachgereicht vom Fall-Thread aus dem Abstract: Diese Werte wurden **nach 48 Stunden Behandlung** im Vergleich zweier Gruppen mit und ohne Phosphatgabe gemessen, nicht bei Aufnahme. Belegt ist damit die **Richtung**, nicht ein P50 für den Aufnahmezeitpunkt.

Daraus `dpgLogShift: -0.1` für das Ketoazidose-Szenario (entspricht P50 21,4 Torr bei pH 7,40, also dem gemessenen Bereich). **Dieser Zahlenwert ist eine abgeleitete Modellannahme [M], kein belegter Aufnahmewert** — belegt sind die Richtung (Ditzel/Standl, [V]) und die Größenordnung in der Erholungsphase (Clerbaux). Netto zeigt das Pulsoxymeter dort jetzt 99/97/96 % statt der 92 %, die der reine Bohr-Effekt ergeben hätte. **Die erste Fassung dieser Änderung war damit didaktisch falsch:** „SpO2 92 % bei PaO2 über 100 in der Ketoazidose" wäre kein erwartbarer klinischer Befund gewesen, sondern ein Modellartefakt. Für alle anderen Szenarien bleibt `dpgLogShift` 0; beim akuten Lungenödem gibt es keinen Grund für eine DPG-Verschiebung.

**Wirkung auf die bestehenden Szenarien** (Startwerte, Stufe 1/3/4): Sepsis mit ARDS PaO2 59→61 / 42→44 / 37→41 bei unveränderter Sättigung; COPD 191→194 / 126→139 / 108→123 bei SpO2 100/99→98/98; Polytrauma 189→191 / 92→99 / 81→88 bei unveränderter Sättigung; Kammerflimmern unverändert; Ketoazidose 112→116 / 107→117 / 103→116 mit SpO2 98/98/98 → 97/95/92. Laktat, MAP und GCS ändern sich in keinem dieser Szenarien. Eine Neukalibrierung war deshalb nur für den Lungenödemfall nötig.

**Ein Nebeneffekt, der im Lungenödemfall sichtbar wird:** Bei starker Azidose bildet ein gegebener Sauerstoffgehalt auf einen **höheren** PaO2 ab. Derselbe Shunt erzeugt dann einen höheren PaO2 und damit einen höheren Horovitz-Index bei gleicher Sättigung. In Fall 6 hat Schweregrad 4 deshalb denselben Horovitz-Index wie Schweregrad 2 und ist trotzdem der schwerere Zustand.

Das ist eine **Modellaussage [M]**, keine belegte klinische Beobachtung: Eine Quelle zum pH-Einfluss auf den Horovitz-Index wurde nicht gefunden. Belegt ist nur, dass alle Hypoxämie-Indizes mit der FiO2 schwanken und der Horovitz-Index bei FiO2 ≥ 0,5 und PaO2 ≤ 100 mmHg am stabilsten ist (Gowda/Klocke, Crit Care Med 1997;25:41–45, doi 10.1097/00003246-199701000-00010, Simulationsstudie an 16 ARDS-Patienten mit 50-Kompartiment-Modell) **[V]**. Die Szenarien bleiben deshalb bewusst bei FiO2 0,8 im Startzustand. Dass die Engine weder 2,3-DPG-Dynamik noch Temperatur auf die Kurve wirken lässt, gehört zu dieser Einschränkung dazu.

## Rhythmus- und Ödemmodul (0.21.0, nur Szenarien mit `rhythmModel` bzw. `edemaModel`)

Beide Module sind ohne ihr Flag vollständig inert: `svFactor` bleibt 1, `pulseDeficit` 0, Shunt und Compliance kommen weiter aus den Szenarioparametern. Ein eigener Test sichert das für alle übrigen Szenarien ab.

### Rhythmusmodul (`rhythmModel`)

Abgebildet ist Vorhofflimmern mit schneller Überleitung. Je Herzschlag wird ein RR-Abstand gezogen (Variationskoeffizient `afRrCv` · 120/HF – die RR-Streuung **nimmt** mit steigender Frequenz ab, die Schlag-zu-Schlag-Schwankung des Auswurfs **zu**, Kerr 1998). Der Schlagvolumenfaktor je Schlag folgt dem Verhältnis des vorangehenden zum vorvorangehenden RR-Abstand:

- `s0 = (1,01 · RR1/RR2 + 0,26) / 1,27` — die Regression von **Sumida 2003** für das Doppler-Geschwindigkeits-Zeit-Integral über der Aortenklappe (r = 0,99), normiert auf den Schlag mit RR1 = RR2, der dem Mittel über alle Schläge entspricht. **[V]**
- Empfindlichkeit `sens = clamp(HF/120, 0,5, 2,0)` als Umsetzung von Kerr 1998. **Kalibrierung** der Zahlen, Richtung belegt.
- Mittlerer Faktor = (1 − `afAtrialLoss`) · Mittel(s0) · Füllungsfaktor(HF). Der Vorhofbeitrag (15–20 %) und die diastolische Füllungszeit kommen also getrennt hinzu.
- **Pulsdefizit** = Anteil der Schläge mit Faktor unter `PULSE_PALPABLE` = 0,5. Diese Schwelle, unterhalb derer ein Schlag peripher nicht mehr tastbar ist, ist **nicht belegbar und ausdrücklich Modellannahme** (siehe Rückmeldung des Cor-Threads: Cor erzeugt kein Pulsdefizit, die Engine rechnet es).
- Muntinga 1999 belegt, dass vorangehendes RR, Vorlast, Nachlast und Kontraktionszustand unabhängig voneinander wirken — deshalb multiplizieren sich hier Rhythmusfaktor und Kontraktilität, statt verrechnet zu werden.

**Kardioversion** (`cardiovert`, synchronisiert als Standard): Erfolgswahrscheinlichkeit `0,8 · (pH > 7,2 ? 1 : 0,6) · (SaO2 > 0,85 ? 1 : 0,7)`, begrenzt auf 0,1–0,9 — **Kalibrierung**; die Richtung (im schweren Säure-Basen- und Oxygenierungsproblem hält der Sinusrhythmus schlechter) ist Good Clinical Practice, keine zitierte Zahl. Gelingt sie, sinkt die Frequenz auf `hrExtraSinus` und der Vorhofbeitrag kommt zurück. Indikation nach ESC Vorhofflimmern 2024 (Klasse I, Evidenzgrad C bei akuter hämodynamischer Instabilität) und dem ERC/GRC-Algorithmus Peri-Arrest-Tachykardien 2025. Dessen vier Zeichen der Lebensgefahr — Kreislaufschock, Synkope, Myokardischämie, schwere Herzinsuffizienz — kann dieses Szenario zu zweien messen: Kreislaufschock (MAP < 65 oder systolisch < 90 oder Laktat > 4 mmol/l) und schwere Herzinsuffizienz als Lungenödem mit SaO2 < 92 %. Synkope und Myokardischämie sind hier nicht modelliert; die Schwellenwerte selbst sind Lehrkalibrierung. Außerhalb dieser Lage ist die Kardioversion der schwere Fehler `cardioversionWhenStable`.

Unsynchronisiert ausgelöst: `unsynchronizedCardioversion`, dazu in 30 % der Fälle Kammerflimmern. Belegt ist nur, **dass** ein Schock in die vulnerable Phase Kammerflimmern auslösen kann; die **30 % sind eine reine Modellannahme ohne Quelle**. Der Master of Cor löst dasselbe deterministisch über die Repolarisationsphase (ebenfalls Modellannahme) — das kann die Engine nicht, weil sie keine Kammerphase führt. Beide Wege sind als Modellannahme gekennzeichnet, die gelehrte Aussage ist in beiden dieselbe.

### Ödemmodul (`edemaModel`)

Zwei Zustandsgrößen: linksatrialer Füllungsdruck `lap` (mmHg) und Lungenwasser `water` (0–1, dimensionslos).

- Zielwert des Füllungsdrucks = `lap0` + `lapPerLiter` · Kristalloide + `lapPerRate` · (HF − `hrRef`)/10 − `lapNitrate` · Nitratwirkung − `lapDiuretic` · Diuretikawirkung − 0,25 · PEEP; Annäherung mit τ 1,5 min.
- Filtration = `edemaGain` · max(0, `lap` − `lapThreshold`), Abtransport = `edemaClear` · `water`. Die Schwelle 18 mmHg ist der klassische Lehrwert des hydrostatischen Lungenödems; Gain und Clearance sind **Kalibrierung**, so gewählt, dass der Startzustand im Gleichgewicht steht (`lap0` = 18 + 13,33 · `water0`) und sich unter Therapie in 60–90 min zurückbildet.
- Daraus folgen Shunt (`shuntDry` + `shuntPerWater` · `water`, davon 75 % rekrutierbar), Compliance (`complianceDry` · (1 − `compliancePerWater` · `water`)), Rasselgeräusche und der rekrutierbare Compliance-Anteil. Dass der Shunt überwiegend **rekrutierbar** ist, ist der Kern: genau deshalb wirkt CPAP und nicht mehr FiO2.
- Alveolärer Totraum und CO2-Sollwert fallen proportional zu `water/water0` auf Normalwerte zurück. Trocknet die Lunge, fällt der PaCO2 von selbst. **Modellkonstruktion.**
- `peepAfterloadRelief` hebt die Kontraktilität mit steigendem PEEP (Nachlastsenkung des versagenden Ventrikels). Ohne diesen Term verschlechterte CPAP den Patienten, weil nur die Vorlastsenkung wirkte. Richtung belegt über die schnelle klinische Wirkung der NIV im kardialen Lungenödem, Größe **Kalibrierung**.
- Die Atemarbeit wird unter PEEP entlastet (`cpapUnload`, bis 40 % bei PEEP 10) — sonst erschöpft der Patient auf Schweregrad 4 trotz richtiger Therapie.

**Neue Maßnahmen:** `nitroglycerin_iv` (mg/h, Perfusor, 0 stoppt; Warnung unter systolisch 110 mmHg nach dem Lungenödem-Algorithmus der DGK-Pocket-Leitlinie Akutversorgung 2026/2027, Vasodilatatoren IIb erst ab 110 mmHg) und `furosemide_iv` (Wirkung ab 10 min über 35 min ansteigend; der Simulator gibt bewusst keine Dosisempfehlung).

**Neue schwere Fehler:** `crystalloidInEdema` (über 0,5 l Kristalloid), `oxygenOnlyDespiteFailure` (SaO2 < 92 % und P/F < 200 über 10 min ohne Überdruck), `vasodilatorBelowThreshold` (laufende Nitratinfusion bei systolisch unter 110 mmHg, nach 2 min).

Zum letzten Punkt, nachgetragen am 21.12.2026 auf einen Hinweis des Fall-Threads: Nach der Neukalibrierung liegt nur noch Schweregrad 1 (systolisch 132 mmHg) über der Schwelle des Algorithmus; Schweregrad 2 liegt mit 106 mmHg darunter, obwohl der Druck auf den ersten Blick ordentlich aussieht. Genau diese Verwechslung soll der Fall abfragen. Die Stufung ist jetzt: **ab 110 mmHg** zulässig (IIb), **darunter** zuerst der Hinweistext bei der Gabe und nach zwei Minuten laufender Infusion der schwere Fehler. Die Schwelle 110 mmHg stammt aus der Leitlinie (DGK Master Pocket Akutversorgung 2026/2027, S. 20); **dass die Gabe darunter als schwerer Fehler zählt und nicht nur als Abweichung, ist eine didaktische Festlegung dieses Projekts [M]** — die Leitlinie spricht dort keine Kontraindikation aus, sondern führt den Vasodilatator in diesem Ast schlicht nicht. Geprüft: Schweregrad 1 bleibt unter 2 mg/h über 10 min fehlerfrei (systolisch 125), Schweregrad 2 und 3 lösen den Fehler aus, eine nach 60 s gestoppte Infusion nicht. Nitrat war und ist in keinem Schweregrad eine Punktevoraussetzung; die Pflichtschritte sind CPAP/NIV, Schleifendiuretikum, Blutgasanalyse und 12-Kanal-EKG.

**Zielsättigung:** 94–98 % nach der DGK-Pocket-Leitlinie kardiogener Schock 2020, S. 30 (kardiale Akutversorgung) — nicht 88–92 %. Der BTS-Bereich gilt bei Hyperkapnie-Risiko; dieser Patient hat keine bekannte COPD, und die Blutgasanalyse im Fall klärt das. Der Lernende muss die FiO2 also aktiv zurücknehmen, sonst bleibt der Fall ungelöst.

**Geprüfte Startwerte** (Falldokument Abschnitt 4, Schweregrad 1–4, nach Einführung des Bohr-Effekts neu kalibriert): HF 123/150/165/185 (soll 125/145/165/180), MAP 105/90/74/57 (105/90/72/60), PaO2 71/59/53/59 (68/58/52/45), P/F 88/73/66/73 (85/73/65/56), SpO2 92/84/79/77, PaCO2 49/52/51/64 (48/52/55/62), pH 7,30/7,24/7,23/7,08 (7,30/7,24/7,20/7,09), Laktat 1,9/2,8/4,5/7,4 (1,9/2,8/4,8/7,0), AF 36/42/43/45 (28/32/36/38), GCS 15/14/13/8 (15/15/14/12). Schweregrad 1–3 treffen PaO2 und Horovitz-Index des Falldokuments; alle Größen bilden eine monotone Reihe über die vier Schweregrade, was ein eigener Test absichert.

**Abweichungen vom Falldokument, bewusst:**

1. **Sättigungsspalte korrigiert, in zwei Schritten.** Das Falldokument nannte SpO2 92/88/82/78 bei PaO2 68/58/52/45. Der erste Abgleich gegen die **Standardkurve** ergab 94/91/88/79 % — damals rechnete die Engine ohne Bohr-Effekt. Der Fall-Thread hat zu Recht widersprochen: Der Patient ist azidotisch, die Kurve liegt rechts. Mit dem jetzt implementierten Bohr-Effekt ergeben dieselben PaO2-Werte 91/84/77/62 %. Die Engine erreicht 92/84/79/77 %.
2. **Systolische Werte.** Das Dokument nennt 150/125/95/82 mmHg, die Engine erreicht 131/107/83/67. Der Pulsdruck folgt hier aus Schlagvolumen / arterieller Compliance (`cArt`, für den 78-Jährigen auf 1,1 gesenkt); ein systolischer Wert von 150 mmHg bei diesem Schlagvolumen und dieser Frequenz wäre nur über einen unrealistisch steifen Windkessel zu erzwingen. MAP, der im Modell und in der Bewertung führende Wert, stimmt. Die systolische Spalte des Falldokuments wird angepasst.
3. **Atemfrequenz** liegt 5–7/min über der Tabelle, weil sie im Modell aus Atemantrieb und Atemarbeit entsteht und nicht gesetzt wird.
4. **Schweregrad 4 ist der Sonderfall.** Die dokumentierte Kombination aus PaO2 45 mmHg, pH 7,09 und Laktat 7,0 mmol/l ist kein stabiler Zustand. PaO2 45 bei pH 7,09 bedeutet eine Sättigung von 62 %; bei dem Herzzeitvolumen dieses Patienten fällt das Sauerstoffangebot damit auf etwa 300 ml/min gegen einen kritischen Wert von 657 ml/min. Der Patient ist dann tief in der Angebotsabhängigkeit, das Laktat läuft weg, der pH fällt weiter — und weil der tiefere pH die Kurve noch weiter nach rechts schiebt, **steigt** der PaO2 wieder. Die Engine kann den PaO2 dort deshalb auch mit sehr hohem Shunt nicht unter etwa 58 mmHg drücken. Gewählt wurde die Kalibrierung, die pH, Laktat und MAP des Falldokuments trifft (7,08 / 7,4 / 57) und die Sättigung mit 77 % belässt; der Horovitz-Index liegt dann mit 73 höher als auf Schweregrad 3. Die Schwere von Stufe 4 trägt in diesem Modell also die Kreislauf- und Säure-Basen-Seite, nicht die Oxygenierungsseite. GCS erreicht 8 statt 12, die Vigilanz folgt dem pH.
5. **Beginnt ein Szenario selbst unter 80 % Sättigung**, zählt der schwere Fehler `severeHypoxemia` die ersten zwei Minuten nicht mit. Sonst steht er schon mit dem Startzustand fest, bevor der Lernende überhaupt handeln kann. Betrifft außer Fall 6 keines der bestehenden Szenarien.
6. **Pulsdefizit** ist mit 0–3 % klein. Es entsteht nur, wenn kurze RR-Abstände das Schlagvolumen unter die (nicht belegbare) Tastbarkeitsschwelle drücken; bei Frequenzen um 160–180/min sind die RR-Abstände gleichmäßiger, nicht ungleichmäßiger (Kerr 1998). Ein großes Pulsdefizit wäre leicht zu erzwingen, aber nicht belegbar.

**Geprüfter Verlauf:** Der vorgesehene Weg (CPAP/NIV mit PEEP 10, Schleifendiuretikum, Blutgasanalyse, 12-Kanal-EKG, FiO2 nach Sättigung zurücknehmen, Rhythmusentscheidung zuletzt) löst alle vier Schweregrade — 95 / 96 / 81 / 85 Punkte, ohne Intubation, ohne schweren Fehler. Entscheidend auf Schweregrad 4 ist die **Reihenfolge**: Wer zuerst kardiovertiert und erst danach oxygeniert, löst `severeHypoxemia` aus und die Kardioversion gelingt im pH 7,11 ohnehin selten. Gegenproben: 1 l balanciert → `crystalloidInEdema` und steigender Füllungsdruck; nur Reservoirmaske 15 l → P/F bleibt bei 65, `oxygenOnlyDespiteFailure`; Intubation mit VC 450/16 auf Schweregrad 3 → MAP 34, pH 6,90 (Vorlastverlust des vorlastabhängigen Ventrikels), die zweite Falle des Falls.

**Änderung mit Breitenwirkung:** `severeHypoxemia` zählt nicht mehr, solange die Sättigung unter laufender Sauerstoff- oder Überdrucktherapie bereits steigt. Ohne diese Ausnahme wäre jedes Szenario, das hypoxäm startet, ab Sekunde 60 automatisch mit einem schweren Fehler belastet, auch bei sofort richtigem Handeln.
