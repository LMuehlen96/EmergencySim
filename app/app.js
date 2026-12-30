import * as C from './core.js';
import * as T from './trust.js';
import * as R from './review.js';
import { showQR, scanQR } from './qr-ui.js';
{
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => C.localDate();
const fmt = (iso) => (iso ? iso.split('-').reverse().join('.') : '–');
const patch = (id) => C.PATCHES.find((p) => p.id === id);
const skill = (id) => C.SKILLS.find((s) => s.id === id);

// ---------- Speicher (lokal, mit Rückfall auf Arbeitsspeicher) ----------
let S;
function load() { try { S = C.migrate(JSON.parse(localStorage.getItem(C.STORAGE_KEY))); } catch { S = C.emptyState(); } }
function save() { try { localStorage.setItem(C.STORAGE_KEY, JSON.stringify(S)); } catch { toast('Speichern nicht möglich – Daten nur bis zum Schließen'); } }
load();

// In einer Dateivorschau oder einem sandboxed Rahmen wirft schon der ZUGRIFF auf localStorage
// (SecurityError), nicht erst getItem. Einmal prüfen und dem Lernenden sagen, dass nichts bleibt.
const STORAGE_OK = (() => { try { localStorage.setItem('em-probe', '1'); localStorage.removeItem('em-probe'); return true; } catch { return false; } })();
function storageNote() { return STORAGE_OK ? '' : `<div class="note warn"><strong>Dieser Stand wird nicht gespeichert.</strong><p class="muted">Dieses Fenster hat keinen Zugriff auf den Browserspeicher, etwa in einer Dateivorschau oder einem eingebetteten Rahmen. Du kannst alles ausprobieren, aber beim Schließen ist der Fortschritt weg. Öffne die App in einem eigenen Tab, damit dein Stand bleibt.</p></div>`; }

function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 2600); }

// ---------- Navigation ----------
const TABS = {
  learner: [['start', 'Profil'], ['masters', 'Masters'], ['auffrischung', 'Auffrischung'], ['skills', 'Skilltraining'], ['logbuch', 'Logbuch'], ['faelle', 'Fälle & Simulator'], ['termine', 'Termine & Aufträge'], ['lizenz', 'Freischaltung'], ['daten', 'Daten']],
  teacher: [['freigabe', 'Freigaben'], ['termine', 'Termine & Aufträge'], ['skills', 'Skilltraining'], ['daten', 'Daten']],
  lead: [['team', 'Team-Übersicht'], ['lizenz', 'Klinik-Lizenz'], ['daten', 'Daten']],
};
const DEMO_BACKUP = 'em-hub-vor-beispiel';
function startDemo() {
  try { localStorage.setItem(DEMO_BACKUP, JSON.stringify(S)); } catch { toast('Speicher nicht verfügbar'); return; }
  S = C.demoState(S, today()); save(); location.hash = '#start'; route(); toast('Beispielprofil geladen');
}
function endDemo() {
  try { const b = localStorage.getItem(DEMO_BACKUP); S = b ? C.migrate(JSON.parse(b)) : C.emptyState(); localStorage.removeItem(DEMO_BACKUP); } catch { S = C.emptyState(); }
  delete S.demo; save(); location.hash = '#start'; route(); toast('Eigenes Profil wiederhergestellt');
}
function demoBanner() {
  return S.demo ? `<div class="demobar">Beispielprofil aktiv: Alle Stufen, Logbuch-Einträge, Fälle und Termine sind erfunden. <button id="demoEnd">Beenden und eigenes Profil zurückholen</button></div>` : '';
}
const TOUR = [
  ['#sim-polytrauma_shock-2', 'Simulator', 'Einen Polytrauma-Fall in Schweregrad 2 durchspielen. Das Ergebnis landet nach dem Debriefing unter „Fälle“.'],
  ['#modul-master-air', 'Master of Air', 'Atemmechanik am Modell: Hold-Manöver, Zeitkonstante, Auto-PEEP. Der Abschlusstest zählt für Starter.'],
  ['#modul-bga-trainer', 'Master of Blood Gas', 'Blutgas-Rechenaufgaben mit Fehlerdiagnose: Das Modul erkennt typische Fehler und Folgefehler.'],
  ['#modul-master-bleed', 'Master of Bleeding', 'Kompensation am Monitor erleben, Studienlage zu TXA, PROPPR, REBOA.'],
  ['#skills-skill-tourniquet', 'Skilltraining', 'Lesen, mental durchspielen, beim Teacher melden. Die signierte Freigabe zählt für Advanced.'],
  ['#termine', 'Workshop-Termine', 'Teacher veröffentlichen Termine; du siehst, welche zu deiner Stufe passen.'],
];
function tour() {
  return `<h2>In 10 Minuten den Kosmos ausprobieren</h2><div class="grid tour">${TOUR.map(([h, t, d], i) => `<a class="card tourcard" href="${h}"><span class="num">${i + 1}</span><h3>${t}</h3><div class="muted">${d}</div></a>`).join('')}</div>
    ${S.demo ? '' : `<div class="panel"><div class="row"><span style="flex:1">Wie sieht ein Profil nach ein paar Wochen aus? Das Beispielprofil füllt Stufen, Logbuch, Fälle und Termine mit erfundenen Daten. Dein eigenes Profil wird vorher gesichert und kommt mit einem Klick zurück.</span><button id="demoGo">Beispielprofil ansehen</button></div></div>`}
    <p class="muted">Rollen wechseln (oben „Ansicht“): Als Teacher gibst du Skills frei und legst Termine an, als Ausbildungsleitung stellst du Teacher-Zertifikate aus. Für eine echte Freigabe braucht es zwei Geräte oder zwei Browserfenster.</p>`;
}
function route() {
  const tabs = TABS[S.profile.role];
  let h = location.hash.slice(1);
  const mm = /^(modul|sim)-(.+)$/.exec(h);
  document.body.classList.toggle('inmod', !!mm);
  if (mm) {
    $('#tabs').innerHTML = ''; $('#view').innerHTML = moduleFrame(mm[1], mm[2]); bindFrame();
    const t = mm[1] === 'sim' ? 'Simulator · ' + mm[2].replace(/-(\d)$/, ', Schweregrad $1') : C.MODULES.find((x) => x.id === C.parseModuleRoute(mm[2]).id)?.title;
    if (mm[1] === 'sim' || !S.last || !S.last.h.startsWith('#modul-' + C.parseModuleRoute(mm[2]).id)) { if (C.rememberPlace(S, '#' + h, t)) save(); }
    return;
  }
  const [view, arg] = h.split('-skill-');
  if (view === 'skills' && arg && skill(arg)) { if (C.rememberPlace(S, '#' + h, 'Skilltraining · ' + skill(arg).title)) save(); }
  const v = tabs.some((t) => t[0] === view) ? view : tabs[0][0];
  $('#tabs').innerHTML = tabs.map(([id, l]) => `<a href="#${id}" ${id === v ? 'aria-current="page"' : ''}>${l}</a>`).join('');
  $('#view').innerHTML = demoBanner() + VIEWS[v](arg);
  bind(v, arg);
}
addEventListener('hashchange', route);
$('#role').value = S.profile.role;
$('#role').addEventListener('change', (e) => { S.profile.role = e.target.value; save(); location.hash = ''; route(); });
$('#ver').textContent = C.APP_VERSION;

