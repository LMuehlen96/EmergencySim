import * as C from './core.js';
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

function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 2600); }

// ---------- Navigation ----------
const TABS = {
  learner: [['start', 'Profil'], ['masters', 'Masters'], ['skills', 'Skilltraining'], ['logbuch', 'Logbuch'], ['faelle', 'Fälle & Simulator'], ['lizenz', 'Freischaltung'], ['daten', 'Daten']],
  teacher: [['freigabe', 'Freigaben'], ['skills', 'Skilltraining'], ['daten', 'Daten']],
  lead: [['team', 'Team-Übersicht'], ['lizenz', 'Klinik-Lizenz'], ['daten', 'Daten']],
};
function route() {
  const tabs = TABS[S.profile.role];
  let h = location.hash.slice(1);
  const [view, arg] = h.split('-skill-');
  const v = tabs.some((t) => t[0] === view) ? view : tabs[0][0];
  $('#tabs').innerHTML = tabs.map(([id, l]) => `<a href="#${id}" ${id === v ? 'aria-current="page"' : ''}>${l}</a>`).join('');
  $('#view').innerHTML = VIEWS[v](arg);
  bind(v, arg);
}
addEventListener('hashchange', route);
$('#role').value = S.profile.role;
$('#role').addEventListener('change', (e) => { S.profile.role = e.target.value; save(); location.hash = ''; route(); });
$('#ver').textContent = C.APP_VERSION;

// ---------- Bausteine ----------
function patchTile(p, st) {
  const lvl = st.level ? C.LEVELS[st.level - 1].name : 'noch keine Stufe';
  const exp = st.level ? st.levels[st.level - 1].expires : null;
  return `<button class="patch" style="--pc:${p.color}" data-patch="${p.id}"><small>${esc(p.work)}</small><b>${esc(p.name)}</b>
    <span class="pips">${st.levels.map((l) => `<i class="${l.state}" title="Stufe ${l.n}: ${l.state}"></i>`).join('')}</span>
    <small>${lvl}${exp ? ' · bis ' + fmt(exp) : ''}</small></button>`;
}
function moduleCard(m) {
  const a = C.canAccess(m, S.entitlements, today());
  const ps = m.patches.map((id) => esc(patch(id).name)).join(' · ');
  let act = '';
  if (a.ok && m.url) act = `<a class="btn pri" href="${esc(m.url)}" target="_blank" rel="noopener">Öffnen</a>`;
  else if (a.ok) act = `<span class="muted">Freigeschaltet. Einbindung folgt (liegt lokal im SMSS-Ordner).</span>`;
  else if (a.locked) act = `<a class="btn" href="#lizenz">Freischalten</a>`;
  return `<article class="card"><div><span class="badge ${a.locked ? 'lock' : m.status}">${a.locked ? 'gesperrt' : C.STATUS_LABEL[m.status]}${m.version ? ' ' + esc(m.version) : ''}</span></div>
    <h3>${esc(m.title)}</h3><div class="sub">${esc(m.sub)}</div><div class="muted">Patch: ${ps}</div>
    ${!a.ok && !a.locked ? `<div class="muted">${esc(a.reason)}</div>` : ''}<div class="act">${act}</div></article>`;
}
function entryFor(skillId) { return S.log.find((e) => e.skillId === skillId && e.state !== 'freigegeben') || S.log.filter((e) => e.skillId === skillId).pop(); }
function phaseIndex(e) {
  if (!e) return 0;
  if (e.state === 'freigegeben') return 5;
  if (e.state === 'angefragt') return 3;
  if (e.mental) return 2;
  if (e.read) return 1;
  return 0;
}

