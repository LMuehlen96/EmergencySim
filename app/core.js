// EmergencyMasters Hub – Kernlogik (ohne DOM, testbar mit node --test)
// Lehr- und Lernsoftware. Keine Patientendaten, keine Entscheidungshilfe für reale Patienten.
// Alles lokal: Profil, Logbuch und Freischaltungen liegen im Browser der Person.
import { emptyReview, cleanReview } from './review.js';

export const APP_VERSION = '0.8.10';
// Testphase: alle eingebauten Module ohne Lizenz nutzbar (für Kollegen-Feedback). Vor Verkauf auf false.
export const PROTOTYPE_OPEN = true;
export const STORAGE_KEY = 'em-hub-v1';
export const DATA_VERSION = 1;

// ---------- Kompetenzstufen (Kompetenz-Framework 0.2) ----------
export const LEVELS = [
  { n: 1, name: 'Starter', proof: 'Lernmodul + Test' },
  { n: 2, name: 'Advanced', proof: 'Skilltraining: Theorie, mentale Simulation, praktische Durchführung mit Teacher (Logbuch)' },
  { n: 3, name: 'Expert', proof: 'Simulationsszenario + Bestätigung' },
  { n: 4, name: 'Teacher', proof: 'eigene Lehre unter Beobachtung' },
];

// Gültigkeit je Stufe in Monaten: ANNAHME (im Framework nicht festgelegt), je Klinik änderbar.
export const DEFAULT_VALIDITY_MONTHS = 24;

// ---------- Patches ----------
// id = Inhalt (stabil), name = sachlicher Patch-Name (vorläufig; endgültige Benennung klärt Lars).
// Die früheren Arbeitstitel der Black Forest Initiative werden nicht mehr verwendet (Lars 17.12.2026).
export const PATCHES = [
  { id: 'basis', name: 'Basis Notaufnahme', color: '#9fb4c4' },
  { id: 'air', name: 'Beatmung & Atemweg', color: '#3ad6f0' },
  { id: 'bga', name: 'BGA & Labor', color: '#f3d03a' },
  { id: 'rea', name: 'Reanimation', color: '#ff5a52' },
  { id: 'cor', name: 'EKG', color: '#3be37a' },
  { id: 'bleed', name: 'Massive Blutung', color: '#e0483e' },
  { id: 'access', name: 'Gefäßzugänge', color: '#6ab7ff' },
  { id: 'flow', name: 'Schock & Kreislauf', color: '#F97366' },
  { id: 'sono', name: 'Sonografie', color: '#7fd4c1' },
  { id: 'triage', name: 'Triage', color: '#d4881c' },
  { id: 'team', name: 'Teamführung & Schockraum', color: '#8fd3a8' },
  { id: 'crm', name: 'Patientensicherheit & CRM', color: '#c9a3ff' },
];
// Capstone (Vorschlag) ohne eigenes Modul – Stufe 3 in mindestens 4 Patches
// plus Leitung einer interprofessionellen Schockraum-Simulation (Bestätigung durch Teacher).
export const SUMMIT = { name: 'Capstone', minPatchesAtLevel3: 4 };
export function summitProgress(achievements, today, validityMonths = DEFAULT_VALIDITY_MONTHS) {
  const n = PATCHES.filter((p) => patchStatus(achievements, p.id, today, validityMonths).level >= 3).length;
  const led = (achievements || []).some((a) => a.patch === 'summit' && a.level === 1);
  return { patchesAtLevel3: n, need: SUMMIT.minPatchesAtLevel3, ledSimulation: led, reached: n >= SUMMIT.minPatchesAtLevel3 && led };
}

// ---------- Module des Kosmos ----------
// status: live | prototyp | konzept | in-arbeit | geplant
// license: free | master | sim
export const MODULES = [
  { id: 'emergencysim', title: 'EmergencySim', sub: 'Physiologie-Simulator Beatmung, Kreislauf, Rhythmus & Stoffwechsel, 6 Fälle in 4 Schweregraden', kind: 'simulator', patches: ['air', 'rea', 'bleed', 'flow', 'bga'], status: 'live', version: '0.21.0', license: 'sim', path: 'modules/emergencysim/index.html' },
  { id: 'master-air', title: 'Master of Air', sub: 'Beatmung verstehen. Lektion 1 fertig: Bewegungsgleichung, Hold-Manöver, Zeitkonstante, Auto-PEEP', kind: 'master', patches: ['air'], status: 'prototyp', license: 'master', path: 'modules/master-air/index.html', level1: 'Abschlusstest mit mindestens 8 von 10 bestanden (Teiltest; Starter „Beatmung & Atemweg“ braucht zusätzlich Master of Airway)' },
  { id: 'master-airway', title: 'Master of Airway', sub: 'Vom Wendl-Tubus bis zur RSI, schwieriger Atemweg. Lektionen 3–5 liegen als Material vor, im Hub noch nicht eingebaut', kind: 'master', patches: ['air'], status: 'in-arbeit', license: 'master' },
  { id: 'bga-trainer', title: 'Master of Blood Gas', sub: 'Blutgasanalyse (bisher BGA-Trainer): Säure-Basen-Rechenübungen mit Fehlererkennung in 5 Lektionen, Querverweise auf Labor, Air und Bleeding', kind: 'master', patches: ['bga'], status: 'prototyp', version: '0.6', license: 'master', path: 'modules/bga-trainer/index.html', level1: 'Abschlusstest: 10 Aufgaben aus Lektion 1–4, mindestens 80 % vollständig richtig' },
  { id: 'labor', title: 'Master of Lab', sub: 'Laborwerte im Notfall (bisher Labor-Modul)', kind: 'master', patches: ['bga'], status: 'prototyp', license: 'master', path: 'modules/labor/index.html' },
  { id: 'master-cor', title: 'Master of Cor', sub: 'EKG aus einem Erregungsmodell, Herz im Thorax', kind: 'master', patches: ['cor'], status: 'prototyp', version: '0.5', license: 'master', path: 'modules/master-cor/index.html', level1: 'Abschlusstest Monitor-Quiz: mindestens 8 der letzten 10 Fälle richtig' },
  { id: 'master-bleed', title: 'Master of Bleeding', sub: 'Blutungskontrolle, Beckengurt, Wundpacking, Gerinnung und Transfusion (Fibrinogen, PPSB, Antagonisierung), Massivtransfusion, Damage Control', kind: 'master', patches: ['bleed'], status: 'prototyp', version: '0.11.2', license: 'master', path: 'modules/master-bleed/index.html', level1: 'alle Wissenstests mindestens 80 %' },
  { id: 'master-access', title: 'Master of Access', sub: 'pVK, i.o., sonogesteuert, arteriell, ZVK – Pilot für den Skill-Pfad', kind: 'master', patches: ['access'], status: 'konzept', license: 'master' },
  { id: 'master-flow', title: 'Master of Flow', sub: 'Schock, Kreislauf, Perfusoren', kind: 'master', patches: ['flow'], status: 'konzept', license: 'master' },
  { id: 'master-resuscitation', title: 'Master of Resuscitation', sub: 'Reanimation als Ablauf und Entscheidung: 10 Lektionen mit Lernseite und Übung, 10 Skill-Karten, TEE-Sondenraum, Kanülierung von Hand, eCPR und Hysterotomie am Modell. Fachlich noch nicht gegengelesen', kind: 'master', patches: ['rea'], status: 'prototyp', version: '0.4.1', license: 'master', path: 'modules/master-resuscitation/index.html', level1: 'Abschlusstest mit mindestens 80 % richtig' },
  { id: 'master-sono', title: 'Master of Sono', sub: 'Notfallsonografie am simulierten Schallraum: 30 Schnitte, 12 Pathologien, 11 Lektionen mit 72 Stationen, 7 Fälle. Anatomie nach BodyParts3D (CC BY 4.0)', kind: 'master', patches: ['sono'], status: 'prototyp', version: '0.6.3', license: 'master', path: 'modules/master-sono/index.html', level1: 'Abschlusstest mit mindestens 80 % richtig' },
  { id: 'master-triage', title: 'Master of Triage', sub: 'Ersteinschätzung und MANV-Sichtung', kind: 'master', patches: ['triage'], status: 'konzept', license: 'master' },
  { id: 'blind-spot', title: 'BLIND SPOT', sub: 'Patientensicherheit und CRM', kind: 'master', patches: ['crm'], status: 'geplant', license: 'master' },
  { id: 'fall-05', host: 'bga-trainer', hostNote: 'Fallübung zu Lektion 3 und 5 (Anionenlücke, Delta-Ratio, Natriumkorrektur)', title: 'Fall 5: Diabetische Ketoazidose mit Intubationsfalle', sub: 'Fallmodul (Lern- und Rechenmodul, keine Simulation): Blood Gas, Airway, Air und Cor an einer Patientin', kind: 'fall', case: 'fall5-dka', patches: ['air', 'bga', 'cor'], status: 'prototyp', version: '0.2', license: 'master', path: 'modules/fall-05/index.html' },
  { id: 'fall-06', host: 'master-cor', hostNote: 'Fallübung zur Rhythmusentscheidung und zum kardialen Lungenödem', title: 'Fall 6: Kardiales Lungenödem bei Tachyarrhythmie', sub: 'Fallmodul (Lern- und Rechenmodul, keine Simulation): Cor, Air, Airway und Blood Gas an einer Patientin', kind: 'fall', case: 'fall6-lungenoedem', patches: ['air', 'bga', 'cor'], status: 'prototyp', version: '0.1', license: 'master', path: 'modules/fall-06/index.html' },
  { id: 'akronymus', title: 'Akronymus Medicus', sub: 'Merkhilfen der Notaufnahme', kind: 'master', patches: ['basis'], status: 'prototyp', license: 'master' },
];

