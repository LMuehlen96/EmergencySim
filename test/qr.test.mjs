import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Q from '../app/qr.js';
import * as T from '../app/trust.js';
import * as C from '../app/core.js';
import { encodeQR } from '../app/qr-lib/index.js';
import { decodeQR } from '../app/qr-lib/decode.js';

const today = '2026-12-25';
const sk = C.SKILLS.find((s) => s.id === 'tourniquet');
async function setup() {
  const admin = await T.adminSetup('ZNA', 'leitung-pin', 1000);
  let teacher = await T.teacherSetup('Dr. T', 'OÄ', 'teach1', 1000);
  teacher = T.acceptCert(teacher, await T.issueCert(admin, T.fromCode(T.certRequestCode(teacher)), { pin: 'leitung-pin', scopes: ['*'], exp: '2028-12-16', today }));
  return { teacher, anchor: await T.importAnchor(T.fromCode(T.anchorCode(admin))) };
}
async function release(teacher, fb = 'Gut gemacht, ruhig geblieben.') {
  const preq = { t: 'preq', v: 1, pid: 'TN-A', skill: 'tourniquet', kind: 'phantom', nonce: 'N1' };
  const entry = await T.signEntry(teacher, preq, { pin: 'teach1', items: Object.fromEntries(sk.checklist.map((c) => [c.id, 'ok'])), grs: 4, date: today, checklist: sk.checklist, today });
  return T.toCode({ t: 'release', v: 1, entry, fb, sup: 3 });
}
// Bild wie vom Bildschirm: 4 Pixel je Modul, RGBA
function photo(text) {
  const m = encodeQR(text, 'raw', { ecc: 'medium', encoding: 'alphanumeric', border: 4 }), k = 4, n = m.length * k, data = new Uint8ClampedArray(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const o = (y * n + x) * 4, v = m[(y / k) | 0][(x / k) | 0] ? 0 : 255; data[o] = data[o + 1] = data[o + 2] = v; data[o + 3] = 255; }
  return { width: n, height: n, data };
}
async function collect(parts) { const c = Q.collector(); let r; for (const p of parts) r = await c.add(p); return r; }

test('base45 hin und zurück, auch ungerade Länge', () => {
  for (const n of [0, 1, 2, 3, 255, 256]) { const b = Uint8Array.from({ length: n }, (_, i) => (i * 37 + 200) & 255); assert.deepEqual(Q.fromBase45(Q.toBase45(b)), b); }
  assert.throws(() => Q.fromBase45(':::'));
});

test('Freigabe über echte QR-Bilder: Code identisch, Signatur gültig', async () => {
  const { teacher, anchor } = await setup();
  const code = await release(teacher), parts = await Q.toParts(code);
  assert.ok(parts.length > 1 && parts.length <= 5, `${parts.length} Teile`);
  const r = await collect(parts.map((p) => decodeQR(photo(p))).reverse());
  assert.equal(r.code, code);
  assert.equal((await T.verifyEntry(T.fromCode(r.code).entry, anchor, [], 'TN-A')).ok, true);
});

test('Sammeln: doppelt, fremd, vermischt, beschädigt', async () => {
  const { teacher } = await setup();
  const a = await Q.toParts(await release(teacher, 'eins')), b = await Q.toParts(await release(teacher, 'zwei'));
  const c = Q.collector();
  assert.equal(await c.add('https://example.org'), null);
  assert.equal((await c.add(a[0])).have, 1);
  assert.equal((await c.add(a[0])).have, 1);
  assert.equal((await c.add(b[0])).have, 1, 'anderer Code beginnt neu');
  const bad = a.slice(); const l = bad[1]; bad[1] = l.slice(0, 20) + (l[20] === '0' ? '1' : '0') + l.slice(21);
  await assert.rejects(collect(bad), /beschädigt/);
});

test('Aufgeblähter Code wird abgebrochen', async () => {
  const parts = await Q.toParts('EMST1.' + T.b64u(new Uint8Array(400000)));
  await assert.rejects(collect(parts), /beschädigt/);
});

