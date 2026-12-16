import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../app/core.js';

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
  e = C.transition(e, 'request', { today });
  assert.equal(e.state, 'angefragt');
});

test('Logbuch: keine Selbstfreigabe, PIN und Checkliste nötig', () => {
  let e = C.newLogEntry('tourniquet', today, 'x2');
  for (const a of ['read', 'mental', 'request']) e = C.transition(e, a, { today });
  const teacher = { id: 't1', name: 'T. Eacher' };
  assert.throws(() => C.transition(e, 'approve', { today, teacher: { id: 'u1', name: 'Ich' }, learnerId: 'u1', pinOk: true }), /selbst/);
  assert.throws(() => C.transition(e, 'approve', { today, teacher, learnerId: 'u1', pinOk: false }), /PIN/);
  assert.throws(() => C.transition(e, 'approve', { today, teacher, learnerId: 'u1', pinOk: true, checklist: [true, false] }), /Checkliste/);
  const ok = C.transition(e, 'approve', { today, teacher, learnerId: 'u1', pinOk: true, checklist: [true, true] });
  assert.equal(ok.state, 'freigegeben');
  assert.equal(e.state, 'angefragt', 'Original bleibt unverändert');
  const back = C.transition(e, 'return', { today, reason: 'Zeit nicht dokumentiert' });
  assert.equal(C.transition(back, 'request', { today }).state, 'angefragt');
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

test('Teilen mit Leitung enthält nur Stufen und Ablaufdaten', () => {
  const s = C.emptyState();
  s.profile.displayName = 'Test';
  s.log.push({ skillId: 'x', note: 'geheim' });
  s.achievements.push({ patch: 'rea', level: 1, date: '2026-12-01', source: 'test' });
  const out = C.shareSummary(s, today);
  assert.deepEqual(out.patches, [{ id: 'rea', level: 1, expires: '2028-12-01' }]);
  assert.ok(!JSON.stringify(out).includes('geheim'));
});

test('Migration repariert alte oder kaputte Daten', () => {
  assert.equal(C.migrate(null).dataVersion, C.DATA_VERSION);
  const s = C.migrate({ profile: { displayName: 'A' }, log: 'kaputt' });
  assert.equal(s.profile.displayName, 'A');
  assert.ok(Array.isArray(s.log));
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
