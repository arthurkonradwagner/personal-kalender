// Telefonnummern in Beschreibungen werden antippbar (tel:-Link). Start: node tests/telefon.test.js
const fs = require('fs'), path = require('path'), assert = require('assert');
// Mini-DOM: reicht für RT.render
const node = (tag) => ({ tag, kids: [], attrs: {}, append(...k) { this.kids.push(...k); }, addEventListener() {}, set textContent(t) { this.kids = [t]; } });
global.document = { createElement: node, createDocumentFragment: () => node('#frag'), createTextNode: (t) => t };
const { RT } = new Function(fs.readFileSync(path.join(__dirname, '../js/richtext.js'), 'utf8').replace("'use strict';", '') + '\nreturn { RT };')();
const links = (text) => {
  const out = [];
  const walk = (n) => { if (typeof n !== 'object') return; if (n.tag === 'a') out.push(n.href); n.kids.forEach(walk); };
  walk(RT.render(text, true));
  return out;
};
const tests = {
  'österreichische Handynummer': () => assert.deepEqual(links('Ruf an: 0664 123 45 67 bitte'), ['tel:06641234567']),
  'international mit +': () => assert.deepEqual(links('+43 664/1234567'), ['tel:+436641234567']),
  'fett und Aufzählung': () => assert.deepEqual(links('- **0676-1234567**'), ['tel:06761234567']),
  'zwei Nummern': () => assert.deepEqual(links('0664 1111111 oder 0699 2222222'), ['tel:06641111111', 'tel:06992222222']),
  'Datum, Uhrzeit, Jahre bleiben Text': () => assert.deepEqual(links('14.12.2026 um 10:00, 2024-2026, Raum 012'), []),
  'Zoom-Link wird Link, Ziffern darin keine Telefonnummer': () => assert.deepEqual(links('https://x.zoom.us/j/0698768263?pwd=Ab1. Tel 0664 1234567'), ['https://x.zoom.us/j/0698768263?pwd=Ab1', 'tel:06641234567']),
  'Editor-Ansicht ohne Links': () => assert.equal(JSON.stringify(RT.render('0664 1234567')).includes('"tag":"a"'), false),
};
let bad = 0;
for (const [name, fn] of Object.entries(tests)) { try { fn(); console.log('ok  ', name); } catch (e) { bad++; console.log('FAIL', name, '\n    ', e.message); } }
process.exit(bad ? 1 : 0);
