// Expertenstrategien je Fall (Bibliothek: tools/expert-lib.mjs)
import { Simulation } from '../src/engine.js';
import { EXPERT } from './expert-lib.mjs';
const only = process.argv[2];
for (const [sc, mk] of Object.entries(EXPERT)) {
  if (only && sc !== only) continue;
  for (const lv of [1, 2, 3, 4]) for (const seed of [1, 2, 3]) {
    const s = new Simulation(sc, lv, { seed });
    const step = mk(s);
    const crit = s.scenario.completion.criteria;
    const best = {};
    while (s.outcome.status === 'running' && s.t < 5400) {
      s.advance(30); step();
      if (s.t > 5400 - 900 || s.outcome.status !== 'running') for (const c of s._evaluateCriteria()) { (best[c.id] ??= []).push(c.met); }
    }
    const crits = s._evaluateCriteria();
    const failing = crits.filter((c) => !c.met).map((c) => `${c.id}=${typeof c.value === 'number' ? +c.value.toFixed(2) : c.value}`);
    const flick = Object.entries(best).map(([k, v]) => [k, Math.round(100 * v.filter(Boolean).length / v.length)]).filter(([, p]) => p < 100).map(([k, p]) => `${k} ${p}%`).join(' ');
    console.log(`${sc} L${lv} s${seed}: ${s.outcome.status}${s.outcome.at ? ' ' + Math.round(s.outcome.at / 60) + '′' : ''}${s.outcome.reason ? ' (' + s.outcome.reason + ')' : ''} | Fehler: ${s.errors.map((e) => e.id).join(',') || '–'} | offen: ${failing.join(' ') || '–'} | erfüllt (letzte 15′): ${flick || 'alle 100 %'} | pH ${s.met.ph.toFixed(2)} PaCO2 ${s.gas.paco2.toFixed(0)} SpO2 ${(s.gas.sao2 * 100).toFixed(0)} MAP ${s.circ.map.toFixed(0)}`);
  }
}
