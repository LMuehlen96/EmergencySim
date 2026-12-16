# EmergencyMasters – Gesamt-App (Architektur, Entwurf 0.1)

Stand: 16.12.2026 · Prototyp: `app/` (online unter `…/EmergencySim/app/`, sobald gemergt) · Lehr- und Lernsoftware, keine Entscheidungshilfe für reale Patienten.

## 1. Wozu
Bisher ist jeder Baustein eine eigene HTML-Datei (Simulator, BGA-Trainer, Master of Cor, Labor-Modul …). Für Kliniken und Lernende fehlt das, was den Kosmos verkauft: **ein Ort**, an dem sichtbar ist, welcher Patch auf welcher Stufe steht, was als Nächstes zu tun ist und was ein Teacher bestätigt hat. Die Gesamt-App ist diese Hülle. Sie ersetzt die Module nicht, sie verbindet sie.

## 2. Bausteine
| Ebene | Inhalt | im Prototyp |
|---|---|---|
| Hub (PWA) | Profil, Patches, Navigation, Freischaltung, Datenexport | `app/index.html`, `app.js`, `app.css` |
| Kernlogik | Katalog, Stufenberechnung, Logbuch-Zustände, Lizenzprüfung, Patientendaten-Filter | `app/core.js` (ohne DOM, 12 Tests in `test/app-core.test.mjs`) |
| Module | EmergencySim (live), Masters (Prototyp/Konzept), Arbeitswerkzeuge | verlinkt; Masters liegen noch lokal im SMSS-Ordner |
| Inhalte aus Nachbar-Strängen | Masters-Landkarte, Skilltraining mit signierter Freigabe, Fall 5 (DKA), Geschäftsmodell | übernommen als Katalogeinträge bzw. Platzhalter |

Arbeitswerkzeuge (MEGA-CodeSR, SR-Doku) sind sichtbar, aber **nicht Teil der Lernlizenz**: Sie werden im echten Einsatz genutzt und brauchen eine eigene MDR-Einordnung. Vermischung würde den ganzen Hub in diese Prüfung ziehen.

## 3. Rollen
- **Lernende:** Profil, Masters, Skilltraining, Logbuch, Fälle, Freischaltung, Daten.
- **Teacher:** offene Logbuch-Anfragen mit Checkliste prüfen, freigeben oder mit Begründung zurückgeben.
- **Leitung:** sieht nur Stufen und Ablaufdaten von Personen, die ihren Freigabe-Code geteilt haben (Grundsatz „Profil gehört der Person“).

Im Prototyp schaltet ein Auswahlfeld die Rolle um. Das ist Demo, keine Zugriffskontrolle.

## 4. Datenmodell (lokal, `localStorage`, Schlüssel `em-hub-v1`)
- `profile` {id, displayName, role}
- `achievements[]` {patch, level 1–4, date, source} → daraus `patchStatus()`: Stufe zählt nur lückenlos und nicht abgelaufen (Gültigkeit **24 Monate = Annahme**, je Klinik einstellbar).
- `log[]` Logbuch: `entwurf → angefragt → freigegeben | zurueckgegeben`. Anfrage erst nach Theorie und mentaler Simulation; Freigabe nur durch einen anderen Teacher, mit PIN und vollständiger Checkliste. Stufe 2 eines Patches = alle Skills des Patches freigegeben.
- `entitlements[]` {plan, sim, masters, validUntil, updatesUntil}. Privatkauf bleibt nutzbar, nur Updates laufen ab.
- `team[]` geteilte Codes (nur für die Leitung).
- `migrate()` repariert alte oder kaputte Stände; Export/Import als JSON.

