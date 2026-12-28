# EmergencySim – Physiologie-Simulator Beatmung & Kreislauf (Testversion)

Trainingssimulator für Notfall- und Intensivmedizin: Atemmechanik, Gasaustausch, Kreislauf, Pharmakologie und Reanimation laufen als Modell im Browser (kein Server, keine Datenübertragung). Vier Fälle in vier Schwierigkeitsstufen: Sepsis/ARDS, COPD-Exazerbation, Polytrauma mit hämorrhagischem Schock, Kammerflimmern bei ACS.

> **Nur für Lehre und Training.** Kein Medizinprodukt, nicht für klinische Entscheidungen oder Dosierungen. Kalibrierungen sind in `docs/MODELL.md` offengelegt und fachlich zu prüfen.

## Testen
- **Im Browser:** https://lmuehlen96.github.io/EmergencySim/ (immer die aktuelle Version)
- **Offline:** [`dist/index.html`](dist/index.html) → „Download raw file“ → Datei im Browser öffnen.


## Gesamt-App EmergencyMasters (Prototyp)
In `app/` liegt ein klickbarer Prototyp der Gesamt-App: Kompetenzprofil mit Patches, Masters-Katalog, Skilltraining mit mentaler Simulation, Logbuch mit Teacher-Freigabe, Team-Übersicht für die Leitung und Freischaltung (Demo-Schlüssel). Alles lokal im Browser, offlinefähig (PWA). Online unter https://lmuehlen96.github.io/EmergencySim/app/. Architektur und offene Entscheidungen: [`docs/APP-ARCHITEKTUR.md`](docs/APP-ARCHITEKTUR.md).

## Feedback
Im Simulator oben rechts **„Feedback“** – das öffnet ein vorausgefülltes GitHub-Formular mit Fallkontext (oder „Text kopieren“ für Tester ohne GitHub-Konto). Ablauf und Prioritäten: [TESTING.md](TESTING.md).

## Entwicklung
- `src/` – Engine (`engine.js`), Grundgleichungen (`physiology.js`), Szenarien (`scenarios.js`), Schwierigkeitsstufen (`difficulty.js`), VF-Bibliothek (`vflibrary.js`)
- `test/` – Plausibilitäts- und Regressionstests: `node --test test/engine.test.mjs`, Gesamt-App: `node --test test/app-core.test.mjs` (Node ≥ 20)
- `tools/` – Audits: `audit.mjs` (Referenzbereiche), `curves.mjs` (Beatmungskurven), `calib.mjs`, `cpapcompare.mjs`, `hemorrhage.mjs`
- `demo/template.html` + `node build.mjs` → `dist/index.html`
- Jeder Push auf `main` testet, baut und veröffentlicht automatisch (GitHub Actions → GitHub Pages).

## Datenquellen
Kammerflimmer-Abschnitte im EKG: CU Ventricular Tachyarrhythmia Database (Nolle et al. 1986) und MIT-BIH Malignant Ventricular Ectopy Database (Greenwald 1986), PhysioNet (Goldberger et al. 2000), ODC-By 1.0. Weitere Kalibrierquellen: `docs/MODELL.md`.

## Was ohne Internet geht, was das Gerät verlässt (Stand 28.12.2026)

Fünf Fragen, die ein anderes Projekt an alle Projekte gestellt hat. Geprüft am Hub und an den
eingebauten Modulen. Antworten gelten für diesen Prototyp, nicht für ein späteres Produkt.

1. **Was fällt ohne Internet aus?** Nichts am Lernen. Hub, Simulator und alle Module laufen
   offline (Service Worker, Schrift lokal eingebettet, keine fremden Skripte). Nicht offline
   verfügbar sind nur die Quellenlinks (doi.org, PubMed, Fachseiten) und das Nachladen einer
   neuen Fassung. Master of Lab lief bis 28.12. als externer Link und liegt jetzt lokal.
2. **Welche Daten verlassen das Gerät?** Keine, solange niemand aktiv teilt. Es gibt kein Konto,
   keinen Server, kein Tracking, keine Analyse. Das Gerät verlässt nur: (a) ein Nachweis-Code,
   wenn die lernende Person ihn selbst herausgibt, mit Teilnehmer-ID, Anzeigename, Stufen,
   Ablaufdaten und signierten Freigaben, aber ohne Notizen, Feedback, Quiz- und
   Auffrischungsergebnisse; (b) ein Zertifikat- oder Auftrags-Code zwischen Leitung, Teacher und
   lernender Person; (c) der Export zum Sichern, den die Person selbst ablegt. Ein Klick auf
   einen Quellenlink geht an den Verlag und überträgt dabei die IP.
3. **Was passiert, wenn ein Fremddienst ausfällt?** Es gibt keinen, von dem etwas abhängt.
   Ausfallen können nur Quellenlinks (dann bleibt die vollständige Angabe mit DOI im Text
   lesbar) und die Kamera beim Scannen eines QR-Codes (dann greift der gleichwertige Text-Code,
   in den Claude-Apps am Handy ist das ohnehin der Hauptweg).
4. **Welche Aktion wirkt nach außen, und wer gibt sie frei?** Nach außen wirkt nur das Weitergeben
   eines Codes, und das macht die Person selbst. Innerhalb des Geräts sind die folgenschweren
   Aktionen: eine Freigabe signieren (nur Teacher mit PIN, nicht auf dem eigenen Gerät),
   ein Teacher-Zertifikat ausstellen oder widerrufen (nur Ausbildungsleitung mit PIN) und
   "Alles löschen" (nur nach Rückfrage). Es gibt keinen automatischen Versand und keinen Upload.
5. **Wo liegen Daten, und löscht "Alles löschen" sie wirklich?** Im `localStorage` dieses Browsers:
   Hub-Profil (`em-hub-v1`), Sicherung vor dem Beispielprofil, Nachrichtenablage und je Modul ein
   eigener Fortschrittsschlüssel. **Bis 0.8.4 war das eine echte Lücke:** "Alles löschen" setzte
   nur das Hub-Profil zurück, der Fortschritt in den Mastern blieb liegen. Seit 0.8.5 werden alle
   Schlüssel des Hubs und der Module entfernt (`core.wipeAll`, Test in `test/app-core.test.mjs`);
   fremde Schlüssel anderer Seiten bleiben unangetastet. Im Service-Worker-Cache liegen nur
   Programmdateien, keine Nutzerdaten. Weitergegebene Nachweis-Codes lassen sich nicht
   zurückholen; ein Teacher-Zertifikat lässt sich widerrufen.

## Lizenz
© 2026 Lars Mühlen. Alle Rechte vorbehalten – siehe [LICENSE](LICENSE). Der Quellcode ist einsehbar, aber nicht frei lizenziert.