export const STATUS_LABEL = { live: 'online', prototyp: 'Prototyp', konzept: 'Konzept', 'in-arbeit': 'in Arbeit', geplant: 'geplant' };

// ---------- Skilltrainings (Struktur; Inhalte kommen aus dem Arbeitsstrang Skilltraining) ----------
// Phasen: lesen → mentale Simulation → beim Teacher melden → praktische Durchführung → Logbuch-Freigabe
export const SKILL_PHASES = [
  { id: 'read', name: 'Theorie lesen' },
  { id: 'mental', name: 'Mentale Simulation' },
  { id: 'request', name: 'Beim Teacher melden' },
  { id: 'practical', name: 'Praktisch durchführen' },
  { id: 'signed', name: 'Im Logbuch freigegeben' },
];

export const SKILLS = [
  // Bleeding-Skills: Inhalte aus dem Master-of-Bleeding-Strang (bleed-skills.json, Stand 17.12.2026)
  {"id": "tourniquet", "patch": "bleed", "title": "Tourniquet an der Extremität", "theory": ["Wozu: lebensbedrohliche Blutung an der Extremität stoppen.", "Stufenschema der S3 (Empf. 1.1.5, Grad A): manuelle Kompression, dann Kompressionsverband, gegebenenfalls mit Hämostyptikum, dann Tourniquet.", "Wann ja: lebensbedrohliche Extremitätenblutung, Amputation, nicht anders kontrollierbare Blutung, mehrere Verletzte (S3 Empf. 1.1.9, Grad A).", "Wann nein: junktionale Blutung in Leiste, Achsel oder am Hals. Dort wird gepackt und komprimiert.", "Ablauf: Blutung erkennen und ansagen, Tourniquet oberhalb der Wunde nach Hausstandard, festziehen bis die Blutung steht, Zeit notieren, Erfolg prüfen an Blutung und distalem Puls, bei Versagen nachziehen und dann ein zweites Tourniquet proximal, Analgesie.", "Typische Fehler: zu locker angelegt, wodurch die venöse Stauung die Blutung verstärkt; Anlagezeit nicht dokumentiert; ein unter der Kleidung liegendes Tourniquet übersehen."], "mental": ["Du kommst in den Schockraum. Der Patient liegt auf der Trage, der rechte Unterschenkel ist unterhalb des Knies verletzt, hellrotes Blut spritzt.", "Du sagst laut an: lebensbedrohliche Blutung rechtes Bein, Tourniquet. Du greifst danach.", "Du legst es oberhalb der Wunde an, so wie es euer Hausstandard vorsieht. Du spürst den Gurt und ziehst ihn straff.", "Du drehst den Knebel, bis die Blutung steht. Der Patient schreit vor Schmerz. Du drehst weiter, bis kein Blut mehr fließt.", "Halt an: die Blutung läuft weiter. Was tust du? Nachziehen, dann ein zweites Tourniquet direkt proximal.", "Die Blutung steht. Du fixierst den Knebel und sagst die Uhrzeit laut an. Jemand notiert sie sichtbar.", "Du prüfst: kein Puls distal, keine Blutung. Du sprichst Analgesie an und übergibst an die Teamleitung."], "checklist": [{"id": "c1", "t": "Indikation benannt und angesagt", "crit": false}, {"id": "c2", "t": "Anlage proximal der Blutung nach Hausstandard", "crit": true}, {"id": "c3", "t": "Festgezogen bis zum Blutungsstopp", "crit": true}, {"id": "c4", "t": "Anlagezeit notiert", "crit": false}, {"id": "c5", "t": "Erfolgskontrolle: Blutung und distaler Puls", "crit": false}, {"id": "c6", "t": "Vorgehen bei Versagen erklärt: nachziehen, zweites Tourniquet", "crit": false}, {"id": "c7", "t": "Analgesie angesprochen", "crit": false}], "demo": true},
  {"id": "pelvic", "patch": "bleed", "title": "Beckengurt anlegen", "theory": ["Wozu: das Beckenvolumen verkleinern und die Fraktur ruhigstellen, damit die Tamponade im Becken halten kann.", "Wann ja: Hinweis auf eine Beckenverletzung und hämodynamische Instabilität (S3 Empf. 1.1.4, GPP).", "Das Becken wird klinisch untersucht, aber nicht wiederholt aufgefedert. Jede Manipulation kann ein Gerinnsel lösen (S3 Empf. 1.1.2 und 1.1.3).", "Ablauf: Verdacht ansagen, Taschen leeren und harte Gegenstände entfernen, Gurt auf Höhe der Trochanteren einziehen und nicht über dem Beckenkamm, Beine leicht innenrotieren und fixieren, straff schließen nach Herstellerangabe, Kreislauf reevaluieren, Lage dokumentieren und bei jeder Umlagerung erneut prüfen.", "Der entscheidende Fehler ist die zu hohe Lage. In einer Auswertung von 172 Röntgenbildern lag der Gurt nur bei der Hälfte auf Trochanterhöhe und bei 39 Prozent zu hoch; bei Open-Book-Verletzungen war die Symphysendiastase bei zu hoher Lage im Mittel 22 Millimeter größer, also das 2,8-Fache (Bonner 2011, doi:10.1302/0301-620X.93B11.27023).", "Weitere Fehler: Gurt über dicker Kleidung, Beine nicht fixiert, Lage nach dem Umlagern nicht erneut kontrolliert.", "Danach: bleibt der Kreislauf instabil, folgt die Eskalation mit Packing, endovaskulär oder chirurgisch (S3 Empf. 2.9.4 und 2.9.5)."], "mental": ["Sturz aus sechs Metern Höhe. Der Patient ist blass, Puls 130, Blutdruck 85 systolisch. Du tastest das Becken einmal vorsichtig, es federt.", "Du sagst laut an: Verdacht auf instabiles Becken, hämodynamisch instabil, Beckengurt.", "Du greifst den Gurt. Bevor du ihn einziehst, suchst du mit der Hand die Trochanteren. Du spürst sie seitlich unter deinen Fingern.", "Du schiebst den Gurt so, dass er genau über den Trochanteren liegt, nicht über dem Beckenkamm, den du darüber fühlst. Das ist der Moment, an dem es in der Hälfte der Fälle schiefgeht.", "Du rotierst die Beine leicht nach innen und lässt sie so fixieren.", "Du ziehst den Gurt nach Herstellerangabe straff. Du hörst oder spürst den Verschluss.", "Du schaust auf den Monitor und sagst den Kreislauf laut an. Du dokumentierst die Lage des Gurts.", "Halt an: der Patient wird gleich umgelagert. Was prüfst du danach? Ob der Gurt noch auf Trochanterhöhe sitzt."], "checklist": [{"id": "c1", "t": "Indikation benannt: Beckenverletzung und Instabilität", "crit": false}, {"id": "c2", "t": "Becken nicht wiederholt manipuliert", "crit": true}, {"id": "c3", "t": "Trochanteren getastet, Gurt auf dieser Höhe platziert", "crit": true}, {"id": "c4", "t": "Beine innenrotiert und fixiert", "crit": false}, {"id": "c5", "t": "Straff geschlossen nach Herstellerangabe", "crit": true}, {"id": "c6", "t": "Kreislauf reevaluiert und angesagt", "crit": false}, {"id": "c7", "t": "Lage dokumentiert, Kontrolle nach Umlagerung benannt", "crit": false}, {"id": "c8", "t": "Eskalation bei Persistenz benannt", "crit": false}], "demo": true},
  {"id": "packing", "patch": "bleed", "title": "Wound Packing und Druckverband", "theory": ["Wozu: Blutung dort kontrollieren, wo kein Tourniquet angelegt werden kann, also junktional in Leiste, Achsel, am Hals und am Rumpfübergang.", "Stufenschema (S3 Empf. 1.1.5, Grad A): manuelle Kompression, dann Kompressionsverband gegebenenfalls mit Hämostyptikum, dann Tourniquet. Bei Stichwunden ab drei Zentimetern nennt die S3 ausdrücklich eine Chitosan-Tamponade (Empf. 1.1.11, Grad A).", "Ablauf: Blutungsquelle freilegen, mit zwei Fingern direkt auf die blutende Stelle drücken und den Druck halten, die Wundhöhle von der Quelle aus fest ausstopfen Lage für Lage statt locker aufzulegen, den Druck ununterbrochen halten ohne nachzuschauen, straffen Verband darüber, Erfolg prüfen, bei Durchbluten den Verband nicht abnehmen sondern eine zweite Lage darüber legen und weiter komprimieren.", "Typische Fehler: zu früh nachschauen, Material locker aufgelegt statt in die Tiefe gestopft, Druck auf die Hautöffnung statt auf die Quelle, Verband abgenommen statt ergänzt.", "Was die Evidenz hergibt: für Hämostyptika gibt es im zivilen Bereich keine randomisierte Wirksamkeitsstudie. Eine militärische Fallserie berichtet elf von vierzehn erfolgreichen Anwendungen, die Versager betrafen schwere Gefäß- und Weichteilverletzungen (Ran 2010, doi:10.1017/s1049023x00008797). Packing ersetzt keine chirurgische Blutstillung, es kauft Zeit.", "Abgrenzung: das präperitoneale Packing im Becken ist ein chirurgischer Eingriff und nicht Teil dieses Skills."], "mental": ["Stichverletzung in der linken Leiste. Dunkles und hellrotes Blut quillt, ein Tourniquet kannst du hier nicht anlegen.", "Du sagst an: junktionale Blutung links inguinal, ich packe. Du schneidest die Kleidung weg und siehst die Wunde.", "Du drückst mit zwei Fingern direkt in die Wunde, auf die Quelle. Der Blutfluss wird weniger. Du spürst den Puls gegen deine Finger.", "Mit der anderen Hand nimmst du das Hämostyptikum und stopfst es von der Quelle aus in die Tiefe, Lage für Lage, fest, bis die Wundhöhle voll ist.", "Jetzt drückst du mit der flachen Hand und hältst. Du schaust nicht zwischendurch nach. Das fühlt sich lang an.", "Du legst einen straffen Verband darüber und prüfst: keine frische Blutung durch den Verband.", "Halt an: zehn Minuten später durchblutet der Verband. Was tust du? Nicht abnehmen, zweite Lage darüber, weiter komprimieren und die chirurgische Blutstillung beschleunigen."], "checklist": [{"id": "c1", "t": "Junktionale Blutung erkannt und angesagt", "crit": false}, {"id": "c2", "t": "Wunde freigelegt", "crit": false}, {"id": "c3", "t": "Direkter Druck auf die Quelle, nicht nur auf die Haut", "crit": true}, {"id": "c4", "t": "Wundhöhle von der Tiefe aus fest ausgestopft", "crit": true}, {"id": "c5", "t": "Druck ununterbrochen ohne Nachschauen gehalten", "crit": true}, {"id": "c6", "t": "Straffer Verband angelegt", "crit": false}, {"id": "c7", "t": "Erfolgskontrolle durchgeführt", "crit": false}, {"id": "c8", "t": "Vorgehen bei Durchbluten erklärt", "crit": false}, {"id": "c9", "t": "Grenze benannt: ersetzt keine chirurgische Blutstillung", "crit": false}], "demo": true},
  { id: 'ekg-12', patch: 'cor', title: '12-Kanal-EKG korrekt anlegen', theory: [], mental: [], checklist: [], note: 'Vorschlag aus Master of Cor (Lektion „Ableitungen sind Blickwinkel“), Inhalt folgt' },
  { id: 'tcp-vorbereiten', patch: 'cor', title: 'Transkutanes Pacing vorbereiten', theory: [], mental: [], checklist: [], note: 'Vorschlag aus Master of Cor (Station Pacing), Inhalt folgt' },
  { id: 'wendl', patch: 'air', title: 'Wendl-Tubus einlegen', theory: [], mental: [], checklist: [], note: 'Inhalt im Skilltraining-Prototyp (Entwurf 0.1)' },
  { id: 'bmv', patch: 'air', title: 'Beutel-Masken-Beatmung', theory: [], mental: [], checklist: [] },
  { id: 'pvk', patch: 'access', title: 'Peripherer Venenzugang', theory: [], mental: [], checklist: [] },
  { id: 'io', patch: 'access', title: 'Intraossärer Zugang', theory: [], mental: [], checklist: [] },
  { id: 'perfusor', patch: 'flow', title: 'Perfusor aufziehen und programmieren', theory: [], mental: [], checklist: [] },
  {"id": "thoraxkompression", "patch": "rea", "title": "Thoraxkompression mit Feedback", "theory": ["Untere Hälfte des Brustbeins, 5 bis höchstens 6 cm, 100 bis 120 pro Minute, volle Entlastung (ERC 2025 BLS, S. 4).", "Im Bett bleiben und tiefer drücken (BLS, S. 4).", "Zwei Minuten als Prüfdauer entsprechen einem ALS-Zyklus (Projektfestlegung).", "Freigabe nur für die Übung am Phantom, nicht für den Einsatz am Patienten."], "mental": ["Hände auf die untere Hälfte des Brustbeins, Arme gestreckt.", "Der Takt läuft im Kopf mit, nach jedem Druck ganz loslassen.", "Nach zwei Minuten: Wechsel ansagen, ohne Lücke übergeben."], "checklist": [{"id": "c1", "t": "Stillstand erkannt und Hilfe gerufen", "crit": true}, {"id": "c2", "t": "Druckpunkt untere Hälfte des Brustbeins", "crit": true}, {"id": "c3", "t": "Tiefe 5 bis 6 cm laut Feedback", "crit": true}, {"id": "c4", "t": "Frequenz 100 bis 120 pro Minute", "crit": false}, {"id": "c5", "t": "Volle Entlastung", "crit": false}, {"id": "c6", "t": "Wechsel ohne vermeidbare Pause", "crit": false}]},
  {"id": "defibrillation-team", "patch": "rea", "title": "Defibrillation im Team", "theory": ["Rhythmus in höchstens 5 Sekunden erkennen, Pause für den Schock unter 5 Sekunden (ERC 2025 ALS, S. 3, 6, 7).", "Während des Ladens komprimieren, Sauerstoff mindestens 1 m entfernen (ALS, S. 7).", "Seitliche Elektrode unterhalb der Achsel in der mittleren Axillarlinie (ALS, S. 7).", "Freigabe nur für die Übung am Phantom, nicht für den Einsatz am Patienten."], "mental": ["Elektroden kleben, während gedrückt wird.", "Laden ansagen, Kompression läuft.", "Alle weg, Sauerstoff weg, Schock, sofort weiterdrücken."], "checklist": [{"id": "c1", "t": "Elektroden richtig platziert", "crit": false}, {"id": "c2", "t": "Kompression läuft beim Laden", "crit": false}, {"id": "c3", "t": "Sauerstoff entfernt", "crit": true}, {"id": "c4", "t": "Freigabe laut und mit Blick auf alle geprüft", "crit": true}, {"id": "c5", "t": "Pause für den Schock unter 5 Sekunden", "crit": false}, {"id": "c6", "t": "Kompression sofort fortgesetzt", "crit": true}]},
  {"id": "atemweg-unter-kompression", "patch": "rea", "title": "Atemweg unter laufender Kompression", "theory": ["Atemweg stufenweise nach Können steigern (ERC 2025 ALS, S. 8).", "Lage nur mit anhaltender etCO2-Kurve bestätigen (ALS, S. 8).", "Mit gesichertem Atemweg 10 Beatmungen pro Minute ohne Pause (ALS, S. 8).", "Die Technik selbst gehört zum Master of Airway.", "Freigabe nur für die Übung am Phantom, nicht für den Einsatz am Patienten."], "mental": ["Maske zu zweit, dichter Sitz, 30 zu 2.", "Atemwegshilfe vorbereiten, Kapnografie anschließen, dann einführen.", "Kurve ansehen: Bleibt sie über mehrere Atemzüge?"], "checklist": [{"id": "c1", "t": "Maskenbeatmung zu zweit mit Thoraxhebung", "crit": false}, {"id": "c2", "t": "Kapnografie vor dem Einführen angeschlossen", "crit": false}, {"id": "c3", "t": "Keine Pause über 5 Sekunden", "crit": true}, {"id": "c4", "t": "Lage mit anhaltender Kurve bestätigt", "crit": true}, {"id": "c5", "t": "Bei fehlender Kurve sofort entfernt", "crit": true}, {"id": "c6", "t": "Beatmung 10 pro Minute", "crit": false}]},
  {"id": "ursachensuche-team", "patch": "rea", "title": "Ursachensuche laut im Team", "theory": ["4 H und 4 T gezielt nach Vorgeschichte prüfen (ERC 2025 Special Circumstances, S. 4).", "Behandlung der Ursache darf die Kompression kurz unterbrechen, wenn nötig (S. 4).", "Lautes Denken im Team ist eine Lehrannahme.", "Freigabe nur für die Übung am Phantom, nicht für den Einsatz am Patienten."], "mental": ["Was passt zur Geschichte? Nenne zwei Ursachen laut.", "Welcher Befund entscheidet zwischen ihnen?", "Wer behandelt, wer prüft weiter?"], "checklist": [{"id": "c1", "t": "Alle acht Ursachen laut geprüft", "crit": false}, {"id": "c2", "t": "Wahrscheinlichste Ursache begründet", "crit": false}, {"id": "c3", "t": "Behandlung der Ursache begonnen", "crit": true}, {"id": "c4", "t": "Kompression nur mit Grund unterbrochen", "crit": true}, {"id": "c5", "t": "Team nach weiteren Ideen gefragt", "crit": false}]},
  {"id": "teamleitung-megacode", "patch": "rea", "title": "Teamleitung im Megacode", "theory": ["Unklare Rollen, auch bei der Leitung, führen zu Fehlern (ERC 2025 ALS, S. 15).", "Nachbesprechung mit Daten der Reanimation (ALS, S. 6).", "Angehörigen die Anwesenheit anbieten (ERC 2025 Executive Summary, S. 69).", "Ablauf der Zusammenfassungen: Lehrannahme.", "Freigabe nur für die Übung am Phantom, nicht für den Einsatz am Patienten."], "mental": ["Rollen verteilen, bevor du etwas anderes tust.", "Nach jedem Zyklus: Rhythmus, Ursache, nächster Schritt.", "Nach drei Schocks oder zehn Minuten: refraktär? Wen rufst du?"], "checklist": [{"id": "c1", "t": "Rollen laut verteilt", "crit": false}, {"id": "c2", "t": "Hände frei oder Leitung übergeben", "crit": false}, {"id": "c3", "t": "Schockbaren und nicht schockbaren Rhythmus richtig geführt", "crit": true}, {"id": "c4", "t": "Reversible Ursachen angesprochen", "crit": true}, {"id": "c5", "t": "Refraktären Stillstand erkannt und benannt", "crit": true}, {"id": "c6", "t": "Ansagen mit Rückmeldung", "crit": false}, {"id": "c7", "t": "Nachbesprechung geleitet", "crit": false}]},
  {"id": "uebergabe-nach-rosc", "patch": "rea", "title": "Strukturierte Übergabe nach ROSC", "theory": ["Ziele: SpO2 94 bis 98 %, pCO2 35 bis 45 mmHg, MAP mindestens 60 bis 65 mmHg, höchstens 37,5 °C (ERC 2025 Executive Summary, S. 33 bis 36).", "Aufbau der Übergabe: Lehrannahme, der Hausstandard geht vor.", "Freigabe nur für die Übung am Phantom, nicht für den Einsatz am Patienten."], "mental": ["Vor dem Transport: Atemweg, Kreislauf, Zugänge, Defibrillator am Patienten.", "Übergabe in einem Satz: Wer, wann, welcher Rhythmus, wie lange, vermutete Ursache.", "Was ist noch offen? Wer spricht mit den Angehörigen?"], "checklist": [{"id": "c1", "t": "Zeit ohne Hilfe und Dauer der Reanimation genannt", "crit": false}, {"id": "c2", "t": "Ersten Rhythmus, Schocks und Medikamente genannt", "crit": false}, {"id": "c3", "t": "Vermutete Ursache und offene Diagnostik genannt", "crit": false}, {"id": "c4", "t": "Aktuelle Werte und Ziele genannt", "crit": true}, {"id": "c5", "t": "Laufende Infusionen genannt", "crit": true}, {"id": "c6", "t": "Rückfragen zugelassen", "crit": false}]},
  {"id": "sono-ohne-pause", "patch": "rea", "title": "Ultraschall in der Reanimation ohne Zusatzpause", "theory": ["Wozu: behandelbare Ursachen finden, ohne die Kompression länger zu unterbrechen (ERC 2025 ALS, doi:10.1016/j.resuscitation.2025.110769, S. 9).", "Grenze: Ein weiter rechter Ventrikel allein beweist keine Lungenembolie, fehlende Kontraktion allein beendet keine Reanimation (ERC 2025 ALS, doi:10.1016/j.resuscitation.2025.110769, S. 9).", "Ablauf: Frage nennen, Schallkopf vor der geplanten Rhythmuskontrolle anlegen, Clip aufnehmen, Bild erst nach Wiederbeginn der Kompression auswerten (Schallkopf vorher anlegen: ERC 2025 ALS, S. 34; Rest Lehrannahme).", "Nachweis nur für Indikation, Ablauf und Übung am Modell. Keine Freigabe für den Eingriff am Patienten."], "mental": ["Du kündigst an, was du wissen willst.", "Der Schallkopf liegt, bevor die Pause beginnt. Eine Person zählt laut.", "Halt an: Das Bild ist schlecht, die Zeit ist um. Was tust du? Kompression läuft weiter, neuer Versuch erst in der nächsten geplanten Pause."], "checklist": [{"id": "c1", "t": "Frage vor der Aufnahme genannt", "crit": false}, {"id": "c2", "t": "Schallkopf vor der Pause angelegt", "crit": false}, {"id": "c3", "t": "Nur geplante Rhythmuspause genutzt", "crit": true}, {"id": "c4", "t": "Kompression startet ohne Warten auf das Bild", "crit": true}, {"id": "c5", "t": "Auswertung am gespeicherten Clip", "crit": false}, {"id": "c6", "t": "Befund mit Unsicherheit angesagt", "crit": false}]},
  {"id": "ecpr-ruf", "patch": "rea", "title": "eCPR früh rufen und übergeben", "theory": ["Refraktär: drei erfolglose Defibrillationen in Folge oder 10 Minuten Reanimation bei nicht schockbarem Rhythmus (ERC 2025 ALS, doi:10.1016/j.resuscitation.2025.110769, S. 36).", "Kriterien unterscheiden sich je Zentrum. Die örtliche Vorgabe gilt (ERC 2025 ALS, doi:10.1016/j.resuscitation.2025.110769, S. 35).", "Der Ruf ersetzt keine Maßnahme: ALS läuft unverändert weiter.", "Nachweis nur für Indikation, Ablauf und Übung am Modell. Keine Freigabe für den Eingriff am Patienten."], "mental": ["Der dritte Schock bleibt ohne Erfolg. Du schaust auf die Uhr.", "Du nennst Alter, beobachtet oder nicht, Beginn der Reanimation, Rhythmus und vermutete Ursache.", "Halt an: Es gibt kein Zentrum in Reichweite. Was tust du? Konventionell weiter und Ursachen behandeln."], "checklist": [{"id": "c1", "t": "Refraktären Stillstand rechtzeitig erkannt", "crit": true}, {"id": "c2", "t": "Örtliche Kriterien geprüft", "crit": false}, {"id": "c3", "t": "Ruf abgesetzt, bevor weitere Maßnahmen ausgeschöpft sind", "crit": true}, {"id": "c4", "t": "Zeitpunkt des Stillstands und No-Flow genannt", "crit": false}, {"id": "c5", "t": "Rhythmus, vermutete Ursache und Begleiterkrankungen genannt", "crit": false}, {"id": "c6", "t": "ALS läuft ohne Unterbrechung weiter", "crit": true}]},
  {"id": "ecmo-kanuelierung-modell", "patch": "rea", "title": "VA-ECMO-Kanülierung am Modell", "theory": ["Rolle vorab festlegen: operierend oder assistierend. Die Voraussetzung Sonopunktion gilt nur für die operierende Rolle (Projektfestlegung).", "Reihenfolge: Rollen trennen, vorbereiten, Gefäße punktieren, Drähte kontrollieren, aufdehnen, Kanülen einführen, luftfrei verbinden und starten, Lage prüfen (ELSO 2021, doi:10.1097/MAT.0000000000001344).", "Vor dem Aufdehnen beide Drähte darstellen: V. cava inferior und Aorta (ELSO 2021, doi:10.1097/MAT.0000000000001344).", "Fluss über 20 Sekunden auf 3 bis 4 l/min steigern. Kompression erst ab mindestens 3 l/min beenden (ELSO 2021, doi:10.1097/MAT.0000000000001344).", "Sicherheit: Bei liegenden Drähten besteht Stromgefahr durch Defibrillation. Kein Adrenalin-Bolus unmittelbar vor dem Start (ELSO 2021, doi:10.1097/MAT.0000000000001344).", "Komplikationen: Blutung und Gefäßverletzung sind häufig, zusammen 37 Prozent in einem Register mit 68 Fällen (Nguyen 2020, doi:10.1016/j.resuscitation.2020.09.035).", "Nachweis nur für Indikation, Ablauf und Übung am Modell. Keine Freigabe für den Eingriff am Patienten."], "mental": ["Jemand anderes leitet die Reanimation. Du stehst steril an der Leiste.", "Du siehst Arterie und Vene nebeneinander, dann die Nadelspitze im Gefäß.", "Der Draht gleitet ohne Widerstand. Du wartest, bis beide Drähte bestätigt sind.", "Du dehnst auf und prüfst jedes Mal, ob der Draht frei läuft.", "Halt an: Der Draht lässt sich nicht mehr bewegen. Was tust du? Nicht weiter vorschieben, Lage prüfen, notfalls neu beginnen."], "checklist": [{"id": "c1", "t": "Rollen getrennt, Reanimationsleitung kanüliert nicht", "crit": false}, {"id": "c2", "t": "Steril vorbereitet, Kompression läuft weiter", "crit": true}, {"id": "c3", "t": "Arterie und Vene im Ultraschall sicher unterschieden", "crit": true}, {"id": "c4", "t": "Nadelspitze beim Punktieren sichtbar", "crit": false}, {"id": "c5", "t": "Beide Drähte vor dem Aufdehnen bestätigt", "crit": true}, {"id": "c6", "t": "Draht vor jedem Dilatator frei beweglich", "crit": true}, {"id": "c7", "t": "Kanülengröße begründet gewählt", "crit": false}, {"id": "c8", "t": "System luftfrei verbunden", "crit": true}, {"id": "c9", "t": "Drehzahl erhöht, bevor die letzte Klemme öffnet", "crit": true}, {"id": "c10", "t": "Kompression erst ab mindestens 3 l/min beendet", "crit": true}, {"id": "c11", "t": "Lage geprüft, Kanülen gesichert, Beinperfusion angesprochen", "crit": false}]},
  {"id": "hysterotomie-modell", "patch": "rea", "title": "Hysterotomie unter Reanimation am Modell", "theory": ["Wann: über 20 Schwangerschaftswochen oder Fundus oberhalb des Nabels (ERC 2025 Special Circumstances, doi:10.1016/j.resuscitation.2025.110753, S. 47).", "Sofort vorbereiten, so bald wie möglich vor Ort durchführen. Es gibt keine Minute, ab der es zu spät ist (ERC 2025 Special Circumstances, doi:10.1016/j.resuscitation.2025.110753, S. 15 und 46).", "Material: mindestens ein Skalpell und drei Nabelklemmen auf jedem Reanimationswagen (ERC 2025 Special Circumstances, doi:10.1016/j.resuscitation.2025.110753, S. 49).", "Technik am Modell: Längsschnitt in der Mittellinie, Uterus längs eröffnen, Blase schonen (Agbonghae 2025, doi:10.1186/s41077-025-00347-1).", "Nachweis nur für Indikation, Ablauf und Übung am Modell. Keine Freigabe für den Eingriff am Patienten."], "mental": ["Der Fundus steht über dem Nabel. Du sagst laut: Schwangere im Kreislaufstillstand.", "Eine Person zieht den Uterus nach links, eine komprimiert, eine öffnet das Set.", "Du eröffnest den Bauch, dann den Uterus. Das Kind geht an ein eigenes Team.", "Halt an: Jemand will in den OP fahren. Was sagst du? Wir bleiben hier."], "checklist": [{"id": "c1", "t": "Schwangerschaft erkannt und laut angesagt", "crit": true}, {"id": "c2", "t": "Geburtshilfe, Anästhesie, Intensivmedizin und Neonatologie gerufen", "crit": true}, {"id": "c3", "t": "Uterus durchgehend manuell nach links verlagert", "crit": true}, {"id": "c4", "t": "Kompression läuft während des Eingriffs weiter", "crit": true}, {"id": "c5", "t": "Am Ort des Stillstands begonnen", "crit": true}, {"id": "c6", "t": "Längsschnitt, Uterus eröffnet, Blase geschont", "crit": false}, {"id": "c7", "t": "Kind an eigenes Team übergeben", "crit": false}, {"id": "c8", "t": "Vorbereitung auf schwere Blutung angesagt", "crit": false}]},
  { id: 'efast', patch: 'sono', title: 'eFAST', theory: [], mental: [], checklist: [] },
  { id: 'fokus-echo', patch: 'sono', title: 'Fokussierte Echokardiografie', theory: [], mental: [], checklist: [] },
  { id: 'abdomen-sono', patch: 'sono', title: 'Abdomensonografie im Notfall', theory: [], mental: [], checklist: [] },
  { id: 'weichteil-sono', patch: 'sono', title: 'Weichteil- und Hautinfektsonografie', theory: [], mental: [], checklist: [] },
  { id: 'augen-sono', patch: 'sono', title: 'Augensonografie', theory: [], mental: [], checklist: [] },
  { id: 'gelenk-sono', patch: 'sono', title: 'Gelenksonografie (Schulter, Sprunggelenk)', theory: [], mental: [], checklist: [] },
];