## 5. Datenschutz und Sicherheit
- **Local first:** kein Server, kein Konto, kein Tracking, keine externen Skripte außer Google Fonts (vor dem Pilot lokal einbinden, sonst geht die IP an Google).
- **Keine Patientendaten:** Freitext wird vor dem Speichern auf Geburtsdatum, „geb.“, Namen nach Anrede, lange Nummern und Zimmer/Bett geprüft und dann blockiert. Das ist eine Plausibilitätsprüfung, kein Garant.
- **Freigabe im Prototyp nicht fälschungssicher** (PIN-Hash auf demselben Gerät). Der Skilltraining-Strang hat bereits einen Entwurf mit Teacher-Schlüsselpaar (ECDSA P-256), PIN-geschütztem privatem Schlüssel und Teacher-Zertifikat. Konzept und Prototyp: `Konzept-Skilltraining-Logbuch.md` und `Skilltraining-Logbuch-Prototyp.html` (Projektordner `emergencymasters/skilltraining/`). In der App wird daraus der eigene Bereich „Skills & Logbuch“; der Mechanismus soll `transition('approve')` ersetzen: Der Logbuch-Eintrag trägt dann Signatur und Teacher-Zertifikat, die Leitung prüft offline gegen den Klinik-Schlüssel.
- **Lizenzprüfung nur lokal** (Demo-Schlüssel). Für echten Verkauf: signierte Lizenzdateien (Klinik) bzw. App-Store-Kauf oder Web-Kauf mit Schlüssel (Privat). Ein kleiner Lizenzserver ist dann unvermeidlich; er braucht keine Lerndaten.

## 6. Freischaltung (Stand Geschäftsmodell-Entwurf 0.1, nicht entschieden)
- Klinik: Abteilungslizenz Simulator + Profil, Masters einzeln oder als Bundle, Teacher-Onboarding.
- Privat: Einmalkauf mit 12 Monaten Updates, danach optionales Update-Jahr; Einzel-Master möglich.
- **Keine Pop-up-Werbung** (Tracking, HWG, CME-Produktneutralität, bricht local first). Alternative: Basisversion über Stiftungs-Sponsoring.

## 7. Technischer Weg
1. **Jetzt (dieser Prototyp):** Vanilla JS, ES-Module, kein Build, PWA mit Offline-Cache auf GitHub Pages.
2. **Module einbinden:** Masters als eigene Seiten unter `app/modules/<id>/` ins Repo; jedes Modul meldet Ergebnisse über eine kleine Schnittstelle (`postMessage` bzw. gemeinsames `localStorage`-Ereignis `{patch, level: 1, date, source}`) an den Hub. Ohne diese Schnittstelle bleibt Stufe 1 ein Demo-Knopf.
3. **Signierte Freigabe** aus dem Skilltraining-Strang übernehmen (siehe 5).
4. **Pilot SBK:** Klinik-Fassung (Logo, SOP-Slot, Patch-Auswahl) als Konfigurationsdatei, nicht als Code-Fork.
5. Erst danach: Synchronisation zwischen Geräten (optional, Ende-zu-Ende verschlüsselt) und App-Store-Hülle (z. B. Capacitor), falls der Privatverkauf über Stores laufen soll.

## 8. Offene Entscheidungen für Lars
1. Gültigkeitsdauer der Stufen (Annahme 24 Monate) – einheitlich oder je Patch?
2. Simulator auch in der Privat-Lizenz oder nur Klinik?
3. Masters ins EmergencySim-Repo holen (eine Seite, ein Deploy) oder eigenes Repo `EmergencyMasters` mit EmergencySim als Modul? Empfehlung: eigenes Repo, sobald das erste Master-Modul eingebunden wird; bis dahin reicht `app/` hier.
4. Wer darf Teacher werden, und wer stellt das Teacher-Zertifikat aus (Klinik-Schlüssel bei der Bildungsakademie?)
5. Patch-Arbeitstitel: Inhalt als Hauptbezeichnung, Arbeitstitel klein darüber – so lassen?

## 9. Grenzen des Prototyps
Demo-Inhalte (Tourniquet) sind fachlich nicht geprüft. Stufe 1 und 3 werden per Demo-Knopf gesetzt. Rollen, PIN und Lizenzschlüssel sind nicht sicher. Die Masters außer EmergencySim sind nur als Katalogeinträge vorhanden.
