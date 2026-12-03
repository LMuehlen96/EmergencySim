# Änderungsprotokoll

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
