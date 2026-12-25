// Prueft die lokal eingebauten Moduldateien gegen den Gestaltungsstandard
// (/mnt/project-files/emergencymasters/GESTALTUNGSSTANDARD.md, Abschnitt 1.3):
// Aussehen darf nicht aus dem Netz nachgeladen werden. Ein Schriftabruf
// uebertraegt die IP des Lernenden an Dritte und faellt offline aus.
// Die Moduldateien liegen nicht im Repo (app/modules ist gitignored, das Repo
// ist oeffentlich). Fehlen sie, hat der Test nichts zu pruefen und meldet das.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const DIR = new URL('../app/modules/', import.meta.url).pathname;
// Attribute, die den Browser zum Laden zwingen. Ein nacktes <a href> ist ein
// Verweis, den der Lernende selbst anklickt, und bleibt erlaubt.
const LADEND = /<(?:link|script|img|source|iframe|use|embed|object|video|audio)\b[^>]*?\b(?:href|src|srcset|data)\s*=\s*["']?(https?:)?\/\/([^"'\s>]+)/gi;
const IMPORT = /@import\s+(?:url\()?["']?(https?:)?\/\/([^"'\s)]+)/gi;
const CSS_URL = /url\(\s*["']?(https?:)?\/\/([^"'\s)]+)/gi;

const module = existsSync(DIR) ? readdirSync(DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name) : [];

test('Moduldateien laden nichts fuer das Aussehen aus dem Netz', () => {
  if (!module.length) { console.log('  (keine Moduldateien vorhanden, nichts zu pruefen)'); return; }
  const treffer = [];
  for (const m of module) {
    const datei = join(DIR, m, 'index.html');
    if (!existsSync(datei)) continue;
    const s = readFileSync(datei, 'utf8');
    for (const re of [LADEND, IMPORT, CSS_URL]) {
      re.lastIndex = 0;
      for (const t of s.matchAll(re)) treffer.push(`${m}: ${t[2].slice(0, 60)}`);
    }
  }
  assert.deepEqual(treffer, [], 'Diese Module laden von fremden Servern:\n' + treffer.join('\n'));
});

test('Keine Moduldatei verweist auf Google Fonts', () => {
  if (!module.length) return;
  const treffer = module.filter((m) => {
    const datei = join(DIR, m, 'index.html');
    return existsSync(datei) && /fonts\.(googleapis|gstatic)\.com/.test(readFileSync(datei, 'utf8'));
  });
  assert.deepEqual(treffer, [], 'Google Fonts in: ' + treffer.join(', '));
});