// Fallbeispiele (verknüpfen Masters mit dem Simulator)
export const CASES = [
  { id: 'sepsis_ards', title: 'Sepsis mit ARDS', patches: ['air', 'bga', 'flow'], where: 'emergencysim', sim: true },
  { id: 'copd_hypercapnia', title: 'COPD-Exazerbation mit Hyperkapnie', patches: ['air', 'bga'], where: 'emergencysim', sim: true },
  { id: 'polytrauma_shock', title: 'Polytrauma mit hämorrhagischem Schock', patches: ['bleed', 'access', 'flow'], where: 'emergencysim', sim: true },
  { id: 'vf_acs', title: 'Kammerflimmern bei ACS', patches: ['rea', 'cor'], where: 'emergencysim', sim: true },
  // Fall 5 hat zwei Zugaenge (Simulation und Lernmodul) und steht deshalb auf EINER Karte:
  // gleiches `group`. Beide Eintraege bleiben einzeln bestehen, weil die Ergebnisse unter
  // verschiedenen Ids gemeldet werden (em-sim bzw. em-case) und im Logbuch so auftauchen.
  { id: 'dka_intubationsfalle', group: 'fall5', title: 'Fall 5: Diabetische Ketoazidose mit Intubationsfalle', patches: ['air', 'bga', 'flow'], where: 'emergencysim', sim: true },
  { id: 'fall5-dka', group: 'fall5', title: 'Fall 5: Ketoazidose – Lernmodul (Rechenwege und Quellen)', patches: ['air', 'bga', 'cor'], where: 'modul', module: 'fall-05' },
  { id: 'lungenoedem_tachyarrhythmie', group: 'fall6', title: 'Fall 6: Kardiales Lungenödem bei Tachyarrhythmie', patches: ['air', 'cor', 'bga'], where: 'emergencysim', sim: true },
  { id: 'fall6-lungenoedem', group: 'fall6', title: 'Fall 6: Lungenödem – Lernmodul (Rechenwege und Quellen)', patches: ['air', 'bga', 'cor'], where: 'modul', module: 'fall-06' },
];

