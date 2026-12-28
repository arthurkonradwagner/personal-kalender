/* Dateien an Projekten (Bilder, Videos, Pläne). Bauplan: docs/prompt-projekt-dateien.md
   Im Projekt steht nur die Liste p.files (Name, Typ, Größe); der Inhalt liegt im Worker unter /datei/<id>
   (Vorschau unter /datei/<id>-t) und nach dem ersten Laden im Cache „pk-dateien“ auf dem Gerät. */
'use strict';

const Files = (() => {
  const { h } = U;
  const MAX = 25 * 1024 * 1024;
  const BIG = 2560, THUMB = 420;
  const CACHE = 'pk-dateien';
  const SAFE = /^(image\/(png|jpeg|webp|gif|avif|bmp)|video\/(mp4|webm|quicktime|ogg)|application\/pdf)$/;

  const base = () => (Store.state.settings.jarvisUrl || window.JARVIS_URL || '').trim().replace(/\/jarvis\/?$/, '');
  const url = (id) => base() + '/datei/' + encodeURIComponent(id);
  const kind = (f) => /^image\//.test(f.mime) ? 'img' : /^video\//.test(f.mime) ? 'video' : f.mime === 'application/pdf' ? 'pdf' : 'file';
  const ext = (name) => ((/\.([a-z0-9]{1,5})$/i.exec(name) || [])[1] || 'Datei').toUpperCase();
  const size = (b) => b < 1024 * 1024 ? Math.max(1, Math.round(b / 1024)) + ' KB' : (b / 1024 / 1024).toFixed(1).replace('.', ',') + ' MB';
  const touch = () => matchMedia('(hover: none)').matches;
  const clock = (s) => `${Math.floor(s / 60)}:${U.pad(Math.round(s % 60))}`;

  async function authHeaders() {
    const token = await Sync.idToken();
    if (!token) throw new Error('Bitte im Kalender anmelden, dann lassen sich Dateien anhängen.');
    return { Authorization: 'Bearer ' + token };
  }

  // ---------- Laden (Gerät zuerst, sonst Worker) ----------
  const urls = new Map(); // id -> Objekt-URL, solange die Seite offen ist
  async function blob(id) {
    const c = await caches.open(CACHE).catch(() => null);
    const hit = c && await c.match(url(id));
    if (hit) return hit.blob();
    const res = await fetch(url(id), { headers: await authHeaders() });
    if (!res.ok) throw new Error(res.status === 404 ? 'Datei nicht gefunden.' : 'Datei gerade nicht erreichbar.');
    if (c) await c.put(url(id), res.clone()).catch(() => {});
    return res.blob();
  }
  async function objectUrl(id, mime) {
    if (urls.has(id)) return urls.get(id);
    // Typ nur aus fester Liste, nie aus der Antwort: alles andere als neutraler Download (nie als HTML im App-Ursprung)
    const safe = SAFE.test(mime || '') ? mime : 'application/octet-stream';
    const u = URL.createObjectURL(new Blob([await blob(id)], { type: safe }));
    urls.set(id, u);
    return u;
  }

  // ---------- Vorbereiten und Hochladen ----------
  const canvasBlob = (cv, q) => new Promise((res) => cv.toBlob((b) => {
    if (b && b.type === 'image/webp') return res(b);
    cv.toBlob(res, 'image/jpeg', q); // Safari kann kein WebP schreiben
  }, 'image/webp', q));
  function scaled(src, w, hgt, max, q) {
    const k = Math.min(1, max / Math.max(w, hgt));
    const cv = h('canvas', { width: Math.round(w * k), height: Math.round(hgt * k) });
    cv.getContext('2d').drawImage(src, 0, 0, cv.width, cv.height);
    return canvasBlob(cv, q);
  }
  async function prepImage(file) {
    if (/gif|svg/.test(file.type)) return { body: file };
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
    if (!bmp) return { body: file };
    const { width: w, height: hgt } = bmp;
    const keep = Math.max(w, hgt) <= BIG && file.size < 1.5 * 1024 * 1024;
    const body = keep ? file : await scaled(bmp, w, hgt, BIG, 0.86);
    const thumb = await scaled(bmp, w, hgt, THUMB, 0.78);
    bmp.close && bmp.close();
    if (!body || body.size >= file.size) return { body: file, thumb, w, h: hgt };
    const k = keep ? 1 : Math.min(1, BIG / Math.max(w, hgt)); // Maße der gespeicherten Fassung
    return { body, thumb, w: Math.round(w * k), h: Math.round(hgt * k) };
  }
  function prepVideo(file) {
    return new Promise((resolve) => {
      const v = h('video', { muted: true, playsinline: true, preload: 'metadata' });
      const src = URL.createObjectURL(file);
      const done = (r) => { URL.revokeObjectURL(src); resolve({ body: file, ...r }); };
      v.addEventListener('loadedmetadata', () => { v.currentTime = Math.min(1, (v.duration || 0) / 3); }, { once: true });
      v.addEventListener('seeked', async () => {
        done({ thumb: await scaled(v, v.videoWidth, v.videoHeight, THUMB, 0.78).catch(() => null), w: v.videoWidth, h: v.videoHeight, dur: isFinite(v.duration) ? Math.round(v.duration) : 0 });
      }, { once: true });
      v.addEventListener('error', () => done({}), { once: true });
      setTimeout(() => done({}), 8000);
      v.src = src;
    });
  }
  async function put(id, body, mime) {
    const res = await fetch(url(id), { method: 'PUT', headers: { ...(await authHeaders()), 'Content-Type': mime }, body });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Hochladen fehlgeschlagen.');
    caches.open(CACHE).then((c) => c.put(url(id), new Response(body, { headers: { 'Content-Type': mime } }))).catch(() => {});
  }

  // Dateien an ein Projekt hängen; onStep wird nach jeder Datei aufgerufen (für die Anzeige)
  async function add(projectId, fileList, onStep) {
    if (!base()) return App.toast('Keine Jarvis-Adresse eingestellt (Einstellungen).', { type: 'error' });
    if (!navigator.onLine) return App.toast('Zum Anhängen braucht es Internet.', { type: 'error' });
    let ok = 0;
    for (const file of fileList) {
      try {
        if (file.size > MAX * 4) throw new Error(`„${file.name}“ ist zu groß (höchstens 25 MB).`);
        const k = kind({ mime: file.type });
        const prep = k === 'img' ? await prepImage(file) : k === 'video' ? await prepVideo(file) : { body: file };
        if (prep.body.size > MAX) throw new Error(`„${file.name}“ ist zu groß (höchstens 25 MB).`);
        const id = 'f' + U.uid().replace(/[^A-Za-z0-9_-]/g, '');
        const mime = (prep.body.type || file.type || 'application/octet-stream').split(';')[0];
        await put(id, prep.body, mime);
        if (prep.thumb) await put(id + '-t', prep.thumb, prep.thumb.type).catch(() => { prep.thumb = null; });
        const p = Projects.get(projectId);
        if (!p) { remoteDelete([{ id, thumb: !!prep.thumb }]); break; }
        const meta = { id, name: file.name.slice(0, 180), mime, size: prep.body.size, thumb: !!prep.thumb, addedAt: Date.now() };
        for (const key of ['w', 'h', 'dur']) if (prep[key]) meta[key] = prep[key];
        Projects.update(projectId, { files: [...(p.files || []), meta] });
        ok++;
        onStep && onStep();
      } catch (e) { App.toast(e.message || 'Hochladen fehlgeschlagen.', { type: 'error' }); }
    }
    if (ok) App.toast(ok === 1 ? 'Datei angehängt' : `${ok} Dateien angehängt`);
  }

  async function remoteDelete(files) {
    const hdr = await authHeaders().catch(() => null);
    const c = await caches.open(CACHE).catch(() => null);
    for (const f of files) for (const id of f.thumb ? [f.id, f.id + '-t'] : [f.id]) {
      if (hdr) fetch(url(id), { method: 'DELETE', headers: hdr }).catch(() => {});
      if (c) c.delete(url(id));
    }
  }
  function remove(projectId, fileId) {
    const p = Projects.get(projectId);
    const f = p && (p.files || []).find((x) => x.id === fileId);
    if (!f) return;
    Projects.update(projectId, { files: p.files.filter((x) => x !== f) });
    remoteDelete([f]);
    App.toast('Datei gelöscht');
  }
  // Projekt gelöscht: Dateien erst wegräumen, wenn „Rückgängig“ vorbei ist und das Projekt weg bleibt
  function projectRemoved(p) {
    if (!p.files || !p.files.length) return;
    setTimeout(() => { if (!Projects.get(p.id)) remoteDelete(p.files); }, 12000);
  }

  // ---------- Kacheln ----------
  const icon = (k) => k === 'pdf'
    ? '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/><path d="M9.5 13h5M9.5 16.5h5"/>'
    : '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/>';
  // Bild ohne Vorschau (über den Connector angehängt): einmal hier verkleinern und als <id>-t ablegen
  const healing = new Set();
  async function healThumb(pid, f, img) {
    if (healing.has(f.id) || Math.max(img.naturalWidth, img.naturalHeight) <= THUMB * 1.5 || !navigator.onLine) return;
    healing.add(f.id);
    try {
      const t = await scaled(img, img.naturalWidth, img.naturalHeight, THUMB, 0.78);
      await put(f.id + '-t', t, t.type);
      const p = Projects.get(pid);
      if (p) Projects.update(pid, { files: (p.files || []).map((x) => x.id === f.id ? { ...x, thumb: true, w: x.w || img.naturalWidth, h: x.h || img.naturalHeight } : x) });
    } catch (e) { console.warn('Vorschau', e); }
  }
  function tile(f, onOpen, pid) {
    const k = kind(f);
    const el = h('button', { type: 'button', class: `pf-tile pf-${k}`, title: f.name, 'aria-label': `${f.name} öffnen` });
    if (f.thumb || kind(f) === 'img') { // Bilder ohne Vorschau (z. B. über den Connector) zeigen das Bild selbst
      const img = h('img', { alt: '', loading: 'lazy', decoding: 'async' });
      el.append(img);
      objectUrl(f.thumb ? f.id + '-t' : f.id, f.thumb ? 'image/webp' : f.mime).then((u) => { img.src = u; img.onload = () => { el.classList.add('ready'); if (!f.thumb && pid) healThumb(pid, f, img); }; }).catch(() => el.classList.add('broken'));
    } else {
      el.append(h('span', { class: 'pf-doc' }, h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', html: icon(k) }), h('b', null, ext(f.name))),
        h('span', { class: 'pf-name' }, f.name));
    }
    if (k === 'video') el.append(h('span', { class: 'pf-play', 'aria-hidden': 'true' }), f.dur ? h('span', { class: 'pf-dur' }, clock(f.dur)) : null);
    el.addEventListener('click', onOpen);
    return el;
  }

  function picker(projectId, after) {
    const inp = h('input', { type: 'file', multiple: true, class: 'hidden' });
    inp.addEventListener('change', () => { const fs = [...inp.files]; inp.value = ''; if (fs.length) add(projectId, fs, after); });
    return inp;
  }
  function dropZone(el, projectId, after) {
    el.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); el.classList.add('pf-drop'); } });
    el.addEventListener('dragleave', (e) => { if (!el.contains(e.relatedTarget)) el.classList.remove('pf-drop'); });
    el.addEventListener('drop', (e) => {
      el.classList.remove('pf-drop');
      if (!e.dataTransfer.files.length) return;
      e.preventDefault();
      add(projectId, [...e.dataTransfer.files], after);
    });
  }

  // Abschnitt im Projektfenster: Vorschaureihe, „＋ Dateien“, „Alle ansehen“
  function section(projectId) {
    const box = h('div', { class: 'pf-section' });
    const draw = () => {
      const p = Projects.get(projectId);
      if (!p) return;
      const files = p.files || [];
      const inp = picker(projectId, draw);
      const addBtn = h('button', { type: 'button', class: 'btn btn-outline small pf-add' }, '＋ Dateien');
      addBtn.addEventListener('click', () => inp.click());
      const all = files.length ? h('button', { type: 'button', class: 'pf-all' }, `Alle ansehen (${files.length})`) : null;
      if (all) all.addEventListener('click', () => gallery(projectId, draw));
      const strip = files.length
        ? h('div', { class: 'pf-strip' }, ...files.slice(-6).reverse().map((f) => tile(f, () => viewer(projectId, f.id, draw), projectId)))
        : h('div', { class: 'prj-hint' }, touch() ? 'Bilder, Videos oder Pläne anhängen.' : 'Bilder, Videos oder Pläne anhängen oder hierher ziehen.');
      box.replaceChildren(h('div', { class: 'pf-head' }, h('div', { class: 'prj-label' }, 'Dateien'), all, addBtn), strip, inp);
    };
    dropZone(box, projectId, draw);
    draw();
    return box;
  }

  // ---------- Galerie ----------
  function gallery(projectId, onChange) {
    const wrap = h('div', { class: 'pf-gallery' });
    const draw = () => {
      const p = Projects.get(projectId);
      if (!p) return Modal.close();
      const files = (p.files || []).slice().reverse();
      const inp = picker(projectId, () => { draw(); onChange && onChange(); });
      const addBtn = h('button', { type: 'button', class: 'btn btn-primary small' }, '＋ Dateien');
      addBtn.addEventListener('click', () => inp.click());
      const close = h('button', { type: 'button', class: 'pf-close', 'aria-label': 'Schließen' }, '✕');
      close.addEventListener('click', () => Modal.close());
      wrap.style.setProperty('--c', p.color);
      wrap.replaceChildren(
        h('header', { class: 'pf-ghead' },
          h('div', null, h('h3', null, p.title), h('small', null, files.length === 1 ? '1 Datei' : `${files.length} Dateien`)),
          h('div', { class: 'pf-gtools' }, addBtn, close)),
        files.length ? h('div', { class: 'pf-grid' }, ...files.map((f) => tile(f, () => viewer(projectId, f.id, () => { draw(); onChange && onChange(); }), projectId)))
          : h('div', { class: 'pf-empty' }, 'Noch keine Dateien. Mit „＋ Dateien“ anhängen.'),
        inp);
    };
    dropZone(wrap, projectId, () => { draw(); onChange && onChange(); });
    draw();
    Modal.open(wrap, { width: 980, cls: 'pf-modal' });
  }

  // ---------- Großansicht ----------
  function viewer(projectId, fileId, onChange) {
    const files = () => ((Projects.get(projectId) || {}).files || []).slice().reverse();
    let i = Math.max(0, files().findIndex((f) => f.id === fileId));
    const stage = h('div', { class: 'pf-stage' });
    const cap = h('div', { class: 'pf-cap' });
    const btn = (cls, label, txt) => h('button', { type: 'button', class: cls, 'aria-label': label, title: label }, txt);
    const prev = btn('pf-nav pf-prev', 'Vorherige', '‹'), next = btn('pf-nav pf-next', 'Nächste', '›');
    const dl = btn('pf-act', 'Herunterladen', 'Herunterladen'), del = btn('pf-act pf-del', 'Löschen', 'Löschen'), x = btn('pf-act pf-x', 'Schließen', '✕');
    const box = h('div', { class: 'pf-viewer', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Großansicht', tabindex: '-1' },
      h('div', { class: 'pf-bar' }, cap, h('div', { class: 'pf-acts' }, dl, del, x)), stage, prev, next);
    let token = 0;
    async function show() {
      const fs = files();
      if (!fs.length) return close();
      i = (i + fs.length) % fs.length;
      const f = fs[i], k = kind(f), my = ++token;
      prev.hidden = next.hidden = fs.length < 2;
      cap.replaceChildren(h('b', null, f.name), h('small', null, `${size(f.size)}${f.w ? ` · ${f.w} × ${f.h}` : ''}${fs.length > 1 ? ` · ${i + 1} von ${fs.length}` : ''}`));
      stage.replaceChildren(h('div', { class: 'pf-spin', 'aria-label': 'Lädt' }));
      try {
        const u = await objectUrl(f.id, f.mime);
        if (my !== token) return;
        const el = k === 'img' ? h('img', { src: u, alt: f.name })
          : k === 'video' ? h('video', { src: u, controls: true, autoplay: true, playsinline: true })
          // am Handy zeigen eingebettete PDFs oft nur die erste Seite: dort im eigenen Fenster öffnen
          : k === 'pdf' && !touch() ? h('iframe', { src: u, title: f.name })
          : h('div', { class: 'pf-other' }, h('span', { class: 'pf-doc big' }, h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', html: icon(k) }), h('b', null, ext(f.name))),
            h('p', null, k === 'pdf' ? f.name : 'Diese Datei lässt sich hier nicht anzeigen.'),
            k === 'pdf' ? h('a', { class: 'btn btn-primary', href: u, target: '_blank', rel: 'noopener' }, 'PDF öffnen')
              : h('a', { class: 'btn btn-primary', href: u, download: f.name }, 'Herunterladen'));
        stage.replaceChildren(el);
        requestAnimationFrame(() => el.classList.add('in'));
      } catch (e) {
        if (my === token) stage.replaceChildren(h('p', { class: 'pf-err' }, e.message));
      }
    }
    const go = (d) => { i += d; show(); };
    prev.addEventListener('click', () => go(-1));
    next.addEventListener('click', () => go(1));
    dl.addEventListener('click', async () => {
      const f = files()[i];
      try { const a = h('a', { href: await objectUrl(f.id, f.mime), download: f.name }); document.body.append(a); a.click(); a.remove(); }
      catch (e) { App.toast(e.message, { type: 'error' }); }
    });
    del.addEventListener('click', () => {
      const f = files()[i];
      if (!f || !confirm(`„${f.name}“ wirklich löschen?`)) return;
      remove(projectId, f.id);
      onChange && onChange();
      show();
    });
    function key(e) {
      if (e.key === 'Escape') { e.stopPropagation(); close(); }
      else if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === 'ArrowRight') go(1);
    }
    function close() {
      token++;
      document.removeEventListener('keydown', key, true);
      box.classList.remove('show');
      setTimeout(() => box.remove(), 200);
    }
    x.addEventListener('click', close);
    stage.addEventListener('click', (e) => { if (e.target === stage) close(); });
    // Wischen am Handy
    let sx = null;
    stage.addEventListener('touchstart', (e) => { sx = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
    stage.addEventListener('touchend', (e) => {
      if (sx === null) return;
      const dx = e.changedTouches[0].clientX - sx;
      if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
      sx = null;
    });
    document.addEventListener('keydown', key, true);
    document.body.append(box);
    requestAnimationFrame(() => { box.classList.add('show'); box.focus(); });
    show();
  }

  const count = (p) => (p.files || []).length;
  return { section, gallery, viewer, add, remove, projectRemoved, count, kind };
})();
