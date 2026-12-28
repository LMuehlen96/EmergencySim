import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../app/core.js';
import * as T from '../app/trust.js';

const today = '2026-12-16';

test('addMonths hält Monatsende', () => {
  assert.equal(C.addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(C.addMonths('2026-12-16', 24), '2028-12-16');
});

test('Patch-Stufen: nur lückenlos und nicht abgelaufen', () => {
  const a = [
    { patch: 'bga', level: 1, date: '2026-01-10', source: 'test' },
    { patch: 'bga', level: 3, date: '2026-06-01', source: 'sim' },
  ];
  const s = C.patchStatus(a, 'bga', today);
  assert.equal(s.level, 1);
  assert.equal(s.levels[2].state, 'wartet');
  const old = C.patchStatus([{ patch: 'bga', level: 1, date: '2023-01-01' }], 'bga', today);
  assert.equal(old.level, 0);
  assert.equal(old.levels[0].state, 'abgelaufen');
});

test('Logbuch: Reihenfolge wird erzwungen', () => {
  let e = C.newLogEntry('tourniquet', today, 'x1');
  assert.throws(() => C.transition(e, 'request', { today }), /Theorie/);
  assert.throws(() => C.transition(e, 'mental', { today }), /Theorie/);
  e = C.transition(e, 'read', { today });
  e = C.transition(e, 'mental', { today, selfRating: 3 });
  e = C.transition(e, 'request', { today, nonce: 'N0' });
  assert.equal(e.state, 'angefragt');
});

// Ende-zu-Ende: Leitung → Teacher-Zertifikat → Anfrage → signierte Freigabe → Prüfung
const IT = 1000; // PBKDF2-Iterationen nur im Test abgesenkt
async function setup() {
  const admin = await T.adminSetup('ZNA Test', 'leitung-pin', IT);
  let teacher = await T.teacherSetup('Dr. T', 'OÄ', 'teach1', IT);
  const treq = T.fromCode(T.certRequestCode(teacher));
  const cert = await T.issueCert(admin, treq, { pin: 'leitung-pin', scopes: ['tourniquet'], exp: '2028-12-16', today });
  teacher = T.acceptCert(teacher, T.fromCode(T.toCode(cert)));
  const anchor = await T.importAnchor(T.fromCode(T.anchorCode(admin)));
  return { admin, teacher, anchor, cert };
}
const sk = C.SKILLS.find((s) => s.id === 'tourniquet');
const allOk = Object.fromEntries(sk.checklist.map((c) => [c.id, 'ok']));

test('Signierte Freigabe: gültig, übernehmbar, Stufe-2-Logik', async () => {
  const { teacher, anchor } = await setup();
  let e = C.newLogEntry('tourniquet', today, 'x2');
  for (const a of ['read', 'mental']) e = C.transition(e, a, { today });
  e = C.transition(e, 'request', { today, nonce: 'N1' });
  const preq = { t: 'preq', v: 1, pid: 'TN-A', skill: 'tourniquet', kind: 'phantom', nonce: 'N1', iat: today, simDoneAt: today, simErrors: 0 };
  const entry = await T.signEntry(teacher, preq, { pin: 'teach1', items: allOk, grs: 4, date: today, checklist: sk.checklist, today });
  assert.equal(entry.result, 'bestanden');
  const rel = T.fromCode(T.toCode({ t: 'release', v: 1, entry, fb: 'gut' }));
  const check = await T.verifyEntry(rel.entry, anchor, [], 'TN-A');
  assert.deepEqual(check, { ok: true, r: [] });
  const done = C.transition(e, 'release', { today, signed: rel.entry, check });
  assert.equal(done.state, 'freigegeben');
  assert.equal(done.teacher.name, 'Dr. T');
  assert.equal(e.state, 'angefragt', 'Original bleibt unverändert');
});

test('Signierte Freigabe: Fälschung, fremde ID, Widerruf, falscher Skill, falsche PIN', async () => {
  const { teacher, anchor, cert } = await setup();
  const preq = { t: 'preq', v: 1, pid: 'TN-A', skill: 'tourniquet', nonce: 'N1' };
  await assert.rejects(T.signEntry(teacher, preq, { pin: 'falsch', items: allOk, grs: 4, date: today, checklist: sk.checklist, today }), /PIN/);
  await assert.rejects(T.signEntry(teacher, { ...preq, skill: 'io' }, { pin: 'teach1', items: {}, grs: 4, date: today, checklist: [], today }), /nicht freigeschaltet/);
  await assert.rejects(T.signEntry(teacher, preq, { pin: 'teach1', items: {}, grs: 4, date: today, checklist: sk.checklist, today }), /alle Punkte/);
  const entry = await T.signEntry(teacher, preq, { pin: 'teach1', items: allOk, grs: 4, date: today, checklist: sk.checklist, today });
  assert.equal((await T.verifyEntry({ ...entry, result: 'bestanden', grs: 5 }, anchor, [], 'TN-A')).ok, false, 'veränderter Eintrag');
  assert.equal((await T.verifyEntry(entry, anchor, [], 'TN-B')).ok, false, 'andere Teilnehmer-ID');
  assert.equal((await T.verifyEntry(entry, anchor, [cert.id], 'TN-A')).ok, false, 'widerrufen');
  const other = await T.importAnchor({ t: 'anchor', org: 'X', pub: (await T.adminSetup('X', 'pinpinpin', IT)).pub });
  assert.equal((await T.verifyEntry(entry, other, [], 'TN-A')).ok, false, 'fremde Leitung');
  // Übernahme verlangt gültige Prüfung und passende Anfrage
  let e = C.newLogEntry('tourniquet', today, 'x3');
  for (const a of ['read', 'mental']) e = C.transition(e, a, { today });
  assert.throws(() => C.transition(e, 'request', { today }), /Kennung/);
  e = C.transition(e, 'request', { today, nonce: 'ANDERS' });
  assert.throws(() => C.transition(e, 'release', { today, signed: entry, check: { ok: true, r: [] } }), /anderen Anfrage/);
  assert.throws(() => C.transition(e, 'release', { today, signed: entry, check: { ok: false, r: ['x'] } }), /ungültig/);
  assert.throws(() => C.transition({ ...e, nonce: 'N1' }, 'release', { today, signed: entry, check: { ok: true, r: [] }, ownTeacherPub: teacher.pub }), /selbst/);
});

test('Bestehensregel: kritischer Punkt, mehr als 2 Mängel, Gesamteindruck', () => {
  const ok = { ...allOk };
  assert.equal(T.resultFor(sk.checklist, { ...ok, c2: 'nok' }, 5).result, 'nicht bestanden');
  assert.equal(T.resultFor(sk.checklist, { ...ok, c1: 'nok', c4: 'nok' }, 4).result, 'bestanden');
  assert.equal(T.resultFor(sk.checklist, { ...ok, c1: 'nok', c4: 'nok', c5: 'nok' }, 4).result, 'nicht bestanden');
  assert.equal(T.resultFor(sk.checklist, ok, 2).result, 'nicht bestanden');
});

test('Widerrufsliste nur von der eigenen Leitung', async () => {
  const { admin, anchor, cert } = await setup();
  admin.revoked.push(cert.id);
  const rv = await T.signRevocation(admin, 'leitung-pin', today);
  assert.deepEqual(await T.importRevocation(rv, anchor), [cert.id]);
  await assert.rejects(T.importRevocation({ ...rv, ids: [] }, anchor), /nicht von der eigenen/);
});

test('Stufe 2 erst, wenn alle Skills des Patches freigegeben sind', () => {
  const skills = [{ id: 'a', patch: 'p' }, { id: 'b', patch: 'p' }];
  const log = [{ skillId: 'a', state: 'freigegeben', approvedAt: '2026-12-01' }, { skillId: 'b', state: 'angefragt' }];
  assert.equal(C.level2Reached('p', log, skills).reached, false);
  log[1] = { skillId: 'b', state: 'freigegeben', approvedAt: '2026-12-10' };
  const r = C.level2Reached('p', log, skills);
  assert.equal(r.reached, true);
  assert.equal(r.last, '2026-12-10');
});

test('Freischaltung: Werkzeuge, Konzepte, abgelaufene Lizenzen', () => {
  const m = (id) => C.MODULES.find((x) => x.id === id);
  assert.ok(!C.MODULES.some((x) => ['wristcards', 'megacode', 'sr-doku'].includes(x.id))); // eigene Projekte, nicht Teil der Masters
  assert.equal(C.canAccess(m('master-airway'), [{ masters: 'all', sim: true }], today).ok, false);
  const klinik = C.redeemKey('demo-klinik', today);
  assert.equal(klinik.validUntil, '2027-12-16');
  assert.equal(C.canAccess(m('emergencysim'), [klinik], today, false).ok, true);
  assert.equal(C.canAccess(m('bga-trainer'), [klinik], today).ok, true);
  assert.equal(C.canAccess(m('labor'), [klinik], today, false).ok, false);
  assert.equal(C.canAccess(m('emergencysim'), [klinik], '2028-01-01', false).ok, false);
  assert.equal(C.redeemKey('falsch', today), null);
});

test('Patientendaten im Freitext werden erkannt', () => {
  assert.deepEqual(C.checkPersonalData('Tourniquet geübt am Phantom, 3 min'), []);
  assert.ok(C.checkPersonalData('Pat. Müller, geb. 12.03.1956').length >= 2);
  assert.ok(C.checkPersonalData('Fallnr 12345678').length === 1);
  assert.ok(C.checkPersonalData('Zimmer 12').length === 1);
});

test('Nachweis enthält nur Stufen, Ablauf und signierte Einträge', () => {
  const s = C.emptyState();
  s.profile.displayName = 'Test';
  s.log.push({ skillId: 'x', note: 'geheim', feedback: 'auch geheim', signed: { t: 'entry', skill: 'x' } });
  s.achievements.push({ patch: 'rea', level: 1, date: '2026-12-01', source: 'test' });
  const out = C.buildNachweis(s, today);
  assert.equal(out.t, 'nachweis');
  assert.match(out.pid, /^TN-/);
  assert.deepEqual(out.levels, [{ id: 'rea', level: 1, expires: '2028-12-01' }]);
  assert.equal(out.entries.length, 1);
  assert.ok(!JSON.stringify(out).includes('geheim'));
  assert.equal(C.level2FromVerified('bleed', [{ skill: 'tourniquet', result: 'bestanden' }]).reached, false);
});

test('Migration repariert alte oder kaputte Daten', () => {
  assert.equal(C.migrate(null).dataVersion, C.DATA_VERSION);
  const s = C.migrate({ profile: { displayName: 'A' }, log: 'kaputt' });
  assert.equal(s.profile.displayName, 'A');
  assert.ok(Array.isArray(s.log));
  assert.match(s.profile.pid, /^TN-/);
  assert.equal(C.migrate({ teachers: [{}] }).teachers, undefined);
});

test('Katalog ist in sich stimmig', () => {
  const pids = new Set(C.PATCHES.map((p) => p.id));
  for (const m of C.MODULES) for (const p of m.patches) assert.ok(pids.has(p), `${m.id}: ${p}`);
  for (const s of C.SKILLS) assert.ok(pids.has(s.patch), s.id);
  assert.equal(new Set(C.MODULES.map((m) => m.id)).size, C.MODULES.length);
});

test('SUMMIT: Stufe 3 in vier Patches plus geleitete Simulation', () => {
  const a = [];
  for (const p of ['air', 'bga', 'rea', 'cor']) for (const level of [1, 2, 3]) a.push({ patch: p, level, date: '2026-12-01' });
  assert.equal(C.summitProgress(a, today).reached, false);
  a.push({ patch: 'summit', level: 1, date: '2026-12-10' });
  assert.equal(C.summitProgress(a, today).reached, true);
});

test('Privatkauf bleibt nutzbar, nur Updates laufen ab', () => {
  const p = C.redeemKey('DEMO-PRIVAT', today);
  assert.equal(p.validUntil, null);
  assert.equal(p.updatesUntil, '2027-12-16');
  assert.equal(C.canAccess(C.MODULES.find((m) => m.id === 'master-cor'), [p], '2030-01-01', false).ok, true);
});

test('Modulmeldungen: nur Stufe 1, nur bekannte Module, keine Doppelten', () => {
  const s = C.emptyState();
  const m = { type: 'em-progress', patch: 'bga', level: 1, source: 'bga-trainer', detail: 'x', at: '2026-12-17T08:00:00Z' };
  assert.equal(C.applyModuleReport(s, m), true);
  assert.equal(C.applyModuleReport(s, m), false);
  assert.equal(C.applyModuleReport(s, { ...m, level: 2 }), false);
  assert.equal(C.applyModuleReport(s, { ...m, source: 'fremd' }), false);
  assert.equal(C.applyModuleReport(s, { ...m, patch: 'air' }), false, 'Modul meldet fremden Patch');
  assert.equal(C.patchStatus(s.achievements, 'bga', '2026-12-17').level, 1);
});

test('Simulator-Ergebnisse werden geprüft übernommen', () => {
  const s = C.emptyState();
  const r = { type: 'em-sim', scenario: 'polytrauma_shock', level: 2, status: 'solved', score: 81, at: '2026-12-17T09:00:00.000Z' };
  assert.equal(C.applySimResult(s, r), true);
  assert.equal(C.applySimResult(s, r), false);
  assert.equal(C.applySimResult(s, { ...r, scenario: 'gibtsnicht', at: 'b' }), false);
  assert.equal(C.applySimResult(s, { ...r, status: 'running', at: 'c' }), false);
  assert.equal(s.simResults.length, 1);
});

test('Workshop-Termin: signiert, prüfbar, passt zur Stufe', async () => {
  const admin = await T.adminSetup('ZNA', 'leitung-pin', 1000);
  let teacher = await T.teacherSetup('Dr. T', 'OÄ', 'teach1', 1000);
  teacher = T.acceptCert(teacher, await T.issueCert(admin, T.fromCode(T.certRequestCode(teacher)), { pin: 'leitung-pin', scopes: ['*'], exp: '2028-12-16', today }));
  const anchor = await T.importAnchor(T.fromCode(T.anchorCode(admin)));
  const w = await T.signWorkshop(teacher, { patch: 'bleed', targetLevel: 2, date: '2026-12-20', place: 'Skills-Lab' }, { pin: 'teach1', today });
  assert.equal((await T.verifyWorkshop(w, anchor, [])).ok, true);
  assert.equal((await T.verifyWorkshop({ ...w, date: '2026-12-21' }, anchor, [])).ok, false);
  await assert.rejects(T.signWorkshop(teacher, { patch: 'bleed', targetLevel: 2, date: '2020-01-01' }, { pin: 'teach1', today }), /Vergangenheit/);
  assert.equal(C.workshopFits(w, [], today).fits, false);
  assert.equal(C.workshopFits(w, [{ patch: 'bleed', level: 1, date: today }], today).fits, true);
});

test('Prototyp-Freischaltung öffnet nur eingebaute Lernmodule', () => {
  const m = (id) => C.MODULES.find((x) => x.id === id);
  assert.equal(C.canAccess(m('bga-trainer'), [], today).ok, true);
  assert.equal(C.canAccess(m('bga-trainer'), [], today, false).ok, false);
  // Ein Modul ohne `path` ist nicht zu oeffnen, auch mit Prototyp-Freischaltung.
  // (Stand 24.12.2026: Master of Airway; Master of Sono stand hier, bis er eingebaut wurde.)
  assert.equal(m('master-airway').path, undefined);
  assert.equal(C.canAccess(m('master-airway'), [], today).ok, false);
});

test('Beispielprofil: erkennbar fiktiv, behält Kennung und Lizenzen', () => {
  const base = C.emptyState(); base.entitlements = [{ sim: true }];
  const s = C.demoState(base, today);
  assert.equal(s.demo, true);
  assert.equal(s.profile.pid, base.profile.pid);
  assert.deepEqual(s.entitlements, base.entitlements);
  assert.equal(C.patchStatus(s.achievements, 'bga', today).level, 3);
  assert.ok(s.workshops.every((x) => x.demo && C.workshopFits(x.w, s.achievements, today).fits));
  assert.ok(s.log.every((e) => C.LOG_STATES[e.state]));
  assert.equal(base.achievements.length, 0); // Original unverändert
});

test('Zuletzt besucht: nur Hub-Routen, Station bleibt erhalten', () => {
  const s = C.emptyState();
  assert.equal(C.lastPlace(s), null);
  assert.ok(C.rememberPlace(s, '#modul-master-bleed/gurt', 'Master of Bleeding · Beckengurt: die Höhe'));
  assert.equal(C.lastPlace(s).h, '#modul-master-bleed/gurt');
  assert.equal(C.rememberPlace(s, '#modul-master-bleed/gurt', 'Master of Bleeding · Beckengurt: die Höhe'), false);
  assert.equal(C.rememberPlace(s, '#start', 'x'), false);
  assert.equal(C.rememberPlace(s, 'javascript:alert(1)', 'x'), false);
  assert.equal(C.rememberPlace(s, '#modul-x/<b>', 'x'), false);
  assert.ok(C.rememberPlace(s, '#skills-skill-tourniquet', 'Skill'));
  assert.ok(C.rememberPlace(s, '#sim-asthma-2', 'Simulator'));
  s.last.h = '#lizenz';
  assert.equal(C.lastPlace(s), null);
  assert.deepEqual(C.parseModuleRoute('master-cor/frequenz'), { id: 'master-cor', inner: 'frequenz' });
  assert.deepEqual(C.parseModuleRoute('master-cor'), { id: 'master-cor', inner: '' });
  assert.deepEqual(C.parseModuleRoute('master-cor/a b'), { id: 'master-cor', inner: '' });
  const bleed = C.MODULES.find((m) => m.id === 'master-bleed');
  assert.deepEqual(C.skillsForModule(bleed).map((x) => x.id), ['tourniquet', 'pelvic', 'packing']);
});

test('Starter Beatmung & Atemweg erst mit beiden Teiltests', () => {
  const s = C.emptyState();
  const msg = (source) => ({ type: 'em-progress', patch: 'air', level: 1, source, detail: 'x', at: '2026-12-17T10:00:00Z' });
  assert.equal(C.applyModuleReport(s, msg('master-air')), 'partial');
  assert.equal(C.applyModuleReport(s, msg('master-air')), false);
  assert.equal(s.achievements.length, 0);
  assert.deepEqual(C.starterParts(s, 'air').map((x) => x.done), [true, false]);
  assert.equal(C.applyModuleReport(s, msg('master-airway')), true);
  assert.equal(s.achievements.filter((a) => a.patch === 'air' && a.level === 1).length, 1);
  assert.equal(C.starterParts(s, 'bleed'), null);
  assert.ok(C.PATCHES.every((p) => !('work' in p)));
});

test('Fallmodul meldet em-case ohne Schweregrad, Simulatorfall nicht als em-case', () => {
  const s = C.emptyState();
  assert.equal(C.applySimResult(s, { type: 'em-case', scenario: 'fall5-dka', status: 'solved', score: 90, at: '2026-12-17T10:00:00Z' }), true);
  assert.equal(s.simResults[0].level, null);
  assert.equal(C.applySimResult(s, { type: 'em-case', scenario: 'sepsis_ards', status: 'solved', at: 'x' }), false);
  assert.equal(C.applySimResult(s, { type: 'em-sim', scenario: 'fall5-dka', level: 2, status: 'solved', at: 'y' }), false);
});

test('Kopplung Cor ↔ Engine: nur gültige Zustände werden weitergereicht', () => {
  const cor = { type: 'em-cor', v: 1, rhythmus: 'vhf', szenario: 'vhf', kammerfrequenzElektrisch: 140, kammerfrequenzWirksam: 110, vorhofSynchron: 0, regelmaessig: false, pulslos: false, t: 1000, extra: 'x' };
  const c = C.cleanCorState(cor);
  assert.equal(c.kammerfrequenzWirksam, 110); assert.equal(c.extra, undefined); assert.deepEqual(c.rrMs, []);
  assert.deepEqual(C.cleanCorState({ ...cor, rrMs: [400, 90, 520, 5000, 610] }).rrMs, [400, 520, 610]);
  assert.equal(C.cleanCorState({ ...cor, kammerfrequenzWirksam: 150 }), null);
  assert.equal(C.cleanCorState({ ...cor, rhythmus: 'quatsch' }), null);
  assert.equal(C.cleanMilieuState({ type: 'em-milieu', v: 1, kalium: 7.1, ph: 7.1, ischaemie: null }).kalium, 7.1);
  assert.equal(C.cleanMilieuState({ type: 'em-milieu', v: 1, kalium: 7.1, ph: 7.1, ischaemie: { region: 'septal', staerke: 1 } }), null);
});

// Alles loeschen muss auch den Fortschritt in den Modulen erfassen (Pruefroutine 28.12.2026)
test('wipeAll loescht Hub- und Modulschluessel, nichts Fremdes', () => {
  const m = new Map([['em-hub-v1', '1'], ['em-hub-vor-beispiel', '1'], ['em-hub-inbox', '1'],
    ['master-sono-fortschritt-v1', '1'], ['em-master-air-l1-progress', '1'], ['bga-trainer-abschlusstest', '1'],
    ['masterOfCor.v1', '1'], ['fall05-ketoazidose-fortschritt-v1', '1'], ['resuscitation-fortschritt-v1', '1'],
    ['theme', 'dark'], ['andere-app', 'x']]);
  const storage = { get length() { return m.size; }, key: (i) => [...m.keys()][i], removeItem: (k) => m.delete(k) };
  const weg = C.wipeAll(storage);
  assert.equal(weg.length, 9);
  assert.deepEqual([...m.keys()].sort(), ['andere-app', 'theme']);
});