// ---------- Freischaltung ----------
// Preise sind bewusst offen (Arbeitsstrang Abo-Modell). Hier nur, was welcher Plan freischaltet.
// Preisvorschläge aus dem Geschäftsmodell-Entwurf 0.1 (nicht entschieden, nicht validiert).
export const PLANS = {
  free: { label: 'Basis kostenlos', note: 'Stufe-1-Inhalte zum Kennenlernen; Idee: über Stiftungs-Sponsoring finanziert', price: '0 €' },
  private: { label: 'Privat', note: 'Einmalkauf inkl. 12 Monate Updates; danach optionales Update-Jahr ohne Auto-Verlängerung. Gekauftes bleibt nutzbar.', price: 'Vorschlag 59 € + 19 €/Update-Jahr; Einzel-Master 19 €' },
  clinic: { label: 'Klinik-Abo', note: 'Abteilungslizenz Simulator + Profil, Masters einzeln oder als Bundle, Onboarding der Teacher', price: 'Vorschlag ab 3.900 €/Jahr; Master-Add-on 900 €, Bundle 2.900 €' },
};

// Entitlement: { plan, masters: [moduleIds] | 'all', sim: bool, validUntil: 'YYYY-MM-DD' | null, source }
export function canAccess(module, entitlements, today, open = PROTOTYPE_OPEN) {
  if (!module) return { ok: false, reason: 'unbekanntes Modul' };
  if (!['live', 'prototyp'].includes(module.status)) return { ok: false, reason: 'noch nicht verfügbar' };
  if (module.license === 'free') return { ok: true };
  if (open) return { ok: true, via: 'test' };
  for (const e of entitlements || []) {
    if (e.validUntil && e.validUntil < today) continue;
    if (module.license === 'sim' && e.sim) return { ok: true, via: e.plan };
    if (module.license === 'master' && (e.masters === 'all' || (e.masters || []).includes(module.id))) return { ok: true, via: e.plan };
  }
  return { ok: false, reason: module.license === 'sim' ? 'Simulator: Klinik-Abo oder Privat-Lizenz' : 'Master nicht freigeschaltet', locked: true };
}

