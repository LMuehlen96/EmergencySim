# EmergencyMasters – Gesamt-App (Architektur, Entwurf 0.2)

Stand: 16.12.2026 · Prototyp: `app/` (online unter `…/EmergencySim/app/`, sobald gemergt) · Lehr- und Lernsoftware, keine Entscheidungshilfe für reale Patienten.

## 1. Wozu
Bisher ist jeder Baustein eine eigene HTML-Datei (Simulator, BGA-Trainer, Master of Cor, Labor-Modul …). Für Kliniken und Lernende fehlt das, was den Kosmos verkauft: **ein Ort**, an dem sichtbar ist, welcher Patch auf welcher Stufe steht, was als Nächstes zu tun ist und was ein Teacher bestätigt hat. Die Gesamt-App ist diese Hülle. Sie ersetzt die Module nicht, sie verbindet sie.

## 2. Bausteine
| Ebene | Inhalt | im Prototyp |
|---|---|---|
| Hub (PWA) | Profil, Patches, Navigation, Freischaltung, Datenexport | `app/index.html`, `app.js`, `app.css` |
| Kernlogik | Katalog, Stufenberechnung, Logbuch-Zustände, Lizenzprüfung, Patientendaten-Filter | `app/core.js` (ohne DOM) |
| Vertrauen | signierte Teacher-Freigabe, übernommen aus dem Skilltraining-Prototyp | `app/trust.js`; zusammen 15 Tests in `test/app-core.test.mjs` |
| Module | EmergencySim (live), Masters (Prototyp/Konzept), Arbeitswerkzeuge | verlinkt; Masters liegen noch lokal im SMSS-Ordner |
| Inhalte aus Nachbar-Strängen | Masters-Landkarte, Skilltraining mit signierter Freigabe, Fall 5 (DKA), Geschäftsmodell | übernommen als Katalogeinträge bzw. Platzhalter |

WristCards, MEGA-CodeSR und SR-Doku sind eigene Projekte und gehören nicht zum Hub (Entscheidung Lars, 17.12.2026). Der Hub enthält nur Lernmodule, den Simulator und das Skilltraining.

## 3. Rollen
- **Lernende:** Profil, Masters, Skilltraining, Logbuch, Fälle, Freischaltung, Daten (Vertrauensanker importieren, Nachweis erzeugen).
- **Teacher:** eigenes Schlüsselpaar, Zertifikat der Ausbildungsleitung, Abnahme per Checkliste, signierter Freigabe-Code.
- **Leitung (Ausbildungsleitung):** Vertrauensanker erzeugen, Teacher zertifizieren und widerrufen, Nachweise prüfen. Sieht nur Stufen, Ablaufdaten und geprüfte Freigaben (Grundsatz „Profil gehört der Person“).

Im Prototyp schaltet ein Auswahlfeld die Ansicht um. Das ist keine Zugriffskontrolle; die Sicherheit liegt in den Schlüsseln und PINs. Teacher und lernende Person brauchen verschiedene Geräte (zum Ausprobieren: zweites bzw. privates Browserfenster), weil eine Freigabe mit dem eigenen Teacher-Schlüssel abgelehnt wird.

## 4. Datenmodell (lokal, `localStorage`, Schlüssel `em-hub-v1`)
- `profile` {id, displayName, role}
- `achievements[]` {patch, level 1–4, date, source} → daraus `patchStatus()`: Stufe zählt nur lückenlos und nicht abgelaufen (Gültigkeit **24 Monate = Annahme**, je Klinik einstellbar).
- `log[]` Logbuch: `entwurf → angefragt → freigegeben | zurueckgegeben`. Anfrage erst nach Theorie und mentaler Simulation (Code `preq` mit Einmal-Kennung). Übernommen wird nur ein signierter Eintrag, dessen Prüfung gültig ist und der zu Skill, Kennung und Teilnehmer-ID passt. Stufe 2 eines Patches = alle Skills des Patches mit bestandener Phantom-Freigabe.
- `anchor`, `revoked`, `teacher`, `admin`: Vertrauensanker, Widerrufsliste, eigener Teacher-Zugang, Ausbildungsleitung (nur Demo auf demselben Gerät). Codes und Felder exakt wie Skilltraining-Konzept Abschnitt 6 (`EMST1.`, `anchor`, `treq`, `tcert`, `revoc`, `preq`, `entry`, `release`, `nachweis`), damit beide Prototypen dieselben Codes lesen.
- `entitlements[]` {plan, sim, masters, validUntil, updatesUntil}. Privatkauf bleibt nutzbar, nur Updates laufen ab.
- `team[]` geteilte Codes (nur für die Leitung).
- `migrate()` repariert alte oder kaputte Stände; Export/Import als JSON.

