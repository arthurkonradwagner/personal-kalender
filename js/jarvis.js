/* Jarvis-Kugel: schwarze Kugel mit Goldrand wie in Wealth (Stil „Matt Gold“), Klick öffnet einen kleinen Chat.
   Jarvis trägt über seinen Server Termine und To-dos ein (dieselben Kalender-Werkzeuge wie Claude und Wealth);
   die Änderungen kommen wie jede andere über den Sync herein. Adresse unter ⚙ Einstellungen → „Adresse von Jarvis“.
   Vertrag des Servers: POST { messages: [{ role, content }] } mit Firebase-ID-Token → { text, changed } oder { error }. */
'use strict';

const Jarvis = (() => {
  const { h } = U;
  const KEY = 'pk-jarvis-chat';
  const MAX_KEEP = 20;
  let orb = null, panel = null, list = null, input = null, sendBtn = null, micBtn = null;
  let busy = false;
  let messages = [];

  const url = () => (Store.state.settings.jarvisUrl || window.JARVIS_URL || '').trim();
  const shown = () => Store.state.settings.jarvisOrb !== false && !!url();

  function load() {
    try { messages = JSON.parse(sessionStorage.getItem(KEY) || '[]').filter((m) => m && typeof m.content === 'string'); } catch (e) { messages = []; }
  }
  function save() { try { sessionStorage.setItem(KEY, JSON.stringify(messages.slice(-MAX_KEEP))); } catch (e) { /* voll */ } }

  // ---------- Kugel ----------
  const orbEl = (cls = '') => h('span', { class: 'jarvis-orb ' + cls }, h('span', { class: 'jarvis-orb__bands' }), h('span', { class: 'jarvis-orb__core' }));
  const moveOrb = (x, y) => Object.assign(orb.style, { left: x + 'px', top: y + 'px', right: 'auto', bottom: 'auto' });

  function buildOrb() {
    orb = h('button', { class: 'jarvis-dock', type: 'button', title: 'Jarvis', 'aria-label': 'Jarvis öffnen' }, orbEl());
    placeOrb();
    // Ziehen verschiebt die Kugel (Lage relativ, auf allen Geräten gleich), kurzer Klick öffnet den Chat
    let start = null;
    orb.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const r = orb.getBoundingClientRect();
      start = { x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, moved: false };
      orb.setPointerCapture(e.pointerId);
      // lange drücken = Sprachnotiz („Jawohl, Master“ → Piepton → Aufnahme)
      const s0 = start;
      s0.hold = setTimeout(() => { if (start === s0 && !s0.moved) { s0.long = true; orb.classList.add('held'); Voice.record(); } }, 550);
    });
    orb.addEventListener('pointermove', (e) => {
      if (!start) return;
      if (!start.moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 6) return;
      if (start.long) return;
      start.moved = true;
      clearTimeout(start.hold);
      orb.dataset.dragging = '';
      const s = orb.offsetWidth, W = innerWidth - s, H = innerHeight - s;
      moveOrb(Math.min(Math.max(0, e.clientX - start.dx), W), Math.min(Math.max(0, e.clientY - start.dy), H));
    });
    orb.addEventListener('pointerup', () => {
      if (!start) return;
      const moved = start.moved, long = start.long;
      clearTimeout(start.hold);
      orb.classList.remove('held');
      start = null;
      if (long) return;
      delete orb.dataset.dragging;
      if (!moved) { toggle(); return; }
      const s = orb.offsetWidth;
      Store.setSetting('jarvisPos', { rx: +(orb.offsetLeft / Math.max(1, innerWidth - s)).toFixed(4), ry: +(orb.offsetTop / Math.max(1, innerHeight - s)).toFixed(4) });
    });
    orb.addEventListener('pointercancel', () => { if (start) clearTimeout(start.hold); start = null; orb.classList.remove('held'); delete orb.dataset.dragging; });
    orb.addEventListener('contextmenu', (e) => e.preventDefault()); // Handy: langes Drücken ohne Menü
    document.body.append(orb);
  }
  function placeOrb() {
    if (!orb) return;
    const p = Store.state.settings.jarvisPos;
    if (!p || typeof p.rx !== 'number') { for (const k of ['left', 'top', 'right', 'bottom']) orb.style[k] = ''; return; }
    const s = orb.offsetWidth || 72;
    moveOrb(p.rx * Math.max(0, innerWidth - s), p.ry * Math.max(0, innerHeight - s));
  }

  // ---------- Chat ----------
  function buildPanel() {
    list = h('div', { class: 'jarvis-msgs', role: 'log', 'aria-live': 'polite' });
    input = h('textarea', { rows: 1, placeholder: 'Sag Jarvis, was er eintragen soll …', maxlength: 2000, enterkeyhint: 'send' });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } });
    input.addEventListener('input', grow);
    sendBtn = h('button', { type: 'button', class: 'jarvis-send', title: 'Senden', onclick: send },
      h('svg', { viewBox: '0 0 24 24', html: '<path d="M5 12h14M13 6l6 6-6 6"/>' }));
    micBtn = speechOk() ? h('button', { type: 'button', class: 'jarvis-mic', title: 'Diktieren', onclick: dictate },
      h('svg', { viewBox: '0 0 24 24', html: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>' })) : null;
    panel = h('section', { class: 'jarvis-panel', hidden: true, 'aria-label': 'Jarvis' },
      h('header', null,
        orbEl('jarvis-orb--klein'),
        h('span', { class: 'jarvis-title' }, 'Jarvis'),
        h('button', { type: 'button', class: 'jarvis-voice', title: 'Sprachnotiz aufnehmen (auch: Kugel lange drücken)', onclick: () => Voice.record() },
          h('svg', { viewBox: '0 0 24 24', html: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>' }), 'Sprachnotiz'),
        h('button', { type: 'button', class: 'jarvis-clear', title: 'Neues Gespräch', onclick: clear }, 'Neu'),
        h('button', { type: 'button', class: 'jarvis-close', title: 'Schließen (Esc)', 'aria-label': 'Schließen', onclick: () => toggle(false) }, '×')),
      list,
      h('div', { class: 'jarvis-input' }, input, micBtn, sendBtn));
    panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') toggle(false); });
    document.body.append(panel);
    render();
  }
  function grow() { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 140) + 'px'; }

  function render() {
    list.innerHTML = '';
    if (!messages.length) list.append(h('p', { class: 'jarvis-empty' }, 'Was darf ich eintragen? Zum Beispiel „Morgen 14 Uhr Zahnarzt“ oder „Was steht diese Woche an?“ Für eine Sprachnotiz in deiner Stimme: oben „Sprachnotiz“ oder die Kugel lange drücken.'));
    for (const m of messages) list.append(h('div', { class: 'jarvis-msg ' + (m.role === 'user' ? 'me' : 'him') + (m.error ? ' err' : '') }, m.content));
    if (busy) list.append(h('div', { class: 'jarvis-msg him busy' }, h('i'), h('i'), h('i')));
    list.scrollTop = list.scrollHeight;
  }

  function toggle(force) {
    if (!panel) buildPanel();
    panel.hidden = typeof force === 'boolean' ? !force : !panel.hidden;
    orb.classList.toggle('open', !panel.hidden);
    if (!panel.hidden) setTimeout(() => input.focus(), 30);
  }
  function clear() { messages = []; save(); render(); input.focus(); }

  async function send() {
    const text = input.value.trim();
    if (!text || busy) return;
    input.value = ''; grow();
    messages.push({ role: 'user', content: text });
    busy = true; setActive(true); render();
    try {
      const token = await Sync.idToken();
      if (!token) throw new Error('Bitte zuerst im Kalender anmelden.');
      const res = await fetch(url(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ messages: messages.filter((m) => !m.error).slice(-MAX_KEEP).map(({ role, content }) => ({ role, content })) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.text) throw new Error(data.error || 'Jarvis ist gerade nicht erreichbar.');
      messages.push({ role: 'assistant', content: data.text });
    } catch (e) {
      messages.push({ role: 'assistant', content: navigator.onLine ? e.message : 'Ohne Internet kann ich nichts eintragen.', error: true });
    } finally {
      busy = false; setActive(false); save(); render();
    }
  }
  function setActive(on) { for (const el of document.querySelectorAll('.jarvis-orb')) el.classList.toggle('jarvis-orb--active', on); }

  // ---------- Diktieren (Browser-Spracherkennung, kostenlos) ----------
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  const speechOk = () => !!Rec;
  let rec = null;
  function dictate() {
    if (rec) { rec.stop(); return; }
    rec = new Rec();
    rec.lang = 'de-AT'; rec.interimResults = true; rec.continuous = false;
    const before = input.value ? input.value.replace(/\s*$/, ' ') : '';
    micBtn.classList.add('live'); setActive(true);
    rec.onresult = (e) => { input.value = before + Array.from(e.results).map((r) => r[0].transcript).join(''); grow(); };
    rec.onend = () => { rec = null; micBtn.classList.remove('live'); setActive(busy); input.focus(); };
    rec.onerror = () => { App.toast('Diktieren geht gerade nicht (Mikrofon erlaubt?).', { type: 'error' }); };
    rec.start();
  }

  // ---------- Start ----------
  function sync() {
    if (shown() && !orb) { load(); buildOrb(); }
    else if (!shown() && orb) { orb.remove(); orb = null; if (panel) { panel.remove(); panel = null; } }
    else placeOrb();
  }
  function init() {
    sync();
    Store.subscribe((kind) => { if (kind === 'settings' || kind === 'remote') sync(); });
    let raf = 0;
    addEventListener('resize', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(placeOrb); });
  }

  return { init, toggle };
})();