// Demo-Schlüssel. ACHTUNG: rein lokale Prüfung, kein Kopierschutz. Echte Lizenzen brauchen einen
// Server, der signierte Lizenzen ausstellt (siehe docs/APP-ARCHITEKTUR.md).
export const DEMO_KEYS = {
  'DEMO-KLINIK': { plan: 'clinic', sim: true, masters: ['bga-trainer', 'master-cor'], months: 12 },
  'DEMO-PRIVAT': { plan: 'private', sim: true, masters: 'all', months: null, updateMonths: 12 },
  'DEMO-BGA': { plan: 'private', sim: false, masters: ['bga-trainer'], months: null, updateMonths: 12 },
};

export function redeemKey(key, today) {
  const k = String(key || '').trim().toUpperCase();
  const d = DEMO_KEYS[k];
  if (!d) return null;
  return { plan: d.plan, sim: d.sim, masters: d.masters, validUntil: d.months ? addMonths(today, d.months) : null, updatesUntil: d.updateMonths ? addMonths(today, d.updateMonths) : null, source: k };
}

// ---------- Datumshilfen (lokale Kalendertage als 'YYYY-MM-DD') ----------
export function localDate(d = new Date()) {
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function addMonths(iso, months) {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(y, m - 1 + months, 1);
  const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
  t.setDate(Math.min(d, last));
  return localDate(t);
}

// ---------- Kompetenzstand je Patch ----------
// achievements: [{ patch, level, date, source, ref?, confirmedBy? }]
// Eine Stufe zählt, wenn sie nicht abgelaufen ist UND alle niedrigeren Stufen zählen.
export function patchStatus(achievements, patchId, today, validityMonths = DEFAULT_VALIDITY_MONTHS) {
  const levels = LEVELS.map((L) => {
    const recs = (achievements || []).filter((a) => a.patch === patchId && a.level === L.n).sort((a, b) => (a.date < b.date ? 1 : -1));
    const latest = recs[0];
    if (!latest) return { n: L.n, state: 'offen' };
    const expires = addMonths(latest.date, validityMonths);
    return { n: L.n, state: expires < today ? 'abgelaufen' : 'erreicht', date: latest.date, expires, source: latest.source };
  });
  let level = 0;
  for (const l of levels) {
    if (l.state === 'erreicht') level = l.n; else break;
  }
  levels.forEach((l) => { if (l.state === 'erreicht' && l.n > level) l.state = 'wartet'; });
  return { patch: patchId, level, levels };
}

// ---------- Logbuch ----------
// Status: entwurf → angefragt → freigegeben | zurueckgegeben (→ angefragt)
// Freigabe = signierter Eintrag des Teachers (trust.js), den die lernende Person importiert.
export const LOG_STATES = { entwurf: 'Entwurf', angefragt: 'beim Teacher angefragt', freigegeben: 'freigegeben (signiert)', zurueckgegeben: 'nicht bestanden – erneut üben' };

export function newLogEntry(skillId, today, id) {
  return { id, skillId, created: today, state: 'entwurf', read: false, mental: false, selfRating: null, note: '', history: [{ at: today, what: 'angelegt' }] };
}

export function transition(entry, action, ctx = {}) {
  const e = structuredClone(entry);
  const at = ctx.today;
  const fail = (msg) => { throw new Error(msg); };
  switch (action) {
    case 'read': e.read = true; e.history.push({ at, what: 'Theorie gelesen' }); break;
    case 'mental':
      if (!e.read) fail('Erst die Theorie lesen.');
      e.mental = true; e.mentalAt = at; e.selfRating = ctx.selfRating ?? null; e.history.push({ at, what: 'mentale Simulation abgeschlossen' }); break;
    case 'request':
      if (!['entwurf', 'zurueckgegeben'].includes(e.state)) fail('Nur Entwürfe können angefragt werden.');
      if (!e.read || !e.mental) fail('Vor der Anfrage: Theorie lesen und mentale Simulation abschließen.');
      if (!ctx.nonce) fail('Anfrage ohne Kennung.');
      e.state = 'angefragt'; e.nonce = ctx.nonce; e.selfSup = cleanSup(ctx.selfSup); e.teacherSup = null; e.mentalAt = e.mentalAt || at; e.history.push({ at, what: 'beim Teacher angefragt' }); break;
    case 'release': {
      // ctx.signed = Eintrag des Teachers, ctx.check = Ergebnis von verifyEntry()
      const s = ctx.signed;
      if (e.state !== 'angefragt') fail('Freigabe nur für angefragte Einträge.');
      if (!s || s.t !== 'entry') fail('Kein Freigabe-Eintrag.');
      if (!ctx.check || !ctx.check.ok) fail('Freigabe ungültig: ' + ((ctx.check && ctx.check.r) || []).join(' '));
      if (s.skill !== e.skillId) fail('Freigabe gehört zu einem anderen Skill.');
      if (s.nonce !== e.nonce) fail('Freigabe gehört zu einer anderen Anfrage.');
      if (s.cert && s.cert.pub && ctx.ownTeacherPub && JSON.stringify(s.cert.pub) === JSON.stringify(ctx.ownTeacherPub)) fail('Eigene Einträge können nicht selbst freigegeben werden.');
      e.signed = s; e.teacher = { name: s.cert.name, role: s.cert.role, certId: s.cert.id };
      if (s.result === 'bestanden') { e.state = 'freigegeben'; e.approvedAt = s.date; e.history.push({ at, what: `freigegeben durch ${s.cert.name} (signiert)` }); }
      else { e.state = 'zurueckgegeben'; e.history.push({ at, what: `nicht bestanden bei ${s.cert.name}` }); }
      break;
    }
    default: fail('Unbekannte Aktion.');
  }
  return e;
}

// ---------- Beidseitige Einschätzung der nötigen Aufsicht ----------
// Fünf Stufen in Anlehnung an ten Cate (Quelle: SUP_SOURCE), für die Übung formuliert. Die Einschätzung ist
// Gesprächsanlass: unsigniert, ohne Einfluss auf Ergebnis und Stufe, nicht im Nachweis für die Leitung.
export const SUP_SOURCE = 'ten Cate et al. 2015, AMEE Guide 99, doi:10.3109/0142159X.2015.1060308; Wortlaut für die Übung angepasst';
export const SUPERVISION = [
  { n: 1, t: 'nur zusehen' },
  { n: 2, t: 'selbst durchführen, Aufsicht steht daneben' },
  { n: 3, t: 'selbst durchführen, Aufsicht ist sofort erreichbar' },
  { n: 4, t: 'selbstständig, Besprechung danach' },
  { n: 5, t: 'andere dabei anleiten' },
];
export const cleanSup = (x) => (Number.isInteger(x) && x >= 1 && x <= 5 ? x : null);
export function compareSup(self, teacher) {
  if (!cleanSup(self) || !cleanSup(teacher)) return null;
  const d = self - teacher;
  if (d === 0) return { d, t: 'Beide Einschätzungen stimmen überein.' };
  return d > 0
    ? { d, t: 'Die Selbsteinschätzung liegt höher als die des Teachers. Bitte kurz besprechen, woran das liegt.' }
    : { d, t: 'Die Selbsteinschätzung liegt niedriger als die des Teachers. Bitte kurz besprechen, was noch unsicher macht.' };
}

// Stufe 2 eines Patches: alle Skills des Patches freigegeben (Klinik kann die Liste ändern).
export function level2Reached(patchId, log, skills = SKILLS) {
  const need = skills.filter((s) => s.patch === patchId).map((s) => s.id);
  if (!need.length) return null;
  const done = need.filter((id) => log.some((e) => e.skillId === id && e.state === 'freigegeben'));
  return { done: done.length, need: need.length, reached: done.length === need.length, last: log.filter((e) => need.includes(e.skillId) && e.approvedAt).map((e) => e.approvedAt).sort().pop() };
}

// ---------- Schutz vor Patientendaten im Freitext ----------
const PII_PATTERNS = [
  { re: /\b\d{1,2}\.\d{1,2}\.(19|20)\d{2}\b/, why: 'vollständiges Datum (Geburtsdatum?)' },
  { re: /\bgeb\.?\s/i, why: '„geb.“' },
  { re: /\b(Pat\.|Patient(in)?|Hr\.|Herr|Fr\.|Frau)\s+[A-ZÄÖÜ][a-zäöüß]+/, why: 'Name nach Anrede' },
  { re: /\b\d{7,}\b/, why: 'lange Nummer (Fall-/Patientennummer?)' },
  { re: /\b(Zimmer|Zi\.|Bett)\s*\d+/i, why: 'Zimmer/Bett' },
];
export function checkPersonalData(text) {
  return PII_PATTERNS.filter((p) => p.re.test(text || '')).map((p) => p.why);
}

// ---------- Alles loeschen ----------
// "Alles löschen" hat bis 0.8.5 nur das Hub-Profil (em-hub-v1) zurueckgesetzt. Der Fortschritt
// INNERHALB der Module liegt aber unter eigenen Schluesseln, ebenso die Sicherung des eigenen
// Profils vor dem Beispielprofil und die Nachrichtenablage. Wer loescht, erwartet, dass alles weg
// ist. Deshalb raeumt der Hub jetzt alle Schluessel ab, die zu ihm oder zu einem Modul gehoeren.
// Das Muster deckt auch kuenftige Modulfassungen ab, solange sie bei dieser Benennung bleiben.
export const DATA_KEY_PATTERN = /^(em-hub|em-master|master-|bga-trainer|labor-|fall\d*[a-z-]*|masterOfCor|resuscitation-|emergencysim)/i;
export function appStorageKeys(storage) {
  const out = [];
  for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (k && DATA_KEY_PATTERN.test(k)) out.push(k); }
  return out;
}
export function wipeAll(storage) {
  const keys = appStorageKeys(storage);
  for (const k of keys) storage.removeItem(k);
  return keys;
}

