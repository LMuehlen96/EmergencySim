// Bündelt die ES-Module der Engine in ein einzelnes Skript und setzt es in die Demo-Seite ein.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const order = ['physiology.js', 'difficulty.js', 'scenarios.js', 'vflibrary.js', 'drugs.js', 'ecg12.js', 'engine.js'];
const code = order
  .map((f) => readFileSync(new URL(`./src/${f}`, import.meta.url), 'utf8'))
  .map((src) => src.replace(/^import[\s\S]*?from\s+'[^']+';\s*$/gm, '').replace(/^export\s+/gm, ''))
  .join('\n');
const bundle = `const PhysioEngine = (() => {\n${code}\nreturn { Simulation, ENGINE_VERSION, VF_LIBRARY, SCENARIOS, DIFFICULTY_LEVELS, O2_DEVICES, PERFUSORS, RATE_UNITS, O2_SYSTEMS, parseO2, CRITICAL_ERRORS, RHYTHMS, ARREST_CAUSES, toUgKgMin, perfusorEquivalents, listScenarios, DRUG_CATALOG, DRUG_GROUPS, ALARM_PARAMS, renderEcg12Svg, ECG_LEADS, ACCESS_KINDS, ACCESS_FLOW };\n})();`;

const template = readFileSync(new URL('./demo/template.html', import.meta.url), 'utf8');
const html = template.replace('/*__ENGINE__*/', () => bundle);
mkdirSync(new URL('./dist/', import.meta.url), { recursive: true });
writeFileSync(new URL('./dist/index.html', import.meta.url), html);
writeFileSync(new URL('./dist/physio-engine.bundle.js', import.meta.url), bundle);
console.log(`dist/index.html (${(html.length / 1024).toFixed(0)} KB)`);