## 5. Datenschutz und Sicherheit
- **Local first:** kein Server, kein Konto, kein Tracking, keine externen Skripte und keine Schriften von fremden Servern (Barlow Condensed liegt seit 24.12.2026 lokal unter `app/schrift/`). Nach außen gehen nur Quellenlinks, die jemand anklickt. Die fünf Prüffragen zu Offline-Betrieb, Datenabfluss, Fremddiensten, Außenwirkung und Löschen sind in der README beantwortet (28.12.2026).
- **Keine Patientendaten:** Freitext wird vor dem Speichern auf Geburtsdatum, „geb.“, Namen nach Anrede, lange Nummern und Zimmer/Bett geprüft und dann blockiert. Das ist eine Plausibilitätsprüfung, kein Garant.
- **Signierte Freigabe** (übernommen aus dem Skilltraining-Strang, `Konzept-Skilltraining-Logbuch.md`): Die Ausbildungsleitung hat ein Schlüsselpaar (Vertrauensanker, Fingerabdruck per Aushang prüfbar) und zertifiziert Teacher für bestimmte Skills und Zeiträume. Teacher signieren Einträge mit ihrem eigenen, PIN-verschlüsselten Schlüssel (ECDSA P-256, PBKDF2 310 000 Runden, AES-GCM). Lernende und Leitung prüfen offline: Zertifikat vom eigenen Anker, Signatur, Skill im Zertifikat, Datum im Gültigkeitsfenster, nicht widerrufen, richtige Teilnehmer-ID. Ein veränderter Nachweis wird im Test als ungültig erkannt.
- **Was das nicht schützt:** Wer Teacher-PIN und Gerät hat, kann signieren. Die Teilnehmer-ID ist ein Pseudonym; dass dahinter die richtige Person steht, muss die Leitung organisatorisch sicherstellen (Onboarding-Liste). Selbstfreigabe ist nur gegen den eigenen Teacher-Schlüssel auf demselben Gerät gesperrt.
- **Lizenzprüfung nur lokal** (Demo-Schlüssel). Für echten Verkauf: signierte Lizenzdateien (Klinik) bzw. App-Store-Kauf oder Web-Kauf mit Schlüssel (Privat). Ein kleiner Lizenzserver ist dann unvermeidlich; er braucht keine Lerndaten.

## 6. Freischaltung (Stand Geschäftsmodell-Entwurf 0.1, nicht entschieden)
- Klinik: Abteilungslizenz Simulator + Profil, Masters einzeln oder als Bundle, Teacher-Onboarding.
- Privat: Einmalkauf mit 12 Monaten Updates, danach optionales Update-Jahr; Einzel-Master möglich.
- **Keine Pop-up-Werbung** (Tracking, HWG, CME-Produktneutralität, bricht local first). Alternative: Basisversion über Stiftungs-Sponsoring.

## 7. Technischer Weg
1. **Jetzt (dieser Prototyp):** Vanilla JS, ES-Module, kein Build, PWA mit Offline-Cache auf GitHub Pages.
2. **Module einbinden:** Masters als eigene Seiten unter `app/modules/<id>/` ins Repo; jedes Modul meldet Ergebnisse über eine kleine Schnittstelle (`postMessage` bzw. gemeinsames `localStorage`-Ereignis `{patch, level: 1, date, source}`) an den Hub. Ohne diese Schnittstelle bleibt Stufe 1 ein Demo-Knopf.
3. ~~Signierte Freigabe übernehmen~~ erledigt in 0.2. Offen: Skill-Inhalte (Theorie, Quiz, mentale Simulation, Checklisten) aus dem Skilltraining-Strang in `SKILLS` übernehmen; heute hat nur der Demo-Skill Tourniquet eine Checkliste.
4. **Pilot SBK:** Klinik-Fassung (Logo, SOP-Slot, Patch-Auswahl) als Konfigurationsdatei, nicht als Code-Fork.
5. Erst danach: Synchronisation zwischen Geräten (optional, Ende-zu-Ende verschlüsselt) und App-Store-Hülle (z. B. Capacitor), falls der Privatverkauf über Stores laufen soll.

