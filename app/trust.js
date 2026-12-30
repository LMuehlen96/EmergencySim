// Signierte Teacher-Freigabe – übernommen aus dem Skilltraining-Prototyp 0.1
// (Projektordner emergencymasters/skilltraining/, Konzept Abschnitt 4 und 6).
// Formate sind identisch (Präfix EMST1., kanonisches JSON, ECDSA P-256), damit Codes
// zwischen beiden Prototypen austauschbar bleiben. Läuft im Browser und in Node ≥ 20 (WebCrypto).
const cr = globalThis.crypto;
const enc = new TextEncoder(), dec = new TextDecoder();

export const b64u = (buf) => { const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf); let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
export const unb64u = (str) => { str = str.replace(/-/g, '+').replace(/_/g, '/'); while (str.length % 4) str += '='; const s = atob(str); return Uint8Array.from(s, (c) => c.charCodeAt(0)); };
export function canon(v) {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  return JSON.stringify(v);
}
const strip = (o, k = 'sig') => { const c = { ...o }; delete c[k]; return c; };
async function sha256hex(str) { const h = await cr.subtle.digest('SHA-256', enc.encode(str)); return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, '0')).join(''); }
const ALG = { name: 'ECDSA', namedCurve: 'P-256' }, SIG = { name: 'ECDSA', hash: 'SHA-256' };
export const PIN_ITERATIONS = 310000;

