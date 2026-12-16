// EmergencyMasters Hub – Kernlogik (ohne DOM, testbar mit node --test)
// Lehr- und Lernsoftware. Keine Patientendaten, keine Entscheidungshilfe für reale Patienten.
// Alles lokal: Profil, Logbuch und Freischaltungen liegen im Browser der Person.

export const APP_VERSION = '0.2.0';
export const STORAGE_KEY = 'em-hub-v1';
export const DATA_VERSION = 1;

// ---------- Kompetenzstufen (Kompetenz-Framework 0.2) ----------
export const LEVELS = [
  { n: 1, name: 'Basis', proof: 'Lernmodul + Test' },
  { n: 2, name: 'Fortgeschritten', proof: 'Skilltraining: Theorie, mentale Simulation, praktische Durchführung mit Teacher (Logbuch)' },
  { n: 3, name: 'Erfahren', proof: 'Simulationsszenario + Bestätigung' },
  { n: 4, name: 'Teach', proof: 'eigene Lehre unter Beobachtung' },
];

// Gültigkeit je Stufe in Monaten: ANNAHME (im Framework nicht festgelegt), je Klinik änderbar.
export const DEFAULT_VALIDITY_MONTHS = 24;

// ---------- Patches ----------
// id = Inhalt (stabil), work = Arbeitstitel aus der Masters-Landkarte (änderbar)
export const PATCHES = [
  { id: 'basis', name: 'Basis Notaufnahme', work: 'SCOUT', color: '#9fb4c4' },
  { id: 'air', name: 'Beatmung & Atemweg', work: 'AIRKEEPER', color: '#3ad6f0' },
  { id: 'bga', name: 'BGA & Labor', work: 'offen', color: '#f3d03a' },
  { id: 'rea', name: 'Reanimation', work: 'THUNDER', color: '#ff5a52' },
  { id: 'cor', name: 'EKG', work: 'RHYTHM', color: '#3be37a' },
  { id: 'bleed', name: 'Massive Blutung', work: 'REDWOOD', color: '#e0483e' },
  { id: 'access', name: 'Gefäßzugänge', work: 'MARKSMAN', color: '#6ab7ff' },
  { id: 'flow', name: 'Schock & Kreislauf', work: 'FLOWMASTER', color: '#F97366' },
  { id: 'sono', name: 'Sonografie', work: 'PATHFINDER', color: '#b8c7d3' },
  { id: 'triage', name: 'Triage', work: 'WATCHER', color: '#d4881c' },
  { id: 'team', name: 'Teamführung & Schockraum', work: 'RANGER', color: '#8fd3a8' },
  { id: 'crm', name: 'Patientensicherheit & CRM', work: 'GUARDIAN', color: '#c9a3ff' },
];
// SUMMIT (Vorschlag): Capstone ohne eigenes Modul – Stufe 3 in mindestens 4 Patches
// plus Leitung einer interprofessionellen Schockraum-Simulation (Bestätigung durch Teacher).
export const SUMMIT = { work: 'SUMMIT', name: 'Capstone', minPatchesAtLevel3: 4 };
export function summitProgress(achievements, today, validityMonths = DEFAULT_VALIDITY_MONTHS) {
  const n = PATCHES.filter((p) => patchStatus(achievements, p.id, today, validityMonths).level >= 3).length;
  const led = (achievements || []).some((a) => a.patch === 'summit' && a.level === 1);
  return { patchesAtLevel3: n, need: SUMMIT.minPatchesAtLevel3, ledSimulation: led, reached: n >= SUMMIT.minPatchesAtLevel3 && led };
}