test('Aufsicht: Vergleich, Anfrage speichert, nichts davon im Nachweis', async () => {
  assert.equal(C.compareSup(4, 2).d, 2); assert.equal(C.compareSup(2, 2).d, 0); assert.equal(C.compareSup(null, 2), null); assert.equal(C.cleanSup('3'), null);
  let e = C.newLogEntry('tourniquet', today, 'x');
  for (const a of ['read', 'mental']) e = C.transition(e, a, { today });
  e = C.transition(e, 'request', { today, nonce: 'N1', selfSup: 4 });
  assert.equal(e.selfSup, 4);
  const { teacher, anchor } = await setup();
  const rel = T.fromCode(await release(teacher));
  const n = C.transition(e, 'release', { today, signed: rel.entry, check: await T.verifyEntry(rel.entry, anchor, [], 'TN-A') });
  n.teacherSup = rel.sup;
  const s = C.emptyState(); s.log.push(n);
  assert.ok(!/[sS]up"/.test(JSON.stringify(C.buildNachweis(s, today))));
});

test('Auftrag: signiert, Ziel geprüft, erledigt nur bei passendem Ergebnis', async () => {
  const { teacher, anchor } = await setup();
  const sign = (x) => T.signAssignment(teacher, { due: '2027-01-10', ...x }, { pin: 'teach1', today });
  const a = await sign({ kind: 'fall', ref: 'sepsis_ards', level: 2 });
  assert.equal((await T.verifyAssignment(a, anchor, [])).ok, true);
  assert.equal((await T.verifyAssignment({ ...a, level: 1 }, anchor, [])).ok, false);
  assert.equal((await T.verifyAssignment(a, anchor, [teacher.cert.id])).ok, false);
  await assert.rejects(sign({ kind: 'fall', ref: 'sepsis_ards', level: 2, due: '2026-12-01' }), /Frist/);
  assert.equal(C.assignmentTarget(a).href, '#sim-sepsis_ards-2');
  assert.equal(C.assignmentTarget({ kind: 'ort', ref: 'javascript:alert(1)' }), null);
  assert.equal(C.assignmentTarget({ kind: 'ort', ref: '#modul-gibtsnicht/x' }), null);
  assert.ok(C.assignmentTarget({ kind: 'ort', ref: '#modul-master-bleed/komp', title: 'Kompensation' }));
  const s = C.emptyState(), done = (level, status, at) => { s.simResults = [{ scenario: 'sepsis_ards', level, status, at }]; return !!C.assignmentDone(s, { a }, today); };
  assert.equal(done(1, 'solved', '2026-12-26T12:00:00Z'), false);
  assert.equal(done(2, 'failed', '2026-12-26T12:00:00Z'), false);
  assert.equal(done(3, 'solved', '2026-12-20T12:00:00Z'), false);
  assert.equal(done(3, 'solved', '2026-12-26T12:00:00Z'), true);
  const m = { a: { kind: 'modul', ref: 'master-air', iat: today } };
  assert.equal(C.assignmentDone(s, m, today), null);
  s.partials.push({ patch: 'air', source: 'master-air', date: today });
  assert.ok(C.assignmentDone(s, m, today));
  assert.ok(C.migrate({ assignments: 'kaputt' }).assignments.length === 0);
});

test('Lektionsauftrag nennt die Station, wenn der Titel nur der Modulname ist', () => {
  const ref = '#modul-master-sono/l9-haut';
  assert.equal(C.assignmentTarget({ kind: 'ort', ref, title: 'Master of Sono' }).title, 'Master of Sono · Station l9-haut');
  assert.equal(C.assignmentTarget({ kind: 'ort', ref, title: 'Master of Sono · Hautinfekte' }).title, 'Master of Sono · Hautinfekte');
  assert.equal(C.assignmentTarget({ kind: 'ort', ref: '#modul-master-sono', title: 'Master of Sono' }).title, 'Master of Sono');
});

// Rollen: Teacher sieht nur seine Kategorien, Organisator alle (Lars 25.12.2026)
test('memberForScopes zeigt nur Skills und Patches des Zertifikats', () => {
  const sk = [{ id: 'a1', patch: 'air', title: 'A1', checklist: [] }, { id: 'b1', patch: 'bga', title: 'B1', checklist: [] }];
  const m = { pid: 'P1', name: 'X', at: '2026-12-25', levels: [{ id: 'air', level: 2, expires: '2027-12-25' }, { id: 'bga', level: 1, expires: '2027-12-25' }],
    valid: [{ skill: 'a1', date: '2026-12-01' }, { skill: 'b1', date: '2026-12-02' }], invalid: 3 };
  const t = C.memberForScopes(m, ['a1'], sk);
  assert.deepEqual(t.valid.map((e) => e.skill), ['a1']);
  assert.deepEqual(t.levels.map((l) => l.id), ['air']);
  assert.equal(C.memberForScopes(m, ['*'], sk).valid.length, 2);
  assert.equal(C.memberForScopes(m, [], sk), null);
  assert.equal(C.memberForScopes(m, ['a1'], sk).invalid, 0);
});

test('teamReport enthält nur Stufen und Freigaben, keine Notizen', () => {
  const m = { pid: 'P1', name: 'X', at: '2026-12-25', levels: [{ id: 'air', level: 2, expires: '2027-12-25' }],
    valid: [{ skill: 'a1', date: '2026-12-01' }], invalid: 0, note: 'geheim', feedback: 'auch geheim' };
  const r = C.teamReport([m], '2026-12-25', 'ZNA Muster');
  assert.match(r, /ZNA Muster/);
  assert.match(r, /P1/);
  assert.equal(/geheim/.test(r), false);
});