## 7a. Module im Hub (em-bridge.js, ab 0.4.0)

- Ein Modul bindet `../../em-bridge.js` ein. `EMBridge.report({patch, level: 1, source, detail})` meldet nur Starter. Advanced bis Teacher vergibt nur der Hub mit signierter Teacher-Freigabe.
- Hat ein Patch mehrere Module (Beatmung & Atemweg: Master of Air und Master of Airway), gibt es Starter erst nach allen Teiltests (`STARTER_PARTS` in core.js). Der Patch-Dialog zeigt, welche Teile schon erledigt sind.
- Eingebettet meldet die Brücke die aktuelle Station (`location.hash`). Der Hub führt darüber „Weiter, wo du warst“ und öffnet das Modul wieder an dieser Station.
- Skills: `EMBridge.skillLinks([{id, label}])` oder `EMBridge.openSkill(id)`. Die Skill-Karte steht am Ende der Lektion, in der der Skill vorkommt.
- Querverweise: `EMBridge.link('master-cor', 'frequenz')` oder `<a data-em-link="master-cor/frequenz">`. Kurzformen wie `airway` werden zu `master-airway` aufgelöst. Ist das Ziel noch nicht im Hub, zeigt der Hub einen Hinweis. Allein geöffnet führt der Link auf die Hub-Adresse.
- Wortwahl: „Stufe“ meint nur die Kompetenzstufe (Starter, Advanced, Expert, Teacher). Inhalte gliedern sich in „Lektion“ und „Station“, Simulatorfälle in „Schweregrad 1–4“.

**Ab 0.4.1:**
- **Fallmodule** (eigenständige HTML-Fälle wie Fall 5 Ketoazidose) stehen im Reiter „Fälle“ und nicht unter einem Master, weil sie mehrere Patches verbinden (Patches laut `CASES`). Sie vergeben **keine Stufe** und melden kein `report()`. Sie melden nur `EMBridge.caseDone('<fall-id>', { status: 'solved'|'failed', score: 0–100 })` (Nachrichtentyp `em-case`). Der Hub hält das wie einen Simulatorfall fest: als Nachweis für Expert, der zusätzlich die Bestätigung eines Teachers braucht.
- **Kopplung Cor ↔ Engine** (v1.1 mit `rrMs`: letzte bis zu 20 RR-Abstände 150–3000 ms; Lars 17.12.: ein gemeinsamer Patient; Vertrag `masters/cor-quelle/SCHNITTSTELLE-Cor-Engine.md`): Nachrichtentypen `em-cor` (CorZustand) und `em-milieu` (MilieuZustand), beide `v: 1`. Module senden mit `EMBridge.sendCor(z)` / `sendMilieu(z)` und empfangen mit `EMBridge.onCor(cb)` / `onMilieu(cb)`. Der Hub prüft jedes Feld (`core.cleanCorState` / `cleanMilieuState`: Aufzählung, Wertebereiche, wirksame ≤ elektrische Frequenz), entfernt fremde Felder und reicht nur an die **anderen** gekoppelten Rahmen (`iframe[data-couple]`) weiter. Allein geöffnet passiert nichts. Die gekoppelte Ansicht (Simulator und Cor nebeneinander) baut der Hub, sobald die Engine-Seite existiert. Taktgeber für den Rhythmus ist Cor, die Engine rechnet mit dem jeweils letzten CorZustand.
- **Logos:** App-Icon, Favicon und PWA-Icons sind EmergencyMasters A (final). In der Fußzeile steht CorWerk D, einfarbig, passend zum hellen oder dunklen Modus. Die Quelle ist `/mnt/project-files/business/logo/final/`. Die C2PA-Metadaten wurden aus den SVGs entfernt (Dateigröße).