// ---------- Nachweis für die Leitung ----------
// Format „nachweis“ aus dem Skilltraining-Konzept (Abschnitt 6), ergänzt um name und levels.
// Enthält nur Stufen, Ablaufdaten und die signierten Freigaben – keine Notizen, kein Feedback.
export function buildNachweis(state, today) {
  return {
    t: 'nachweis', v: 1, pid: state.profile.pid, anchorFp: state.anchor ? state.anchor.fp : null, created: today,
    name: state.profile.displayName || undefined,
    self: Object.fromEntries(state.log.filter((e) => e.mentalAt).map((e) => [e.skillId, { simDoneAt: e.mentalAt }])),
    levels: PATCHES.map((p) => {
      const s = patchStatus(state.achievements, p.id, today, state.settings.validityMonths);
      const top = s.levels.filter((l) => l.n <= s.level).pop();
      return { id: p.id, level: s.level, expires: top ? top.expires : null };
    }).filter((x) => x.level > 0),
    entries: state.log.filter((e) => e.signed).map((e) => e.signed),
  };
}

// Sicht eines Teachers auf einen geteilten Nachweis: nur die Skills, für die sein Zertifikat gilt,
// und nur die Patches dieser Skills. Ohne Zertifikat oder ohne Treffer bleibt nichts übrig.
// Lars 25.12.2026: Teacher sehen ihre Kategorie, der Organisator alle. Geteilt wird weiterhin nur,
// was die Person selbst als Nachweis-Code herausgibt – es wird nichts übertragen.
export function memberForScopes(member, scopes, skills = SKILLS) {
  if (!member || !Array.isArray(scopes) || !scopes.length) return null;
  const all = scopes.includes('*');
  const mine = new Set(skills.filter((x) => all || scopes.includes(x.id)).map((x) => x.id));
  const valid = (member.valid || []).filter((e) => mine.has(e.skill));
  const ps = new Set(skills.filter((x) => mine.has(x.id)).map((x) => x.patch));
  return { ...member, valid, levels: (member.levels || []).filter((l) => ps.has(l.id)), invalid: 0 };
}
// Übersichtsbericht für den Organisator. Enthält bewusst nur Stufen, Ablaufdaten und freigegebene
// Skills – keine Notizen, kein Feedback, keine Fehlversuche, keine Quizergebnisse.
export function teamReport(team, today, org = '') {
  const l = [`Übersicht Ausbildungsstand${org ? ' – ' + org : ''}`, `Stand: ${today}`, `Personen mit geteiltem Nachweis: ${team.length}`, ''];
  const counts = PATCHES.map((p) => [p, [1, 2, 3, 4].map((n) => team.filter((m) => (m.levels || []).some((x) => x.id === p.id && x.level >= n)).length)]);
  l.push('Patch | Starter | Advanced | Expert | Teacher');
  for (const [p, c] of counts) if (c[0]) l.push(`${p.name} | ${c.join(' | ')}`);
  l.push('', 'Je Person (nur freigegebene Skills und Stufen):');
  for (const m of team) {
    const st = (m.levels || []).filter((x) => x.level > 0).map((x) => `${(PATCHES.find((p) => p.id === x.id) || {}).name || x.id} ${x.level}${x.expires && x.expires < today ? ' (abgelaufen)' : ''}`);
    const sk = (m.valid || []).map((e) => `${(SKILLS.find((s) => s.id === e.skill) || {}).title || e.skill} (${e.date})`);
    l.push(`- ${m.name || m.pid} [${m.pid}], geteilt am ${m.at}`, `  Stufen: ${st.length ? st.join(', ') : 'keine'}`, `  Freigaben: ${sk.length ? sk.join(', ') : 'keine'}`);
    if (m.invalid) l.push(`  ungültige Freigaben: ${m.invalid}`);
  }
  l.push('', 'Grundlage sind nur die Nachweise, die diese Personen selbst geteilt haben. Der Bericht enthält keine Notizen, kein Feedback und keine Testergebnisse.');
  return l.join('\n');
}

