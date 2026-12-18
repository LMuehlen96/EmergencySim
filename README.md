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

## Lizenz
© 2026 Lars Mühlen. Alle Rechte vorbehalten – siehe [LICENSE](LICENSE). Der Quellcode ist einsehbar, aber nicht frei lizenziert.