**Freigabe per QR-Code (ab 0.7.0, Lars 25.12.2026: QR-Code und Text-Code nebeneinander):**
- Der QR-Code transportiert denselben EMST1-Text. Signatur und Prüfung in `app/trust.js` sind unverändert. Gescannter Text landet im selben Eingabefeld wie eingefügter.
- `app/qr.js` (ohne DOM): verdichtet, teilt in Stücke zu 440 Zeichen, sammelt sie in beliebiger Reihenfolge, prüft eine Prüfsumme gegen Lesefehler, begrenzt die entpackte Größe. `app/qr-ui.js`: Anzeige und Scan.
- `app/qr-lib/`: Paket `qr` 0.7.2 von paulmillr (MIT oder Apache-2.0), unverändert, liegt lokal und wird erst beim Anzeigen oder Scannen geladen.
- Kamerabilder werden nur im Arbeitsspeicher ausgewertet: nicht gespeichert, nicht übertragen. Die Kamera startet nur nach einem Klick und stoppt beim Schließen.
- Ohne Kamera (z. B. Claude-App auf dem Handy, wo die Fähigkeit `camera` nicht durchgereicht wird) bleiben Foto des QR-Codes und Text-Code. Im Artefakt muss `camera` vor dem Veröffentlichen eingetragen sein.

**Beidseitige Einschätzung der nötigen Aufsicht (ab 0.7.0, Lars 25.12.2026):**
- Lernende wählen bei der Anfrage, Teacher bei der Abnahme eine von fünf Stufen. Der Teacher sieht die Selbsteinschätzung in der App erst nach dem Signieren. Das ist eine Hilfe gegen Beeinflussung, keine Geheimhaltung: Der Anfrage-Code enthält den Wert lesbar.
- Skala in Anlehnung an ten Cate et al. 2015 (doi:10.3109/0142159X.2015.1060308, nur Abstract geprüft); der deutsche Wortlaut ist eine Projektfestlegung.
- Gesprächsanlass, keine Bewertung: unsigniert, ohne Einfluss auf Ergebnis und Stufe, nicht im Nachweis für die Leitung (Test sichert das). Keine Freigabe für die Arbeit an Patienten.

**Aufträge (ab 0.7.0, Lars 25.12.2026):**
- Teacher signieren einen Code `auftrag` für einen Fall mit Schweregrad, einen Starter-Test oder die zuletzt geöffnete Lektion, mit Frist und Hinweis. Er ist nicht an eine Person gebunden.
- Fall: erledigt, wenn ab Auftragsdatum mindestens im verlangten Schweregrad gelöst. Starter-Test: erledigt, wenn bestanden und nicht abgelaufen, auch vor dem Auftrag. Lektion: hakt die Person selbst ab.
- Der Teacher bekommt keine automatische Rückmeldung, weil der Hub nichts überträgt.

**Auffrischung (ab 0.6.0, von Lars am 25.12.2026 entschieden):**
- `app/review.js` plant Wiederholungen: richtig = nächstes Fach (3, 7, 21, 60, 120 Tage), falsch = morgen wieder. 5 Fragen am Tag, mehr auf Wunsch. Die Abstände und die Menge sind Projektfestlegungen; belegt ist nur, dass verteiltes digitales Lernen das Wissen verbessert (Martinengo 2024, doi:10.2196/57760).
- Gefragt wird nur aus Patches mit Starter (auch abgelaufen) oder bestandenem Teiltest.
- Die Fragen entstehen mit `tools/auffrischung.mjs` aus den Mastern (Resuscitation, Bleeding, Sono) in `app/modules/auffrischung.js`. Diese Datei ist privat und gitignored. Nach jeder neuen Masterfassung neu erzeugen. Fehlt sie, erklärt die Ansicht das.
- Aufruf: `NODE_PATH=$(npm root -g) PLAYWRIGHT=$(npm root -g)/playwright CHROME=/usr/bin/google-chrome node tools/auffrischung.mjs <masters-Ordner>`
- Eine Frage behält ihren Stand über einen Hash ihres Wortlauts. Wird sie umformuliert, beginnt sie neu.
- Die Fragen sind aus den Mastern erzeugt und **nicht ärztlich gegengelesen**. Die Ansicht sagt das sichtbar;
  jede Frage zeigt die Quellen des Abschnitts, aus dem sie stammt.
- Ergebnisse vergeben keine Stufe und stehen nicht im Nachweis für die Leitung (Test sichert das), damit kein Leistungsprofil entsteht.

