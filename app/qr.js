// Transport von EMST1-Codes als QR-Code. Ohne DOM, läuft auch in Node.
// Der QR-Code ist nur ein anderer Weg für denselben Text: Signatur und Prüfung (trust.js) bleiben unverändert.
// Teil: EMQ1 <Prüfsumme 6> <Nr. 2> <Anzahl 2> <Verfahren Z|R> <Daten base45>, nur Zeichen des alphanumerischen QR-Modus.
import { b64u, unb64u } from './trust.js';

export const PART_CHARS = 440; // ergibt höchstens QR-Version 13 bei Fehlerkorrektur M, vom Bildschirm gut lesbar
export const MAX_PARTS = 40;
const MAX_BYTES = 200000; // Schutz vor absichtlich aufgeblähten Codes
const A45 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';

export function toBase45(b) {
  let s = '';
  for (let i = 0; i < b.length; i += 2) {
    if (i + 1 < b.length) { const n = b[i] * 256 + b[i + 1]; s += A45[n % 45] + A45[Math.floor(n / 45) % 45] + A45[Math.floor(n / 2025)]; }
    else s += A45[b[i] % 45] + A45[Math.floor(b[i] / 45)];
  }
  return s;
}
export function fromBase45(s) {
  const out = [], v = [...s].map((c) => A45.indexOf(c));
  if (v.includes(-1) || s.length % 3 === 1) throw new Error('QR-Code ist beschädigt.');
  for (let i = 0; i < v.length; i += 3) {
    const three = i + 2 < v.length, n = v[i] + v[i + 1] * 45 + (three ? v[i + 2] * 2025 : 0);
    if (n > (three ? 65535 : 255)) throw new Error('QR-Code ist beschädigt.');
    if (three) out.push(n >> 8, n & 255); else out.push(n);
  }
  return Uint8Array.from(out);
}
// Prüfsumme gegen Übertragungsfehler und vermischte Codes, kein Schutz vor Fälschung (das leistet die Signatur).
function checksum(b) { let h = 0x811c9dc5; for (const x of b) h = Math.imul(h ^ x, 0x01000193) >>> 0; return h.toString(36).toUpperCase().padStart(7, '0').slice(-6); }

async function pipe(bytes, stream) {
  const w = stream.writable.getWriter(); w.write(bytes).catch(() => {}); w.close().catch(() => {});
  const r = stream.readable.getReader(), parts = []; let n = 0;
  for (;;) {
    const { done, value } = await r.read(); if (done) break;
    n += value.length; if (n > MAX_BYTES) { r.cancel().catch(() => {}); throw new Error('Code ist zu groß.'); }
    parts.push(value);
  }
  const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

export async function toParts(code) {
  if (!code.startsWith('EMST1.')) throw new Error('Kein gültiger Code.');
  const raw = unb64u(code.slice(6));
  let data = raw, how = 'R';
  if (typeof CompressionStream === 'function') { const z = await pipe(raw, new CompressionStream('deflate-raw')); if (z.length < raw.length) { data = z; how = 'Z'; } }
  const body = toBase45(data), total = Math.ceil(body.length / PART_CHARS), id = checksum(raw), p2 = (n) => String(n).padStart(2, '0');
  if (total > MAX_PARTS) throw new Error('Zu groß für QR-Codes. Bitte den Text kopieren.');
  return Array.from({ length: total }, (_, i) => `EMQ1${id}${p2(i + 1)}${p2(total)}${how}${body.slice(i * PART_CHARS, (i + 1) * PART_CHARS)}`);
}

// Sammelt gescannte Teile in beliebiger Reihenfolge. add() liefert { have, total, code? }, oder null bei fremden QR-Codes.
export function collector() {
  let id = null, total = 0, how = '', got = new Map();
  return {
    async add(text) {
      const t = String(text || '');
      if (t.startsWith('EMST1.')) return { have: 1, total: 1, code: t };
      const m = /^EMQ1([0-9A-Z]{6})(\d\d)(\d\d)([ZR])([0-9A-Z $%*+\-./:]+)$/.exec(t);
      if (!m) return null;
      const nr = +m[2], n = +m[3];
      if (nr < 1 || n < 1 || nr > n || n > MAX_PARTS) return null;
      if (m[1] !== id || n !== total || m[4] !== how) { id = m[1]; total = n; how = m[4]; got = new Map(); } // anderer Code: neu beginnen
      got.set(nr, m[5]);
      if (got.size < total) return { have: got.size, total, missing: Array.from({ length: total }, (_, i) => i + 1).filter((i) => !got.has(i)) };
      const wanted = id, z = how, body = Array.from({ length: total }, (_, i) => got.get(i + 1)).join('');
      id = null; got = new Map();
      if (z === 'Z' && typeof DecompressionStream !== 'function') throw new Error('Dieser Browser kann den QR-Code nicht entpacken. Bitte den Text kopieren.');
      let raw;
      try { raw = fromBase45(body); if (z === 'Z') raw = await pipe(raw, new DecompressionStream('deflate-raw')); } catch { throw new Error('QR-Code ist beschädigt. Bitte erneut scannen.'); }
      if (checksum(raw) !== wanted) throw new Error('QR-Code ist beschädigt. Bitte erneut scannen.');
      return { have: total, total, code: 'EMST1.' + b64u(raw) };
    },
  };
}