// ---------- Ansichten ----------
const VIEWS = {
  start() {
    const sts = C.PATCHES.map((p) => [p, C.patchStatus(S.achievements, p.id, today(), S.settings.validityMonths)]);
    const total = sts.reduce((n, [, s]) => n + s.level, 0);
    const open = S.log.filter((e) => e.state === 'angefragt').length;
    const next = C.SKILLS.find((s) => phaseIndex(entryFor(s.id)) < 5 && s.theory.length);
    return `<section class="hero"><div>
      <h1>${S.profile.displayName ? 'Hallo ' + esc(S.profile.displayName) : 'Dein Kompetenzprofil'}</h1>
      <p>Jedes Modul, jedes Skilltraining und jeder Fall zahlt auf einen Patch ein. Vier Stufen: Basis, Fortgeschritten, Erfahren, Teach. Stufen laufen ab und werden dann grau.</p>
      <div class="row"><span class="big">${total}</span><span>von ${C.PATCHES.length * 4} Stufen<br><span class="muted">offene Anfragen beim Teacher: ${open}</span></span></div>
      ${next ? `<a class="btn pri" href="#skills-skill-${next.id}">Weiter: ${esc(next.title)}</a>` : ''}
      </div><div class="patches">${sts.map(([p, s]) => patchTile(p, s)).join('')}${summitTile()}</div></section>
      <h2>So kommst du zur nächsten Stufe</h2>
      <ol class="steps">${C.LEVELS.map((l) => `<li><b>${l.name}</b><br><span class="muted">${esc(l.proof)}</span></li>`).join('')}</ol>
      ${S.profile.displayName ? '' : `<div class="panel"><div class="row"><label>Anzeigename (nur auf diesem Gerät, für Logbuch und Teilen)<input id="name" autocomplete="nickname" placeholder="z. B. Vorname"></label><button id="saveName" class="pri">Speichern</button></div></div>`}`;
  },
  masters() {
    const groups = [['simulator', 'Simulator'], ['master', 'Masters (Lernmodule)'], ['tool', 'Arbeitswerkzeuge (nicht Teil der Lernlizenz)']];
    return `<h1>Masters</h1><p class="muted">Alle Module des Kosmos. Konzepte und geplante Module sind sichtbar, damit der Weg zum Patch klar ist.</p>` +
      groups.map(([k, l]) => `<h2>${l}</h2><div class="grid">${C.MODULES.filter((m) => m.kind === k).map(moduleCard).join('')}</div>`).join('<br>') +
      `<br><div class="warnbox">MEGA-CodeSR und SR-Doku werden im echten Einsatz genutzt. Sie brauchen eine eigene regulatorische Einordnung (MDR) und sind deshalb bewusst vom Lernkosmos getrennt.</div>`;
  },
  skills(arg) {
    if (arg && skill(arg)) return skillView(skill(arg));
    return `<h1>Skilltraining</h1><p>Lesen, mental durchspielen, dann beim Teacher praktisch zeigen. Die Freigabe landet im Logbuch und zählt für Stufe 2 des Patches.</p>
      <ol class="steps">${C.SKILL_PHASES.map((p) => `<li>${p.name}</li>`).join('')}</ol>
      <div class="grid">${C.SKILLS.map((s) => {
        const i = phaseIndex(entryFor(s.id));
        return `<article class="card" style="border-top:4px solid ${patch(s.patch).color}"><span class="muted">${esc(patch(s.patch).name)}</span><h3>${esc(s.title)}</h3>
        <div class="sub">${i === 5 ? '✓ freigegeben' : 'Schritt ' + (i + 1) + ' von 5: ' + C.SKILL_PHASES[i].name}</div>
        ${s.theory.length ? '' : `<div class="muted">${esc(s.note || 'Inhalt folgt')}</div>`}
        <div class="act"><a class="btn ${s.theory.length ? 'pri' : ''}" href="#skills-skill-${s.id}">Öffnen</a></div></article>`; }).join('')}</div>
      <p class="muted">Demo-Inhalte, fachlich nicht geprüft. Die endgültigen Skilltrainings entstehen in einem eigenen Arbeitsstrang.</p>`;
  },
  logbuch() {
    const rows = S.log.slice().reverse().map((e) => `<tr><td>${esc(skill(e.skillId)?.title || e.skillId)}</td><td>${esc(C.LOG_STATES[e.state])}</td><td>${fmt(e.approvedAt || e.created)}</td><td>${esc(e.teacher?.name || '')}</td><td>${esc(e.note)}</td></tr>`).join('');
    return `<h1>Logbuch</h1><p class="muted">Deine Skilltrainings mit Status. Nur Übungen am Phantom oder in der Simulation, keine Patientendaten.</p>
      ${rows ? `<table class="stack"><thead><tr><th>Skill</th><th>Status</th><th>Datum</th><th>Teacher</th><th>Notiz</th></tr></thead><tbody>${rows}</tbody></table>` : '<div class="note">Noch keine Einträge. Starte ein Skilltraining.</div>'}
      <br><a class="btn pri" href="#skills">Zum Skilltraining</a>`;
  },
  faelle() {
    return `<h1>Fälle & Simulator</h1><p>Fallbeispiele verbinden die Masters mit dem Physiologie-Simulator. Ein Szenario mit Bestätigung durch einen Teacher zählt für Stufe 3.</p>
      <div class="grid">${C.CASES.map((c) => `<article class="card"><span class="badge ${c.where === 'emergencysim' ? 'live' : ''}">${{ emergencysim: 'EmergencySim', entwurf: 'Fallentwurf 0.1', 'in-arbeit': 'in Arbeit' }[c.where]}</span><h3>${esc(c.title)}</h3>
      <div class="muted">${c.patches.map((id) => esc(patch(id).name)).join(' · ') || 'Patch-Zuordnung folgt'}</div>
      <div class="act">${c.where === 'emergencysim' ? simLink() : ''}</div></article>`).join('')}</div>`;
  },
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
    return `<h1>Daten</h1><div class="note">Alles liegt nur in diesem Browser auf diesem Gerät. Nichts wird übertragen. Browser-Daten löschen heißt: Profil weg. Deshalb regelmäßig exportieren.</div>
      <div class="panel" style="margin-top:16px"><h3>Sichern und wiederherstellen</h3><div class="row"><button id="exp" class="pri">Export kopieren</button><label>Import (JSON-Datei)<input type="file" id="imp" accept="application/json,.json"></label></div>
      <textarea id="expOut" readonly hidden></textarea></div>
      <div class="panel"><h3>Mit der Leitung teilen</h3><p class="muted">Enthält nur Name, Patch-Stufen und Ablaufdaten. Kein Logbuch, keine Notizen.</p><button id="share">Freigabe-Code erzeugen</button><textarea id="shareOut" readonly hidden></textarea></div>
      <div class="panel"><h3>Alles löschen</h3><button class="danger" id="wipe">Alle Daten auf diesem Gerät löschen</button></div>`;
  },
  freigabe() {
    const pend = S.log.filter((e) => e.state === 'angefragt');
    return `<h1>Freigaben</h1><p>Prüfe die praktische Durchführung mit der Checkliste. Freigabe mit deiner Teacher-PIN, direkt auf dem Gerät der lernenden Person.</p>
      <div class="warnbox">Prototyp: Teacher und PIN liegen auf demselben Gerät, die Freigabe ist nicht fälschungssicher. Für echte Nachweise braucht es ein Teacher-Konto mit Signatur (siehe Architektur).</div><br>
      ${teacherAdmin()}
      ${pend.length ? pend.map((e) => approveForm(e)).join('') : '<div class="note">Keine offenen Anfragen.</div>'}`;
  },
  team() {
    const rows = S.team.map((t, i) => `<tr><td>${esc(t.name)}</td>${C.PATCHES.map((p) => { const x = t.patches.find((q) => q.id === p.id); const exp = x && x.expires < today(); return `<td title="${x ? 'bis ' + fmt(x.expires) : ''}">${x ? (exp ? '<s>' + x.level + '</s>' : x.level) : ''}</td>`; }).join('')}<td>${fmt(t.at)}</td><td><button data-del="${i}" aria-label="entfernen">×</button></td></tr>`).join('');
    return `<h1>Team-Übersicht</h1><p class="muted">Die Leitung sieht nur Stufen und Ablaufdaten, und nur von Personen, die ihren Freigabe-Code geteilt haben. Das Profil gehört der Person.</p>
      <div class="panel"><div class="row"><label style="flex:1">Freigabe-Code einfügen<textarea id="code" placeholder='{"v":1,"name":…}'></textarea></label><button class="pri" id="addCode">Hinzufügen</button></div></div>
      ${rows ? `<div class="scroll"><table><thead><tr><th>Name</th>${C.PATCHES.map((p) => `<th>${esc(p.name)}</th>`).join('')}<th>Stand</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : '<div class="note">Noch keine Codes.</div>'}`;
  },
};

function summitTile() {
  const r = C.summitProgress(S.achievements, today(), S.settings.validityMonths);
  return `<div class="patch" style="--pc:#fff"><small>SUMMIT · Vorschlag</small><b>Capstone</b><small>${r.reached ? 'erreicht' : `Stufe 3 in ${r.patchesAtLevel3}/${r.need} Patches${r.ledSimulation ? '' : ', Simulation leiten'}`}</small></div>`;
}
function simLink() { const m = C.MODULES.find((x) => x.id === 'emergencysim'); return C.canAccess(m, S.entitlements, today()).ok ? `<a class="btn pri" href="${m.url}" target="_blank" rel="noopener">Im Simulator spielen</a>` : `<a class="btn" href="#lizenz">Simulator freischalten</a>`; }

function teacherAdmin() {
  return `<details class="panel"><summary><b>Teacher verwalten</b> (${S.teachers.length})</summary>
    <div class="row"><label>Name<input id="tName"></label><label>PIN (mind. 4 Ziffern)<input id="tPin" type="password" inputmode="numeric" autocomplete="new-password"></label><button id="tAdd">Anlegen</button></div>
    <p class="muted">${S.teachers.map((t) => esc(t.name)).join(', ') || 'Noch kein Teacher angelegt.'}</p></details>`;
}
function approveForm(e) {
  const s = skill(e.skillId);
  return `<div class="panel" data-entry="${e.id}"><h3>${esc(s.title)}</h3><p class="muted">angefragt · Selbsteinschätzung nach mentaler Simulation: ${e.selfRating ?? '–'}/5</p>
    ${(s.checklist.length ? s.checklist : ['Durchführung korrekt']).map((c, i) => `<label class="check"><input type="checkbox" data-ck="${i}"> ${esc(c)}</label>`).join('')}
    <div class="row"><label>Teacher<select data-t>${S.teachers.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select></label>
    <label>PIN<input type="password" data-pin inputmode="numeric" autocomplete="off"></label>
    <button class="pri" data-approve>Freigeben</button><button data-return>Zurückgeben</button></div></div>`;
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
  else if (i === 2) body = `<div class="panel"><h3>Beim Teacher melden</h3><p>Du bist bereit für die praktische Durchführung. Zeig diesen Bildschirm einem Teacher oder sende die Anfrage.</p>
    <textarea id="reqText" readonly>Skilltraining „${esc(s.title)}“ (${esc(p.name)}): Theorie und mentale Simulation abgeschlossen. Ich möchte den Skill praktisch zeigen. – ${esc(S.profile.displayName || '')}</textarea>
    <div class="row"><button id="copyReq">Text kopieren</button><button class="pri" id="doReq">Als „angefragt“ markieren</button></div></div>`;
  else if (i === 3) body = `<div class="panel"><h3>Praktische Durchführung</h3><p>Der Teacher prüft dich mit der Checkliste und gibt frei. Wechsle oben auf „Teacher“ oder gib dem Teacher dein Gerät.</p>
    <h3>Checkliste</h3><ul>${(s.checklist.length ? s.checklist : ['Durchführung korrekt']).map((c) => `<li>${esc(c)}</li>`).join('')}</ul></div>`;
  else body = `<div class="note">✓ Freigegeben am ${fmt(e.approvedAt)} durch ${esc(e.teacher?.name)}. ${(() => { const r = C.level2Reached(s.patch, S.log); return r ? `Patch ${esc(p.name)}: ${r.done} von ${r.need} Skills für Stufe 2.` : ''; })()}</div><br><button id="again">Erneut üben</button>`;
  return `<a href="#skills">← Alle Skills</a><h1>${esc(s.title)}</h1><p class="muted">Patch ${esc(p.name)}${s.demo ? ' · Demo-Inhalt, fachlich nicht geprüft' : ''}</p>${steps}${body}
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
    toast(`Stufe 2 „${patch(patchId).name}“ erreicht`);
  }
}