// ---------- Module des Kosmos ----------
// status: live | prototyp | konzept | in-arbeit | geplant
// license: free | master | sim | tool  (tool = Arbeitswerkzeug, nicht Teil der Lernlizenz)
export const MODULES = [
  { id: 'emergencysim', title: 'EmergencySim', sub: 'Physiologie-Simulator Beatmung & Kreislauf, 4 Fälle in 4 Stufen', kind: 'simulator', patches: ['air', 'rea', 'bleed', 'flow'], status: 'live', version: '0.19.0', license: 'sim', url: 'https://lmuehlen96.github.io/EmergencySim/' },
  { id: 'master-air', title: 'Master of Air', sub: 'Beatmungstherapie herstellerneutral, Modi, Kurven, Auto-PEEP', kind: 'master', patches: ['air'], status: 'konzept', license: 'master' },
  { id: 'master-airway', title: 'Master of Airway', sub: 'Vom Wendl-Tubus bis zur RSI, schwieriger Atemweg', kind: 'master', patches: ['air'], status: 'konzept', license: 'master' },
  { id: 'bga-trainer', title: 'BGA-Trainer', sub: 'Säure-Basen in 4 Stufen, 15 Stationen', kind: 'master', patches: ['bga'], status: 'prototyp', version: '0.5', license: 'master' },
  { id: 'labor', title: 'Labor-Modul', sub: 'Laborwerte im Notfall', kind: 'master', patches: ['bga'], status: 'prototyp', license: 'master' },
  { id: 'master-cor', title: 'Master of Cor', sub: 'EKG aus einem Erregungsmodell, Herz im Thorax', kind: 'master', patches: ['cor'], status: 'prototyp', version: '0.3', license: 'master' },
  { id: 'master-bleed', title: 'Master of Bleeding', sub: 'Blutungskontrolle, Beckengurt, Massivtransfusion', kind: 'master', patches: ['bleed'], status: 'prototyp', version: '0.1', license: 'master' },
  { id: 'master-access', title: 'Master of Access', sub: 'pVK, i.o., sonogesteuert, arteriell, ZVK – Pilot für den Skill-Pfad', kind: 'master', patches: ['access'], status: 'konzept', license: 'master' },
  { id: 'master-flow', title: 'Master of Flow', sub: 'Schock, Kreislauf, Perfusoren', kind: 'master', patches: ['flow'], status: 'konzept', license: 'master' },
  { id: 'master-sono', title: 'Master of Sono', sub: 'eFAST, fokussierte Echo, Lungensono', kind: 'master', patches: ['sono'], status: 'konzept', license: 'master' },
  { id: 'master-triage', title: 'Master of Triage', sub: 'Ersteinschätzung und MANV-Sichtung', kind: 'master', patches: ['triage'], status: 'konzept', license: 'master' },
  { id: 'blind-spot', title: 'BLIND SPOT', sub: 'Patientensicherheit und CRM', kind: 'master', patches: ['crm'], status: 'geplant', license: 'master' },
  { id: 'akronymus', title: 'Akronymus Medicus', sub: 'Merkhilfen der Notaufnahme', kind: 'master', patches: ['basis'], status: 'prototyp', license: 'master' },
  { id: 'wristcards', title: 'WristCards', sub: 'Kitteltaschenkarten mit Quellen', kind: 'master', patches: ['basis'], status: 'prototyp', license: 'master' },
  { id: 'megacode', title: 'MEGA-CodeSR', sub: 'Reanimationsdokumentation im Schockraum', kind: 'tool', patches: ['rea'], status: 'prototyp', license: 'tool' },
  { id: 'sr-doku', title: 'SR-Doku', sub: 'Schockraumdokumentation', kind: 'tool', patches: ['team'], status: 'prototyp', license: 'tool' },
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
  {
    id: 'tourniquet', patch: 'bleed', title: 'Tourniquet an der Extremität', demo: true,
    theory: ['Wann ein Tourniquet statt direkter Kompression?', 'Anlageort, Festziehen bis zum Blutungsstopp, Anlagezeit dokumentieren.', 'Typische Fehler: zu locker (venöse Stauung verstärkt die Blutung), zu spät, Zeit nicht notiert.'],
    mental: ['Du kommst zu einer spritzenden Blutung am Oberschenkel. Was siehst du, was hörst du?', 'Du drückst zuerst direkt auf die Wunde. Spüre den Druck unter deinen Händen.', 'Ein Kollege reicht dir das Tourniquet. Wo legst du es an? Stell dir deine Hände dabei vor.', 'Du ziehst den Knebel, bis die Blutung steht. Woran erkennst du das?', 'Du sagst laut die Uhrzeit an und lässt sie notieren.'],
    // Format wie Skilltraining-Prototyp: crit = kritischer Punkt (nicht erfüllt → nicht bestanden)
    checklist: [{ id: 'c1', t: 'Indikation benannt', crit: false }, { id: 'c2', t: 'Anlage proximal der Blutung', crit: true }, { id: 'c3', t: 'Festgezogen bis Blutungsstopp', crit: true }, { id: 'c4', t: 'Kontrolle der Blutung', crit: false }, { id: 'c5', t: 'Anlagezeit dokumentiert', crit: false }],
  },
  { id: 'packing', patch: 'bleed', title: 'Wound Packing und Druckverband', theory: [], mental: [], checklist: [] },
  { id: 'pelvic', patch: 'bleed', title: 'Beckengurt anlegen', theory: [], mental: [], checklist: [] },
  { id: 'wendl', patch: 'air', title: 'Wendl-Tubus einlegen', theory: [], mental: [], checklist: [], note: 'Inhalt im Skilltraining-Prototyp (Entwurf 0.1)' },
  { id: 'bmv', patch: 'air', title: 'Beutel-Masken-Beatmung', theory: [], mental: [], checklist: [] },
  { id: 'pvk', patch: 'access', title: 'Peripherer Venenzugang', theory: [], mental: [], checklist: [] },
  { id: 'io', patch: 'access', title: 'Intraossärer Zugang', theory: [], mental: [], checklist: [] },
  { id: 'perfusor', patch: 'flow', title: 'Perfusor aufziehen und programmieren', theory: [], mental: [], checklist: [] },
  { id: 'efast', patch: 'sono', title: 'eFAST', theory: [], mental: [], checklist: [] },
];