export const rid = (n = 10) => { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; return [...cr.getRandomValues(new Uint8Array(n))].map((x) => a[x % a.length]).join(''); };
async function pubJwk(k) { const j = await cr.subtle.exportKey('jwk', k); return { kty: j.kty, crv: j.crv, x: j.x, y: j.y }; }
export async function signObj(priv, obj) { return b64u(await cr.subtle.sign(SIG, priv, enc.encode(canon(obj)))); }
export async function verifyObj(pub, obj, sig) {
  try { const k = await cr.subtle.importKey('jwk', { ...pub, ext: true }, ALG, false, ['verify']); return await cr.subtle.verify(SIG, k, unb64u(sig), enc.encode(canon(obj))); } catch { return false; }
}
export async function fingerprint(pub) { const h = await sha256hex(canon(pub)); return h.slice(0, 16).toUpperCase().match(/.{4}/g).join('-'); }
async function pinKey(pin, salt, iterations) {
  const base = await cr.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveKey']);
  return cr.subtle.deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
// iterations nur für Tests absenkbar; gespeichert wird sie mit, damit Öffnen immer passt.
export async function sealPriv(priv, pin, iterations = PIN_ITERATIONS) {
  const jwk = await cr.subtle.exportKey('jwk', priv);
  const salt = cr.getRandomValues(new Uint8Array(16)), iv = cr.getRandomValues(new Uint8Array(12));
  const ct = await cr.subtle.encrypt({ name: 'AES-GCM', iv }, await pinKey(pin, salt, iterations), enc.encode(JSON.stringify(jwk)));
  return { salt: b64u(salt), iv: b64u(iv), ct: b64u(ct), it: iterations };
}
export async function openPriv(sealed, pin) {
  let pt;
  try { pt = await cr.subtle.decrypt({ name: 'AES-GCM', iv: unb64u(sealed.iv) }, await pinKey(pin, unb64u(sealed.salt), sealed.it || PIN_ITERATIONS), unb64u(sealed.ct)); } catch { throw new Error('PIN falsch.'); }
  return cr.subtle.importKey('jwk', JSON.parse(dec.decode(pt)), ALG, false, ['sign']);
}
export const toCode = (o) => 'EMST1.' + b64u(enc.encode(JSON.stringify(o)));
export function fromCode(c) {
  c = (c || '').trim().replace(/\s+/g, '');
  if (!c.startsWith('EMST1.')) throw new Error('Kein gültiger Code (Präfix EMST1. fehlt).');
  try { return JSON.parse(dec.decode(unb64u(c.slice(6)))); } catch { throw new Error('Code ist beschädigt oder unvollständig.'); }
}

// ---------- Rollen-Einrichtung ----------
export async function adminSetup(org, pin, iterations) {
  const kp = await cr.subtle.generateKey(ALG, true, ['sign', 'verify']);
  const pub = await pubJwk(kp.publicKey);
  return { org, pub, fp: await fingerprint(pub), sealed: await sealPriv(kp.privateKey, pin, iterations), certs: [], revoked: [] };
}
export const anchorCode = (a) => toCode({ t: 'anchor', v: 1, org: a.org, pub: a.pub });
export async function importAnchor(o) { if (o.t !== 'anchor') throw new Error('Kein Vertrauensanker.'); return { org: o.org, pub: o.pub, fp: await fingerprint(o.pub) }; }

export async function teacherSetup(name, role, pin, iterations) {
  const kp = await cr.subtle.generateKey(ALG, true, ['sign', 'verify']);
  return { name, role, pub: await pubJwk(kp.publicKey), sealed: await sealPriv(kp.privateKey, pin, iterations), cert: null, issued: [] };
}
export const certRequestCode = (t) => toCode({ t: 'treq', v: 1, name: t.name, role: t.role, pub: t.pub });

export async function issueCert(admin, treq, { pin, scopes, exp, today }) {
  if (treq.t !== 'treq') throw new Error('Keine Zertifikat-Anfrage.');
  if (!scopes.length) throw new Error('Mindestens einen Skill wählen.');
  const priv = await openPriv(admin.sealed, pin);
  const cert = { t: 'tcert', v: 1, id: 'T-' + rid(8), name: treq.name, role: treq.role, scopes, pub: treq.pub, iat: today, exp, iss: admin.fp };
  cert.sig = await signObj(priv, cert);
  return cert;
}
export function acceptCert(teacher, cert) {
  if (cert.t !== 'tcert') throw new Error('Kein Zertifikat-Code.');
  if (canon(cert.pub) !== canon(teacher.pub)) throw new Error('Zertifikat gehört zu einem anderen Schlüssel.');
  return { ...teacher, cert };
}
export async function signRevocation(admin, pin, today) {
  const priv = await openPriv(admin.sealed, pin);
  const rv = { t: 'revoc', v: 1, iss: admin.fp, ids: admin.revoked, iat: today };
  rv.sig = await signObj(priv, rv);
  return rv;
}
export async function importRevocation(o, anchor) {
  if (o.t !== 'revoc') throw new Error('Keine Widerrufsliste.');
  if (!anchor || o.iss !== anchor.fp || !(await verifyObj(anchor.pub, strip(o), o.sig))) throw new Error('Widerrufsliste nicht von der eigenen Ausbildungsleitung signiert.');
  return o.ids;
}

// ---------- Freigabe ----------
// Bestehensregel aus dem Skilltraining-Prototyp [P]: kein kritischer Punkt „nicht erfüllt“,
// höchstens 2 Punkte „nicht erfüllt“, Gesamteindruck ≥ 3.
export function resultFor(checklist, items, grs) {
  const critFail = checklist.some((c) => c.crit && items[c.id] === 'nok');
  const nok = Object.values(items).filter((v) => v === 'nok').length;
  return { result: !critFail && nok <= 2 && grs >= 3 ? 'bestanden' : 'nicht bestanden', critFail };
}
export async function signEntry(teacher, preq, { pin, items, grs, date, checklist, kind = preq.kind || 'phantom', today }) {
  if (preq.t !== 'preq') throw new Error('Das ist kein Anfrage-Code.');
  if (!teacher.cert) throw new Error('Kein Teacher-Zertifikat.');
  if (teacher.cert.exp < today) throw new Error('Teacher-Zertifikat abgelaufen.');
  const sc = teacher.cert.scopes || [];
  if (!sc.includes('*') && !sc.includes(preq.skill)) throw new Error('Du bist für diesen Skill nicht freigeschaltet.');
  for (const c of checklist) if (!items[c.id]) throw new Error('Bitte alle Punkte bewerten.');
  if (!grs) throw new Error('Bitte Gesamteindruck wählen.');
  if (!date || date > today) throw new Error('Datum ungültig.');
  const { result } = resultFor(checklist, items, grs);
  const priv = await openPriv(teacher.sealed, pin);
  const entry = { t: 'entry', v: 1, id: rid(12), pid: preq.pid, skill: preq.skill, kind, nonce: preq.nonce, result, items, grs, date, cert: teacher.cert };
  entry.sig = await signObj(priv, entry);
  return entry;
}
export async function verifyCert(cert, anchor) {
  if (!cert || cert.t !== 'tcert') return ['Kein Teacher-Zertifikat enthalten.'];
  if (!anchor) return ['Kein Vertrauensanker (Ausbildungsleitung) importiert.'];
  if (cert.iss !== anchor.fp) return ['Zertifikat stammt nicht von der importierten Ausbildungsleitung.'];
  if (!(await verifyObj(anchor.pub, strip(cert), cert.sig))) return ['Signatur des Teacher-Zertifikats ungültig.'];
  return [];
}
export async function verifyEntry(e, anchor, revoked, pid) {
  const r = [];
  if (!e || e.t !== 'entry') return { ok: false, r: ['Kein Logbuch-Eintrag.'] };
  r.push(...(await verifyCert(e.cert, anchor)));
  if (!r.length) {
    if (!(await verifyObj(e.cert.pub, strip(e), e.sig))) r.push('Signatur des Teachers ungültig – Eintrag wurde verändert oder gefälscht.');
    if (e.date < e.cert.iat || e.date > e.cert.exp) r.push('Eintrag liegt außerhalb der Gültigkeit des Teacher-Zertifikats.');
    if (!(e.cert.scopes || []).includes('*') && !(e.cert.scopes || []).includes(e.skill)) r.push('Teacher ist für diesen Skill nicht freigeschaltet.');
    if ((revoked || []).includes(e.cert.id)) r.push('Teacher-Zertifikat wurde widerrufen.');
  }
  if (pid && e.pid !== pid) r.push('Eintrag gehört zu einer anderen Teilnehmer-ID.');
  return { ok: !r.length, r };
}

// ---------- Workshop-Termine (Erweiterung des Hubs, gleiches Signaturverfahren) ----------
// termin {t:"termin", v:1, id, patch, targetLevel 2–4, skill?, date, time, place, seats, note, cert(tcert), sig}
export async function signWorkshop(teacher, w, { pin, today }) {
  if (!teacher.cert) throw new Error('Kein Teacher-Zertifikat.');
  if (teacher.cert.exp < today) throw new Error('Teacher-Zertifikat abgelaufen.');
  if (!w.patch || !(w.targetLevel >= 2 && w.targetLevel <= 4)) throw new Error('Patch und Zielstufe angeben.');
  if (!w.date || w.date < today) throw new Error('Datum fehlt oder liegt in der Vergangenheit.');
  const priv = await openPriv(teacher.sealed, pin);
  const t = { t: 'termin', v: 1, id: rid(10), patch: w.patch, targetLevel: w.targetLevel, skill: w.skill || undefined, date: w.date, time: w.time || '', place: String(w.place || '').slice(0, 80), seats: w.seats ? Number(w.seats) : undefined, note: String(w.note || '').slice(0, 200), cert: teacher.cert };
  t.sig = await signObj(priv, t);
  return t;
}
// ---------- Aufträge (gleiches Signaturverfahren, nicht an eine Person gebunden) ----------
// auftrag {t:"auftrag", v:1, id, kind:"fall"|"modul"|"ort", ref, level?, title?, due, note, iat, cert(tcert), sig}
export async function signAssignment(teacher, a, { pin, today }) {
  if (!teacher.cert) throw new Error('Kein Teacher-Zertifikat.');
  if (teacher.cert.exp < today) throw new Error('Teacher-Zertifikat abgelaufen.');
  if (!a.ref || !['fall', 'modul', 'ort'].includes(a.kind)) throw new Error('Bitte einen Fall oder eine Lektion wählen.');
  if (!a.due || a.due < today) throw new Error('Frist fehlt oder liegt in der Vergangenheit.');
  const priv = await openPriv(teacher.sealed, pin);
  const o = { t: 'auftrag', v: 1, id: rid(10), kind: a.kind, ref: a.ref, level: a.level || undefined, title: a.title ? String(a.title).slice(0, 90) : undefined, due: a.due, note: String(a.note || '').slice(0, 200), iat: today, cert: teacher.cert };
  o.sig = await signObj(priv, o);
  return o;
}
export async function verifyAssignment(a, anchor, revoked) {
  if (!a || a.t !== 'auftrag') return { ok: false, r: ['Kein Auftrags-Code.'] };
  const r = await verifyCert(a.cert, anchor);
  if (!r.length) {
    if (!(await verifyObj(a.cert.pub, strip(a), a.sig))) r.push('Signatur ungültig – Auftrag wurde verändert.');
    if (a.iat < a.cert.iat || a.iat > a.cert.exp) r.push('Auftrag liegt außerhalb der Gültigkeit des Teacher-Zertifikats.');
    if ((revoked || []).includes(a.cert.id)) r.push('Teacher-Zertifikat wurde widerrufen.');
  }
  return { ok: !r.length, r };
}
export async function verifyWorkshop(w, anchor, revoked) {
  if (!w || w.t !== 'termin') return { ok: false, r: ['Kein Termin-Code.'] };
  const r = await verifyCert(w.cert, anchor);
  if (!r.length) {
    if (!(await verifyObj(w.cert.pub, strip(w), w.sig))) r.push('Signatur ungültig – Termin wurde verändert.');
    if ((revoked || []).includes(w.cert.id)) r.push('Teacher-Zertifikat wurde widerrufen.');
  }
  return { ok: !r.length, r };
}
