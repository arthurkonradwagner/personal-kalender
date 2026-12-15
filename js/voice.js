/* Sprachnotizen je Tag (Bauplan docs/prompt-sprachnotizen.md).
   Jarvis-Knopf (Kugel lange drücken oder „Sprachnotiz“ im Jarvis-Fenster): „Jawohl, Master.“ → Piepton → Aufnahme.
   Ende bei „fertig“ / „Ende der Aufnahme“, nach 6 s Stille oder per Knopf. Zieltag: Standard morgen, per Klick oder
   gesprochen („für Freitag …“). Die Notiz (Text, Tag, Wellenform) liegt im Kalender-Dokument und synchronisiert wie
   Termine; der Ton liegt im Worker-Speicher (/stimme/<id>) und zusätzlich auf dem Gerät (IndexedDB, offline abspielbar). */
'use strict';

// Reine Textregeln (ohne DOM, in tests/sprachnotiz.test.js geprüft)
const VoiceText = (() => {
  const WD = ['sonntag', 'montag', 'dienstag', 'mittwoch', 'donnerstag', 'freitag', 'samstag'];
  const END = /[\s,.;:!-]*(?:(?:so|okay|ok|gut)[,.]?\s+)?(?:(?:ich bin|bin)\s+)?(?:jetzt\s+)?(?:fertig|ende der aufnahme|aufnahme beenden|aufnahme ende|ende aufnahme|aufnahme stopp(?:en)?)[\s.!]*$/i;
  const DAY = new RegExp('^\\s*(?:(?:okay|ok|also|jarvis|bitte|so)[,.]?\\s+)*(?:(?:das|diese notiz|die notiz|notiz)\\s+(?:ist\\s+)?)?(?:für|am|bis)\\s+(?:den\\s+)?(?:(nächsten|kommenden)\\s+)?(heute|morgen|übermorgen|' + WD.join('|') + ')\\b[\\s,.:;-]*', 'i');

  /** endet der Text mit einem Schlusswort („fertig“, „Ende der Aufnahme“ …)? */
  const endsWithStop = (t) => END.test(t);
  const stripStop = (t) => t.replace(END, '').trim();

  /** gesprochener Zieltag am Anfang („Für Freitag: …“) → { offset (Tage ab heute) | null, rest } */
  function spokenDay(text, today) {
    const m = DAY.exec(text);
    if (!m) return { offset: null, rest: text };
    const w = m[2].toLowerCase();
    let offset = { heute: 0, morgen: 1, 'übermorgen': 2 }[w];
    if (offset == null) {
      offset = (WD.indexOf(w) - today.getDay() + 7) % 7 || 7;
    }
    const rest = text.slice(m[0].length);
    return { offset, rest: rest.charAt(0).toUpperCase() + rest.slice(1) };
  }

  /** kurzer Titel aus der Abschrift */
  function title(text, fallback) {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    if (!t) return fallback;
    if (t.length <= 48) return t.replace(/[.,;:]+$/, '');
    const cut = t.slice(0, 48);
    return cut.slice(0, Math.max(cut.lastIndexOf(' '), 24)).replace(/[.,;:]+$/, '') + ' …';
  }

  /** Lautstärken → höchstens n Balken als Ziffern 0–9 */
  function peaks(levels, n = 56) {
    if (!levels.length) return '';
    const k = Math.min(n, levels.length), out = [];
    for (let b = 0; b < k; b++) out.push(Math.max(...levels.slice(Math.floor((b * levels.length) / k), Math.floor(((b + 1) * levels.length) / k))));
    const max = Math.max(...out, 0.01);
    return out.map((v) => Math.min(9, Math.round((v / max) * 9))).join('');
  }

  return { endsWithStop, stripStop, spokenDay, title, peaks };
})();

