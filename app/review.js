// EmergencyMasters Hub – Auffrischung (verteiltes Wiederholen), ohne DOM, testbar mit node --test
// Fragen kommen aus modules/auffrischung.js (aus den Mastern erzeugt, tools/auffrischung.mjs) und liegen nicht im Repo.
// Grundlage: verteiltes digitales Lernen verbessert Wissen gegenüber geballtem Lernen (Martinengo 2024,
// doi:10.2196/57760, SMD 0,32). Die konkreten Abstände und die Tagesmenge sind PROJEKTFESTLEGUNGEN, nicht belegt.
export const INTERVALS = [1, 3, 7, 21, 60, 120]; // Tage bis zur nächsten Wiederholung je Fach 0–5
export const PER_DAY = 5;
const ID = /^[a-z0-9-]{1,40}\/[A-Za-z0-9_.-]{1,40}\/[a-z0-9]{1,12}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function addDays(iso, n) {
  const x = new Date(iso + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10);
}
export function emptyReview() { return { cards: {}, day: '', done: 0, extra: 0, all: false }; }
export function cleanReview(r) {
  const out = emptyReview();
  if (!r || typeof r !== 'object') return out;
  for (const [id, c] of Object.entries(r.cards || {})) {
    if (!ID.test(id) || !c || !DAY.test(c.due) || !Number.isInteger(c.b) || c.b < 0 || c.b >= INTERVALS.length) continue;
    out.cards[id] = { b: c.b, due: c.due, n: Math.max(0, c.n | 0), ok: Math.max(0, c.ok | 0) };
  }
  if (DAY.test(r.day)) { out.day = r.day; out.done = Math.max(0, r.done | 0); out.extra = Math.max(0, r.extra | 0); }
  out.all = r.all === true;
  return out;
}
// Nur vollständige Fragen: mindestens zwei Antworten, gültiger Index, Erklärung und Quelle.
export function cleanQuestions(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).filter((q) => {
    const ok = q && ID.test(q.id) && !seen.has(q.id) && q.q && q.why && Array.isArray(q.a) && q.a.length >= 2
      && Number.isInteger(q.r) && q.r >= 0 && q.r < q.a.length && Array.isArray(q.src) && q.src.length > 0;
    if (ok) seen.add(q.id);
    return ok;
  });
}
// Wiederholt wird, was gelernt ist: Patches mit Starter (auch abgelaufen) oder bestandenem Teiltest.
export function learnedPatches(state) {
  return new Set([...(state.achievements || []), ...(state.partials || [])].map((x) => x.patch));
}
export function eligible(questions, state) {
  if (state.review.all) return questions;
  const p = learnedPatches(state);
  return questions.filter((q) => p.has(q.patch));
}
// Fällige zuerst (älteste Fälligkeit), dann neue Fragen, reihum aus den Modulen gemischt.
export function pickToday(questions, state, today) {
  const R = state.review, sameDay = R.day === today;
  const left = PER_DAY + (sameDay ? R.extra : 0) - (sameDay ? R.done : 0);
  if (left <= 0) return [];
  const pool = eligible(questions, state);
  const due = pool.filter((q) => R.cards[q.id] && R.cards[q.id].due <= today).sort((a, b) => (R.cards[a.id].due < R.cards[b.id].due ? -1 : R.cards[a.id].due > R.cards[b.id].due ? 1 : 0));
  const byMod = new Map();
  for (const q of pool) if (!R.cards[q.id]) { if (!byMod.has(q.mod)) byMod.set(q.mod, []); byMod.get(q.mod).push(q); }
  // Nach jeder Antwort wird neu gewählt: das Modul mit den wenigsten bisher gesehenen Fragen kommt zuerst dran.
  const seen = (mod) => pool.filter((q) => q.mod === mod && R.cards[q.id]).length;
  const lists = [...byMod].map(([mod, l]) => [seen(mod), l]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const fresh = [];
  for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (l[i]) fresh.push(l[i]);
  return [...due, ...fresh].slice(0, left);
}
// Richtig: ein Fach weiter. Falsch: zurück ins erste Fach, morgen wieder.
export function answer(state, q, choice, today) {
  const R = state.review, old = R.cards[q.id], ok = choice === q.r;
  const b = ok ? Math.min(old ? old.b + 1 : 1, INTERVALS.length - 1) : 0;
  R.cards[q.id] = { b, due: addDays(today, INTERVALS[b]), n: (old ? old.n : 0) + 1, ok: (old ? old.ok : 0) + (ok ? 1 : 0) };
  if (R.day !== today) { R.day = today; R.done = 0; R.extra = 0; }
  R.done++;
  return { ok, due: R.cards[q.id].due };
}
export function moreToday(state, today) {
  const R = state.review;
  if (R.day !== today) { R.day = today; R.done = 0; R.extra = 0; }
  R.extra += PER_DAY;
}
export function nextDue(questions, state) {
  return eligible(questions, state).map((q) => state.review.cards[q.id]?.due).filter(Boolean).sort()[0] || null;
}
