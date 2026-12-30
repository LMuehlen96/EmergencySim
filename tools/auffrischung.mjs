// Erzeugt modules/auffrischung.js aus den Mastern (eine Quelle, keine zweite Fragenpflege).
// Aufruf: NODE_PATH=$(npm root -g) node tools/auffrischung.mjs <masters-Ordner> [Ziel]
// Genommen werden Übungs- und Stationsfragen MIT Erklärung und Quelle. Getrennte Abschlusstests (Resuscitation, Sono)
// bleiben draußen, sonst übt man den Test. Bleeding hat keinen: dort SIND die Stationsfragen der Test, sie kommen
// deshalb erst nach dem Starter in die Auffrischung (eligible() in review.js). Fragen, die ein Bild oder Modell brauchen, werden übersprungen.
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import vm from 'node:vm';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { cleanQuestions } from '../app/review.js';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');

const root = resolve(process.argv[2] || '/mnt/project-files/masters');
const out = resolve(process.argv[3] || 'app/modules/auffrischung.js');
const strip = (h) => String(h ?? '').replace(/<span class="tag[^>]*>([VGKLM])<\/span>/g, ' [$1]').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const hash = (t) => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.codePointAt(0), 16777619); return (h >>> 0).toString(36); };
const BILD = /\b(im Bild|das Bild|dem Bild|auf dem Bild|welcher Schnitt|siehst du hier|hier zu sehen|markiert|Monitor zeigt)\b/i;
// Fragen, die sich auf ihre Station beziehen („diese Karte“, „vor beiden“) und allein nicht verständlich sind
const OHNE_STATION = new Set(['mtp/1uukhnt', 'karte/qvbjjo', 'stud/bqaq6y', 'pack/zmiv3h', 'pack/13xty0u', 'ziel/lht6sd', 'l9-quiz9/8dm81u']);
const mk = (mod, patch, st, f, a, r, why, src) => ({ id: `${mod}/${st}/${hash(strip(f))}`, mod, patch, st, q: strip(f), a: a.map(strip), r, why: strip(why), src });

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const page = await browser.newPage();
const all = [];

// Resuscitation: Quelle ist lektionen.js. LEK[n].T[].q = [Frage, [richtig, …], Erklärung], Quellen je Lektion
{
  const ctx = vm.createContext({ SRC: {}, window: {}, G: new Proxy({}, { get: () => () => '' }) });
  vm.runInContext(readFileSync(`${root}/resuscitation-quelle/lektionen.js`, 'utf8') + '\n;globalThis.__LEK = LEK;', ctx);
  for (const [n, l] of Object.entries(ctx.__LEK)) for (const t of l.T.filter((x) => x.q))
    all.push(mk('master-resuscitation', 'rea', 'l' + n, t.q[0], [...t.q[1]], 0, t.q[2], l.src.map((k) => ctx.SRC[k]).filter(Boolean).map((s) => ({ k: s[0], t: strip(s[1]), d: s[2] || '' }))));
}

// Bleeding: quiz(container, id, items) beim Zeichnen jeder Station abgreifen
await page.goto(pathToFileURL(`${root}/prototyp/Master-of-Bleeding.html`).href);
for (const x of await page.evaluate(() => {
  const got = []; const orig = window.quiz; let cur;
  window.quiz = (c, id, items) => { got.push({ st: cur.id, items: items.map((i) => JSON.parse(JSON.stringify(i))), src: (cur.src || []).map((k) => SRC[k]).filter(Boolean) }); };
  const m = document.createElement('main'); document.body.append(m);
  for (const s of STATIONS.filter((x) => x.quiz)) { cur = s; try { go(s.id); } catch (e) { got.push({ st: s.id, items: [], src: [], err: String(e) }); } }
  window.quiz = orig; return got;
})) {
  if (x.err) console.warn('Bleeding', x.st, x.err);
  for (const i of x.items) all.push(mk('master-bleed', 'bleed', x.st, i.q, i.opts || [], i.ok, i.why, x.src.map((s) => ({ k: s.k, t: strip(s.t), d: s.d || '' }))));
}
await browser.close();

// Sono: Inhaltsdatei ist ein ES-Modul; q(f, o, a, e, bild)
// Stationsadresse im Modul ist <lektion>-<station>, also l11-quiz11. Die blosse Stations-Id
// fuehrt den Verweis "nachlesen" auf die Startstation (im Hub geprueft, 25.12.2026).
const sono = await import(pathToFileURL(`${root}/sono/src/inhalt.js`).href);
for (const l of sono.LEKTIONEN) for (const s of l.st.filter((x) => x.typ === 'quiz')) for (const f of s.fragen.filter((x) => !x.bild))
  all.push(mk('master-sono', 'sono', `${l.id}-${s.id}`, f.f, f.o, f.a, f.e, s.src.map((k) => sono.SRC[k]).filter(Boolean).map((q) => ({ k: q[0], t: strip(q[1]), d: q[2] || '' }))));

// Cor: Station "dringlich" (Lektion 6). Die Frage braucht den Rhythmusnamen, weil in der Auffrischung kein Monitor
// danebensteht und sie sonst nicht lösbar wäre (Hinweis des Cor-Strangs). Antwortmöglichkeiten sind die drei Stufen.
// Stationsadresse ist bei Cor die blanke Id, also #dringlich – anders als bei Sono (dort Lektion plus Station).
{
  const L = await import(pathToFileURL(`${root}/cor-quelle/src/lerntexte.js`).href);
  const S = await import(pathToFileURL(`${root}/cor-quelle/src/szenarien.js`).href);
  const opts = L.DRINGLICH_STUFEN.map((x) => x.name);
  for (const f of L.DRINGLICH_FAELLE) {
    const rhythmus = S.SZENARIEN[f.sz]?.name, quelle = L.QUELLEN[f.q];
    if (!rhythmus || !quelle) { console.warn('Cor', f.id, 'ohne Rhythmus oder Quelle'); continue; }
    const k = (/\[([VGKLM])\]/.exec(f.grund) || [, 'K'])[1];
    const d = (/10\.\d{4,9}\/[^\s)]+/.exec(quelle) || [''])[0].replace(/[.,;]$/, '');
    all.push(mk('master-cor', 'cor', 'dringlich', `${f.szenario} Im EKG: ${rhythmus}. Wie dringend ist das?`,
      opts, f.stufe, f.grund, [{ k, t: strip(quelle), d }]));
  }
}

const textOnly = all.filter((q) => !BILD.test(q.q) && !OHNE_STATION.has(q.id.split('/').slice(1).join('/')));
const ok = cleanQuestions(textOnly);
const n = {}; for (const q of ok) n[q.mod] = (n[q.mod] || 0) + 1;
console.log(`${all.length} gefunden, ${all.length - textOnly.length} mit Bild- oder Stationsbezug, ${textOnly.length - ok.length} unvollständig, ${ok.length} übernommen`, n);
if (process.argv.includes('--liste')) for (const q of ok) console.log(`${q.id}\n  ${q.q}\n  ✓ ${q.a[q.r]}\n  ${q.why}`);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, '// Erzeugt von tools/auffrischung.mjs, nicht von Hand ändern. Privat, nicht ins öffentliche Repo.\nexport const QUESTIONS = ' + JSON.stringify(ok) + ';\n');
