// EmergencyMasters-Brücke: Module melden Lernfortschritt an den Hub.
// Einbinden im Modul:  <script src="../../em-bridge.js"></script>
// Aufruf:              EMBridge.report({ patch: 'bga', level: 1, source: 'bga-trainer', detail: 'Abschlusstest bestanden' })
// Ohne Hub (Modul allein geöffnet) passiert nichts Schädliches: die Meldung wird lokal vorgemerkt.
// Eingebettet meldet die Brücke außerdem die aktuelle Station (location.hash), damit der Hub dorthin zurückführt,
// und EMBridge.skillLinks([{id, label}]) erzeugt Links ins Skilltraining des Hubs.
// Querverweise: EMBridge.link('master-cor', 'frequenz') oder im HTML <a data-em-link="master-cor/frequenz">…</a>.
// Eingebettet öffnet der Hub das Zielmodul an der Station; allein geöffnet führt der Link auf die Hub-Adresse.
// Keine Patientendaten, keine Freitexte aus Eingaben in detail.
(function () {
  const PATCHES = ['basis', 'air', 'bga', 'rea', 'cor', 'bleed', 'access', 'flow', 'sono', 'triage', 'team', 'crm'];
  const INBOX = 'em-hub-inbox';
  function clean(m) {
    if (!m || !PATCHES.includes(m.patch)) throw new Error('EMBridge: unbekannter Patch ' + (m && m.patch));
    const level = Number(m.level);
    if (level !== 1) throw new Error('EMBridge: Module melden nur Stufe 1 (Stufe 2–4 brauchen eine Teacher-Freigabe)');
    return { type: 'em-progress', v: 1, patch: m.patch, level, source: String(m.source || '').slice(0, 40), detail: String(m.detail || '').slice(0, 120), at: new Date().toISOString() };
  }
  const embedded = window.parent && window.parent !== window;
  function post(msg) { if (embedded) window.parent.postMessage(msg, location.origin === 'null' ? '*' : location.origin); }
  function listen(type, cb) {
    if (!embedded || typeof cb !== 'function') return;
    addEventListener('message', (ev) => { if (ev.source === window.parent && ev.data && ev.data.type === type && ev.data.v === 1) cb(ev.data); });
  }
  function where() {
    const h = (location.hash || '').slice(1);
    const act = document.querySelector('nav .active, [aria-current="page"], [aria-current="true"]');
    post({ type: 'em-where', v: 1, hash: /^[A-Za-z0-9_.:-]{1,80}$/.test(h) ? h : '', title: act ? act.textContent.replace(/\s+/g, ' ').trim().slice(0, 60) : '' });
  }
  if (embedded) {
    addEventListener('hashchange', () => setTimeout(where, 0));
    addEventListener('load', () => setTimeout(where, 50));
    // Ein Modul, das die Adresse mit replaceState oder pushState setzt (im Rahmen die richtige
    // Wahl, weil sonst der Zurueck-Knopf durch die Stationen springt), loest KEIN hashchange aus.
    // Ohne das Folgende haette der Hub den letzten Lernort nicht mehr mitbekommen. Deshalb hier
    // einmal nachziehen, damit kein Modul daran denken muss.
    for (const name of ['replaceState', 'pushState']) {
      const orig = history[name];
      if (typeof orig === 'function') history[name] = function (...args) { const r = orig.apply(history, args); setTimeout(where, 0); return r; };
    }
  }
  const EMBridge = {
    link(mod, station) {
      const m = String(mod || ''), raw = String(station || '');
      if (!/^[a-z0-9-]{1,40}$/.test(m)) return;
      const st = /^[A-Za-z0-9_.:-]{1,80}$/.test(raw) ? raw : ''; // Klartext statt Stations-ID: Modul ohne Station öffnen
      if (embedded) post({ type: 'em-link', v: 1, module: m, station: st });
      else location.href = '../../index.html#modul-' + m + (st ? '/' + st : '');
    },
    openSkill(id) { if (/^[a-z0-9-]{1,40}$/.test(String(id))) post({ type: 'em-open', v: 1, skill: String(id) }); },
    // Kasten mit Links ins Skilltraining; außerhalb des Hubs null (das Modul bleibt dann unverändert)
    skillLinks(links, text) {
      if (!embedded || !Array.isArray(links) || !links.length) return null;
      const d = document.createElement('div');
      d.className = 'em-skill-links';
      d.style.cssText = 'margin:14px 0;padding:10px 12px;border:1px solid #9cc3e6;border-left:4px solid #1f6fb2;border-radius:8px;background:#eef6fd;color:#123;font:14px/1.4 system-ui,sans-serif';
      const p = document.createElement('div');
      p.textContent = text || 'Skilltraining dazu im EmergencyMasters-Hub (mit Teacher-Freigabe fürs Logbuch):';
      d.appendChild(p);
      links.forEach((l) => {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = '→ ' + String(l.label || l.id);
        b.style.cssText = 'margin:6px 6px 0 0;padding:6px 10px;border:1px solid #1f6fb2;border-radius:6px;background:#fff;color:#1f6fb2;cursor:pointer;font:inherit';
        b.onclick = () => EMBridge.openSkill(l.id);
        d.appendChild(b);
      });
      return d;
    },
    // Eigenständige Fallmodule (CASES in core.js) melden nur, dass der Fall durchgespielt wurde.
    caseDone(id, o) {
      const st = o && o.status === 'failed' ? 'failed' : 'solved';
      const sc = o && Number.isFinite(o.score) ? Math.max(0, Math.min(100, Math.round(o.score))) : null;
      if (!/^[a-z0-9-]{1,40}$/.test(String(id))) return null;
      const msg = { type: 'em-case', v: 1, scenario: String(id), status: st, score: sc, at: new Date().toISOString() };
      post(msg);
      return msg;
    },
    // Kopplung Cor ↔ Engine (v1): Cor sendet CorZustand, die Engine MilieuZustand. Der Hub prüft und reicht
    // nur zwischen gekoppelten Modulen weiter. Allein geöffnet passiert nichts; Cor nutzt dann feste Normalwerte.
    sendCor(z) { post(Object.assign({}, z, { type: 'em-cor', v: 1 })); },
    sendMilieu(z) { post(Object.assign({}, z, { type: 'em-milieu', v: 1 })); },
    onCor(cb) { listen('em-cor', cb); },
    onMilieu(cb) { listen('em-milieu', cb); },
    report(m) {
      const msg = clean(m);
      post(msg);
      try { const q = JSON.parse(localStorage.getItem(INBOX) || '[]'); q.push(msg); localStorage.setItem(INBOX, JSON.stringify(q.slice(-50))); } catch { /* ohne Speicher */ }
      return msg;
    },
    embedded,
  };
  window.EMBridge = EMBridge;
  // Querverweise per data-em-link (auch in später eingefügtem Inhalt)
  document.addEventListener('click', (ev) => {
    const a = ev.target && ev.target.closest && ev.target.closest('[data-em-link]');
    if (!a) return;
    ev.preventDefault();
    const [m, st] = String(a.getAttribute('data-em-link')).split('/');
    EMBridge.link(m, st);
  });
})();