const Voice = (() => {
  const { h } = U;
  const ANREDE = 'Master';
  const SILENCE_MS = 6000;
  const MAX_MS = 10 * 60000;
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;

  const base = () => (Store.state.settings.jarvisUrl || window.JARVIS_URL || '').trim().replace(/\/jarvis\/?$/, '');
  const audioUrl = (id) => base() + '/stimme/' + encodeURIComponent(id);

  // ---------- Speicher auf dem Gerät (IndexedDB) ----------
  let dbp = null;
  function db() {
    if (!dbp) dbp = new Promise((res, rej) => {
      const r = indexedDB.open('pk-stimme', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('blobs');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return dbp;
  }
  async function idb(mode, fn) {
    const d = await db();
    return new Promise((res, rej) => {
      const tx = d.transaction('blobs', mode), req = fn(tx.objectStore('blobs'));
      tx.oncomplete = () => res(req && req.result);
      tx.onerror = () => rej(tx.error);
    });
  }
  const getLocal = (id) => idb('readonly', (s) => s.get(id)).catch(() => null);
  const putLocal = (id, v) => idb('readwrite', (s) => s.put(v, id)).catch(() => null);
  const delLocal = (id) => idb('readwrite', (s) => s.delete(id)).catch(() => null);
  const allLocal = () => idb('readonly', (s) => s.getAllKeys()).catch(() => []);

  async function authHeaders() {
    const token = await Sync.idToken();
    if (!token) throw new Error('Bitte im Kalender anmelden.');
    return { Authorization: 'Bearer ' + token };
  }

  async function upload(id) {
    const rec = await getLocal(id);
    if (!rec || !rec.pending || !base() || !navigator.onLine) return false;
    try {
      const res = await fetch(audioUrl(id), { method: 'PUT', headers: { ...(await authHeaders()), 'Content-Type': rec.blob.type.split(';')[0] || 'audio/webm' }, body: rec.blob });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Hochladen fehlgeschlagen');
      await putLocal(id, { blob: rec.blob, pending: false });
      return true;
    } catch (e) { console.warn('Sprachnotiz hochladen', e); return false; }
  }
  async function uploadPending() {
    for (const id of await allLocal()) {
      const r = await getLocal(id);
      if (!r) continue;
      if (!Store.voiceNote(id)) { await delLocal(id); continue; } // Notiz woanders gelöscht
      if (r.pending) await upload(id);
    }
  }

  async function blobOf(note) {
    const local = await getLocal(note.id);
    if (local) return local.blob;
    if (!base()) throw new Error('Keine Jarvis-Adresse eingestellt.');
    if (!navigator.onLine) throw new Error('Ohne Internet ist diese Aufnahme noch nicht auf dem Gerät.');
    const res = await fetch(audioUrl(note.id), { headers: await authHeaders() });
    if (res.status === 404) throw new Error('Die Aufnahme ist noch nicht hochgeladen (liegt noch auf dem anderen Gerät).');
    if (!res.ok) throw new Error('Aufnahme gerade nicht erreichbar.');
    const blob = await res.blob();
    await putLocal(note.id, { blob, pending: false });
    return blob;
  }

  // ---------- Klang und Stimme ----------
  let ctx = null;
  const audioCtx = () => {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  };
  function tones(freqs, step = 0.13, vol = 0.18) {
    try {
      const c = audioCtx(), t0 = c.currentTime + 0.02;
      freqs.forEach((f, i) => {
        const o = c.createOscillator(), g = c.createGain(), t = t0 + i * step;
        o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + step * 0.95);
        o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + step);
      });
    } catch (e) { /* ohne Ton weiter */ }
    return new Promise((r) => setTimeout(r, freqs.length * step * 1000 + 120));
  }
  const beep = () => tones([880, 1320]);
  const chime = () => tones([1320, 990, 1480], 0.11, 0.12);

  function germanVoice() {
    const vs = (window.speechSynthesis && speechSynthesis.getVoices()) || [];
    const de = vs.filter((v) => /^de/i.test(v.lang));
    return de.find((v) => /stefan|conrad|markus|male|mann|yannick|google deutsch/i.test(v.name)) || de[0] || null;
  }
  function say(text) {
    return new Promise((done) => {
      if (!window.speechSynthesis) return done();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'de-DE'; u.rate = 1.02; u.pitch = 0.9;
      const v = germanVoice();
      if (v) u.voice = v;
      const t = setTimeout(done, 3500);
      u.onend = u.onerror = () => { clearTimeout(t); done(); };
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    });
  }

  // ---------- Aufnahme ----------
  let session = null;
  const fmtDur = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const dayLabel = (d, lower) => {
    const diff = U.daysBetween(new Date(), d);
    const rel = diff === 0 ? 'heute' : diff === 1 ? 'morgen' : diff === 2 ? 'übermorgen' : null;
    return (rel ? (lower ? rel : rel.charAt(0).toUpperCase() + rel.slice(1)) + ', ' : '') + `${U.WEEKDAYS[d.getDay()]}, ${d.getDate()}. ${U.MONTHS[d.getMonth()]}`;
  };
  function pickMime() {
    if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return '';
    return ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
  }

  async function record(opts = {}) {
    if (session) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      App.toast('Dieses Gerät kann hier nicht aufnehmen.', { type: 'error' });
      return;
    }
    audioCtx(); // im Klick freischalten (Handy)
    const today = U.startOfDay(new Date());
    const s = session = {
      day: opts.date ? U.parseDate(opts.date) : U.addDays(today, 1), dayPicked: !!opts.date,
      chunks: [], levels: [], finalText: '', liveText: '', heard: false, started: 0, lastSpeech: 0, closed: false,
    };
    buildOverlay(s);
    setStatus(s, `Jawohl, ${ANREDE}.`);
    const greet = say(`Jawohl, ${ANREDE}.`);
    try {
      s.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) {
      close(s);
      App.toast('Ohne Mikrofon geht es nicht. Bitte das Mikrofon für den Kalender erlauben.', { type: 'error' });
      return;
    }
    await greet;
    if (s.closed) return stopTracks(s);
    await beep();
    if (s.closed) return stopTracks(s);
    start(s);
  }

  function start(s) {
    const mime = pickMime();
    s.rec = new MediaRecorder(s.stream, mime ? { mimeType: mime, audioBitsPerSecond: 32000 } : undefined);
    s.rec.ondataavailable = (e) => { if (e.data && e.data.size) s.chunks.push(e.data); };
    s.rec.onstop = () => saveRecording(s);
    s.rec.start(1000);
    s.started = s.lastSpeech = Date.now();
    s.overlay.classList.add('live');
    setStatus(s, 'Ich höre, ' + ANREDE + ' …');

    // Lautstärke: Kugel pulsiert, Wellenform, Stille erkennen
    const c = audioCtx();
    const src = c.createMediaStreamSource(s.stream), an = c.createAnalyser();
    an.fftSize = 1024; src.connect(an);
    const buf = new Float32Array(an.fftSize);
    let floor = 0.01;
    s.timer = setInterval(() => {
      an.getFloatTimeDomainData(buf);
      let sum = 0; for (const v of buf) sum += v * v;
      const rms = Math.sqrt(sum / buf.length);
      floor = rms < floor ? floor * 0.6 + rms * 0.4 : floor * 0.998 + rms * 0.002;
      const now = Date.now();
      if (rms > Math.max(0.018, floor * 3)) { s.heard = true; s.lastSpeech = now; }
      s.levels.push(rms);
      s.orb.style.setProperty('--lvl', Math.min(1, rms * 9).toFixed(3));
      s.time.textContent = fmtDur((now - s.started) / 1000);
      const quiet = now - s.lastSpeech;
      s.overlay.classList.toggle('quiet', s.heard && quiet > 2500);
      if ((s.heard && quiet > SILENCE_MS) || (!s.heard && now - s.started > 15000) || now - s.started > MAX_MS) finish(s);
    }, 100);

    // Abschrift + Schlusswort (Spracherkennung des Browsers, falls vorhanden)
    if (Rec) {
      const listen = () => {
        if (s.closed || s.stopping) return;
        const r = s.recog = new Rec();
        const began = Date.now();
        r.lang = 'de-AT'; r.continuous = true; r.interimResults = true;
        r.onresult = (e) => {
          let fin = '', live = '';
          for (let i = e.resultIndex; i < e.results.length; i++) {
            const t = e.results[i][0].transcript;
            if (e.results[i].isFinal) fin += t; else live += t;
          }
          if (fin) s.finalText = (s.finalText + ' ' + fin).replace(/\s+/g, ' ').trim();
          s.liveText = live;
          s.heard = true; s.lastSpeech = Date.now();
          const all = (s.finalText + ' ' + live).trim();
          s.live.textContent = all || '…';
          s.live.scrollTop = s.live.scrollHeight;
          if (!s.dayPicked) { const sd = VoiceText.spokenDay(all, new Date()); if (sd.offset != null) setDay(s, U.addDays(U.startOfDay(new Date()), sd.offset), false); }
          clearTimeout(s.endTimer);
          if (VoiceText.endsWithStop(all)) s.endTimer = setTimeout(() => finish(s), 1100);
        };
        r.onerror = (e) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') s.noRecog = true; };
        // läuft die Erkennung nach Pausen aus, neu starten; scheitert sie dauernd sofort, aufgeben (Aufnahme läuft weiter)
        r.onend = () => {
          s.fails = Date.now() - began < 1500 ? (s.fails || 0) + 1 : 0;
          if (s.fails >= 4) s.noRecog = true;
          if (!s.noRecog) setTimeout(listen, 150);
        };
        try { r.start(); } catch (e) { s.noRecog = true; }
      };
      listen();
    } else s.live.textContent = 'Abschrift gibt es in diesem Browser nicht – die Aufnahme läuft trotzdem.';
  }

  function stopTracks(s) { if (s.stream) s.stream.getTracks().forEach((t) => t.stop()); }

  function finish(s, discard) {
    if (s.stopping) return;
    s.stopping = true; s.discard = !!discard;
    clearInterval(s.timer); clearTimeout(s.endTimer);
    try { if (s.recog) s.recog.stop(); } catch (e) { /* schon aus */ }
    setStatus(s, discard ? 'Verworfen.' : 'Einen Moment …');
    if (s.rec && s.rec.state !== 'inactive') s.rec.stop(); else { stopTracks(s); close(s); }
  }

  async function saveRecording(s) {
    stopTracks(s);
    const dur = (Date.now() - s.started) / 1000;
    // kurz auf das letzte Ergebnis der Spracherkennung warten
    await new Promise((r) => setTimeout(r, 350));
    let text = VoiceText.stripStop(((s.finalText || '') + ' ' + (s.liveText || '')).replace(/\s+/g, ' ').trim());
    if (!s.dayPicked) {
      const sd = VoiceText.spokenDay(text, new Date());
      if (sd.offset != null) { s.day = U.addDays(U.startOfDay(new Date()), sd.offset); text = sd.rest; }
    }
    close(s);
    if (s.discard) return;
    if (!s.heard && !text) { App.toast('Ich habe nichts gehört – nichts gespeichert.'); return; }
    const blob = new Blob(s.chunks, { type: (s.rec.mimeType || s.chunks[0]?.type || 'audio/webm') });
    if (!blob.size || dur < 1) { App.toast('Die Aufnahme war zu kurz.'); return; }
    const id = U.uid();
    await putLocal(id, { blob, pending: true });
    const created = new Date();
    Store.addVoiceNote({
      id, date: U.dateKey(s.day), text, createdAt: created.getTime(), source: 'app',
      title: VoiceText.title(text, 'Sprachnotiz ' + U.fmtTime(created)),
      audio: { mime: blob.type.split(';')[0], dur: Math.round(dur * 10) / 10, size: blob.size, peaks: VoiceText.peaks(s.levels) },
    });
    chime();
    App.toast('🎙 Gespeichert für ' + dayLabel(s.day, true));
    upload(id).then((ok) => { if (!ok && navigator.onLine) App.toast('Aufnahme ist auf dem Gerät gespeichert, Hochladen folgt.', { type: 'error' }); });
  }

  function setStatus(s, t) { if (s.status) s.status.textContent = t; }
  function setDay(s, d, picked) {
    s.day = d; if (picked) s.dayPicked = true;
    s.dayText.textContent = 'für ' + dayLabel(d, true);
    for (const b of s.chips.querySelectorAll('button[data-off]')) b.classList.toggle('on', U.daysBetween(new Date(), d) === +b.dataset.off);
  }

  function buildOverlay(s) {
    s.status = h('div', { class: 'vr-status' });
    s.orb = h('span', { class: 'jarvis-orb vr-orb jarvis-orb--active' }, h('span', { class: 'jarvis-orb__bands' }), h('span', { class: 'jarvis-orb__core' }));
    s.time = h('div', { class: 'vr-time' }, '0:00');
    s.live = h('div', { class: 'vr-live', 'aria-live': 'polite' });
    s.dayText = h('div', { class: 'vr-day' });
    const dateIn = h('input', { type: 'date', class: 'vr-date', 'aria-label': 'Anderer Tag' });
    dateIn.addEventListener('change', () => { if (dateIn.value) setDay(s, U.parseDate(dateIn.value), true); });
    s.chips = h('div', { class: 'vr-chips' },
      ...[['Heute', 0], ['Morgen', 1], ['Übermorgen', 2]].map(([l, off]) => h('button', { type: 'button', dataset: { off }, onclick: () => setDay(s, U.addDays(U.startOfDay(new Date()), off), true) }, l)),
      h('label', { class: 'vr-pick', title: 'Anderer Tag' }, '📅', dateIn));
    s.overlay = h('div', { class: 'voice-rec', role: 'dialog', 'aria-label': 'Sprachnotiz aufnehmen' },
      h('div', { class: 'vr-card' },
        s.status,
        h('div', { class: 'vr-orb-wrap' }, h('span', { class: 'vr-ring' }), s.orb),
        s.time, s.dayText, s.chips, s.live,
        h('div', { class: 'vr-hint' }, Rec ? 'Sag „fertig“, schweig 6 Sekunden oder tippe auf Fertig.' : 'Schweig 6 Sekunden oder tippe auf Fertig.'),
        h('div', { class: 'vr-actions' },
          h('button', { type: 'button', class: 'vr-btn ghost', onclick: () => (s.rec ? finish(s, true) : close(s)) }, 'Verwerfen'),
          h('button', { type: 'button', class: 'vr-btn gold', onclick: () => (s.rec ? finish(s) : close(s)) }, 'Fertig'))));
    s.overlay.addEventListener('keydown', (e) => { if (e.key === 'Escape') (s.rec ? finish(s, true) : close(s)); });
    setDay(s, s.day, s.dayPicked);
    document.body.append(s.overlay);
    s.overlay.tabIndex = -1; s.overlay.focus();
  }
  function close(s) {
    s.closed = true;
    clearInterval(s.timer);
    if (window.speechSynthesis) speechSynthesis.cancel();
    if (s.overlay) { s.overlay.classList.add('out'); setTimeout(() => s.overlay.remove(), 200); }
    if (session === s) session = null;
  }

  // ---------- Abspielen ----------
  let player = null, playing = null, readingId = null;
  function stopAll() {
    if (player) player.pause();
    if (window.speechSynthesis) speechSynthesis.cancel();
    if (playing) playing.card.classList.remove('playing');
    playing = null; readingId = null;
  }
  async function play(note, card) {
    if (playing && playing.id === note.id) { if (player.paused) { player.play(); card.classList.add('playing'); } else { player.pause(); card.classList.remove('playing'); } return; }
    stopAll();
    if (!note.audio) {
      // Text-Notiz (von Claude/Jarvis): vorlesen
      if (readingId === note.id) return;
      readingId = note.id; card.classList.add('playing'); playing = { id: note.id, card };
      await say(note.text || note.title);
      if (playing && playing.id === note.id) stopAll();
      return;
    }
    card.classList.add('loading');
    try {
      const blob = await blobOf(note);
      if (!player) {
        player = new Audio();
        player.addEventListener('timeupdate', () => {
          if (!playing) return;
          const d = isFinite(player.duration) && player.duration > 0 ? player.duration : playing.dur;
          progress(playing.card, Math.min(1, player.currentTime / d));
          playing.card.querySelector('.vn-dur').textContent = fmtDur(player.currentTime) + ' / ' + fmtDur(d);
        });
        player.addEventListener('ended', () => { if (playing) { progress(playing.card, 1); playing.card.classList.remove('playing'); } });
      }
      if (player.src) URL.revokeObjectURL(player.src);
      player.src = URL.createObjectURL(blob);
      playing = { id: note.id, card, dur: note.audio.dur };
      card.classList.add('playing');
      await player.play();
    } catch (e) {
      App.toast(e.message || 'Abspielen geht gerade nicht.', { type: 'error' });
      card.classList.remove('playing');
    } finally { card.classList.remove('loading'); }
  }
  function progress(card, p) {
    const bars = card.querySelectorAll('.vn-wave i'), k = Math.round(p * bars.length);
    bars.forEach((b, i) => b.classList.toggle('on', i < k));
  }
  function seek(note, card, frac) {
    if (!playing || playing.id !== note.id || !player) { play(note, card).then(() => { if (playing && playing.id === note.id && player) seek(note, card, frac); }); return; }
    const d = isFinite(player.duration) && player.duration > 0 ? player.duration : playing.dur;
    player.currentTime = Math.max(0, Math.min(d - 0.05, frac * d));
  }

  // ---------- Tagesfenster ----------
  let sheet = null, sheetDay = null;
  const MIC = '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>';
  const micSvg = () => h('svg', { viewBox: '0 0 24 24', html: MIC });

  function card(n) {
    const c = h('article', { class: 'vn-card' + (n.audio ? '' : ' text-only') });
    const playBtn = h('button', { type: 'button', class: 'vn-play', title: n.audio ? 'Abspielen' : 'Vorlesen', 'aria-label': n.audio ? 'Abspielen' : 'Vorlesen' },
      h('svg', { class: 'i-play', viewBox: '0 0 24 24', html: '<path d="M8 5.5v13l11-6.5z"/>' }),
      h('svg', { class: 'i-pause', viewBox: '0 0 24 24', html: '<path d="M8 5h3v14H8zM13 5h3v14h-3z"/>' }));
    playBtn.addEventListener('click', () => play(n, c));
    let wave;
    if (n.audio) {
      const pk = n.audio.peaks || '3456545434565';
      wave = h('div', { class: 'vn-wave', title: 'Springen' }, ...[...pk].map((v) => h('i', { style: { height: (14 + (+v) * 9.5) + '%' } })));
      wave.addEventListener('click', (e) => { const r = wave.getBoundingClientRect(); seek(n, c, (e.clientX - r.left) / r.width); });
    } else wave = h('div', { class: 'vn-quote' }, n.text);
    const src = n.source === 'claude' ? ' · von Claude' : n.source === 'jarvis' ? ' · von Jarvis' : '';
    const made = new Date(n.createdAt);
    const meta = h('div', { class: 'vn-meta' },
      h('span', { class: 'vn-dur' }, n.audio ? fmtDur(n.audio.dur) : 'Text'),
      h('span', null, ` · ${U.sameDay(made, new Date()) ? 'heute' : U.fmtDateShort(made)} ${U.fmtTime(made)}${src}`));
    const textBox = h('div', { class: 'vn-text', hidden: true }, n.text || 'Keine Abschrift.');
    const dateIn = h('input', { type: 'date', class: 'vn-date', value: n.date, 'aria-label': 'Auf anderen Tag verschieben' });
    dateIn.addEventListener('change', () => {
      if (!dateIn.value || dateIn.value === n.date) return;
      Store.updateVoiceNote(n.id, { date: dateIn.value });
      App.toast('Verschoben auf ' + dayLabel(U.parseDate(dateIn.value), true));
    });
    const tools = h('div', { class: 'vn-tools' },
      n.audio ? h('button', { type: 'button', title: 'Abschrift', onclick: () => { textBox.hidden = !textBox.hidden; } }, 'Abschrift') : null,
      h('label', { class: 'vn-move', title: 'Auf anderen Tag verschieben' }, 'Verschieben', dateIn),
      h('button', { type: 'button', class: 'danger', title: 'Löschen', onclick: () => remove(n) }, 'Löschen'));
    c.append(playBtn, h('div', { class: 'vn-main' }, h('div', { class: 'vn-title' }, n.title), wave, meta, tools, textBox));
    return c;
  }

  async function remove(n) {
    if (!confirm(`Sprachnotiz „${n.title}“ wirklich löschen?`)) return;
    if (playing && playing.id === n.id) stopAll();
    Store.removeVoiceNote(n.id);
    await delLocal(n.id);
    if (n.audio && base()) fetch(audioUrl(n.id), { method: 'DELETE', headers: await authHeaders().catch(() => ({})) }).catch(() => {});
  }

  function renderSheet() {
    if (!sheet) return;
    const d = U.parseDate(sheetDay);
    const notes = Store.voiceNotesOn(sheetDay);
    const list = sheet.querySelector('.vs-list');
    list.innerHTML = '';
    sheet.querySelector('.vs-date').textContent = dayLabel(d);
    if (!notes.length) list.append(h('p', { class: 'vs-empty' }, 'Noch keine Sprachnotiz für diesen Tag.'));
    for (const n of notes) list.append(card(n));
  }
  function openDay(day) {
    sheetDay = typeof day === 'string' ? day : U.dateKey(day);
    if (!sheet) {
      sheet = h('div', { class: 'voice-sheet-wrap' },
        h('div', { class: 'vs-backdrop', onclick: closeDay }),
        h('section', { class: 'voice-sheet', role: 'dialog', 'aria-label': 'Sprachnotizen' },
          h('header', null,
            h('span', { class: 'vs-icon' }, micSvg()),
            h('div', null, h('div', { class: 'vs-title' }, 'Sprachnotizen'), h('div', { class: 'vs-date' })),
            h('button', { type: 'button', class: 'vs-close', 'aria-label': 'Schließen', onclick: closeDay }, '×')),
          h('div', { class: 'vs-list' }),
          h('footer', null, h('button', { type: 'button', class: 'vr-btn gold vs-new', onclick: () => record({ date: sheetDay }) }, micSvg(), 'Neue Sprachnotiz'))));
      sheet.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDay(); });
      document.body.append(sheet);
    }
    renderSheet();
    sheet.querySelector('.vs-close').focus();
  }
  function closeDay() { stopAll(); if (sheet) { sheet.remove(); sheet = null; } }

  /** kleines goldenes Mikrofon für Tage mit Notizen (Wochen-/Tageskopf, Monat) */
  function badge(d) {
    const n = Store.voiceNotesOn(U.dateKey(d)).length;
    if (!n) return null;
    const b = h('button', { type: 'button', class: 'voice-badge', title: n === 1 ? '1 Sprachnotiz' : `${n} Sprachnotizen` }, micSvg(), n > 1 ? h('b', null, n) : null);
    b.addEventListener('click', (e) => { e.stopPropagation(); openDay(d); });
    b.addEventListener('pointerdown', (e) => e.stopPropagation());
    return b;
  }

  // einmal am Tag: Hinweis auf heutige Notizen
  function hintToday() {
    const today = U.dateKey(new Date());
    const n = Store.voiceNotesOn(today).length;
    if (!n || localStorage.getItem('pk-stimme-hinweis') === today) return;
    localStorage.setItem('pk-stimme-hinweis', today);
    const box = U.$('#toasts');
    const t = h('div', { class: 'toast voice-toast' }, micSvg(), h('span', null, n === 1 ? '1 Sprachnotiz für heute' : `${n} Sprachnotizen für heute`),
      h('button', { class: 'toast-btn', onclick: () => { openDay(today); t.remove(); } }, 'Anhören'));
    box.append(t);
    requestAnimationFrame(() => t.classList.add('show'));
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 250); }, 9000);
  }

  function init() {
    Store.subscribe((kind) => {
      if (sheet && (kind === 'voice' || kind === 'remote' || kind === 'all')) renderSheet();
      if (kind === 'remote') hintToday();
    });
    setTimeout(hintToday, 1500);
    addEventListener('online', uploadPending);
    setTimeout(uploadPending, 4000);
    if (window.speechSynthesis) speechSynthesis.getVoices(); // Stimmen vorladen
  }

  return { init, record, openDay, badge };
})();
