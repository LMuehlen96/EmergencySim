// EmergencyMasters-Brücke: Module melden Lernfortschritt an den Hub.
// Einbinden im Modul:  <script src="../../em-bridge.js"></script>
// Aufruf:              EMBridge.report({ patch: 'bga', level: 1, source: 'bga-trainer', detail: 'Abschlusstest bestanden' })
// Ohne Hub (Modul allein geöffnet) passiert nichts Schädliches: die Meldung wird lokal vorgemerkt.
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
  const EMBridge = {
    report(m) {
      const msg = clean(m);
      if (window.parent && window.parent !== window) window.parent.postMessage(msg, location.origin === 'null' ? '*' : location.origin);
      try { const q = JSON.parse(localStorage.getItem(INBOX) || '[]'); q.push(msg); localStorage.setItem(INBOX, JSON.stringify(q.slice(-50))); } catch { /* ohne Speicher */ }
      return msg;
    },
    embedded: window.parent && window.parent !== window,
  };
  window.EMBridge = EMBridge;
})();
