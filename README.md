# EmergencyMasters – Physiologie-Simulator Beatmung & Kreislauf (Testversion)

Trainingssimulator für Notfall- und Intensivmedizin: Atemmechanik, Gasaustausch, Kreislauf, Pharmakologie und Reanimation laufen als Modell im Browser (kein Server, keine Datenübertragung). Vier Fälle in vier Schwierigkeitsstufen: Sepsis/ARDS, COPD-Exazerbation, Polytrauma mit hämorrhagischem Schock, Kammerflimmern bei ACS.

> **Nur für Lehre und Training.** Kein Medizinprodukt, nicht für klinische Entscheidungen oder Dosierungen. Kalibrierungen sind in `docs/MODELL.md` offengelegt und fachlich zu prüfen.

## Testen
- **Im Browser:** Link zur aktuellen Version siehe „Testen“ in [TESTING.md](TESTING.md).
- **Offline:** `dist/index.html` herunterladen und im Browser öffnen (eine Datei, keine Installation).

## Feedback
Im Simulator oben rechts **„Feedback“** – das öffnet ein vorausgefülltes GitHub-Formular mit Fallkontext (oder „Text kopieren“ für Tester ohne GitHub-Konto). Ablauf und Prioritäten: [TESTING.md](TESTING.md).

## Entwicklung
- `src/` – Engine (`engine.js`), Grundgleichungen (`physiology.js`), Szenarien (`scenarios.js`), Schwierigkeitsstufen (`difficulty.js`), VF-Bibliothek (`vflibrary.js`)
- `test/` – Plausibilitäts- und Regressionstests: `node --test test/engine.test.mjs` (Node ≥ 20)
- `tools/` – Audits: `audit.mjs` (Referenzbereiche), `curves.mjs` (Beatmungskurven), `calib.mjs`, `cpapcompare.mjs`, `hemorrhage.mjs`
- `demo/template.html` + `node build.mjs` → `dist/index.html`
- Jeder Push auf `main` testet, baut und veröffentlicht automatisch (GitHub Actions).

## Datenquellen
Kammerflimmer-Abschnitte im EKG: CU Ventricular Tachyarrhythmia Database (Nolle et al. 1986) und MIT-BIH Malignant Ventricular Ectopy Database (Greenwald 1986), PhysioNet (Goldberger et al. 2000), ODC-By 1.0. Weitere Kalibrierquellen: `docs/MODELL.md`.

## Lizenz
© 2026 Lars Mühlen. Alle Rechte vorbehalten – siehe [LICENSE](LICENSE).