// Fallbeispiele (verknüpfen Masters mit dem Simulator)
export const CASES = [
  { id: 'sepsis_ards', title: 'Sepsis mit ARDS', patches: ['air', 'bga', 'flow'], where: 'emergencysim' },
  { id: 'copd_hypercapnia', title: 'COPD-Exazerbation mit Hyperkapnie', patches: ['air', 'bga'], where: 'emergencysim' },
  { id: 'trauma', title: 'Polytrauma mit hämorrhagischem Schock', patches: ['bleed', 'access', 'flow'], where: 'emergencysim' },
  { id: 'vf_acs', title: 'Kammerflimmern bei ACS', patches: ['rea', 'cor'], where: 'emergencysim' },
  { id: 'fall5-dka', title: 'Diabetische Ketoazidose mit Intubationsfalle', patches: ['air', 'bga', 'cor'], where: 'entwurf' },
  { id: 'fall6', title: 'Weiteres neues Fallbeispiel', patches: [], where: 'in-arbeit' },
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
export function canAccess(module, entitlements, today) {
  if (!module) return { ok: false, reason: 'unbekanntes Modul' };
  if (module.license === 'tool') return { ok: false, reason: 'Arbeitswerkzeug – eigene Lizenz und eigene regulatorische Prüfung' };
  if (!['live', 'prototyp'].includes(module.status)) return { ok: false, reason: 'noch nicht verfügbar' };
  if (module.license === 'free') return { ok: true };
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
      e.state = 'angefragt'; e.nonce = ctx.nonce; e.mentalAt = e.mentalAt || at; e.history.push({ at, what: 'beim Teacher angefragt' }); break;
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
    settings: { validityMonths: DEFAULT_VALIDITY_MONTHS },
  };
}

export function migrate(raw) {
  const base = emptyState();
  if (!raw || typeof raw !== 'object') return base;
  const s = { ...base, ...raw, profile: { ...base.profile, ...(raw.profile || {}) }, settings: { ...base.settings, ...(raw.settings || {}) } };
  for (const k of ['achievements', 'log', 'entitlements', 'team', 'revoked']) if (!Array.isArray(s[k])) s[k] = [];
  if (!s.profile.pid) s.profile.pid = newPid();
  delete s.teachers; // 0.1.0: Demo-PIN-Teacher entfallen
  s.dataVersion = DATA_VERSION;
  return s;
}
