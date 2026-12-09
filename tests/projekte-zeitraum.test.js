// Projekte im Kalender: Zeitraum aus start/end oder Monat/Jahr, Projekt per Name (für @Projekt und die KI).
// Start: node tests/projekte-zeitraum.test.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const load = (f) => fs.readFileSync(path.join(__dirname, '../js', f), 'utf8').replace("'use strict';", '');
const U = new Function(load('util.js') + '\nreturn U;')();
const Store = { state: { settings: {}, projects: [
  { id: 'p1', title: 'Haus planen', horizon: '2027', done: false },
  { id: 'p2', title: 'Hausverkauf', start: '2027-02-10', end: '2027-03-05', horizon: null, done: false },
  { id: 'p3', title: 'Alt', horizon: '2026-01', done: true },
] } };
const Projects = new Function('U', 'Store', load('projects.js') + '\nreturn Projects;')(U, Store);
const tests = {
  'genauer Zeitraum gewinnt': () => assert.deepEqual(Projects.span(Store.state.projects[1]), { start: '2027-02-10', end: '2027-03-05', exact: true }),
  'Jahr wird ganzes Jahr': () => assert.deepEqual(Projects.span({ horizon: '2027' }), { start: '2027-01-01', end: '2027-12-31', exact: false }),
  'Monat bis zum letzten Tag (Februar)': () => assert.equal(Projects.span({ horizon: '2028-02' }).end, '2028-02-29'),
  'ohne Zeitraum: null': () => assert.equal(Projects.span({ horizon: null }), null),
  'verkehrtes Ende zählt nicht als genau': () => assert.equal(Projects.span({ start: '2027-05-01', end: '2027-04-01', horizon: null }), null),
  'Name genau vor Anfang': () => assert.equal(Projects.byName('hausverkauf').id, 'p2'),
  'Anfang des Namens reicht': () => assert.equal(Projects.byName('haus').id, 'p1'),
  'abgeschlossene Projekte nie': () => assert.equal(Projects.byName('alt'), null),
};
let bad = 0;
for (const [name, fn] of Object.entries(tests)) {
  try { fn(); console.log('ok    ', name); } catch (e) { bad++; console.log('FEHLER', name, '\n', e.message); }
}
console.log(bad ? bad + ' Fehler' : 'Alles grün');
process.exit(bad ? 1 : 0);
