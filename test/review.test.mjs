import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../app/review.js';
import * as C from '../app/core.js';

const t = '2026-12-25';
const q = (mod, patch, n) => ({ id: `${mod}/s1/f${n}`, mod, patch, st: 's1', q: 'Frage ' + n, a: ['a', 'b'], r: 0, why: 'weil', src: [{ k: 'L', t: 'x', d: '' }] });
const QS = [...[1, 2, 3, 4].map((n) => q('master-bleed', 'bleed', n)), ...[5, 6, 7].map((n) => q('master-sono', 'sono', n))];
const withStarter = (...ps) => { const s = C.emptyState(); s.achievements = ps.map((p) => ({ patch: p, level: 1, date: '2020-01-01', source: 'x' })); return s; };

test('ohne Starter keine Fragen, mit (auch abgelaufenem) Starter nur dieser Patch', () => {
  assert.equal(R.pickToday(QS, C.emptyState(), t).length, 0);
  assert.ok(R.pickToday(QS, withStarter('bleed'), t).every((x) => x.patch === 'bleed'));
  const all = C.emptyState(); all.review.all = true;
  assert.equal(R.pickToday(QS, all, t).length, 5);
});
test('neue Fragen reihum gemischt, Tagesmenge begrenzt', () => {
  assert.deepEqual(R.pickToday(QS, withStarter('bleed', 'sono'), t).map((x) => x.patch), ['bleed', 'sono', 'bleed', 'sono', 'bleed']);
  const s = withStarter('bleed', 'sono'), got = [];
  for (let i = 0; i < 5; i++) { const x = R.pickToday(QS, s, t)[0]; got.push(x.patch); R.answer(s, x, 0, t); }
  assert.deepEqual(got, ['bleed', 'sono', 'bleed', 'sono', 'bleed']);
});
test('richtig verlängert, falsch setzt auf morgen zurück', () => {
  const s = withStarter('bleed');
  assert.deepEqual(R.answer(s, QS[0], 0, t), { ok: true, due: '2026-12-28' });
  assert.equal(R.answer(s, QS[0], 0, '2026-12-28').due, '2027-01-04');
  assert.deepEqual(R.answer(s, QS[0], 1, '2027-01-04'), { ok: false, due: '2027-01-05' });
  assert.deepEqual(s.review.cards[QS[0].id], { b: 0, due: '2027-01-05', n: 3, ok: 2 });
  for (let i = 0, d = '2027-01-05'; i < 10; i++) d = R.answer(s, QS[0], 0, d).due;
  assert.equal(s.review.cards[QS[0].id].b, R.INTERVALS.length - 1);
});
test('Tagesmenge zählt herunter, mehr auf Wunsch, am nächsten Tag neu, Fällige zuerst', () => {
  const s = withStarter('bleed', 'sono');
  for (let i = 0; i < 5; i++) R.answer(s, R.pickToday(QS, s, t)[0], 1, t);
  assert.equal(R.pickToday(QS, s, t).length, 0);
  R.moreToday(s, t); assert.equal(R.pickToday(QS, s, t).length, 2);
  const next = R.pickToday(QS, s, '2026-12-26');
  assert.equal(next.length, 5); assert.ok(next.every((x) => s.review.cards[x.id]));
});
test('kaputter Stand wird repariert, unvollständige Fragen fallen weg', () => {
  const s = C.migrate({ review: { cards: { 'x/y/z1': { b: 99, due: t }, '__proto__/a/b': { b: 0, due: t }, 'a/b/c': { b: 1, due: t, n: 2, ok: 1 } }, day: 'quatsch' } });
  assert.deepEqual(Object.keys(s.review.cards), ['a/b/c']);
  assert.deepEqual(C.migrate({}).review, R.emptyReview());
  assert.equal(R.cleanQuestions([QS[0], QS[0], { ...QS[1], why: '' }, { ...QS[2], r: 5 }, { ...QS[3], src: [] }]).length, 1);
});
test('Auffrischung steht nicht im Nachweis für die Leitung', () => {
  const s = withStarter('bleed'); R.answer(s, QS[0], 1, t);
  assert.ok(!JSON.stringify(C.buildNachweis(s, t)).includes('master-bleed/s1'));
});
