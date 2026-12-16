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
  assert.equal(C.canAccess(m('megacode'), [], today).ok, false);
  assert.equal(C.canAccess(m('master-air'), [{ masters: 'all', sim: true }], today).ok, false);
  const klinik = C.redeemKey('demo-klinik', today);
  assert.equal(klinik.validUntil, '2027-12-16');
  assert.equal(C.canAccess(m('emergencysim'), [klinik], today).ok, true);
  assert.equal(C.canAccess(m('bga-trainer'), [klinik], today).ok, true);
  assert.equal(C.canAccess(m('labor'), [klinik], today).ok, false);
  assert.equal(C.canAccess(m('emergencysim'), [klinik], '2028-01-01').ok, false);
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
  assert.equal(C.canAccess(C.MODULES.find((m) => m.id === 'master-cor'), [p], '2030-01-01').ok, true);
});