// Stufe 2 je Patch aus geprüften Einträgen (für die Leitung): alle Skills des Patches mit
// mindestens einer gültigen, bestandenen Phantom-Freigabe.
export function level2FromVerified(patchId, verifiedEntries, skills = SKILLS) {
  const need = skills.filter((s) => s.patch === patchId).map((s) => s.id);
  if (!need.length) return null;
  const done = need.filter((id) => verifiedEntries.some((e) => e.skill === id && e.result === 'bestanden' && (e.kind || 'phantom') === 'phantom'));
  return { done: done.length, need: need.length, reached: done.length === need.length };
}

// ---------- Zustand ----------
export function newPid() {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const r = globalThis.crypto.getRandomValues(new Uint8Array(8));
  return 'TN-' + [...r].map((x) => a[x % a.length]).join('');
}

export function emptyState() {
  return {
    dataVersion: DATA_VERSION,
    profile: { id: 'u-' + Math.random().toString(36).slice(2, 10), pid: newPid(), displayName: '', role: 'learner' },
    achievements: [],
    log: [],
    entitlements: [],
    anchor: null, // importierter Vertrauensanker der Ausbildungsleitung {org, pub, fp}
    revoked: [], // geprüfte Widerrufsliste (Zertifikat-IDs)
    teacher: null, // eigener Teacher-Zugang (Schlüssel PIN-verschlüsselt, Zertifikat)
    admin: null, // Ausbildungsleitung auf diesem Gerät (nur Demo; gehört auf ein Klinikgerät)
    team: [],
    simResults: [], // { scenario, level, status, score, at } aus dem Simulator
    partials: [], // Teilerfolge für Starter bei Patches mit mehreren Modulen (STARTER_PARTS)
    workshops: [], // signierte Termin-Codes von Teachern
    assignments: [], // signierte Aufträge von Teachern: { a, doneAt? }
    review: emptyReview(), // Auffrischung (review.js): nur für die Person selbst, nicht im Nachweis
    settings: { validityMonths: DEFAULT_VALIDITY_MONTHS },
  };
}

export function migrate(raw) {
  const base = emptyState();
  if (!raw || typeof raw !== 'object') return base;
  const s = { ...base, ...raw, profile: { ...base.profile, ...(raw.profile || {}) }, settings: { ...base.settings, ...(raw.settings || {}) } };
  for (const k of ['achievements', 'log', 'entitlements', 'team', 'revoked', 'simResults', 'workshops', 'partials', 'assignments']) if (!Array.isArray(s[k])) s[k] = [];
  s.review = cleanReview(raw.review);
  if (!s.profile.pid) s.profile.pid = newPid();
  delete s.teachers; // 0.1.0: Demo-PIN-Teacher entfallen
  s.dataVersion = DATA_VERSION;
  return s;
}

// ---------- Zuletzt besucht ----------
// Merkt den letzten Lernort (Modul samt Station, Simulator-Fall, Skill), damit „Weiter“ dorthin zurückführt.
// Nur Routen des Hubs und kurze Klartexte, keine Eingaben aus den Modulen.
const PLACE = /^#(modul-[a-z0-9-]{1,40}(\/[A-Za-z0-9_.:-]{1,80})?|sim-[a-z_]{1,40}-[1-4]|skills-skill-[a-z0-9-]{1,40})$/;
export function rememberPlace(state, hash, title, at = new Date().toISOString()) {
  if (!PLACE.test(String(hash || ''))) return false;
  const t = String(title || '').replace(/\s+/g, ' ').trim().slice(0, 90);
  if (state.last && state.last.h === hash && state.last.t === t) return false;
  state.last = { h: hash, t, at };
  return true;
}
export function lastPlace(state) { return state.last && PLACE.test(state.last.h) ? state.last : null; }
// Modul-Route „modul-<id>/<station>“ zerlegen
export function parseModuleRoute(rest) {
  const i = String(rest).indexOf('/');
  const id = i < 0 ? rest : rest.slice(0, i), inner = i < 0 ? '' : rest.slice(i + 1);
  return { id, inner: /^[A-Za-z0-9_.:-]{1,80}$/.test(inner) ? inner : '' };
}
// Skills, die zu einem Modul passen (gleicher Patch, mit Inhalt)
export function skillsForModule(mod) { return mod ? SKILLS.filter((s) => mod.patches.includes(s.patch) && s.theory.length) : []; }

// ---------- Meldungen der Module (em-bridge.js) ----------
// Module dürfen nur Stufe 1 melden. Rückgabe: true, wenn neu übernommen.
// Starter eines Patches mit mehreren Modulen: erst wenn jedes Modul seinen Teiltest gemeldet hat (Audit E5).
export const STARTER_PARTS = { air: ['master-air', 'master-airway'] };
export function starterParts(state, patchId) {
  const need = STARTER_PARTS[patchId]; if (!need) return null;
  const got = new Set((state.partials || []).filter((x) => x.patch === patchId).map((x) => x.source));
  return need.map((source) => ({ source, title: MODULES.find((m) => m.id === source)?.title || source, done: got.has(source) }));
}
export function applyModuleReport(state, msg) {
  if (!msg || msg.type !== 'em-progress' || msg.level !== 1 || !PATCHES.some((p) => p.id === msg.patch)) return false;
  const source = String(msg.source || '').slice(0, 40);
  if (!MODULES.some((m) => m.id === source && m.patches.includes(msg.patch))) return false;
  const date = localDate(msg.at ? new Date(msg.at) : new Date());
  const detail = String(msg.detail || '').slice(0, 120);
  if (STARTER_PARTS[msg.patch]) {
    if (!Array.isArray(state.partials)) state.partials = [];
    const known = state.partials.some((x) => x.patch === msg.patch && x.source === source);
    if (!known) state.partials.push({ patch: msg.patch, source, date, detail });
    const parts = starterParts(state, msg.patch);
    if (!parts.every((x) => x.done)) return known ? false : 'partial';
    if (state.achievements.some((a) => a.patch === msg.patch && a.level === 1 && a.date === date)) return known ? false : 'partial';
    state.achievements.push({ patch: msg.patch, level: 1, date, source: parts.map((x) => x.source).join('+'), detail: 'Teiltests ' + parts.map((x) => x.title).join(' und ') + ' bestanden' });
    return true;
  }
  if (state.achievements.some((a) => a.patch === msg.patch && a.level === 1 && a.source === source && a.date === date)) return false;
  state.achievements.push({ patch: msg.patch, level: 1, date, source, detail });
  return true;
}
// em-sim: Simulator meldet einen Fall mit Schweregrad 1–4.
// em-case: eigenständiges Fallmodul meldet „durchgespielt“ (ohne Schweregrad). Fallmodule vergeben keine Stufe,
// sie gelten wie Simulatorfälle als Nachweis für Expert, der zusätzlich die Bestätigung eines Teachers braucht.
export function applySimResult(state, msg) {
  if (!msg || !['em-sim', 'em-case'].includes(msg.type)) return false;
  const isSim = msg.type === 'em-sim';
  if (!CASES.some((c) => c.id === msg.scenario && (isSim ? c.sim : !c.sim))) return false;
  const level = isSim ? Number(msg.level) : null;
  if ((isSim && !(level >= 1 && level <= 4)) || !['solved', 'failed'].includes(msg.status)) return false;
  const at = String(msg.at || '').slice(0, 25);
  if (state.simResults.some((r) => r.at === at && r.scenario === msg.scenario)) return false;
  state.simResults.push({ scenario: msg.scenario, level, status: msg.status, score: Number.isFinite(msg.score) ? msg.score : null, at });
  state.simResults = state.simResults.slice(-100);
  return true;
}