**Produktzuschnitt (Lars 17.12., perspektivisch, nicht für den Prototyp):** Eine einzige Engine, keine zweite Kopie des Simulators. In einem Master läuft künftig nur der eine Fall in dem Schweregrad, der fürs Verständnis und die Kompetenzentwicklung gerade reicht; der vollständige Simulator mit allen Fällen und Schweregraden ist ein eigenes, kaufbares Produkt. Technisch über das bestehende Lizenzmodell in `core.js` (`license: 'sim'` gegen `license: 'master'`, `canAccess`): der Master-Eintrag verweist auf `#sim-<fall>-<stufe>`, die freie Wahl von Fall und Schweregrad bleibt an die Simulator-Lizenz gebunden. Umgesetzt ist davon bisher nur: Simulator und Fallmodule stehen nicht mehr unter „Masters“, sondern allein unter „Fälle & Simulator“.

## 8. Offene Entscheidungen für Lars
Gesammelt aus diesem Strang und den Nachbar-Strängen (Skilltraining, Masters, Geschäftsmodell). Empfehlung jeweils in Klammern.

**Kompetenz und Logbuch**
1. Gültigkeit der Stufen: 24 Monate einheitlich oder je Patch? (einheitlich starten, je Klinik änderbar)
2. Abnahmeregel: Anzahl Abnahmen je Stufe (Vorschlag 1/2/1) und Bestehensregel (kein kritischer Punkt, ≤ 2 Mängel, Gesamteindruck ≥ 3) – gibt es schon „unsere Vorgaben“ aus Black Forest Initiative oder ACiLS?
3. Wer darf Teacher sein (Facharzt, Praxisanleitung Pflege, externe Instruktoren)? Wer betreibt den Vertrauensanker – Bildungsakademie oder Chefarzt? (Bildungsakademie, eigenes Gerät)
4. Abnahme durch direkte Vorgesetzte verbieten? Vier-Augen-Prinzip für Stufe 4 „Teach“?
5. Identität im Nachweis: Pseudonym-ID plus Onboarding-Liste bei der Leitung oder Klarname? (Pseudonym + Liste)
6. Externe Kurse (ALS, ETC, ATLS, ACiLS, Sono): als eigener, von der Leitung signierter Eintragstyp anrechnen? (ja)
7. Stufe 1 („Modul + Test“): reicht die Selbstauskunft aus dem Modul, oder soll auch der Test signiert sein? (Selbstauskunft bis zum Pilot)
8. Capstone (Stufe 3 in ≥ 4 Patches plus geleitete Schockraum-Simulation)?

**Produkt und Technik**
9. Simulator auch in der Privat-Lizenz oder nur Klinik?
10. Eigenes Repo `EmergencyMasters` mit EmergencySim als Modul? (ja, sobald das erste Master-Modul eingebunden wird)
11. Google Fonts vor dem Pilot lokal einbinden (IP-Übertragung an Google)? (ja)
12. Synchronisation zwischen Geräten: gar nicht, oder später Ende-zu-Ende verschlüsselt? (bis zum Pilot gar nicht; Export/Import reicht)
13. Patch-Bezeichnung: Inhalt groß, Arbeitstitel klein darüber – so lassen?

**Geschäftsmodell** (Details im Geschäftsmodell-Entwurf)
14. Preise Klinik (ab 3.900 €/Jahr, Add-on 900 €, Bundle 2.900 €) und Privat (59 € + 19 € Update-Jahr) als Startpunkt für Käufergespräche?
15. Werbung ausschließen und Basisversion über Stiftungs-Sponsoring? (ja)
16. ~~MEGA-CodeSR und SR-Doku getrennt vermarkten?~~ Entschieden 17.12.: WristCards, MEGA-CodeSR und SR-Doku sind eigene Projekte, nicht Teil des Hubs.

## 9. Grenzen des Prototyps
Demo-Inhalte (Tourniquet) sind fachlich nicht geprüft. Stufe 1 und 3 werden per Demo-Knopf gesetzt. Die Ansichtsauswahl und die Lizenzschlüssel sind nicht sicher; die Freigaben sind signiert, aber das Gesamtsystem ist nicht sicherheitsgeprüft. Die Masters außer EmergencySim sind nur als Katalogeinträge vorhanden.