// ---------- Auffrischung ----------
// Fragen sind privat (modules/, nicht im Repo). Fehlt die Datei, erklärt die Ansicht das und der Startkasten entfällt.
let QS = null; // null = lädt noch
import('./modules/auffrischung.js').then((m) => { QS = R.cleanQuestions(m.QUESTIONS); }, () => { QS = []; }).then(() => { if (/^#?(start|auffrischung)?$/.test(location.hash) && S.profile.role === 'learner') route(); });
let RV = null; // laufende Frage: { q, order, choice, res }
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const BELEG = { V: 'Studie', G: 'Leitlinie', K: 'Fundstelle bekannt, Wortlaut nicht geprüft', L: 'Lehrannahme', M: 'Modellaussage' };
function reviewBox() {
  if (!QS || !QS.length) return '';
  const n = R.pickToday(QS, S, today()).length;
  if (!n) return '';
  return `<div class="panel"><div class="row"><span style="flex:1"><b>Auffrischung: ${n === 1 ? 'eine Frage' : n + ' Fragen'} für heute</b><br><span class="muted">Aus Themen, die du schon gelernt hast.</span></span><a class="btn" href="#auffrischung">Auffrischen</a></div></div>`;
}
function reviewView() {
  const head = '<h1>Auffrischung</h1>';
  if (!QS) return head + '<p>Fragen werden geladen.</p>';
  if (!QS.length) return head + '<div class="note">In dieser Fassung sind keine Fragen enthalten. Sie gehören zu den Masters und werden mit ihnen ausgeliefert.</div>';
  const t = today();
  if (RV && !QS.includes(RV.q)) RV = null;
  if (!RV) {
    const list = R.pickToday(QS, S, t);
    if (!list.length) {
      if (!R.eligible(QS, S).length) return head + `<p>Hier wiederholst du, was du gelernt hast. Fragen erscheinen, sobald du in einem Patch Starter erreicht hast. Fragen gibt es bisher zu ${[...new Set(QS.map((q) => patch(q.patch).name))].map(esc).join(', ')}.</p><div class="row"><a class="btn pri" href="#masters">Zu den Masters</a><button id="rvAll">Ohne Starter ausprobieren</button></div>`;
      const nx = R.nextDue(QS, S);
      return head + `<div class="note">Für heute fertig.${nx ? ` Die nächste Wiederholung ist am ${fmt(nx <= t ? R.addDays(t, 1) : nx)} fällig.` : ''}</div><div class="row" style="margin-top:14px"><button id="rvMore">Noch ${R.PER_DAY} Fragen</button></div>${reviewInfo()}`;
    }
    const q = list[0];
    RV = { q, left: list.length, order: shuffle(q.a.map((_, i) => i)), choice: null, res: null };
  }
  const { q, order, choice, res, left } = RV, p = patch(q.patch), m = C.MODULES.find((x) => x.id === q.mod);
  return head + `<p class="muted patchline"><span class="pdot" style="--pc:${p.color}"></span>${esc(p.name)} · ${left === 1 ? 'letzte Frage für heute' : `diese und ${left - 1} weitere heute`}</p>
    <div class="panel rv"><h2 id="rvQ">${esc(q.q)}</h2><div class="rvopts" role="group" aria-labelledby="rvQ">${order.map((i) => {
      const cl = !res ? '' : i === q.r ? 'ok' : i === choice ? 'no' : '';
      return `<button data-rv="${i}" class="${cl}" ${res ? 'disabled' : ''}>${cl === 'ok' ? '✓ ' : cl === 'no' ? '✗ ' : ''}${esc(q.a[i])}</button>`; }).join('')}</div>
    <div id="rvFb" tabindex="-1" aria-live="polite">${res ? `<p><b>${res.ok ? 'Richtig.' : 'Nicht richtig.'}</b> ${esc(q.why)}</p><p class="muted">Kommt wieder am ${fmt(res.due)}.</p>
      <details><summary>Quellen des Abschnitts</summary><ul>${q.src.map((s) => `<li>${esc(BELEG[s.k] || s.k)}: ${esc(s.t)}${s.d ? ` <a href="https://doi.org/${encodeURI(s.d)}" target="_blank" rel="noopener">${esc(s.d)}</a>` : ''}</li>`).join('')}</ul></details>
      <div class="row" style="margin-top:14px"><button class="pri" id="rvNext">Weiter</button>${m ? `<a class="btn" href="#modul-${m.id}/${esc(q.st)}">In ${esc(m.title)} nachlesen</a>` : ''}</div>` : ''}</div></div>${reviewInfo()}`;
}
function reviewInfo() {
  return `<p class="muted"><b>Die Fragen sind aus den Mastern erzeugt und nicht ärztlich gegengelesen.</b> Maßgeblich ist der jeweilige Master mit seinen Quellen.</p>
  <p class="muted">Richtige Antworten kommen in wachsenden Abständen wieder (${R.INTERVALS.slice(1).join(', ')} Tage), falsche am nächsten Tag. Dass verteiltes Wiederholen das Wissen verbessert, zeigt eine Metaanalyse (<a href="https://doi.org/10.2196/57760" target="_blank" rel="noopener">Martinengo 2024</a>); die Abstände selbst sind eine Projektfestlegung. Ergebnisse siehst nur du, sie zählen für keine Stufe und stehen nicht im Nachweis für die Leitung.</p>`;
}
function bindReview() {
  const on = (id, f) => { const el = $('#' + id); if (el) el.onclick = f; };
  document.querySelectorAll('[data-rv]').forEach((b) => b.onclick = () => {
    if (!RV || RV.res) return;
    RV.choice = +b.dataset.rv; RV.res = R.answer(S, RV.q, RV.choice, today()); save(); route(); $('#rvFb').focus({ preventScroll: true });
  });
  on('rvNext', () => { RV = null; route(); });
  on('rvMore', () => { R.moreToday(S, today()); RV = null; save(); route(); });
  on('rvAll', () => { S.review.all = true; save(); route(); });
}

// ---------- Bausteine ----------
function patchTile(p, st) {
  const lvl = st.level ? C.LEVELS[st.level - 1].name : 'noch keine Stufe';
  const exp = st.level ? st.levels[st.level - 1].expires : null;
  return `<button class="patch" style="--pc:${p.color}" data-patch="${p.id}"><b>${esc(p.name)}</b>
    <span class="pips">${st.levels.map((l) => `<i class="${l.state}" title="Stufe ${l.n}: ${l.state}"></i>`).join('')}</span>
    <small>${lvl}${exp ? ' · bis ' + fmt(exp) : ''}</small></button>`;
}
function moduleCard(m) {
  const a = C.canAccess(m, S.entitlements, today());
  const ps = m.patches.map((id) => `<span class="pdot" style="--pc:${patch(id).color}"></span>${esc(patch(id).name)}`).join(' <span class="muted">·</span> ');
  const pc = patch(m.patches[0]).color;
  let act = '';
  if (a.ok && m.path) act = `<a class="btn pri" href="#modul-${m.id}">Öffnen</a>`;
  else if (a.ok && m.ext) act = `<a class="btn" href="${esc(m.ext)}" target="_blank" rel="noopener">Separat öffnen</a>`;
  else if (a.ok) act = `<span class="muted">Noch nicht eingebaut.</span>`;
  else if (a.locked) act = `<a class="btn" href="#lizenz">Freischalten</a>`;
  return `<article class="card" style="--pc:${pc}"><div><span class="badge ${a.locked ? 'lock' : m.status}">${a.locked ? 'gesperrt' : C.STATUS_LABEL[m.status]}${m.version ? ' ' + esc(m.version) : ''}</span></div>
    <h3>${esc(m.title)}</h3><div class="sub">${esc(m.sub)}</div><div class="muted patchline">${ps}</div>${m.level1 ? `<div class="muted">Starter: ${esc(m.level1)}</div>` : ''}
    ${!a.ok && !a.locked ? `<div class="muted">${esc(a.reason)}</div>` : ''}<div class="act">${act}</div>${hostedCases(m, a)}</article>`;
}
// Fallmodule, die fachlich zu diesem Master gehoeren (MODULES-Feld `host`), erscheinen
// unter der Master-Karte und nicht als eigener Master. Der Fall selbst steht weiterhin
// im Reiter "Faelle"; hier ist der Zugang an der Stelle, an der das Thema unterrichtet wird.
function hostedCases(m, a) {
  if (m.kind !== 'master' || !a.ok) return '';
  const hosted = C.MODULES.filter((x) => x.host === m.id && x.path);
  if (!hosted.length) return '';
  return `<div class="hosted">${hosted.map((x) => `<a class="hostlink" href="#modul-${x.id}"><span class="muted">Fallübung</span><b>${esc(x.title)}</b></a>${x.hostNote ? `<div class="muted">${esc(x.hostNote)}</div>` : ''}`).join('')}</div>`;
}
function entryFor(skillId) { return S.log.find((e) => e.skillId === skillId && e.state !== 'freigegeben') || S.log.filter((e) => e.skillId === skillId).pop(); }
function phaseIndex(e) {
  if (!e) return 0;
  if (e.state === 'freigegeben') return 5;
  if (e.state === 'zurueckgegeben') return 4;
  if (e.state === 'angefragt') return 3;
  if (e.mental) return 2;
  if (e.read) return 1;
  return 0;
}

// ---------- Ansichten ----------
function caseGroups() {
  const out = [];
  for (const c of C.CASES) {
    const key = c.group || c.id;
    let g = out.find((x) => x.key === key);
    if (!g) { g = { key, items: [] }; out.push(g); }
    g.items.push(c);
  }
  return out;
}

const VIEWS = {
  start() {
    const sts = C.PATCHES.map((p) => [p, C.patchStatus(S.achievements, p.id, today(), S.settings.validityMonths)]);
    const total = sts.reduce((n, [, s]) => n + s.level, 0);
    const open = S.log.filter((e) => e.state === 'angefragt').length;
    const next = C.SKILLS.find((s) => phaseIndex(entryFor(s.id)) < 5 && s.theory.length);
    return `<section class="hero"><div>
      <h1>${S.profile.displayName ? 'Hallo ' + esc(S.profile.displayName) : 'Dein Kompetenzprofil'}</h1>
      <p>Jedes Modul, jedes Skilltraining und jeder Fall zahlt auf einen Patch ein. Vier Stufen: ${C.LEVELS.map((l) => l.name).join(', ')}. Stufen laufen ab und werden dann grau.</p>
      <div class="row"><span class="big">${total}</span><span>von ${C.PATCHES.length * 4} Stufen<br><span class="muted">offene Anfragen beim Teacher: ${open}</span></span></div>
      ${(() => { const l = C.lastPlace(S); if (l) return `<a class="btn pri" href="${esc(l.h)}">Weiter, wo du warst: ${esc(l.t || 'zuletzt geöffnet')}</a>`; return next ? `<a class="btn pri" href="#skills-skill-${next.id}">Los geht's: ${esc(next.title)}</a>` : ''; })()}
      </div><div class="patches">${sts.map(([p, s]) => patchTile(p, s)).join('')}</div></section>
      ${storageNote()}${assignmentBox()}${reviewBox()}
      ${tour()}
      <h2>So kommst du zur nächsten Stufe</h2>
      <ol class="steps">${C.LEVELS.map((l) => `<li><b>${l.name}</b><br><span class="muted">${esc(l.proof)}</span></li>`).join('')}</ol>
      ${S.profile.displayName ? '' : `<div class="panel"><div class="row"><label>Anzeigename (nur auf diesem Gerät, für Logbuch und Teilen)<input id="name" autocomplete="nickname" placeholder="z. B. Vorname"></label><button id="saveName" class="pri">Speichern</button></div></div>`}`;
  },
  masters() {
    // Simulator und Fallmodule stehen unter „Fälle & Simulator“, nicht hier (Lars 17.12.: keine Doppelung im Menü).
    return `<h1>Masters</h1><p class="muted">Alle Lernmodule des Kosmos. Konzepte und geplante Module sind sichtbar, damit der Weg zum Patch klar ist. Simulator und Fälle stehen im Reiter <a href="#faelle">Fälle & Simulator</a>.</p>` +
      `<div class="grid">${C.MODULES.filter((m) => m.kind === 'master').map(moduleCard).join('')}</div>`;
  },
  skills(arg) {
    if (arg && skill(arg)) return skillView(skill(arg));
    return `<h1>Skilltraining</h1><p>Lesen, mental durchspielen, dann beim Teacher praktisch zeigen. Die Freigabe landet im Logbuch und zählt für Stufe 2 des Patches.</p>
      <ol class="steps">${C.SKILL_PHASES.map((p) => `<li>${p.name}</li>`).join('')}</ol>
      <div class="grid">${C.SKILLS.map((s) => {
        const i = phaseIndex(entryFor(s.id));
        return `<article class="card" style="--pc:${patch(s.patch).color}"><span class="muted patchline"><span class="pdot" style="--pc:${patch(s.patch).color}"></span>${esc(patch(s.patch).name)}</span><h3>${esc(s.title)}</h3>
        <div class="sub">${i === 5 ? '✓ freigegeben' : 'Schritt ' + (i + 1) + ' von 5: ' + C.SKILL_PHASES[i].name}</div>
        ${s.theory.length ? '' : `<div class="muted">${esc(s.note || 'Inhalt folgt')}</div>`}
        <div class="act"><a class="btn ${s.theory.length ? 'pri' : ''}" href="#skills-skill-${s.id}">Öffnen</a></div></article>`; }).join('')}</div>
      <p class="muted">Demo-Inhalte, fachlich nicht geprüft. Die endgültigen Skilltrainings entstehen in einem eigenen Arbeitsstrang.</p>`;
  },
  logbuch() {
    const rows = S.log.slice().reverse().map((e) => `<tr><td data-l="Skill">${esc(skill(e.skillId)?.title || e.skillId)}</td><td data-l="Status">${esc(C.LOG_STATES[e.state])}</td><td data-l="Datum">${fmt(e.approvedAt || e.created)}</td><td data-l="Teacher">${esc(e.teacher?.name || '')}</td><td data-l="Notiz">${esc(e.note)}</td></tr>`).join('');
    return `<h1>Logbuch</h1>${storageNote()}<p class="muted">Deine Skilltrainings mit Status. Nur Übungen am Phantom oder in der Simulation, keine Patientendaten.</p>
      ${rows ? `<table class="stack"><thead><tr><th>Skill</th><th>Status</th><th>Datum</th><th>Teacher</th><th>Notiz</th></tr></thead><tbody>${rows}</tbody></table>` : '<div class="note">Noch keine Einträge. Starte ein Skilltraining.</div>'}
      <br><a class="btn pri" href="#skills">Zum Skilltraining</a>`;
  },
  faelle() {
    const res = S.simResults.slice().reverse().slice(0, 12);
    const title = (id) => C.CASES.find((c) => c.id === id)?.title || id;
    return `<h1>Fälle & Simulator</h1><p>Fallbeispiele verbinden die Masters mit dem Physiologie-Simulator oder laufen als eigenes Fallmodul. Ein gelöster Fall wird hier festgehalten; für Expert braucht er zusätzlich die Bestätigung eines Teachers.</p>
      <div class="grid">${caseGroups().map((g) => {
        const sim = g.items.find((c) => c.sim), mod = g.items.find((c) => c.module), head = sim || g.items[0];
        const pats = [...new Set(g.items.flatMap((c) => c.patches))];
        const badge = sim && mod ? 'EmergencySim + Fallmodul' : sim ? 'EmergencySim' : { entwurf: 'Fallentwurf 0.1', 'in-arbeit': 'in Arbeit', modul: 'Fallmodul' }[head.where];
        return `<article class="card"${pats.length ? ` style="--pc:${patch(pats[0]).color}"` : ''}><span class="badge ${sim ? 'live' : ''}">${badge}</span><h3>${esc(head.title)}</h3>
      <div class="muted patchline">${pats.map((id) => `<span class="pdot" style="--pc:${patch(id).color}"></span>${esc(patch(id).name)}`).join(' <span class="muted">·</span> ') || 'Patch-Zuordnung folgt'}</div>
      ${sim ? `<div class="grade"><span class="muted">Simulation, Schweregrad:</span><div class="graderow" role="group" aria-label="Schweregrad wählen">${[1, 2, 3, 4].map((l) => `<a class="btn ${l === 2 ? 'pri' : ''}" href="#sim-${sim.id}-${l}" aria-label="Schweregrad ${l} starten">${l}</a>`).join('')}</div></div>` : ''}
      ${mod ? `<div class="act">${sim ? '<span class="muted">Ohne Simulation:</span> ' : ''}<a class="btn ${sim ? '' : 'pri'}" href="#modul-${mod.module}">${sim ? 'Rechenwege &amp; Quellen' : 'Fall öffnen'}</a></div>` : ''}
      ${sim && mod ? '<div class="muted" style="margin-top:6px">Dieselbe Patientin: der Simulator als Fall am Bett, das Lernmodul mit den Rechenwegen und Quellen dahinter.</div>' : ''}</article>`;
      }).join('')}</div>
      <h2 style="margin-top:22px">Deine letzten Fälle</h2>
      ${res.length ? `<table class="stack"><thead><tr><th>Fall</th><th>Schweregrad</th><th>Ergebnis</th><th>Punkte</th><th>Datum</th></tr></thead><tbody>${res.map((r) => `<tr><td data-l="Fall">${esc(title(r.scenario))}</td><td data-l="Schweregrad">${r.level ?? 'Fallmodul'}</td><td data-l="Ergebnis">${r.status === 'solved' ? '✓ gelöst' : 'nicht gelöst'}</td><td data-l="Punkte">${r.score ?? '–'}</td><td data-l="Datum">${fmt(r.at.slice(0, 10))}</td></tr>`).join('')}</tbody></table>` : '<div class="note">Noch kein Fall abgeschlossen. Starte einen Fall, das Ergebnis erscheint nach dem Debriefing hier.</div>'}`;
  },
  termine() { return S.profile.role === 'teacher' ? teacherTermine() + teacherAuftrag() : learnerTermine(); },
  lizenz() {
    const ents = S.entitlements.map((e) => `<tr><td>${esc(C.PLANS[e.plan]?.label || e.plan)}</td><td>${e.sim ? 'ja' : 'nein'}</td><td>${e.masters === 'all' ? 'alle' : esc((e.masters || []).join(', '))}</td><td>${e.validUntil ? fmt(e.validUntil) : 'unbefristet'}${e.updatesUntil ? '<br><span class="muted">Updates bis ' + fmt(e.updatesUntil) + '</span>' : ''}</td></tr>`).join('');
    return `<h1>Freischaltung</h1>
      <div class="grid">${Object.entries(C.PLANS).map(([k, p]) => `<article class="card"><h3>${p.label}</h3><div class="sub">${esc(p.note)}</div><div class="muted">${esc(p.price)}</div></article>`).join('')}</div>
      <div class="panel" style="margin-top:16px"><h3>Lizenzschlüssel einlösen</h3><div class="row"><label>Schlüssel<input id="key" placeholder="DEMO-KLINIK"></label><button class="pri" id="redeem">Einlösen</button></div>
      <p class="muted">Demo: DEMO-KLINIK, DEMO-PRIVAT, DEMO-BGA. Im Prototyp nur lokal geprüft, kein Kopierschutz. Preise sind Vorschläge aus dem Geschäftsmodell-Entwurf, nicht entschieden.</p></div>
      ${ents ? `<h3>Aktive Freischaltungen</h3><table class="stack"><thead><tr><th>Plan</th><th>Simulator</th><th>Masters</th><th>gültig bis</th></tr></thead><tbody>${ents}</tbody></table>` : ''}
      <br><div class="warnbox">Pop-up-Werbung ist bewusst nicht vorgesehen: Werbenetzwerke bedeuten Tracking (Einwilligung nach DSGVO/TDDDG), Arzneimittelwerbung ist nach HWG nur an Fachkreise erlaubt, CME verlangt Produktneutralität, und „alles lokal“ wäre gebrochen. Empfehlung: Basisversion über Stiftungs-Sponsoring. Entscheidung bei Lars.</div>`;
  },
  daten() {
    const a = S.anchor;
    return `<h1>Daten</h1><div class="note">Alles liegt nur in diesem Browser auf diesem Gerät. Nichts wird übertragen. Browser-Daten löschen heißt: Profil weg. Deshalb regelmäßig exportieren.</div>
      <div class="panel" style="margin-top:16px"><h3>Ausbildungsleitung (Vertrauensanker)</h3>
      ${a ? `<p>${esc(a.org)} · Fingerabdruck <b>${esc(a.fp)}</b>. Vergleiche ihn mit dem Aushang deiner Klinik.</p>` : '<p class="muted">Noch kein Anker. Ohne ihn kannst du Teacher-Freigaben nicht prüfen und nicht übernehmen.</p>'}
      <p class="muted">Teilnehmer-ID: <b>${esc(S.profile.pid)}</b> · ${S.revoked.length} widerrufene Zertifikate bekannt</p>
      <div class="row"><label style="flex:1">Anker- oder Widerrufs-Code einfügen<textarea id="ancIn" placeholder="EMST1.…"></textarea></label><button id="ancGo">Übernehmen</button></div></div>
      <div class="panel"><h3>Nachweis für die Leitung</h3><p class="muted">Enthält Teilnehmer-ID, Anzeigename, Stufen, Ablaufdaten und die signierten Freigaben. Keine Notizen, kein Feedback.</p><button id="share">Nachweis-Code erzeugen</button><div id="shareOut"></div></div>
      <div class="panel"><h3>Sichern und wiederherstellen</h3><div class="row"><button id="exp" class="pri">Export kopieren</button><label>Import (JSON-Datei)<input type="file" id="imp" accept="application/json,.json"></label></div>
      <textarea id="expOut" readonly hidden></textarea><p class="muted">Der Export enthält auch deinen PIN-verschlüsselten Teacher-Schlüssel, falls du Teacher bist.</p></div>
      <div class="panel"><h3>Alles löschen</h3><p class="muted">Löscht das Profil, das Logbuch, die Auffrischung, deinen Teacher-Schlüssel und den Fortschritt <b>in den Modulen</b> (jeder Master speichert seinen eigenen Stand). Nicht gelöscht werden Nachweis-Codes, die du schon weitergegeben hast.</p><button class="danger" id="wipe">Alle Daten auf diesem Gerät löschen</button></div>`;
  },
  auffrischung() { return reviewView(); },
  freigabe() { return teacherView(); },
  team() { return leadView(); },
};


// Gesamtabzeichen ("Capstone"): Kachel auf Wunsch von Lars am 25.12.2026 entfernt ("nimm das
// capstone erstmal raus"). Kriterium und Rechnung bleiben in core.js (SUMMIT, summitProgress)
// samt Test, damit es ohne Nacharbeit zurueckkommen kann, sobald es einen Zweck und einen Namen hat.
function simLinkUnused() { const m = C.MODULES.find((x) => x.id === 'emergencysim'); return C.canAccess(m, S.entitlements, today()).ok ? `<a class="btn pri" href="${m.url}" target="_blank" rel="noopener">Im Simulator spielen</a>` : `<a class="btn" href="#lizenz">Simulator freischalten</a>`; }

const codeBox = (code, label) => `<label class="muted">${esc(label)}<textarea class="code" readonly>${esc(code)}</textarea></label><button type="button" data-copy>Kopieren</button> <button type="button" data-qr="${esc(label)}">Als QR-Code zeigen</button>`;
const supSelect = (id, label) => `<label>${esc(label)}<select id="${id}"><option value="">– bitte wählen –</option>${C.SUPERVISION.map((x) => `<option value="${x.n}">${x.n} · ${esc(x.t)}</option>`).join('')}</select></label>`;
const supText = (n) => { const x = C.SUPERVISION.find((y) => y.n === n); return x ? `${x.n} (${x.t})` : 'keine Angabe'; };
function supCompare(self, teacher, a = 'Deine Einschätzung', b = 'Einschätzung des Teachers') {
  const c = C.compareSup(self, teacher); if (!c) return '';
  return `<div class="note" data-sup style="margin-top:10px"><b>Nötige Aufsicht.</b> ${esc(a)}: ${esc(supText(self))}. ${esc(b)}: ${esc(supText(teacher))}. ${esc(c.t)}</div>`;
}
const SUP_NOTE = 'Gilt für die Übung am Phantom und ist keine Freigabe für die Arbeit an Patienten.';
const reqForm = (text) => `<div class="row">${supSelect('selfSup', 'Wie viel Aufsicht brauchst du beim nächsten Mal?')}<button class="pri" id="doReq">${text}</button></div>
    <p class="muted">Dein Teacher schätzt dasselbe ein, ohne deine Antwort vorher zu sehen. ${SUP_NOTE} Skala nach ${C.SUP_SOURCE}.</p>`;
const preqFor = (e) => ({ t: 'preq', v: 1, pid: S.profile.pid, skill: e.skillId, kind: 'phantom', nonce: e.nonce, iat: e.history.find((h) => h.what === 'beim Teacher angefragt')?.at || today(), simDoneAt: e.mentalAt, simErrors: 0, selfSup: e.selfSup || undefined });
function wireCopy(root) { root.querySelectorAll('[data-copy]').forEach((b) => b.onclick = () => { const t = b.previousElementSibling.querySelector('textarea'); t.select(); navigator.clipboard?.writeText(t.value).then(() => toast('Kopiert'), () => toast('Text markiert – bitte selbst kopieren')); });
  root.querySelectorAll('[data-qr]').forEach((b) => b.onclick = () => { const code = b.previousElementSibling.previousElementSibling.querySelector('textarea').value; showQR($('#dlg'), $('#dlgBody'), b.dataset.qr, code).catch((err) => toast(err.message)); });
}
// Neben jedes Eingabefeld für Codes kommt ein Scan-Knopf. Gescannter Text nimmt denselben Weg wie eingefügter, samt Prüfung.
function wireScan(root) {
  root.querySelectorAll('textarea[placeholder^="EMST1"]').forEach((t) => {
    const label = t.closest('label'), go = label.parentElement.matches('.row') ? label.parentElement.querySelector('button') : null;
    const b = document.createElement('button'); b.type = 'button'; b.textContent = 'QR scannen'; b.dataset.scan = t.id;
    label.insertAdjacentElement('afterend', b);
    b.onclick = async () => { try { const code = await scanQR($('#dlg'), $('#dlgBody')); if (code) { t.value = code; if (go) go.click(); else toast('Code übernommen'); } } catch (err) { toast(err.message); } };
  });
}

function teacherView() {
  const t = S.teacher;
  const warn = `<div class="note">Freigaben werden mit deinem Teacher-Schlüssel signiert (ECDSA P-256, Verfahren aus dem Skilltraining-Prototyp). Der private Schlüssel bleibt auf diesem Gerät, verschlüsselt mit deiner PIN. Teacher und lernende Person nutzen verschiedene Geräte; zum Ausprobieren reicht ein zweites Browserfenster (z. B. privates Fenster).</div><br>`;
  if (!t) return `<h1>Teacher</h1>${warn}<div class="panel"><h3>Teacher-Zugang einrichten</h3>
    <div class="row"><label>Name (erscheint in Freigaben)<input id="tName" maxlength="80"></label><label>Funktion<input id="tRole" maxlength="80" placeholder="z. B. Oberärztin ZNA"></label></div>
    <div class="row"><label>PIN (mind. 6 Zeichen)<input id="tPin" type="password" autocomplete="new-password"></label><label>PIN wiederholen<input id="tPin2" type="password" autocomplete="new-password"></label><button class="pri" id="tSetup">Schlüssel erzeugen</button></div></div>`;
  if (!t.cert) return `<h1>Teacher</h1>${warn}<div class="panel"><h3>Zertifikat anfordern</h3><p>Gib diesen Code deiner Ausbildungsleitung. Du bekommst einen Zertifikat-Code zurück.</p>
    ${codeBox(T.certRequestCode(t), 'Zertifikat-Anfrage')}
    <div class="row"><label style="flex:1">Zertifikat-Code einfügen<textarea id="certIn" placeholder="EMST1.…"></textarea></label><button class="pri" id="certGo">Übernehmen</button></div>
    <button class="danger" id="tReset">Teacher-Zugang löschen</button></div>`;
  return `<h1>Freigaben</h1><div class="panel"><b>${esc(t.name)}</b> · ${esc(t.cert.role)} · Zertifikat ${esc(t.cert.id)} · gültig bis ${fmt(t.cert.exp)} · Skills: ${t.cert.scopes.includes('*') ? 'alle' : esc(t.cert.scopes.join(', '))}
    ${t.cert.exp < today() ? '<div class="warnbox">Zertifikat abgelaufen. Bitte neues anfordern.</div>' : ''}</div>
    <div class="panel"><h3>Praktische Abnahme</h3><p class="muted">Anfrage-Code der Person einfügen und die Teilnehmer-ID mit ihrem Bildschirm vergleichen.</p>
    <div class="row"><label style="flex:1">Anfrage-Code<textarea id="rqIn" placeholder="EMST1.…"></textarea></label><button class="pri" id="rqGo">Anfrage öffnen</button></div><div id="rqArea"></div></div>
    ${teacherTeam(t)}
    <div class="panel"><h3>Ausgestellt</h3>${t.issued.length ? `<table class="stack"><thead><tr><th>Datum</th><th>Teilnehmer-ID</th><th>Skill</th><th>Ergebnis</th></tr></thead><tbody>${t.issued.map((x) => `<tr><td>${fmt(x.date)}</td><td>${esc(x.pid)}</td><td>${esc(skill(x.skill)?.title || x.skill)}</td><td>${esc(x.result)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Noch keine.</p>'}
    <p class="muted">Gespeichert werden nur Pseudonym-IDs.</p><button class="danger" id="tReset">Teacher-Zugang löschen</button></div>`;
}
// Stand der Teilnehmenden, die ihren Nachweis geteilt haben – gefiltert auf die Kategorien,
// für die das Zertifikat dieses Teachers gilt. Es wird nichts übertragen: die Person gibt frei.
function teacherTeam(t) {
  const sc = t.cert.scopes || [];
  const rows = S.team.map((m) => C.memberForScopes(m, sc)).filter((m) => m && (m.levels.length || m.valid.length));
  return `<div class="panel"><h3>Stand meiner Teilnehmenden</h3>
    <p class="muted">Nur Personen, die dir ihren Nachweis-Code gegeben haben, und nur die Skills, für die dein Zertifikat gilt (${sc.includes('*') ? 'alle' : esc(sc.join(', '))}). Übertragen wird nichts.</p>
    <div class="row"><label style="flex:1">Nachweis-Code einfügen<textarea id="tCode" placeholder="EMST1.…"></textarea></label><button class="pri" id="tAddCode">Prüfen und hinzufügen</button></div>
    ${rows.length ? `<table class="stack"><thead><tr><th>Name / ID</th><th>Stufen</th><th>Freigaben in deinen Skills</th><th>geteilt am</th></tr></thead><tbody>
      ${rows.map((m) => `<tr><td data-l="Name / ID">${esc(m.name || '–')}<br><span class="muted">${esc(m.pid)}</span></td>
      <td data-l="Stufen">${m.levels.length ? m.levels.map((l) => `${esc((patch(l.id) || {}).name || l.id)} ${l.level}${l.expires < today() ? ' <span class="muted">(abgelaufen)</span>' : ''}`).join('<br>') : '<span class="muted">keine</span>'}</td>
      <td data-l="Freigaben">${m.valid.length ? m.valid.map((e) => `${esc(skill(e.skill)?.title || e.skill)} <span class="muted">${fmt(e.date)}</span>`).join('<br>') : '<span class="muted">keine</span>'}</td>
      <td data-l="geteilt am">${fmt(m.at)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Noch niemand hat dir einen Nachweis gegeben.</p>'}</div>`;
}

function abnahmeForm(r) {
  const d = skill(r.skill);
  if (!d) throw new Error('Unbekannter Skill.');
  if (!d.checklist.length) throw new Error('Für diesen Skill gibt es noch keine Checkliste.');
  return `<div class="note">Teilnehmer-ID <b>${esc(r.pid)}</b> · ${esc(d.title)} · mentale Simulation am ${fmt(r.simDoneAt)}</div>
    <div class="scroll"><table><thead><tr><th>Punkt (★ kritisch)</th><th>erfüllt</th><th>nicht erfüllt</th><th>n. beurteilbar</th></tr></thead><tbody>
    ${d.checklist.map((c) => `<tr><td>${c.crit ? '★ ' : ''}${esc(c.t)}</td>${['ok', 'nok', 'nb'].map((v) => `<td><input type="radio" name="${c.id}" value="${v}" aria-label="${v}"></td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <div class="row"><label>Gesamteindruck 1–5<select id="grs"><option value="">–</option>${[1, 2, 3, 4, 5].map((x) => `<option>${x}</option>`).join('')}</select></label>
    <label>Datum<input id="dt" type="date" value="${today()}" max="${today()}"></label></div>
    <div class="row">${supSelect('tSup', 'Wie viel Aufsicht braucht die Person beim nächsten Mal?')}</div>
    <p class="muted">Erst nach dem Signieren siehst du, was die Person selbst gewählt hat. ${SUP_NOTE} Wird nicht signiert und nicht an die Leitung exportiert.</p>
    <label class="muted">Feedback an die Person (wird nicht signiert, nicht an die Leitung exportiert)<textarea id="fb" maxlength="500"></textarea></label>
    <div class="row"><label>Deine PIN<input id="sPin" type="password" autocomplete="off"></label><button class="pri" id="sGo">Prüfen und signieren</button></div><div id="sOut"></div>
    <p class="muted">Bestehensregel (Platzhalter): kein ★-Punkt nicht erfüllt, höchstens 2 Punkte nicht erfüllt, Gesamteindruck ≥ 3.</p>`;
}

function leadView() {
  const a = S.admin;
  const team = S.team.length ? `<div class="scroll"><table><thead><tr><th>Name / ID</th>${C.PATCHES.map((p) => `<th>${esc(p.name)}</th>`).join('')}<th>Freigaben</th><th>Stand</th><th></th></tr></thead><tbody>
    ${S.team.map((m, i) => `<tr><td data-l="Name / ID">${esc(m.name || '–')}<br><span class="muted">${esc(m.pid)}</span></td>${C.PATCHES.map((p) => { const x = (m.levels || []).find((q) => q.id === p.id); const v = C.level2FromVerified(p.id, m.valid || []); const exp = x && x.expires < today(); const doubt = x && x.level >= 2 && !(v && v.reached); return `<td data-l="${esc(p.name)}" title="${x ? 'bis ' + fmt(x.expires) : ''}">${x ? (exp ? '<s>' + x.level + '</s>' : x.level) + (doubt ? ' <span class="muted" title="Stufe 2 nicht durch gültige Freigaben belegt">?</span>' : '') : ''}</td>`; }).join('')}
    <td data-l="Freigaben">${(m.valid || []).length} gültig${m.invalid ? `, <b style="color:var(--warn-ink)">${m.invalid} ungültig</b>` : ''}</td><td data-l="Stand">${fmt(m.at)}</td><td><button data-del="${i}" aria-label="entfernen">×</button></td></tr>`).join('')}</tbody></table></div>
    <p class="muted">Zahl = Stufe laut Profil. „?“ = Stufe 2 nicht durch gültige, signierte Freigaben belegt. Stufe 1 ist Selbstauskunft.</p>` : '<div class="note">Noch keine Nachweise.</div>';
  if (!a) return `<h1>Team-Übersicht</h1><div class="panel"><h3>Ausbildungsleitung einrichten</h3><p class="muted">Erzeugt den Vertrauensanker der Einrichtung. Nur wer diesen Schlüssel (PIN) hat, kann Teacher zertifizieren. Im echten Betrieb gehört er auf ein eigenes, gesichertes Gerät der Klinik.</p>
    <div class="row"><label>Einrichtung<input id="org" maxlength="80" placeholder="z. B. ZNA Musterklinik"></label><label>PIN (mind. 8 Zeichen)<input id="aPin" type="password" autocomplete="new-password"></label><label>PIN wiederholen<input id="aPin2" type="password" autocomplete="new-password"></label><button class="pri" id="aSetup">Anker erzeugen</button></div></div>`;
  const scopes = C.SKILLS.filter((x) => x.checklist.length).map((x) => `<label class="check"><input type="checkbox" class="sc" value="${x.id}" checked> ${esc(x.title)}</label>`).join('');
  const offene = a.certs.filter((c) => !a.revoked.includes(c.id) && c.exp >= today()).length;
  return `<h1>Team-Übersicht</h1><p class="muted">Die Leitung sieht nur Stufen, Ablaufdaten und geprüfte Freigaben von Personen, die ihren Nachweis geteilt haben. Das Profil gehört der Person.</p>
    <div class="note">Hier benennst du auch deine Teacher: unten unter <b>Teacher zertifizieren</b> gibst du frei, wer welche Skills abnehmen darf (${offene} gültige${offene === 1 ? 's' : ''} Zertifikat${offene === 1 ? '' : 'e'}). Den Teacher-Schlüssel erzeugt die Person selbst auf ihrem Gerät und schickt dir ihren Anfrage-Code; du stellst darauf das Zertifikat aus. Widerrufen kannst du es jederzeit.</div>
    <div class="panel"><div class="row"><label style="flex:1">Nachweis-Code einfügen<textarea id="code" placeholder="EMST1.…"></textarea></label><button class="pri" id="addCode">Prüfen und hinzufügen</button></div></div>
    ${team}
    <div class="panel"><h3>Übersichtsbericht</h3><p class="muted">Enthält nur Stufen, Ablaufdaten und freigegebene Skills der Personen, die ihren Nachweis geteilt haben. Keine Notizen, kein Feedback, keine Testergebnisse.</p>
      <button class="pri" id="rep">Bericht erstellen</button><div id="repOut"></div></div>
    <details class="panel"><summary><b>Ausbildungsleitung ${esc(a.org)}</b> · Fingerabdruck ${esc(a.fp)}</summary><br>${codeBox(T.anchorCode(a), 'Vertrauensanker-Code für Teilnehmende und Teacher')}</details>
    <details class="panel" open><summary><b>Teacher zertifizieren</b> (${a.certs.length})</summary>
      <p class="muted">Schritt 1: Die Person richtet auf ihrem Gerät unter „Freigaben“ den Teacher-Zugang ein und schickt dir den Anfrage-Code. Schritt 2: Code hier einfügen, Skills ankreuzen, Zertifikat ausstellen und zurückgeben.</p>
      <label class="muted">Zertifikat-Anfrage des Teachers<textarea id="tq" placeholder="EMST1.…"></textarea></label>
      <label class="check"><input type="checkbox" id="scAll"> alle Skills (auch künftige)</label>${scopes}
      <div class="row"><label>Gültig bis<input id="cExp" type="date" value="${C.addMonths(today(), 24)}"></label><label>PIN der Leitung<input id="cPin" type="password" autocomplete="off"></label><button class="pri" id="cGo">Zertifikat ausstellen</button></div><div id="cOut"></div>
      ${a.certs.length ? `<table class="stack"><thead><tr><th>Name</th><th>Funktion</th><th>gültig bis</th><th>ID</th><th></th></tr></thead><tbody>${a.certs.map((c) => `<tr><td>${esc(c.name)}</td><td>${esc(c.role)}</td><td>${fmt(c.exp)}</td><td>${esc(c.id)}</td><td>${a.revoked.includes(c.id) ? 'widerrufen' : `<button class="danger" data-rev="${esc(c.id)}">widerrufen</button>`}</td></tr>`).join('')}</tbody></table>
      <div class="row"><label>PIN für Widerruf<input id="rPin" type="password" autocomplete="off"></label></div><div id="rOut"></div>` : ''}
    </details>`;
}

function moduleFrame(kind, arg) {
  let m, src;
  if (kind === 'sim') {
    const k = /^([a-z_]+)-([1-4])$/.exec(arg);
    m = C.MODULES.find((x) => x.id === 'emergencysim');
    src = m.path + (k ? `#sc-${k[1]}-${k[2]}` : '');
  } else {
    const r = C.parseModuleRoute(arg); m = C.MODULES.find((x) => x.id === r.id);
    const l = C.lastPlace(S);
    if (!r.inner && m && l && l.h.startsWith('#modul-' + m.id + '/')) { r.inner = C.parseModuleRoute(l.h.slice(7)).inner; history.replaceState(null, '', l.h); }
    src = m && m.path && m.path + (r.inner ? '#' + r.inner : '');
  }
  if (!m || !src || !C.canAccess(m, S.entitlements, today()).ok) return `<p>Modul nicht verfügbar. <a href="#masters">Zurück</a></p>`;
  const mpc = m.patches && m.patches.length ? patch(m.patches[0]).color : 'var(--acc)';
  return `<div class="modbar" style="--pc:${mpc}"><a class="btn" href="${kind === 'sim' || m.kind === 'fall' ? '#faelle' : '#masters'}" id="modBack">← Zurück</a><b>${esc(m.title)}</b><span class="muted">${esc(m.sub)}</span><a class="btn" href="${esc(src)}" target="_blank" rel="noopener">Eigenes Fenster</a></div>
    ${kind === 'sim' ? `<div class="modskills"><span class="muted">Weitere Fälle außerhalb des Simulators:</span> ${C.CASES.filter((c) => !c.sim).map((c) => c.module ? `<a class="btn pri" href="#modul-${c.module}">${esc(c.title)} (Fallmodul)</a>` : `<span class="muted">${esc(c.title)}: in Arbeit</span>`).join(' ')}</div>` : ''}
    ${(() => { const sk = kind === 'sim' ? [] : C.skillsForModule(m); return sk.length ? `<div class="modskills"><span class="muted">Skilltraining zu diesem Modul:</span> ${sk.map((x) => `<a class="btn" href="#skills-skill-${x.id}" data-from="${esc(m.title)}">${esc(x.title)}</a>`).join(' ')}</div>` : ''; })()}
    <iframe class="modframe" id="modFrame" src="${esc(src)}" title="${esc(m.title)}" allow="fullscreen"></iframe>`;
}
function bindFrame() {
  const f = $('#modFrame'); if (f) f.focus();
  document.querySelectorAll('.modskills a').forEach((a) => a.addEventListener('click', () => { S.returnTo = { h: location.hash, t: a.dataset.from, skill: a.getAttribute('href').split('-skill-')[1] }; save(); }));
}
// Modul meldet seine aktuelle Station: Adresse still nachführen (ohne Neuladen) und als letzten Lernort merken
function onWhere(msg) {
  const mm = /^#modul-(.+)$/.exec(location.hash); if (!mm) return;
  const id = C.parseModuleRoute(mm[1]).id, m = C.MODULES.find((x) => x.id === id); if (!m) return;
  const inner = C.parseModuleRoute(id + '/' + String(msg.hash || '')).inner;
  const h = '#modul-' + id + (inner ? '/' + inner : '');
  if (h !== location.hash) history.replaceState(null, '', h);
  if (C.rememberPlace(S, h, m.title + (msg.title ? ' · ' + String(msg.title) : ''))) save();
}
// Querverweis aus einem Modul: Zielmodul an der genannten Station öffnen
function onLink(msg) {
  const ALIAS = { bga: 'bga-trainer', 'master-bga': 'bga-trainer', 'master-blood-gas': 'bga-trainer', lab: 'labor', 'master-lab': 'labor', sim: 'emergencysim', bleeding: 'master-bleed', bleed: 'master-bleed', fall5: 'fall-05', 'fall5-dka': 'fall-05', fall6: 'fall-06', 'fall6-lungenoedem': 'fall-06' };
  const id = ALIAS[msg.module] || String(msg.module || '');
  if (id === 'skill' || id === 'skills') { location.hash = '#skills'; return; }
  const m = C.MODULES.find((x) => x.id === id || x.id === 'master-' + id);
  if (!m) return;
  if (!m.path || !C.canAccess(m, S.entitlements, today()).ok) { toast(`${m.title} ist im Hub noch nicht verfügbar`); return; }
  const inner = C.parseModuleRoute(m.id + '/' + String(msg.station || '')).inner;
  location.hash = '#modul-' + m.id + (inner ? '/' + inner : '');
}
function onOpenSkill(msg) {
  const s = skill(msg.skill); if (!s) return;
  const mm = /^#modul-(.+)$/.exec(location.hash);
  const m = mm && C.MODULES.find((x) => x.id === C.parseModuleRoute(mm[1]).id);
  S.returnTo = m ? { h: location.hash, t: m.title, skill: s.id } : null; save();
  location.hash = '#skills-skill-' + s.id;
}

// Meldungen der Module: per postMessage (eingebettet) oder über den lokalen Briefkasten (Modul allein geöffnet)
function onModuleMessage(msg) {
  let changed = false;
  if (msg?.type === 'em-progress') {
    const r = C.applyModuleReport(S, msg);
    if (r === true) { changed = true; toast(`Starter „${patch(msg.patch).name}“ erreicht`); }
    else if (r === 'partial') { changed = true; const open = C.starterParts(S, msg.patch).filter((x) => !x.done).map((x) => x.title); toast(`Teiltest bestanden. Für Starter „${patch(msg.patch).name}“ fehlt noch: ${open.join(', ')}`); }
  }
  if (msg?.type === 'em-link') onLink(msg);
  if ((msg?.type === 'em-sim' || msg?.type === 'em-case') && C.applySimResult(S, msg)) { changed = true; toast(msg.status === 'solved' ? 'Fall gelöst – im Reiter „Fälle“ festgehalten' : 'Fall beendet – Ergebnis gespeichert'); }
  if (msg?.type === 'em-where') onWhere(msg);
  if (msg?.type === 'em-open') onOpenSkill(msg);
  if (changed) save();
}
// Kopplung: em-cor/em-milieu nur geprüft und nur an die anderen gekoppelten Rahmen (iframe[data-couple]) weiterreichen.
function relayCoupled(msg, src) {
  const clean = msg?.type === 'em-cor' ? C.cleanCorState(msg) : C.cleanMilieuState(msg);
  if (!clean) return;
  document.querySelectorAll('iframe[data-couple]').forEach((f) => { if (f.contentWindow && f.contentWindow !== src) f.contentWindow.postMessage(clean, '*'); });
}
addEventListener('message', (ev) => {
  if (ev.origin !== location.origin && ev.origin !== 'null') return;
  if (ev.data?.type === 'em-cor' || ev.data?.type === 'em-milieu') return relayCoupled(ev.data, ev.source);
  onModuleMessage(ev.data);
});
function drainInbox() {
  try { const q = JSON.parse(localStorage.getItem('em-hub-inbox') || '[]'); localStorage.removeItem('em-hub-inbox'); q.forEach(onModuleMessage); } catch { /* ohne Speicher */ }
}

function learnerTermine() {
  const rows = S.workshops.slice().sort((a, b) => (a.w.date < b.w.date ? -1 : 1)).map((x, i) => {
    const w = x.w, f = C.workshopFits(w, S.achievements, today(), S.settings.validityMonths);
    return { w, f, i, ok: x.ok, x };
  }).filter((x) => !x.f.past);
  return `<h1>Termine & Aufträge</h1><p class="muted">Teacher deiner Klinik veröffentlichen Termine und Aufträge als Code (z. B. per Aushang, Mail oder Dienstchat). Hier siehst du offene Aufträge und welche Termine zu deiner aktuellen Stufe passen. Die Organisation bleibt Sache deiner Klinik.</p>
    <div class="panel"><div class="row"><label style="flex:1">Termin- oder Auftrags-Code einfügen<textarea id="wIn" placeholder="EMST1.…"></textarea></label><button class="pri" id="wGo">Prüfen und übernehmen</button></div>
    ${S.anchor ? '' : '<p class="muted">Ohne Vertrauensanker (Reiter „Daten“) können Termine und Aufträge nicht geprüft werden.</p>'}</div>
    ${learnerAuftraege()}<h2>Workshop-Termine</h2>
    ${rows.length ? `<div class="grid">${rows.map(({ w, f, i, ok, x }) => `<article class="card" style="--pc:${patch(w.patch).color}"><span class="badge ${f.fits ? 'live' : ''}">${f.fits ? 'passt zu deiner Stufe' : `für Stufe ${w.targetLevel - 1} → ${w.targetLevel}`}</span>
      <h3>${esc(patch(w.patch).name)}: Stufe ${w.targetLevel} ${esc(C.LEVELS[w.targetLevel - 1].name)}</h3>
      <div>${fmt(w.date)}${w.time ? ', ' + esc(w.time) + ' Uhr' : ''} · ${esc(w.place)}</div>
      ${w.skill ? `<div class="muted">Skill: ${esc(skill(w.skill)?.title || w.skill)}</div>` : ''}${w.note ? `<div class="muted">${esc(w.note)}</div>` : ''}
      <div class="muted">Teacher: ${esc(w.cert.name)}${w.seats ? ` · ${w.seats} Plätze` : ''} · ${x.demo ? 'Beispieltermin' : ok ? 'Signatur geprüft' : '<b style="color:var(--warn)">ungeprüft</b>'}</div>
      <div class="act"><button data-wdel="${i}">Entfernen</button></div></article>`).join('')}</div>` : '<div class="note">Keine kommenden Termine.</div>'}`;
}
function teacherTermine() {
  const t = S.teacher;
  if (!t || !t.cert) return `<h1>Termine</h1><div class="note">Erst Teacher-Zugang einrichten und Zertifikat übernehmen (Reiter „Freigaben“).</div>`;
  return `<h1>Workshop-Termin anlegen</h1><p class="muted">Der Termin wird mit deinem Teacher-Schlüssel signiert. Den Code verteilst du über die Wege deiner Klinik; Lernende sehen ihn, wenn er zu ihrer Stufe passt.</p>
    <div class="panel"><div class="row"><label>Patch<select id="wPatch">${C.PATCHES.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></label>
    <label>Führt zu Stufe<select id="wLvl">${[2, 3, 4].map((l) => `<option value="${l}">${l} ${C.LEVELS[l - 1].name}</option>`).join('')}</select></label>
    <label>Skill (optional)<select id="wSkill"><option value="">–</option>${C.SKILLS.map((x) => `<option value="${x.id}">${esc(x.title)}</option>`).join('')}</select></label></div>
    <div class="row"><label>Datum<input id="wDate" type="date" min="${today()}"></label><label>Uhrzeit<input id="wTime" type="time"></label><label>Plätze<input id="wSeats" type="number" min="1" max="99"></label></div>
    <div class="row"><label style="flex:1">Ort<input id="wPlace" maxlength="80" placeholder="z. B. Skills-Lab, Raum 2"></label></div>
    <label class="muted">Hinweis (keine Patientendaten)<textarea id="wNote" maxlength="200" placeholder="z. B. Bitte Theorie und mentale Simulation vorher abschließen."></textarea></label>
    <div class="row"><label>Deine PIN<input id="wPin" type="password" autocomplete="off"></label><button class="pri" id="wSign">Signieren</button></div><div id="wOut"></div></div>`;
}

// ---------- Aufträge ----------
function openAssignments() { return S.assignments.map((x, i) => ({ x, i, t: C.assignmentTarget(x.a), done: C.assignmentDone(S, x, today()) })).filter((y) => y.t); }
function assignmentBox() {
  const o = openAssignments().filter((y) => !y.done).sort((a, b) => (a.x.a.due < b.x.a.due ? -1 : 1));
  if (!o.length) return '';
  const y = o[0];
  return `<div class="panel"><h3>${o.length === 1 ? 'Ein offener Auftrag' : o.length + ' offene Aufträge'}</h3><p>${esc(y.t.title)}, ${y.x.a.due < today() ? 'Frist war am' : 'fällig bis'} ${fmt(y.x.a.due)}</p><div class="row"><a class="btn pri" href="${esc(y.t.href)}">Öffnen</a><a class="btn" href="#termine">Alle Aufträge</a></div></div>`;
}
function learnerAuftraege() {
  const l = openAssignments().sort((a, b) => (!!a.done - !!b.done) || (a.x.a.due < b.x.a.due ? -1 : 1));
  return `<h2>Aufträge</h2>${l.length ? `<div class="grid">${l.map(({ x, i, t, done }) => `<article class="card"><span class="badge ${done ? 'live' : ''}">${done ? '✓ erledigt' : x.a.due < today() ? 'Frist abgelaufen' : 'offen'}</span><h3>${esc(t.title)}</h3>
      <div>fällig bis ${fmt(x.a.due)}</div>${x.a.note ? `<div class="muted">${esc(x.a.note)}</div>` : ''}
      <div class="muted">Teacher: ${esc(x.a.cert.name)} · Signatur geprüft${done ? ` · ${esc(done.by)} am ${fmt(done.date)}` : ''}</div>
      <div class="act"><a class="btn ${done ? '' : 'pri'}" href="${esc(t.href)}">Öffnen</a>${!done && !t.auto ? `<button data-adone="${i}">Als erledigt abhaken</button>` : ''}<button data-adel="${i}">Entfernen</button></div></article>`).join('')}</div>
    <p class="muted">Der Stand bleibt auf deinem Gerät. Dein Teacher erfährt davon nur, wenn du es zeigst.</p>` : '<div class="note">Keine Aufträge.</div>'}`;
}
function teacherAuftrag() {
  if (!S.teacher || !S.teacher.cert) return '';
  const place = C.lastPlace(S), ort = place && place.h.startsWith('#modul-') && place.h.includes('/') ? place : null;
  const opts = (l) => l.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
  return `<h1 style="margin-top:28px">Auftrag erteilen</h1><p class="muted">Gib einen Fall, einen Starter-Test oder eine einzelne Lektion mit Frist auf. Der Code gilt für alle, denen du ihn gibst. Eine Rückmeldung bekommst du nicht automatisch, weil nichts übertragen wird.</p>
    <div class="panel"><div class="row"><label style="flex:1">Aufgabe<select id="aRef"><option value="">– bitte wählen –</option>
      <optgroup label="Fall im Simulator">${opts(C.CASES.filter((c) => c.sim).map((c) => ['fall|' + c.id, c.title]))}</optgroup>
      <optgroup label="Fall als Lernmodul">${opts(C.CASES.filter((c) => c.module).map((c) => ['fall|' + c.id, c.title]))}</optgroup>
      <optgroup label="Master bis zum Starter-Test">${opts(C.MODULES.filter((m) => m.kind === 'master' && ['live', 'prototyp'].includes(m.status)).map((m) => ['modul|' + m.id, m.title]))}</optgroup>
      ${ort ? `<optgroup label="Lektion, die du zuletzt geöffnet hast">${opts([['ort|' + ort.h, ort.t || ort.h]])}</optgroup>` : ''}</select></label>
      <label id="aLvlBox" hidden>Schweregrad<select id="aLvl">${[1, 2, 3, 4].map((n) => `<option${n === 2 ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
      <label>Frist<input id="aDue" type="date" min="${today()}"></label></div>
    ${ort ? '' : '<p class="muted">Einzelne Lektion aufgeben: Öffne sie zuerst in der Ansicht „Lernende“, dann erscheint sie hier in der Auswahl.</p>'}
    <label class="muted">Hinweis (keine Patientendaten, keine Namen)<textarea id="aNote" maxlength="200" placeholder="z. B. Bitte vor dem Teamtraining durchspielen."></textarea></label>
    <div class="row"><label>Deine PIN<input id="aSigPin" type="password" autocomplete="off"></label><button class="pri" id="aSign">Signieren</button></div><div id="aOut"></div></div>`;
}

function skillView(s) {
  let e = entryFor(s.id);
  const i = phaseIndex(e);
  const p = patch(s.patch);
  const steps = `<ol class="steps">${C.SKILL_PHASES.map((ph, k) => `<li class="${k < i ? 'done' : k === i ? 'now' : ''}">${ph.name}</li>`).join('')}</ol>`;
  let body = '';
  if (!s.theory.length) body = `<div class="note">Für diesen Skill gibt es noch keinen Inhalt. Er entsteht im Arbeitsstrang Skilltraining.</div>`;
  else if (i === 0) body = `<div class="panel"><h3>Theorie</h3><ul>${s.theory.map((t) => `<li>${esc(t)}</li>`).join('')}</ul><button class="pri" id="doRead">Gelesen und verstanden</button></div>`;
  else if (i === 1) body = `<div class="mental" id="mental"><div class="ctr">Mentale Simulation · Augen schließen, Szene vorstellen, Hände mitbewegen</div><p id="mText">Bereit? Du gehst den Skill Schritt für Schritt im Kopf durch. Jeder Schritt hat 20 Sekunden.</p><div class="ring" id="mRing"></div><button class="pri" id="mGo">Starten</button></div>`;
  else if (i === 2) body = `<div class="panel"><h3>Beim Teacher melden</h3><p>Du bist bereit für die praktische Durchführung. Erzeuge einen Anfrage-Code und gib ihn einem zertifizierten Teacher.</p>
    ${S.anchor ? '' : '<div class="warnbox">Importiere zuerst den Vertrauensanker deiner Ausbildungsleitung (Reiter „Daten“), sonst kannst du die Freigabe später nicht prüfen.</div><br>'}
    ${reqForm('Anfrage-Code erzeugen')}</div>`;
  else if (i === 3) body = `<div class="panel"><h3>Praktische Durchführung</h3><p>Zeig dem Teacher deine Teilnehmer-ID <b>${esc(S.profile.pid)}</b> und gib ihm diesen Code. Er prüft dich mit der Checkliste und gibt dir einen Freigabe-Code zurück.</p>
    ${codeBox(T.toCode(preqFor(e)), 'Anfrage-Code')}
    <div class="row"><label style="flex:1">Freigabe-Code des Teachers einfügen<textarea id="relIn" placeholder="EMST1.…"></textarea></label><button class="pri" id="relGo">Prüfen und übernehmen</button></div>
    <h3>Checkliste</h3><ul>${s.checklist.map((c) => `<li>${c.crit ? '★ ' : ''}${esc(c.t)}</li>`).join('')}</ul></div>`;
  else if (e.state === 'zurueckgegeben') body = `<div class="warnbox">Nicht bestanden bei ${esc(e.teacher?.name)}.${e.feedback ? ' Feedback: ' + esc(e.feedback) : ''}</div>${supCompare(e.selfSup, e.teacherSup)}<br><div class="panel">${reqForm('Neue Anfrage erzeugen')}</div>`;
  else body = `<div class="note">✓ Freigegeben am ${fmt(e.approvedAt)} durch ${esc(e.teacher?.name)} (Signatur geprüft).${e.feedback ? ' Feedback: ' + esc(e.feedback) : ''} ${(() => { const r = C.level2Reached(s.patch, S.log); return r ? `Patch ${esc(p.name)}: ${r.done} von ${r.need} Skills für Stufe 2.` : ''; })()}</div>${supCompare(e.selfSup, e.teacherSup)}<br><button id="again">Erneut üben</button>`;
  const back = S.returnTo && S.returnTo.skill === s.id && /^#modul-/.test(S.returnTo.h) ? `<a class="btn" href="${esc(S.returnTo.h)}">← Zurück zu ${esc(S.returnTo.t)}</a> ` : '';
  return `${back}<a href="#skills">← Alle Skills</a><h1>${esc(s.title)}</h1><p class="muted">Patch ${esc(p.name)}${s.demo ? ' · Demo-Inhalt, fachlich nicht geprüft' : ''}</p>${steps}${body}
    ${i < 5 && e ? `<div class="panel"><label class="muted">Notiz (nur Übung, keine Patientendaten)<textarea id="note">${esc(e.note)}</textarea></label><button id="saveNote">Notiz speichern</button></div>` : ''}`;
}

// ---------- Ereignisse ----------
function upd(entry) { const k = S.log.findIndex((x) => x.id === entry.id); if (k < 0) S.log.push(entry); else S.log[k] = entry; save(); }
function ensureEntry(sid) { let e = entryFor(sid); if (!e || e.state === 'freigegeben') { e = C.newLogEntry(sid, today(), 'l-' + Date.now().toString(36)); S.log.push(e); save(); } return e; }
function act(e, a, ctx = {}) { try { const n = C.transition(e, a, { today: today(), learnerId: S.profile.id, ...ctx }); upd(n); return n; } catch (err) { toast(err.message); return null; } }

function grantLevel2(patchId) {
  const r = C.level2Reached(patchId, S.log);
  if (r?.reached && !S.achievements.some((a) => a.patch === patchId && a.level === 2 && a.date === r.last)) {
    S.achievements.push({ patch: patchId, level: 2, date: r.last, source: 'logbuch' }); save();
    toast(`Advanced „${patch(patchId).name}“ erreicht`);
  }
}

function bind(v, arg) {
  $('#view').focus({ preventScroll: true });
  document.querySelectorAll('[data-patch]').forEach((b) => b.onclick = () => patchDialog(b.dataset.patch));
  const on = (id, f) => { const el = $('#' + id); if (el) el.onclick = f; };
  on('demoGo', startDemo);
  on('demoEnd', endDemo);
  on('saveName', () => { S.profile.displayName = $('#name').value.trim().slice(0, 40); save(); route(); });
  if (v === 'auffrischung') bindReview();
  if (v === 'skills' && arg) {
    const s = skill(arg);
    on('doRead', () => { act(ensureEntry(s.id), 'read'); route(); });
    on('mGo', () => runMental(s));
    on('doReq', () => {
      const selfSup = C.cleanSup(+$('#selfSup').value);
      if (!selfSup) return toast('Bitte wähle zuerst, wie viel Aufsicht du brauchst.');
      act(entryFor(s.id), 'request', { nonce: T.rid(12), selfSup }); route();
    });
    on('relGo', async () => {
      try {
        const o = T.fromCode($('#relIn').value);
        if (o.t !== 'release' || !o.entry) throw new Error('Das ist kein Freigabe-Code.');
        const check = await T.verifyEntry(o.entry, S.anchor, S.revoked, S.profile.pid);
        const n = act(entryFor(s.id), 'release', { signed: o.entry, check, ownTeacherPub: S.teacher?.pub });
        if (!n) return;
        if (o.fb && !C.checkPersonalData(o.fb).length) { n.feedback = String(o.fb).slice(0, 500); upd(n); }
        if (C.cleanSup(o.sup)) { n.teacherSup = o.sup; upd(n); }
        if (n.state === 'freigegeben') grantLevel2(s.patch); else toast('Nicht bestanden – Feedback lesen und erneut üben');
        route();
      } catch (err) { toast(err.message); }
    });
    on('again', () => { ensureEntry(s.id); route(); });
    on('saveNote', () => {
      const t = $('#note').value; const w = C.checkPersonalData(t);
      if (w.length) { toast('Nicht gespeichert – mögliche Patientendaten: ' + w.join(', ')); return; }
      const e = entryFor(s.id); e.note = t.slice(0, 500); upd(e); toast('Notiz gespeichert');
    });
  }
  on('redeem', () => {
    const e = C.redeemKey($('#key').value, today());
    if (!e) return toast('Schlüssel unbekannt');
    S.entitlements.push(e); save(); toast('Freigeschaltet: ' + C.PLANS[e.plan].label); route();
  });
  on('exp', () => { const t = $('#expOut'); t.hidden = false; t.value = JSON.stringify(S, null, 1); t.select(); navigator.clipboard?.writeText(t.value).then(() => toast('Export kopiert'), () => toast('Text markiert – bitte selbst kopieren')); });
  const imp = $('#imp'); if (imp) imp.onchange = async () => { try { S = C.migrate(JSON.parse(await imp.files[0].text())); save(); toast('Import fertig'); route(); } catch { toast('Datei nicht lesbar'); } };
  on('share', () => { $('#shareOut').innerHTML = codeBox(T.toCode(C.buildNachweis(S, today())), 'Nachweis-Code'); wireCopy($('#shareOut')); });
  on('ancGo', async () => {
    try {
      const o = T.fromCode($('#ancIn').value);
      if (o.t === 'anchor') { S.anchor = await T.importAnchor(o); S.revoked = []; toast('Vertrauensanker übernommen'); }
      else if (o.t === 'revoc') { S.revoked = await T.importRevocation(o, S.anchor); toast('Widerrufsliste übernommen'); }
      else throw new Error('Weder Anker noch Widerrufsliste.');
      save(); route();
    } catch (err) { toast(err.message); }
  });
  on('wipe', () => confirmDlg('Alle Daten auf diesem Gerät löschen? Das lässt sich nicht rückgängig machen.', () => {
    // Auch den Fortschritt in den Modulen, die Sicherung vor dem Beispielprofil und die
    // Nachrichtenablage, nicht nur das Hub-Profil.
    let n = 0; try { n = C.wipeAll(localStorage).length; } catch { /* ohne Speicher */ }
    S = C.emptyState(); save(); route(); toast(`${n} Einträge gelöscht, auch der Fortschritt in den Modulen`);
  }));
  wireCopy(document); wireScan($('#view'));
  on('wGo', async () => {
    try {
      const w = T.fromCode($('#wIn').value);
      if (w.t === 'auftrag') {
        const c = await T.verifyAssignment(w, S.anchor, S.revoked);
        if (!c.ok) throw new Error(c.r.join(' '));
        if (!C.assignmentTarget(w)) throw new Error('Diese Aufgabe kennt deine App-Version nicht.');
        if (S.assignments.some((x) => x.a.id === w.id)) throw new Error('Auftrag ist schon eingetragen.');
        S.assignments.push({ a: w }); save(); route(); toast('Auftrag übernommen'); return;
      }
      const v = await T.verifyWorkshop(w, S.anchor, S.revoked);
      if (!v.ok) throw new Error(v.r.join(' '));
      if (S.workshops.some((x) => x.w.id === w.id)) throw new Error('Termin ist schon eingetragen.');
      S.workshops.push({ w, ok: true }); save(); route(); toast('Termin übernommen');
    } catch (err) { toast(err.message); }
  });
  document.querySelectorAll('[data-wdel]').forEach((b) => b.onclick = () => { S.workshops.splice(+b.dataset.wdel, 1); save(); route(); });
  document.querySelectorAll('[data-adone]').forEach((b) => b.onclick = () => { S.assignments[+b.dataset.adone].doneAt = today(); save(); route(); });
  document.querySelectorAll('[data-adel]').forEach((b) => b.onclick = () => { S.assignments.splice(+b.dataset.adel, 1); save(); route(); });
  const aSim = () => C.CASES.some((c) => c.sim && 'fall|' + c.id === $('#aRef').value);
  if ($('#aRef')) $('#aRef').onchange = () => { $('#aLvlBox').hidden = !aSim(); };
  on('aSign', (ev) => busy(ev.target, async () => {
    const note = $('#aNote').value.trim(); if (C.checkPersonalData(note).length) throw new Error('Text enthält vermutlich personenbezogene Daten.');
    const v = $('#aRef').value, k = v.indexOf('|'), kind = v.slice(0, k), ref = v.slice(k + 1);
    const a = await T.signAssignment(S.teacher, { kind, ref, level: aSim() ? +$('#aLvl').value : undefined, title: kind === 'ort' ? C.lastPlace(S)?.t : undefined, due: $('#aDue').value, note }, { pin: $('#aSigPin').value, today: today() });
    $('#aOut').innerHTML = codeBox(T.toCode(a), 'Auftrags-Code zum Verteilen'); wireCopy($('#aOut'));
  }));
  on('wSign', (ev) => busy(ev.target, async () => {
    const note = $('#wNote').value, place = $('#wPlace').value;
    if (C.checkPersonalData(note + ' ' + place).length) throw new Error('Text enthält vermutlich personenbezogene Daten.');
    const w = await T.signWorkshop(S.teacher, { patch: $('#wPatch').value, targetLevel: +$('#wLvl').value, skill: $('#wSkill').value, date: $('#wDate').value, time: $('#wTime').value, place, seats: $('#wSeats').value, note }, { pin: $('#wPin').value, today: today() });
    $('#wOut').innerHTML = codeBox(T.toCode(w), 'Termin-Code zum Verteilen'); wireCopy($('#wOut'));
  }));
  const busy = async (btn, f) => { btn.disabled = true; try { await f(); } catch (err) { toast(err.message); } finally { btn.disabled = false; } };
  on('tSetup', (ev) => busy(ev.target, async () => {
    const n = $('#tName').value.trim(), r = $('#tRole').value.trim(), p = $('#tPin').value;
    if (!n || !r) throw new Error('Name und Funktion angeben.');
    if (p.length < 6 || p !== $('#tPin2').value) throw new Error('PIN zu kurz oder nicht identisch.');
    S.teacher = await T.teacherSetup(n.slice(0, 80), r.slice(0, 80), p); save(); route();
  }));
  on('certGo', () => { try { S.teacher = T.acceptCert(S.teacher, T.fromCode($('#certIn').value)); save(); route(); } catch (err) { toast(err.message); } });
  document.querySelectorAll('#tReset').forEach((b) => b.onclick = () => confirmDlg('Teacher-Schlüssel und Zertifikat von diesem Gerät löschen?', () => { S.teacher = null; save(); route(); }));
  on('rqGo', () => {
    try {
      const r = T.fromCode($('#rqIn').value);
      if (r.t !== 'preq') throw new Error('Das ist kein Anfrage-Code.');
      const sc = S.teacher.cert.scopes;
      if (!sc.includes('*') && !sc.includes(r.skill)) throw new Error('Du bist für diesen Skill nicht freigeschaltet.');
      $('#rqArea').innerHTML = abnahmeForm(r);
      $('#sGo').onclick = (ev) => busy(ev.target, async () => {
        const d = skill(r.skill), items = {};
        for (const c of d.checklist) { const v = document.querySelector(`input[name=${c.id}]:checked`); if (v) items[c.id] = v.value; }
        const fb = $('#fb').value.trim();
        if (C.checkPersonalData(fb).length) throw new Error('Feedback enthält vermutlich Patientendaten. Bitte entfernen.');
        const sup = C.cleanSup(+$('#tSup').value); if (!sup) throw new Error('Bitte die nötige Aufsicht einschätzen.');
        const entry = await T.signEntry(S.teacher, r, { pin: $('#sPin').value, items, grs: +$('#grs').value || null, date: $('#dt').value, checklist: d.checklist, today: today() });
        S.teacher.issued.unshift({ date: entry.date, pid: entry.pid, skill: entry.skill, result: entry.result }); save();
        $('#sOut').innerHTML = `<div class="note">Ergebnis: <b>${esc(entry.result)}</b></div>${supCompare(C.cleanSup(r.selfSup), sup, 'Selbsteinschätzung', 'Deine Einschätzung')}` + codeBox(T.toCode({ t: 'release', v: 1, entry, fb, sup }), 'Freigabe-Code für die Person');
        wireCopy($('#sOut')); ev.target.hidden = true;
      });
    } catch (err) { toast(err.message); }
  });
  on('aSetup', (ev) => busy(ev.target, async () => {
    const o = $('#org').value.trim(), p = $('#aPin').value;
    if (!o) throw new Error('Einrichtung angeben.');
    if (p.length < 8 || p !== $('#aPin2').value) throw new Error('PIN zu kurz oder nicht identisch.');
    S.admin = await T.adminSetup(o.slice(0, 80), p); save(); route();
  }));
  on('cGo', (ev) => busy(ev.target, async () => {
    const scopes = $('#scAll').checked ? ['*'] : [...document.querySelectorAll('.sc:checked')].map((x) => x.value);
    const cert = await T.issueCert(S.admin, T.fromCode($('#tq').value), { pin: $('#cPin').value, scopes, exp: $('#cExp').value, today: today() });
    S.admin.certs.push({ id: cert.id, name: cert.name, role: cert.role, exp: cert.exp }); save();
    $('#cOut').innerHTML = codeBox(T.toCode(cert), 'Zertifikat-Code für ' + cert.name); wireCopy($('#cOut'));
  }));
  document.querySelectorAll('[data-rev]').forEach((b) => b.onclick = () => busy(b, async () => {
    const pin = $('#rPin').value;
    await T.openPriv(S.admin.sealed, pin);
    S.admin.revoked.push(b.dataset.rev);
    const rv = await T.signRevocation(S.admin, pin, today()); save(); route();
    toast('Widerrufen. Neue Liste verteilen.');
    const o = $('#rOut'); if (o) { o.innerHTML = codeBox(T.toCode(rv), 'Widerrufsliste – an alle Geräte verteilen'); wireCopy(o); }
  }));
  const addNachweis = (sel, anchor, revoked) => busy($('#' + sel.btn), async () => {
    const c = T.fromCode($('#' + sel.box).value);
    if (c.t !== 'nachweis' || !Array.isArray(c.entries)) throw new Error('Das ist kein Nachweis-Code.');
    if (!anchor) throw new Error('Ohne Vertrauensanker lässt sich der Nachweis nicht prüfen (Reiter „Daten“).');
    const valid = [], bad = [];
    for (const e of c.entries) { const v = await T.verifyEntry(e, anchor, revoked, c.pid); (v.ok ? valid : bad).push(e); }
    const clean = { pid: String(c.pid).slice(0, 20), name: c.name ? String(c.name).slice(0, 40) : '', at: String(c.created).slice(0, 10),
      levels: (c.levels || []).filter((p) => patch(p.id)).map((p) => ({ id: p.id, level: Math.max(0, Math.min(4, Number(p.level) | 0)), expires: String(p.expires).slice(0, 10) })),
      valid: valid.map((e) => ({ skill: e.skill, result: e.result, kind: e.kind, date: e.date })), invalid: bad.length };
    S.team = S.team.filter((t) => t.pid !== clean.pid).concat(clean); save(); route();
    toast(`${valid.length} gültige, ${bad.length} ungültige Freigaben`);
  });
  if ($('#tAddCode')) $('#tAddCode').onclick = () => addNachweis({ btn: 'tAddCode', box: 'tCode' }, S.anchor, S.revoked);
  on('rep', (ev) => {
    const txt = C.teamReport(S.team, today(), S.admin ? S.admin.org : '');
    const o = $('#repOut'); o.innerHTML = codeBox(txt, 'Übersichtsbericht'); wireCopy(o);
  });
  on('addCode', (ev) => busy(ev.target, async () => {
    const c = T.fromCode($('#code').value);
    if (c.t !== 'nachweis' || !Array.isArray(c.entries)) throw new Error('Das ist kein Nachweis-Code.');
    const anchor = { pub: S.admin.pub, fp: S.admin.fp };
    const valid = [], bad = [];
    for (const e of c.entries) { const v = await T.verifyEntry(e, anchor, S.admin.revoked, c.pid); (v.ok ? valid : bad).push(e); }
    const clean = { pid: String(c.pid).slice(0, 20), name: c.name ? String(c.name).slice(0, 40) : '', at: String(c.created).slice(0, 10),
      levels: (c.levels || []).filter((p) => patch(p.id)).map((p) => ({ id: p.id, level: Math.max(0, Math.min(4, Number(p.level) | 0)), expires: String(p.expires).slice(0, 10) })),
      valid: valid.map((e) => ({ skill: e.skill, result: e.result, kind: e.kind, date: e.date })), invalid: bad.length };
    S.team = S.team.filter((t) => t.pid !== clean.pid).concat(clean); save(); route();
    toast(`${valid.length} gültige, ${bad.length} ungültige Freigaben`);
  }));
  document.querySelectorAll('[data-del]').forEach((b) => b.onclick = () => { S.team.splice(+b.dataset.del, 1); save(); route(); });
}

function runMental(s) {
  let k = 0, left = 0, timer;
  const txt = $('#mText'), ring = $('#mRing'), go = $('#mGo');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const show = () => {
    if (k >= s.mental.length) {
      clearInterval(timer); ring.textContent = '';
      txt.textContent = 'Geschafft. Wie sicher fühlst du dich jetzt (1 = unsicher, 5 = sicher)?';
      go.outerHTML = `<div class="row" style="justify-content:center">${[1, 2, 3, 4, 5].map((n) => `<button data-r="${n}">${n}</button>`).join('')}</div>`;
      document.querySelectorAll('[data-r]').forEach((b) => b.onclick = () => { act(entryFor(s.id), 'mental', { selfRating: +b.dataset.r }); route(); });
      return;
    }
    txt.textContent = s.mental[k]; left = 20; ring.textContent = left; go.textContent = k + 1 < s.mental.length ? 'Nächster Schritt' : 'Abschließen';
  };
  go.onclick = () => { k++; show(); };
  show();
  if (!reduce) timer = setInterval(() => { if (left > 0) ring.textContent = --left; }, 1000);
}

function patchDialog(id) {
  const p = patch(id), st = C.patchStatus(S.achievements, id, today(), S.settings.validityMonths);
  const mods = C.MODULES.filter((m) => m.patches.includes(id));
  const r2 = C.level2Reached(id, S.log);
  $('#dlgBody').innerHTML = `<h2>${esc(p.name)}</h2>
    <table><tbody>${st.levels.map((l) => `<tr><td><b>${l.n} ${C.LEVELS[l.n - 1].name}</b><br><span class="muted">${esc(C.LEVELS[l.n - 1].proof)}</span></td><td>${l.state}${l.date ? '<br><span class="muted">' + fmt(l.date) + ' – ' + fmt(l.expires) + '</span>' : ''}</td></tr>`).join('')}</tbody></table>
    ${(() => { const parts = C.starterParts(S, id); return parts ? `<p>Starter setzt sich aus Teiltests zusammen: ${parts.map((x) => `${x.done ? '✓' : '○'} ${esc(x.title)}`).join(' · ')}</p>` : ''; })()}
    <p class="muted">Bausteine: ${mods.map((m) => esc(m.title)).join(', ') || 'noch keine'}${r2 ? ` · Skills für Stufe 2: ${r2.done}/${r2.need}` : ''}</p>
    <div class="row"><button value="l1" data-demo="1">Demo: Stufe-1-Test bestanden</button><button value="l3" data-demo="3">Demo: Szenario bestätigt (Stufe 3)</button><button value="close" class="pri">Schließen</button></div>`;
  $('#dlgBody').querySelectorAll('[data-demo]').forEach((b) => b.onclick = () => { S.achievements.push({ patch: id, level: +b.dataset.demo, date: today(), source: 'demo' }); save(); route(); });
  $('#dlg').showModal();
}
function confirmDlg(text, yes) {
  $('#dlgBody').innerHTML = `<p>${esc(text)}</p><div class="row"><button value="no">Abbrechen</button><button class="danger" value="yes" id="dy">Löschen</button></div>`;
  $('#dy').onclick = yes; $('#dlg').showModal();
}
function reasonDlg(done) {
  $('#dlgBody').innerHTML = `<label>Was fehlt noch? (keine Patientendaten)<textarea id="why"></textarea></label><div class="row"><button value="no">Abbrechen</button><button class="pri" value="ok" id="dok">Zurückgeben</button></div>`;
  $('#dok').onclick = () => done($('#why').value.slice(0, 300)); $('#dlg').showModal();
}

drainInbox();
addEventListener('focus', () => { drainInbox(); });
route();
if ('serviceWorker' in navigator && location.protocol === 'https:' && location.hostname.endsWith('github.io')) navigator.serviceWorker.register('sw.js').catch(() => {});
}
