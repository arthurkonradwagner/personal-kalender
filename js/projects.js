/* Projekte: große Vorhaben ohne festes Datum, optional einem Monat oder Jahr zugeordnet */
'use strict';

const Projects = (() => {
  const { h } = U;
  const COLORS = ['#d7d9de', '#7986cb', '#33b679', '#039be5', '#f6bf26', '#e67c73', '#8e24aa', '#f4511e'];

  const S = () => Store.state;
  const list = () => S().projects || (S().projects = []);
  const get = (id) => list().find((p) => p.id === id);
  const save = () => Store.emit('todos');
  function add(title, horizon) {
    const p = { id: 'prj-' + U.uid(), title, notes: '', horizon: horizon || null, color: COLORS[list().length % COLORS.length], steps: [], done: false, doneAt: null, createdAt: Date.now() };
    list().unshift(p); save(); return p;
  }
  function update(id, patch) { Object.assign(get(id), patch); save(); }
  function remove(id) { const gone = get(id); Store.snapshot(); S().projects = list().filter((p) => p.id !== id); save(); App.toast('Projekt gelöscht', { undo: true }); if (gone) Files.projectRemoved(gone); }

  // Zeitraum: null | 'YYYY-MM' | 'YYYY'
  const now = () => new Date();
  const ym = (d) => `${d.getFullYear()}-${U.pad(d.getMonth() + 1)}`;
  const horizonLabel = (hz) => {
    if (!hz) return 'Irgendwann';
    if (/^\d{4}$/.test(hz)) return hz === String(now().getFullYear()) ? `Dieses Jahr · ${hz}` : hz;
    const [y, m] = hz.split('-').map(Number);
    const name = `${U.MONTHS[m - 1]} ${y}`;
    return hz === ym(now()) ? `Diesen Monat · ${name}` : name;
  };
  const horizonShort = (hz) => {
    if (!hz) return 'Ohne Zeitraum';
    if (/^\d{4}$/.test(hz)) return hz;
    const [y, m] = hz.split('-').map(Number);
    return `${U.MONTHS_SHORT[m - 1]} ${y}`;
  };
  const isPast = (hz) => hz && (/^\d{4}$/.test(hz) ? +hz < now().getFullYear() : hz < ym(now()));
  // überschritten: genaues Ende vor heute, sonst Monat/Jahr vorbei
  const isLate = (p) => p.start && p.end ? p.end < U.dateKey(now()) : isPast(p.horizon);
  const sortKey = (hz) => !hz ? '9999-99' : /^\d{4}$/.test(hz) ? hz + '-13' : hz;

  // Genauer Zeitraum (start/end, z. B. aus Wealth) oder aus dem Monat/Jahr abgeleitet; null = ohne Zeitraum
  const lastDay = (ymKey) => { const [y, m] = ymKey.split('-').map(Number); return `${ymKey}-${U.pad(new Date(y, m, 0).getDate())}`; };
  function span(p) {
    if (p.start && p.end && p.end >= p.start) return { start: p.start, end: p.end, exact: true };
    const hz = p.horizon || '';
    if (/^\d{4}-\d{2}$/.test(hz)) return { start: hz + '-01', end: lastDay(hz), exact: false };
    if (/^\d{4}$/.test(hz)) return { start: hz + '-01-01', end: hz + '-12-31', exact: false };
    return null;
  }
  // Monat/Jahr passend zum Zeitraum (für die Gruppen), sonst null
  const horizonOf = (a, b) => !a || !b ? null : a.slice(0, 7) === b.slice(0, 7) ? a.slice(0, 7) : a.slice(0, 4) === b.slice(0, 4) ? a.slice(0, 4) : null;
  const fmtDay = (key) => U.fmtDateNum(U.parseDate(key));
  const spanLabel = (p) => { const sp = span(p); return sp && sp.exact ? `${fmtDay(sp.start)} – ${fmtDay(sp.end)}` : horizonShort(p.horizon); };
  const touches = (p, from, to) => { const sp = span(p); return !!sp && sp.start <= to && sp.end >= from; };
  const fromWealth = (p) => p.src === 'wealth';
  // Adresse von Wealth steht in den Einstellungen (nie fest im Code)
  const wealthLink = (p) => {
    const base = (Store.state.settings.wealthUrl || '').trim().replace(/\/+$/, '');
    return base && p.wealthId ? `${base}/gesamt/ziele?fokus=projekt:${encodeURIComponent(p.wealthId)}` : null;
  };

  function horizonSelect(value, onChange) {
    const d = now();
    const opts = [['', 'Ohne Zeitraum']];
    for (let i = 0; i < 18; i++) { const m = new Date(d.getFullYear(), d.getMonth() + i, 1); opts.push([ym(m), `${U.MONTHS[m.getMonth()]} ${m.getFullYear()}`]); }
    for (let y = d.getFullYear(); y <= d.getFullYear() + 3; y++) opts.push([String(y), `Ganzes Jahr ${y}`]);
    if (value && !opts.some(([v]) => v === value)) opts.push([value, horizonShort(value)]);
    const sel = h('select', null, ...opts.map(([v, l]) => h('option', { value: v, selected: (value || '') === v }, l)));
    sel.addEventListener('change', () => onChange(sel.value || null));
    return sel;
  }
  function colorRow(value, onPick) {
    const row = h('div', { class: 'prj-colors' });
    const draw = (sel) => {
      row.replaceChildren(...COLORS.map((c) => {
        const b = h('button', { type: 'button', class: 'swatch' + (c === sel ? ' sel' : ''), title: 'Farbe', style: { background: c } });
        b.addEventListener('click', () => { onPick(c); draw(c); });
        return b;
      }));
    };
    draw(value);
    return row;
  }
  const field = (label, el) => h('label', { class: 'prj-field' }, h('span', null, label), el);
  const stepCount = (p) => `${p.steps.filter((s) => s.done).length}/${p.steps.length} Schritte`;
  const groupKey = (p) => isLate(p) ? 'late' : (p.horizon || '');
  const groupLabel = (k) => k === 'late' ? 'Zeitraum überschritten' : horizonLabel(k);

  const progress = (p) => p.steps.length ? Math.round((p.steps.filter((s) => s.done).length / p.steps.length) * 100) : (p.done ? 100 : 0);

  // Übersicht: ruhige Karte mit Farbstreifen, Titel, Zeitraum, Fortschritt
  function card(p) {
    const el = h('button', { type: 'button', class: 'prj-card' + (p.done ? ' done' : '') + (isLate(p) && !p.done ? ' late' : ''), style: { '--c': p.color } },
      h('span', { class: 'prj-title' }, p.title),
      h('span', { class: 'prj-meta' },
        h('span', { class: 'prj-hz' }, spanLabel(p), fromWealth(p) ? h('span', { class: 'prj-src' }, ' · aus Wealth') : null),
        h('span', null, Files.count(p) ? h('span', { class: 'prj-clip', title: 'Dateien' }, `📎 ${Files.count(p)} · `) : null, p.steps.length ? stepCount(p) : 'Noch keine Schritte')),
      h('span', { class: 'prj-bar' }, h('i', { style: { width: progress(p) + '%' } })));
    el.addEventListener('click', () => edit(p.id));
    return el;
  }

  // Neues Projekt: Fenster (am Handy von unten)
  function create() {
    let color = COLORS[list().length % COLORS.length], horizon = null;
    const title = h('input', { class: 'prj-ed-title', placeholder: 'z. B. „Bachelorarbeit schreiben“', maxlength: 200, autofocus: true });
    const notes = h('textarea', { rows: 3, placeholder: 'Notizen, Ideen, Links …' });
    const form = h('form', { class: 'prj-form' },
      h('h3', null, 'Neues Projekt'),
      field('Titel', title),
      field('Zeitraum', horizonSelect(null, (v) => { horizon = v; })),
      h('div', { class: 'prj-field' }, h('span', null, 'Farbe'), colorRow(color, (c) => { color = c; })),
      field('Notizen', notes),
      h('div', { class: 'prj-foot' },
        h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => Modal.close() }, 'Abbrechen'),
        h('button', { type: 'submit', class: 'btn btn-primary' }, 'Anlegen')));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const t = title.value.trim();
      if (!t) { title.focus(); return; }
      const p = add(t, horizon);
      update(p.id, { color, notes: notes.value });
      Modal.close();
    });
    Modal.open(form, { width: 460, cls: 'prj-modal' });
  }

  // Schritte per Ziehen am Griff sortieren (Maus und Finger)
  function sortable(box, p, redraw) {
    box.addEventListener('pointerdown', (e) => {
      const grip = e.target.closest('.prj-grip');
      if (!grip) return;
      e.preventDefault();
      const row = grip.closest('.prj-step');
      row.classList.add('dragging');
      grip.setPointerCapture(e.pointerId);
      const move = (ev) => {
        const over = [...box.children].find((r) => r !== row && ev.clientY < r.getBoundingClientRect().top + r.offsetHeight / 2);
        box.insertBefore(row, over || null);
      };
      const up = () => {
        grip.removeEventListener('pointermove', move);
        row.classList.remove('dragging');
        const order = [...box.children].map((r) => r.dataset.id);
        p.steps.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
        save(); redraw();
      };
      grip.addEventListener('pointermove', move);
      grip.addEventListener('pointerup', up, { once: true });
      grip.addEventListener('pointercancel', up, { once: true });
    });
  }

  // Notizen mit Knopf „Großansicht“ (kein <label>, sonst springt der Klick ins Textfeld)
  function notesField(notes, getTitle, commit) {
    const big = h('button', { type: 'button', class: 'prj-big', title: 'Notizen groß anzeigen' },
      h('svg', { viewBox: '0 0 16 16', 'aria-hidden': 'true', html: '<path d="M9.5 2.5h4v4M6.5 13.5h-4v-4M13.5 2.5 9 7M2.5 13.5 7 9"/>' }), 'Großansicht');
    big.addEventListener('click', () => reader(notes, getTitle(), commit));
    return h('div', { class: 'prj-field' }, h('div', { class: 'prj-fhead' }, h('span', null, 'Notizen'), big), notes);
  }

  // Großansicht der Notizen: lesen mit Überschriften und Aufzählung, bearbeiten im großen Feld
  function reader(notes, titleText, commit) {
    const body = h('div', { class: 'pn-body' });
    const area = h('textarea', { class: 'pn-area', placeholder: 'Notizen, Ideen, Links …', 'aria-label': 'Notizen' });
    const mode = h('button', { type: 'button', class: 'pn-act' });
    const x = h('button', { type: 'button', class: 'pn-act pn-x', 'aria-label': 'Schließen', title: 'Schließen (Esc)' }, '✕');
    const box = h('div', { class: 'pn-reader', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Notizen groß', tabindex: '-1' },
      h('div', { class: 'pn-bar' }, h('div', { class: 'pn-cap' }, h('small', null, 'Notizen'), h('b', null, titleText)), h('div', { class: 'pn-acts' }, mode, x)),
      body);
    let editing = false;
    const draw = () => {
      mode.textContent = editing ? '✓ Fertig' : 'Bearbeiten';
      if (editing) { area.value = notes.value; body.replaceChildren(area); area.focus(); return; }
      const v = RT.view(notes.value, 'pn-text');
      // Überschrift: Zeile ganz fett oder ganz in GROSSBUCHSTABEN; „1. …“ bekommt einen hängenden Einzug
      for (const d of v.querySelectorAll(':scope > div')) {
        const b = d.firstElementChild, t = d.textContent.trim();
        const caps = t.length <= 90 && /\p{Lu}.*\p{Lu}.*\p{Lu}/u.test(t) && !/\p{Ll}/u.test(t);
        if ((b && b.tagName === 'STRONG' && d.childNodes.length === 1) || caps) d.classList.add('pn-h');
        else if (/^\d+[.)]\s/.test(t)) d.classList.add('pn-num');
      }
      body.replaceChildren(notes.value.trim() ? v : h('p', { class: 'pn-empty' }, 'Noch keine Notizen. Mit „Bearbeiten“ schreiben.'));
      body.scrollTop = 0;
    };
    const take = () => { if (editing && area.value !== notes.value) { notes.value = area.value; commit(); } };
    mode.addEventListener('click', () => { take(); editing = !editing; draw(); });
    function key(e) { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(); } }
    function close() {
      take();
      document.removeEventListener('keydown', key, true);
      box.classList.remove('show');
      setTimeout(() => box.remove(), 200);
    }
    x.addEventListener('click', close);
    document.addEventListener('keydown', key, true);
    draw();
    document.body.append(box);
    requestAnimationFrame(() => { box.classList.add('show'); box.focus(); });
  }

  // Bearbeiten: eigenes Fenster bzw. Blatt von unten
  function edit(id) {
    const p = get(id);
    if (!p) return;
    const wrap = h('div', { class: 'prj-editor', style: { '--c': p.color } });
    const title = h('input', { class: 'prj-ed-title', value: p.title, maxlength: 200, 'aria-label': 'Titel' });
    const notes = h('textarea', { rows: 3, placeholder: 'Notizen, Ideen, Links …' }, p.notes || '');
    const commit = () => {
      if (!get(id)) return;
      const t = title.value.trim() || p.title;
      if (t !== p.title || notes.value !== (p.notes || '')) update(id, { title: t, notes: notes.value });
    };
    title.addEventListener('change', commit);
    notes.addEventListener('change', commit);

    const steps = h('div', { class: 'prj-steps' });
    const label = h('div', { class: 'prj-label' });
    const stepIn = h('input', { class: 'prj-step-in', placeholder: '+ Schritt hinzufügen', maxlength: 200, enterkeyhint: 'enter' });
    const drawSteps = () => {
      label.textContent = p.steps.length ? 'Schritte · ' + stepCount(p).replace(' Schritte', '') : 'Schritte';
      steps.replaceChildren(...p.steps.map((s) => {
        const row = h('div', { class: 'prj-step' + (s.done ? ' done' : ''), dataset: { id: s.id } });
        const check = h('button', { type: 'button', class: 'todo-check', title: s.done ? 'Als offen markieren' : 'Erledigt', style: { '--p': 'var(--border-strong)' } },
          h('svg', { viewBox: '0 0 24 24', html: '<path d="M5 12.5l4.5 4.5L19 7.5"/>' }));
        check.addEventListener('click', () => {
          if (s.done) { s.done = false; save(); drawSteps(); return; }
          Sound.done(check);
          row.classList.add('completing');
          setTimeout(() => { s.done = true; save(); drawSteps(); }, 380);
        });
        const x = h('button', { type: 'button', class: 'prj-x', title: 'Schritt entfernen' }, '✕');
        x.addEventListener('click', () => { p.steps = p.steps.filter((y) => y !== s); save(); drawSteps(); });
        row.append(h('span', { class: 'prj-grip', title: 'Ziehen zum Sortieren', 'aria-hidden': 'true' }, '⋮⋮'), check, h('span', { class: 'prj-step-t' }, s.title), x);
        return row;
      }));
    };
    sortable(steps, p, drawSteps);
    stepIn.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      const t = stepIn.value.trim();
      if (!t) return;
      p.steps.push({ id: U.uid(), title: t, done: false });
      stepIn.value = '';
      save(); drawSteps(); stepIn.focus();
    });
    drawSteps();

    const finish = h('button', { type: 'button', class: 'btn ' + (p.done ? 'btn-outline' : 'btn-primary') }, p.done ? 'Wieder öffnen' : '✓ Projekt abschließen');
    finish.addEventListener('click', (e) => {
      commit();
      if (!p.done) Sound.done(e.currentTarget);
      update(id, { done: !p.done, doneAt: p.done ? null : Date.now() });
      Modal.close();
    });
    const del = h('button', { type: 'button', class: 'btn btn-danger-ghost small' }, 'Löschen');
    del.addEventListener('click', () => { Modal.close(); remove(id); });

    // Zeitraum: Start/Ende genau; Monat/Jahr bleibt als Schnellwahl und setzt Start/Ende
    const startIn = h('input', { type: 'date', value: p.start || '', 'aria-label': 'Start' });
    const endIn = h('input', { type: 'date', value: p.end || '', 'aria-label': 'Ende' });
    const setRange = () => {
      const a = startIn.value || null, b = endIn.value || null;
      if (a && b && b < a) { endIn.value = a; return setRange(); }
      update(id, a && b ? { start: a, end: b, horizon: horizonOf(a, b) } : { start: null, end: null });
    };
    startIn.addEventListener('change', setRange);
    endIn.addEventListener('change', setRange);
    const quick = horizonSelect(p.horizon, (v) => {
      const sp = span({ horizon: v });
      startIn.value = sp ? sp.start : ''; endIn.value = sp ? sp.end : '';
      update(id, { horizon: v, start: sp ? sp.start : null, end: sp ? sp.end : null });
    });
    const range = h('div', { class: 'prj-range' }, startIn, h('span', null, '–'), endIn);

    // Aufgaben, die diesem Projekt dienen
    const linked = h('div', { class: 'prj-todos' });
    const drawLinked = () => {
      const ts = S().todos.filter((t) => t.projectId === id).sort((a, b) => a.done - b.done || (a.due || '9').localeCompare(b.due || '9'));
      linked.replaceChildren(...(ts.length ? ts.map((t) => {
        const cb = h('input', { type: 'checkbox', checked: t.done, 'aria-label': `${t.title} erledigt` });
        cb.addEventListener('change', () => { Store.updateTodo(t.id, { done: cb.checked, doneAt: cb.checked ? Date.now() : null }); drawLinked(); });
        return h('label', { class: 'prj-todo' + (t.done ? ' done' : '') }, cb, h('span', null, t.title), t.due ? h('small', null, U.relDay(U.parseDate(t.due))) : null);
      }) : [h('div', { class: 'prj-hint' }, 'Noch keine Aufgaben. In einer Aufgabe „Projekt“ wählen oder in der Schnelleingabe @Projektname schreiben.')]));
    };
    drawLinked();

    const origin = fromWealth(p) ? h('div', { class: 'prj-origin' }, h('span', null, '◆ aus Wealth'),
      wealthLink(p) ? h('a', { href: wealthLink(p), target: '_blank', rel: 'noopener' }, 'In Wealth öffnen') : h('small', null, 'Adresse von Wealth in den Einstellungen eintragen, dann gibt es hier einen Link.')) : null;

    wrap.append(title, ...(origin ? [origin] : []),
      label, steps, stepIn,
      field('Zeitraum', range),
      field('Schnellwahl', quick),
      h('div', { class: 'prj-label' }, 'Aufgaben'), linked,
      Files.section(id),
      h('div', { class: 'prj-field' }, h('span', null, 'Farbe'), colorRow(p.color, (c) => { wrap.style.setProperty('--c', c); update(id, { color: c }); })),
      notesField(notes, () => title.value.trim() || p.title, commit),
      h('div', { class: 'prj-foot' }, del, finish));
    Modal.open(wrap, { width: 520, cls: 'prj-modal', onClose: commit });
    // Handy: Tastatur nicht sofort aufklappen, Modal fokussiert sonst den Titel
    if (matchMedia('(hover: none)').matches) setTimeout(() => title.blur(), 60);
  }

  let filter = '*';       // '*' = alle Zeiträume, sonst Gruppenschlüssel ('' = Irgendwann)
  let showDone = false;   // „Abgeschlossen“ aufgeklappt

  function render(box) {
    const all = list();
    const active = all.filter((p) => !p.done).sort((a, b) => sortKey(a.horizon).localeCompare(sortKey(b.horizon)));
    const groups = new Map();
    for (const p of active) {
      const k = groupKey(p);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(p);
    }
    const order = [...groups.keys()].sort((a, b) => (a === 'late' ? -1 : b === 'late' ? 1 : sortKey(a).localeCompare(sortKey(b))));
    if (filter !== '*' && filter !== 'month' && !groups.has(filter)) filter = '*';
    const mFrom = U.dateKey(U.startOfMonth(now())), mTo = lastDay(ym(now()));

    const addBtn = h('button', { type: 'button', class: 'btn btn-primary prj-new' }, '+ Projekt');
    addBtn.addEventListener('click', create);
    const sel = h('select', { class: 'prj-filter', 'aria-label': 'Zeitraum filtern' },
      h('option', { value: '*' }, 'Zeitraum: Alle'),
      h('option', { value: 'month', selected: filter === 'month' }, 'Zeitraum: Diesen Monat'),
      ...order.map((k) => h('option', { value: k, selected: k === filter }, 'Zeitraum: ' + groupLabel(k))));
    sel.addEventListener('change', () => { filter = sel.value; Todos.render(); });
    box.append(h('div', { class: 'prj-top' }, h('h3', null, 'Projekte'), addBtn), h('div', { class: 'prj-tools' }, sel));

    if (!active.length) box.append(h('div', { class: 'todo-empty' }, 'Noch keine Projekte. Leg mit „+ Projekt“ dein erstes an.'));
    if (filter === 'month') {
      // alle Projekte, die den laufenden Monat berühren (auch mit genauem Zeitraum über Monatsgrenzen)
      const inMonth = active.filter((p) => touches(p, mFrom, mTo));
      const sec = h('section', { class: 'prj-group' });
      sec.append(h('div', { class: 'prj-gtitle' }, horizonLabel(ym(now())), h('span', { class: 'cnt' }, inMonth.length)));
      if (!inMonth.length) sec.append(h('div', { class: 'todo-empty' }, 'Kein Projekt in diesem Monat.'));
      for (const p of inMonth) sec.append(card(p));
      box.append(sec);
    }
    for (const k of filter === 'month' ? [] : order) {
      if (filter !== '*' && k !== filter) continue;
      const sec = h('section', { class: 'prj-group' + (k === 'late' ? ' overdue' : '') });
      sec.append(h('div', { class: 'prj-gtitle' }, groupLabel(k), h('span', { class: 'cnt' }, groups.get(k).length)));
      for (const p of groups.get(k)) sec.append(card(p));
      box.append(sec);
    }
    const done = all.filter((p) => p.done);
    if (done.length) {
      const sec = h('section', { class: 'prj-group prj-done' + (showDone ? ' open' : '') });
      const toggle = h('button', { type: 'button', class: 'prj-gtitle prj-done-toggle', 'aria-expanded': String(showDone) }, `Abgeschlossen (${done.length})`, h('span', { class: 'chev' }, '▸'));
      toggle.addEventListener('click', () => { showDone = !showDone; Todos.render(); });
      sec.append(toggle);
      if (showDone) for (const p of done.sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0))) sec.append(card(p));
      box.append(sec);
    }
  }

  // Projektband: offene Projekte über die Tage `from` … `from + nDays - 1` als durchgehende Balken (Monat, Woche, Tag).
  // Gibt { label, area } zurück (oder null, wenn ausgeschaltet bzw. nichts da); einklappbar über die Beschriftung.
  // Zeilenhöhe kommt aus CSS (--lane), damit PC und Handy eigene Höhen haben
  function band(from, nDays) {
    if (S().settings.showProjects === false) return null;
    const f = U.dateKey(from), t = U.dateKey(U.addDays(from, nDays - 1));
    const items = list().filter((p) => !p.done && touches(p, f, t)).map((p) => ({ p, sp: span(p) }))
      .sort((a, b) => a.sp.start.localeCompare(b.sp.start) || b.sp.end.localeCompare(a.sp.end));
    if (!items.length) return null;
    const collapsed = !!S().settings.projectBandCollapsed;
    const lanes = [];
    const bars = items.map(({ p, sp }) => {
      const si = Math.max(0, U.daysBetween(from, U.parseDate(sp.start)));
      const ei = Math.min(nDays - 1, U.daysBetween(from, U.parseDate(sp.end)));
      let lane = lanes.findIndex((end) => end < si);
      if (lane === -1) { lane = lanes.length; lanes.push(ei); } else lanes[lane] = ei;
      const b = h('button', {
        type: 'button',
        class: 'prj-span' + (sp.start < f ? ' cont-l' : '') + (sp.end > t ? ' cont-r' : '') + (sp.exact ? '' : ' vague'),
        title: `${p.title} · ${spanLabel(p)}${fromWealth(p) ? ' · aus Wealth' : ''}`,
        style: { '--c': p.color, '--p': progress(p) + '%', left: `calc(${(si / nDays) * 100}% + 2px)`, width: `calc(${((ei - si + 1) / nDays) * 100}% - 4px)`, top: `calc(${lane} * var(--lane) + 3px)` },
      }, h('span', { class: 'chip-title' }, p.title),
      // dezent rechts: erledigte/alle Schritte, sonst das Ende, wenn es außerhalb der Ansicht liegt
      p.steps && p.steps.length ? h('span', { class: 'chip-meta' }, `${p.steps.filter((s) => s.done).length}/${p.steps.length}`)
        : sp.exact && sp.end > t ? h('span', { class: 'chip-meta' }, 'bis ' + fmtDay(sp.end)) : null);
      if (p.steps && p.steps.length) b.classList.add('has-p');
      b.addEventListener('click', (e) => { e.stopPropagation(); edit(p.id); });
      return b;
    });
    const area = h('div', { class: 'prj-band-area' + (collapsed ? ' collapsed' : ''), style: { '--days': nDays, height: collapsed ? '0px' : `calc(${lanes.length} * var(--lane) + 4px)` } }, ...(collapsed ? [] : bars));
    const label = h('button', { type: 'button', class: 'prj-band-label', 'aria-expanded': String(!collapsed), title: collapsed ? 'Projekte zeigen' : 'Projekte einklappen' },
      h('span', { class: 'chev', 'aria-hidden': 'true' }, '▸'), h('span', { class: 'lbl' }, 'Projekte'), h('span', { class: 'cnt' }, items.length));
    label.addEventListener('click', () => Store.setSetting('projectBandCollapsed', !collapsed));
    return { label, area };
  }

  const openCount = () => list().filter((p) => !p.done).length;
  // für Aufgaben: Projekt per Name finden (Schnelleingabe @Name, KI)
  const byName = (name) => {
    const n = String(name || '').trim().toLowerCase();
    if (!n) return null;
    const open = list().filter((p) => !p.done);
    return open.find((p) => p.title.toLowerCase() === n) || open.find((p) => p.title.toLowerCase().startsWith(n))
      || open.find((p) => p.title.toLowerCase().replace(/\s+/g, '').startsWith(n.replace(/[-_]/g, ''))) || null;
  };
  return { render, openCount, add, update, remove, edit, create, band, byName, get, list, span };
})();