function bind(v, arg) {
  $('#view').focus({ preventScroll: true });
  document.querySelectorAll('[data-patch]').forEach((b) => b.onclick = () => patchDialog(b.dataset.patch));
  const on = (id, f) => { const el = $('#' + id); if (el) el.onclick = f; };
  on('saveName', () => { S.profile.displayName = $('#name').value.trim().slice(0, 40); save(); route(); });
  if (v === 'skills' && arg) {
    const s = skill(arg);
    on('doRead', () => { act(ensureEntry(s.id), 'read'); route(); });
    on('mGo', () => runMental(s));
    on('copyReq', () => navigator.clipboard?.writeText($('#reqText').value).then(() => toast('Kopiert'), () => toast('Kopieren nicht möglich – Text markieren')));
    on('doReq', () => { act(entryFor(s.id), 'request'); route(); });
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
  on('share', () => { const t = $('#shareOut'); t.hidden = false; t.value = JSON.stringify(C.shareSummary(S, today())); t.select(); navigator.clipboard?.writeText(t.value).then(() => toast('Code kopiert'), () => {}); });
  on('wipe', () => confirmDlg('Alle Daten auf diesem Gerät löschen? Das lässt sich nicht rückgängig machen.', () => { S = C.emptyState(); save(); route(); }));
  on('tAdd', () => {
    const n = $('#tName').value.trim(), pin = $('#tPin').value;
    if (!n || !/^\d{4,}$/.test(pin)) return toast('Name und PIN (mind. 4 Ziffern) nötig');
    S.teachers.push({ id: 't-' + Date.now().toString(36), name: n.slice(0, 40), pinHash: C.demoHash(pin) }); save(); route();
  });
  document.querySelectorAll('[data-entry]').forEach((box) => {
    const e = S.log.find((x) => x.id === box.dataset.entry);
    box.querySelector('[data-approve]').onclick = () => {
      const t = S.teachers.find((x) => x.id === box.querySelector('[data-t]').value);
      if (!t) return toast('Erst einen Teacher anlegen');
      const pinOk = C.demoHash(box.querySelector('[data-pin]').value) === t.pinHash;
      const checklist = [...box.querySelectorAll('[data-ck]')].map((c) => c.checked);
      if (act(e, 'approve', { teacher: t, pinOk, checklist })) { toast('Freigegeben'); grantLevel2(skill(e.skillId).patch); route(); }
    };
    box.querySelector('[data-return]').onclick = () => reasonDlg((r) => { act(e, 'return', { reason: r }); route(); });
  });
  on('addCode', () => {
    try {
      const c = JSON.parse($('#code').value);
      if (c.v !== 1 || !Array.isArray(c.patches)) throw 0;
      const clean = { name: String(c.name).slice(0, 40), at: String(c.at).slice(0, 10), patches: c.patches.filter((p) => patch(p.id)).map((p) => ({ id: p.id, level: Math.max(0, Math.min(4, Number(p.level) | 0)), expires: String(p.expires).slice(0, 10) })) };
      S.team = S.team.filter((t) => t.name !== clean.name).concat(clean); save(); route();
    } catch { toast('Code nicht lesbar'); }
  });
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

route();
if ('serviceWorker' in navigator && location.protocol === 'https:' && location.hostname.endsWith('github.io')) navigator.serviceWorker.register('sw.js').catch(() => {});
}
