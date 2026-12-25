// QR-Codes anzeigen und scannen. Kamerabilder werden nur im Arbeitsspeicher ausgewertet, nicht gespeichert und nicht übertragen.
import { toParts, collector } from './qr.js';

const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const open = (dlg, body, html) => { body.innerHTML = html; if (!dlg.open) dlg.showModal(); };

export async function showQR(dlg, body, title, code) {
  const { encodeQR } = await import('./qr-lib/index.js');
  const parts = await toParts(code), n = parts.length;
  let i = 0, timer = null;
  open(dlg, body, `<h2 id="qrT"></h2><div id="qrImg" class="qr" role="img"></div><p id="qrN" class="muted"></p>
    <div class="row">${n > 1 ? '<button type="button" id="qrPrev">Zurück</button><button type="button" id="qrPlay"></button><button type="button" id="qrNext">Weiter</button>' : ''}<button value="no">Schließen</button></div>`);
  const q = (s) => body.querySelector(s);
  q('#qrT').textContent = title;
  const draw = () => {
    q('#qrImg').innerHTML = encodeQR(parts[i], 'svg', { ecc: 'medium', encoding: 'alphanumeric', border: 4 });
    q('#qrImg').setAttribute('aria-label', `QR-Code, Teil ${i + 1} von ${n}`);
    q('#qrN').textContent = n > 1 ? `Teil ${i + 1} von ${n}. Mit der Kamera einfach draufhalten, bis alle Teile erkannt sind. Beim Fotografieren anhalten und jeden Teil einzeln aufnehmen.` : 'Mit „QR scannen“ auf dem anderen Gerät einlesen.';
  };
  const step = (d) => { i = (i + d + n) % n; draw(); };
  const play = (on) => { clearInterval(timer); timer = on ? setInterval(() => step(1), 800) : null; if (q('#qrPlay')) q('#qrPlay').textContent = on ? 'Anhalten' : 'Abspielen'; };
  draw();
  if (n > 1) {
    q('#qrPrev').onclick = () => { play(false); step(-1); }; q('#qrNext').onclick = () => { play(false); step(1); }; q('#qrPlay').onclick = () => play(!timer);
    play(!reduce());
  }
  dlg.addEventListener('close', () => clearInterval(timer), { once: true });
}

// Liefert den gescannten Code oder null, wenn abgebrochen wurde.
export async function scanQR(dlg, body) {
  const { decodeQR } = await import('./qr-lib/decode.js');
  return new Promise((resolve) => {
    const col = collector(), cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
    let stream = null, over = false, result = null;
    open(dlg, body, `<h2>QR-Code scannen</h2><video id="qrV" class="qrv" playsinline muted hidden></video><p id="qrS" role="status">Kamera wird gestartet …</p>
      <label>Oder Foto des QR-Codes wählen (mehrere Teile möglich)<input type="file" id="qrF" accept="image/*" multiple></label>
      <p class="muted">Das Kamerabild bleibt auf diesem Gerät und wird nicht gespeichert.</p><div class="row"><button value="no">Abbrechen</button></div>`);
    const v = body.querySelector('#qrV'), say = (t) => { const el = body.querySelector('#qrS'); if (el && el.textContent !== t) el.textContent = t; };
    const stop = () => { over = true; stream?.getTracks().forEach((t) => t.stop()); };
    dlg.addEventListener('close', () => { stop(); resolve(result); }, { once: true });
    const read = (src, w, h, max) => {
      const k = Math.min(1, max / Math.max(w, h)); cv.width = Math.round(w * k); cv.height = Math.round(h * k);
      cx.drawImage(src, 0, 0, cv.width, cv.height);
      try { return decodeQR(cx.getImageData(0, 0, cv.width, cv.height)); } catch { return null; }
    };
    const take = async (text) => {
      try {
        const r = await col.add(text);
        if (!r) { say('Das ist kein Code aus EmergencyMasters.'); return false; }
        if (r.code) { result = r.code; dlg.close(); return true; }
        say(`${r.have} von ${r.total} Teilen erkannt, es fehlt Teil ${r.missing.join(', ')}.`);
      } catch (e) { say(e.message); }
      return false;
    };
    const loop = async () => {
      if (over) return;
      if (v.readyState >= 2 && v.videoWidth) { const t = read(v, v.videoWidth, v.videoHeight, 900); if (t && await take(t)) return; }
      setTimeout(loop, 90);
    };
    body.querySelector('#qrF').onchange = async (ev) => {
      for (const f of [...ev.target.files]) {
        let b; try { b = await createImageBitmap(f); } catch { say('Dieses Bild lässt sich nicht öffnen.'); continue; }
        let t = null; for (const max of [1000, 1800, 600]) { t = read(b, b.width, b.height, max); if (t) break; }
        b.close();
        if (!t) say('Auf dem Foto ist kein QR-Code lesbar. Bitte näher und gerade aufnehmen.'); else if (await take(t)) return;
      }
      ev.target.value = '';
    };
    const noCam = () => say('Kamera hier nicht verfügbar. Wähle ein Foto oder kopiere den Text-Code. Falls du die Kamera gerade erst erlaubt hast, scanne bitte noch einmal.');
    if (!navigator.mediaDevices?.getUserMedia) return noCam();
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } }).then((s) => {
      stream = s; if (over) return stop();
      v.srcObject = s; v.hidden = false; v.play().catch(() => {}); say('Halte den QR-Code ins Bild.'); loop();
    }, noCam);
  });
}
