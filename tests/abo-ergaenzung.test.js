// Eigene Notiz/Prüfung zu Abo-Terminen: liegt getrennt, überlebt das Neuladen des Abos und den Sync.
// Start: node tests/abo-ergaenzung.test.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const src = ['util', 'recurrence', 'store', 'views'].map((f) => fs.readFileSync(path.join(__dirname, '../js', f + '.js'), 'utf8').replace("'use strict';", '')).join('\n');

function boot() {
  const mem = {};
  const g = {
    localStorage: { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } },
    window: { addEventListener() {}, matchMedia: () => ({ matches: false }) },
    Subs: { hiddenIds: () => new Set() }, Holidays: { inRange: () => [] }, App: null, document: {},
  };
  const api = new Function(...Object.keys(g), src + '\nreturn { Store, Views, U };')(...Object.values(g));
  const S = api.Store.state;
  S.settings.holidays = false; S.settings.showTodosInCalendar = false;
  S.calendars.push({ id: 'boku', type: 'subscription', visible: true, color: '#039be5' });
  S.events.push(
    { id: 'sub-boku-a', calId: 'boku', uid: 'a', title: 'VO Holzbau', start: '2026-11-18T08:00', end: '2026-11-18T10:00', rrule: null, exdates: [] },
    { id: 'sub-boku-b', calId: 'boku', uid: 'b', title: 'Prüfung Statik', start: '2026-11-19T08:00', end: '2026-11-19T10:00', rrule: null, exdates: [] });
  return api;
}
const occ = ({ Views }, uid) => Views.occurrences(new Date(2026, 10, 16), new Date(2026, 10, 23)).find((o) => o.ev.uid === uid);

