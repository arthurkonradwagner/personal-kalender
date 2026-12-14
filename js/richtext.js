/* Beschreibungen mit einfacher Formatierung: **fett** und Aufzählungspunkte ("- ").
   Gespeichert wird weiter reiner Text (alte Beschreibungen bleiben gültig, Sync und ICS unverändert).
   Angezeigt wird nur über Textknoten, <strong>, <ul>/<li> – nie über innerHTML aus Nutzertext. */
'use strict';

const RT = (() => {
  const BULLET = /^\s*[-•*]\s+/;
  // Telefonnummer: beginnt mit + oder 0, mindestens 7 Ziffern (Daten wie 2024-2026 oder 14.12. bleiben Text)
  const PHONE = /(?:\+|\b0)\d[\d /-]{5,}\d/g;

  // Webadresse (z. B. Zoom-Link); Satzzeichen am Ende gehören nicht dazu
  const URL_RE = /https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]]/g;

  // Text mit antippbaren Links und Telefonnummern (nur in der Anzeige, nicht im Editor)
  function linkify(text, parent) {
    let at = 0;
    for (const m of text.matchAll(URL_RE)) {
      phones(text.slice(at, m.index), parent);
      const a = document.createElement('a');
      a.href = m[0]; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.className = 'rt-link'; a.title = m[0];
      a.textContent = m[0]; // voller Text bleibt beim Markieren/Kopieren erhalten, gekürzt wird nur per CSS
      a.addEventListener('click', (e) => e.stopPropagation());
      parent.append(a);
      at = m.index + m[0].length;
    }
    phones(text.slice(at), parent);
  }

  function phones(text, parent) {
    let at = 0;
    for (const m of text.matchAll(PHONE)) {
      const num = m[0].replace(/[^\d+]/g, '');
      if (num.replace('+', '').length < 7) continue;
      parent.append(document.createTextNode(text.slice(at, m.index)));
      const a = document.createElement('a');
      a.href = 'tel:' + num; a.className = 'rt-tel'; a.textContent = m[0];
      a.addEventListener('click', (e) => e.stopPropagation()); // nicht die Karte auf-/zuklappen
      parent.append(a);
      at = m.index + m[0].length;
    }
    parent.append(document.createTextNode(text.slice(at)));
  }

  // Eine Zeile mit **fett** als Knoten
  function inline(line, parent, links) {
    const parts = line.split(/\*\*(.+?)\*\*/g);
    parts.forEach((p, i) => {
      if (!p) return;
      const box = i % 2 ? document.createElement('strong') : parent;
      if (links) linkify(p, box); else box.append(document.createTextNode(p));
      if (box !== parent) parent.append(box);
    });
  }

  // Text -> Fragment
  function render(text, links) {
    const frag = document.createDocumentFragment();
    const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    let ul = null;
    for (const line of lines) {
      if (BULLET.test(line)) {
        if (!ul) { ul = document.createElement('ul'); frag.append(ul); }
        const li = document.createElement('li'); inline(line.replace(BULLET, ''), li, links); ul.append(li);
        continue;
      }
      ul = null;
      const div = document.createElement('div');
      if (line) inline(line, div, links); else div.append(document.createElement('br'));
      frag.append(div);
    }
    return frag;
  }

  // Anzeige-Element (z. B. in der Vorschau)
  function view(text, cls) {
    const el = document.createElement('div');
    el.className = 'rt' + (cls ? ' ' + cls : '');
    el.append(render(text, true));
    return el;
  }

  // Ohne Zeichen: für kurze Vorschauen und Suche
  const plain = (text) => String(text || '').replace(/\*\*(.+?)\*\*/g, '$1');

  // Editor-Inhalt (DOM) -> Text
  function toText(root) {
    const out = [];
    let cur = '';
    const flush = () => { out.push(cur); cur = ''; };
    const isBold = (n) => /^(B|STRONG)$/.test(n.nodeName) || (n.style && (n.style.fontWeight === 'bold' || +n.style.fontWeight >= 600));
    function walk(n, bold) {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) { const t = c.data.replace(/ /g, ' ').replace(/\n/g, ' '); if (t) cur += bold && t.trim() ? wrap(t) : t; continue; }
        if (c.nodeType !== 1) continue;
        const tag = c.nodeName;
        if (tag === 'BR') { flush(); continue; }
        if (tag === 'UL' || tag === 'OL') {
          if (cur) flush();
          for (const li of c.children) { cur = '- '; walk(li, bold); flush(); }
          continue;
        }
        if (tag === 'LI') { if (cur) flush(); cur = '- '; walk(c, bold); flush(); continue; }
        if (tag === 'DIV' || tag === 'P') {
          if (cur && cur !== '- ') flush();
          walk(c, bold);
          // leerer Absatz (<div><br></div>) hat schon geflusht
          if (cur || !c.lastChild || c.lastChild.nodeName !== 'BR') flush();
          continue;
        }
        const normal = c.style && (c.style.fontWeight === 'normal' || c.style.fontWeight === '400');
        walk(c, normal ? false : bold || isBold(c));
      }
    }
    // Leerzeichen am Rand außerhalb der Sterne lassen, sonst greift **fett** nicht
    const wrap = (t) => { const m = /^(\s*)(.*?)(\s*)$/s.exec(t); return `${m[1]}**${m[2]}**${m[3]}`; };
    walk(root, false);
    if (cur) flush();
    while (out.length && !out[out.length - 1].trim()) out.pop();
    return out.join('\n').replace(/\*\*\*\*/g, '');
  }

  // Editor mit kleinem Format-Menü. Rückgabe: Element mit .value (get/set) wie ein Textfeld.
  function editor({ value = '', placeholder = 'Beschreibung …', cls = '' } = {}) {
    const area = document.createElement('div');
    area.className = 'rt rt-area';
    area.contentEditable = 'true';
    area.setAttribute('role', 'textbox');
    area.setAttribute('aria-multiline', 'true');
    area.dataset.placeholder = placeholder;

    const btn = (label, title, cmd, svg) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'rt-btn'; b.title = title; b.setAttribute('aria-label', title);
      if (svg) b.innerHTML = svg; else b.textContent = label; // nur feste Symbole
      b.addEventListener('mousedown', (e) => e.preventDefault()); // Markierung im Text behalten
      b.addEventListener('click', () => {
        if (document.activeElement !== area) area.focus();
        document.execCommand(cmd, false);
        sync(); area.dispatchEvent(new Event('input', { bubbles: true }));
      });
      return b;
    };
    const bBold = btn('B', 'Fett (Strg + B)', 'bold');
    bBold.classList.add('rt-b');
    const bList = btn('', 'Aufzählung', 'insertUnorderedList',
      '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="2.6" cy="4" r=".9" fill="currentColor" stroke="none"/><circle cx="2.6" cy="8" r=".9" fill="currentColor" stroke="none"/><circle cx="2.6" cy="12" r=".9" fill="currentColor" stroke="none"/><path d="M6 4h8M6 8h8M6 12h6"/></svg>');
    const bar = document.createElement('div');
    bar.className = 'rt-bar';
    bar.append(bBold, bList);

    const wrapEl = document.createElement('div');
    wrapEl.className = 'rt-edit' + (cls ? ' ' + cls : '');
    wrapEl.append(area, bar);

    const empty = () => { const e = !area.textContent.trim() && !area.querySelector('li'); area.classList.toggle('is-empty', e); return e; };
    const sync = () => {
      empty();
      try {
        bBold.classList.toggle('on', document.queryCommandState('bold') && area.contains(document.getSelection().anchorNode));
        bList.classList.toggle('on', document.queryCommandState('insertUnorderedList') && area.contains(document.getSelection().anchorNode));
      } catch (e) { /* ältere Browser */ }
    };
    const set = (v) => { area.replaceChildren(render(v)); if (!String(v || '').trim()) area.replaceChildren(); empty(); };
    set(value);

    // Einfügen immer als reiner Text
    area.addEventListener('paste', (e) => {
      e.preventDefault();
      const t = (e.clipboardData || window.clipboardData).getData('text/plain');
      document.execCommand('insertText', false, t);
    });
    // Strg+I / Strg+U würden Formate erzeugen, die wir nicht speichern
    area.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && /^[iu]$/i.test(e.key)) e.preventDefault();
      // "- " am Zeilenanfang wird zur Aufzählung
      if (e.key === ' ' && !e.ctrlKey && !e.metaKey) {
        const s = document.getSelection();
        if (s.rangeCount && s.isCollapsed && s.anchorNode.nodeType === 3 && /^\s*[-*]$/.test(s.anchorNode.data.slice(0, s.anchorOffset)) && !s.anchorNode.parentElement.closest('li')) {
          e.preventDefault();
          s.anchorNode.data = s.anchorNode.data.slice(s.anchorOffset);
          document.execCommand('insertUnorderedList', false);
          sync();
        }
      }
    });
    area.addEventListener('input', sync);
    area.addEventListener('keyup', sync);
    area.addEventListener('mouseup', sync);
    document.addEventListener('selectionchange', () => { if (wrapEl.isConnected && document.activeElement === area) sync(); });

    let last = value || '';
    area.addEventListener('focus', () => { last = toText(area); wrapEl.classList.add('focus'); });
    area.addEventListener('blur', () => {
      wrapEl.classList.remove('focus');
      const now = toText(area);
      if (now !== last) { last = now; wrapEl.dispatchEvent(new Event('change', { bubbles: true })); }
    });

    Object.defineProperty(wrapEl, 'value', { get: () => toText(area), set });
    wrapEl.focus = () => area.focus();
    wrapEl.area = area;
    return wrapEl;
  }

  return { render, view, plain, toText, editor };
})();