// ---------- Kopplung Master of Cor ↔ Physiologie-Engine (Schnittstelle v1, Lars 17.12.: ein gemeinsamer Patient) ----------
// Vertrag: /mnt/project-files/masters/cor-quelle/SCHNITTSTELLE-Cor-Engine.md. Der Hub reicht nur geprüfte Felder weiter.
export const COR_RHYTHMEN = ['sinus', 'sinusbrady', 'sinustachy', 'vhf', 'vorhofflattern', 'svt', 'avblock1', 'avblock2_wenckebach', 'avblock2_mobitz', 'avblock3', 'vt', 'kammerflimmern', 'asystolie', 'schrittmacher'];
const num = (x, lo, hi) => (typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi ? x : null);
export function cleanCorState(m) {
  if (!m || m.type !== 'em-cor' || m.v !== 1 || !COR_RHYTHMEN.includes(m.rhythmus)) return null;
  const el = num(m.kammerfrequenzElektrisch, 0, 400), wi = num(m.kammerfrequenzWirksam, 0, 400), vs = num(m.vorhofSynchron, 0, 1);
  if (el === null || wi === null || vs === null || wi > el || typeof m.regelmaessig !== 'boolean' || typeof m.pulslos !== 'boolean') return null;
  return { type: 'em-cor', v: 1, rhythmus: m.rhythmus, szenario: /^[a-z0-9_]{1,40}$/.test(m.szenario) ? m.szenario : '', kammerfrequenzElektrisch: el, kammerfrequenzWirksam: wi, vorhofSynchron: vs, regelmaessig: m.regelmaessig, pulslos: m.pulslos, t: num(m.t, 0, 1e12) ?? 0,
    // v1.1 (Cor 17.12.): letzte bis zu 20 RR-Abstände in ms für das Pulsdefizit; Werte außerhalb 150–3000 ms fallen weg
    rrMs: Array.isArray(m.rrMs) ? m.rrMs.slice(-20).filter((x) => num(x, 150, 3000) !== null) : [] };
}
export function cleanMilieuState(m) {
  if (!m || m.type !== 'em-milieu' || m.v !== 1) return null;
  const k = num(m.kalium, 1, 10), ph = num(m.ph, 6.5, 7.9);
  if (k === null || ph === null) return null;
  let isch = null;
  if (m.ischaemie) {
    const st = num(m.ischaemie.staerke, 0, 1);
    if (!['inferior', 'lateral', 'anterior'].includes(m.ischaemie.region) || st === null) return null;
    isch = { region: m.ischaemie.region, staerke: st };
  }
  return { type: 'em-milieu', v: 1, kalium: k, ph, ischaemie: isch };
}

// ---------- Workshop-Termine ----------
// Ein Termin passt zu einer Person, wenn sie im Patch die Stufe unter der Zielstufe hat (Termin führt zur nächsten Stufe).
export function workshopFits(w, achievements, today, validityMonths = DEFAULT_VALIDITY_MONTHS) {
  const lvl = patchStatus(achievements, w.patch, today, validityMonths).level;
  return { level: lvl, fits: lvl === w.targetLevel - 1, past: w.date < today };
}

// ---------- Aufträge ----------
// Nur Ziele, die es im Hub gibt; Lektionen („ort“) nur als Modul-Route. Liefert null bei unbekanntem Ziel.
export function assignmentTarget(a) {
  if (!a) return null;
  if (a.kind === 'fall') {
    const c = CASES.find((x) => x.id === a.ref);
    if (!c) return null;
    if (c.sim) return a.level >= 1 && a.level <= 4 && Number.isInteger(a.level) ? { title: `${c.title}, Schweregrad ${a.level}`, href: `#sim-${c.id}-${a.level}`, auto: true } : null;
    return { title: c.title, href: `#modul-${c.module}`, auto: true };
  }
  if (a.kind === 'modul') {
    const m = MODULES.find((x) => x.id === a.ref && x.kind === 'master');
    return m ? { title: `${m.title}: Starter-Test`, href: `#modul-${m.id}`, auto: true } : null;
  }
  if (a.kind === 'ort' && String(a.ref).startsWith('#modul-') && PLACE.test(a.ref)) {
    const r = parseModuleRoute(a.ref.slice(7)), m = MODULES.find((x) => x.id === r.id);
    if (!m) return null;
    // Der Titel kommt vom Lernort des Teachers. Meldet ein Modul beim Öffnen noch keine Station,
    // steht dort nur der Modulname – der Auftrag sähe dann aus wie „der ganze Master“. Dann die Station nennen.
    const t = String(a.title || m.title).slice(0, 90);
    const title = r.inner && !t.includes('·') && t.trim() === m.title ? `${m.title} · Station ${r.inner}` : t;
    return { title, href: a.ref, auto: false };
  }
  return null;
}
// Fälle: gelöst ab Auftragsdatum, mindestens im verlangten Schweregrad. Starter-Test: zählt auch, wenn er schon vorher bestanden
// wurde und nicht abgelaufen ist. Lektionen kann der Hub nicht prüfen, dort hakt die Person selbst ab.
export function assignmentDone(state, item, today) {
  const a = item.a;
  if (item.doneAt) return { date: item.doneAt, by: 'selbst abgehakt' };
  if (a.kind === 'fall') {
    const r = state.simResults.find((x) => x.scenario === a.ref && x.status === 'solved' && (!a.level || x.level >= a.level) && localDate(new Date(x.at)) >= a.iat);
    return r ? { date: localDate(new Date(r.at)), by: 'Fall gelöst' } : null;
  }
  if (a.kind === 'modul') {
    const r = [...state.partials, ...state.achievements.filter((x) => x.level === 1)].find((x) => String(x.source).split('+').includes(a.ref) && addMonths(x.date, state.settings.validityMonths) >= today);
    return r ? { date: r.date, by: 'Test bestanden' } : null;
  }
  return null;
}

// ---------- Beispielprofil zum Ausprobieren ----------
// Füllt ein Profil mit erkennbar fiktiven Daten, damit neue Nutzer sehen, wie ein Weg durch den Kosmos aussieht.
// Behält Gerätekennung, Teilnehmer-ID, Rolle, Lizenzen und Vertrauensanker. Alles ist als Beispiel markiert.
export function demoState(base, today) {
  const s = structuredClone(base);
  const d = (days) => { const x = new Date(today + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + days); return x.toISOString().slice(0, 10); };
  const ach = (patch, level, days, detail) => ({ patch, level, date: d(days), source: 'beispiel', detail });
  s.demo = true;
  s.profile = { ...s.profile, displayName: s.profile.displayName || 'Beispiel' };
  s.achievements = [
    ach('air', 1, -60, 'Master of Air: Abschlusstest Stufe 1'), ach('air', 2, -20, 'Skill Beutel-Masken-Beatmung freigegeben'),
    ach('bga', 1, -90, 'BGA-Trainer Stufe 1'), ach('bga', 2, -45, 'BGA-Trainer Stufe 2'), ach('bga', 3, -10, 'Fall COPD mit Hyperkapnie gelöst, Teacher bestätigt'),
    ach('bleed', 1, -14, 'Master of Bleeding: alle Wissenstests'),
    ach('cor', 1, -5, 'Master of Cor: Grundlagen'),
    ach('rea', 1, -800, 'Reanimation Stufe 1 (abgelaufen)'), ach('rea', 2, -790, 'Reanimation Stufe 2 (abgelaufen)'),
  ];
  const entry = (id, skillId, state, days, extra = {}) => ({ id, skillId, created: d(days - 2), state, read: true, mental: true, selfRating: 3, note: 'Beispiel', history: [{ at: d(days - 2), what: 'angelegt' }], ...extra });
  s.log = [
    entry('demo-1', 'tourniquet', 'freigegeben', -12, { approvedAt: d(-12), teacher: { name: 'Beispiel-Teacher' } }),
    entry('demo-2', 'pelvic', 'angefragt', -1, { nonce: 'demo' }),
    entry('demo-3', 'packing', 'entwurf', 0, { mental: false }),
  ];
  s.simResults = [
    { scenario: 'copd_hypercapnia', level: 2, status: 'solved', score: 82, at: d(-11) + 'T10:00:00Z' },
    { scenario: 'polytrauma_shock', level: 2, status: 'failed', score: 41, at: d(-3) + 'T18:30:00Z' },
    { scenario: 'polytrauma_shock', level: 2, status: 'solved', score: 76, at: d(-2) + 'T19:10:00Z' },
  ];
  const ws = (id, patch, targetLevel, days, time, place, skill, note) => ({ demo: true, ok: false, w: { id, patch, targetLevel, date: d(days), time, place, skill, note, seats: 6, cert: { name: 'Beispiel-Teacher' } } });
  s.workshops = [
    ws('demo-w1', 'bleed', 2, 6, '14:00', 'Skills-Lab', 'pelvic', 'Beckengurt und Wundpacking am Phantom'),
    ws('demo-w2', 'air', 3, 13, '08:30', 'Schockraum', '', 'Simulation Atemwegsnotfall als Teamleitung'),
    ws('demo-w3', 'cor', 2, 20, '15:00', 'Seminarraum', '', 'EKG-Workshop Rhythmusstörungen'),
  ];
  return s;
}