const tests = {
  'Stift: Notiz und Prüfung werden angezeigt': () => {
    const a = boot(); const o = occ(a, 'a');
    assert.equal(o.exam, false);
    a.Store.setOverlay(o.okey, { notes: 'Skript mitnehmen', exam: true });
    const n = occ(a, 'a'); assert.equal(n.exam, true); assert.equal(n.ov.notes, 'Skript mitnehmen');
  },
  'automatische Prüfung lässt sich entfernen': () => {
    const a = boot(); const o = occ(a, 'b');
    assert.equal(o.exam, true);
    a.Store.setOverlay(o.okey, { exam: false });
    assert.equal(occ(a, 'b').exam, false);
  },
  'Neuladen des Abos (alle Abo-Termine ersetzt) behält die Ergänzung': () => {
    const a = boot(); const S = a.Store.state;
    a.Store.setOverlay(occ(a, 'a').okey, { notes: 'x', exam: true });
    // wie Subs.refresh: Termine des Abos neu aufbauen
    S.events = S.events.filter((e) => e.calId !== 'boku').concat([{ id: 'sub-boku-a', calId: 'boku', uid: 'a', title: 'VO Holzbau', start: '2026-11-18T08:00', end: '2026-11-18T10:00', rrule: null, exdates: [] }]);
    a.Store.emit('events');
    assert.equal(S.events.length, 3);
    assert.equal(occ(a, 'a').exam, true); assert.equal(occ(a, 'a').ov.notes, 'x');
  },
  'Sync: Ergänzung kommt auf das andere Gerät, leeren löscht sie überall': () => {
    const a = boot(), b = boot();
    const key = occ(a, 'a').okey;
    a.Store.setOverlay(key, { notes: 'hallo' });
    b.Store.mergeRemote(a.Store.exportForSync());
    assert.equal(b.Store.overlay(key).notes, 'hallo');
    a.Store.setOverlay(key, {});
    assert.equal(a.Store.overlay(key), undefined);
    b.Store.mergeRemote(a.Store.exportForSync());
    assert.equal(b.Store.overlay(key), undefined);
    assert.equal(b.Store.state.events.filter((e) => e.calId === 'boku').length, 2);   // Abo-Daten unberührt
  },
  'BOKU verschiebt die Uhrzeit: Notiz bleibt am Termin': () => {
    const a = boot(); const S = a.Store.state;
    a.Store.setOverlay(occ(a, 'a').okey, { notes: 'Skript', exam: true });
    Object.assign(S.events[S.events.length - 2], { start: '2026-11-18T10:15', end: '2026-11-18T12:00' });
    const o = occ(a, 'a'); assert.equal(o.ov.notes, 'Skript'); assert.equal(o.exam, true);
    assert.equal(occ(a, 'b').ov, undefined);   // anderer Termin bekommt nichts
  },
  'Einzeltermin auf anderen Tag verlegt: Notiz bleibt': () => {
    const a = boot(); const S = a.Store.state;
    a.Store.setOverlay(occ(a, 'a').okey, { notes: 'Skript' });
    Object.assign(S.events[S.events.length - 2], { start: '2026-11-20T09:00', end: '2026-11-20T11:00' });
    assert.equal(occ(a, 'a').ov.notes, 'Skript');
  },
  'Serie: verschobene Uhrzeit behält die Notiz je Tag': () => {
    const a = boot(); const S = a.Store.state;
    const ev = S.events[S.events.length - 2]; ev.rrule = { freq: 'daily', interval: 1 };
    const all = () => a.Views.occurrences(new Date(2026, 10, 16), new Date(2026, 10, 23)).filter((o) => o.ev.uid === 'a');
    a.Store.setOverlay(all()[1].okey, { notes: 'Tag 2' });
    Object.assign(ev, { start: '2026-11-18T09:30', end: '2026-11-18T11:00' });
    const now = all(); assert.equal(now[1].ov.notes, 'Tag 2'); assert.equal(now.filter((o) => o.ov).length, 1);
  },
  'Bearbeiten nach Verschiebung zieht auf den neuen Schlüssel um': () => {
    const a = boot(); const S = a.Store.state;
    const old = occ(a, 'a').okey; a.Store.setOverlay(old, { notes: 'alt' });
    Object.assign(S.events[S.events.length - 2], { start: '2026-11-18T10:15' });
    const o = occ(a, 'a');
    if (o.ov && o.ov.id !== o.okey) a.Store.setOverlay(o.ov.id, {});   // wie overlayEditor in app.js
    a.Store.setOverlay(o.okey, {});
    assert.equal(occ(a, 'a').ov, undefined); assert.equal(S.overlays.length, 0);
  },
  'Serie mit einzeln verschobenem Termin: Notiz eines anderen Tags wandert nicht mit': () => {
    const a = boot(); const S = a.Store.state;
    const ev = S.events[S.events.length - 2]; ev.rrule = { freq: 'daily', interval: 1 }; ev.exdates = ['2026-11-20'];
    // wie Subs.refresh: RECURRENCE-ID steckt nur in der ID
    S.events.push({ id: 'sub-boku-a@2026-11-20', calId: 'boku', uid: 'a', title: 'VO Holzbau', start: '2026-11-21T14:00', end: '2026-11-21T16:00', rrule: null, exdates: [] });
    const all = () => a.Views.occurrences(new Date(2026, 10, 16), new Date(2026, 10, 23)).filter((o) => o.ev.uid === 'a');
    a.Store.setOverlay(all()[0].okey, { notes: 'nur 18.11.' });
    assert.equal(all().filter((o) => o.ov).length, 1);
    a.Store.setOverlay('a|2026-11-20T08:00', { notes: 'Ausweichtermin' });   // Notiz am ursprünglichen Tag des Ausweichtermins
    const moved = all().find((o) => o.ev.id.includes('@'));
    assert.equal(moved.ov.notes, 'Ausweichtermin');
  },
};
let bad = 0;
for (const [name, fn] of Object.entries(tests)) {
  try { fn(); console.log('ok    ', name); } catch (e) { bad++; console.log('FEHLER', name, '\n', e.stack); }
}
console.log(bad ? bad + ' Fehler' : 'Alles grün');
process.exit(bad ? 1 : 0);
