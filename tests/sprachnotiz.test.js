// Sprachnotizen: Schlusswort, gesprochener Zieltag, Titel, Wellenform. Start: node tests/sprachnotiz.test.js
const fs = require('fs'), path = require('path'), assert = require('assert');
global.window = {}; global.U = {};
const { VoiceText: V } = new Function(fs.readFileSync(path.join(__dirname, '../js/voice.js'), 'utf8').replace("'use strict';", '') + '\nreturn { VoiceText };')();
const tue = new Date(2026, 11, 15); // Dienstag
const tests = {
  'fertig am Ende beendet': () => assert.equal(V.endsWithStop('Ruf Huber an und frag nach dem Termin. Fertig'), true),
  'Ende der Aufnahme beendet': () => assert.equal(V.endsWithStop('… dann den Preis nennen, Ende der Aufnahme.'), true),
  'so ich bin jetzt fertig wird entfernt': () => assert.equal(V.stripStop('Preis zuerst nennen. So, ich bin jetzt fertig.'), 'Preis zuerst nennen'),
  'fertig mitten im Satz beendet nicht': () => assert.equal(V.endsWithStop('bis Freitag fertig machen und dann anrufen'), false),
  'für morgen am Anfang': () => assert.deepEqual(V.spokenDay('Für morgen: alle Kunden anrufen', tue), { offset: 1, rest: 'Alle Kunden anrufen' }),
  'okay Jarvis für Freitag': () => assert.equal(V.spokenDay('Okay Jarvis, für Freitag. Angebot schicken', tue).offset, 3),
  'Wochentag heute = nächste Woche': () => assert.equal(V.spokenDay('für Dienstag Sport', tue).offset, 7),
  'übermorgen': () => assert.equal(V.spokenDay('Notiz für übermorgen: Bank', tue).offset, 2),
  'ohne Tag nichts geändert': () => assert.deepEqual(V.spokenDay('Morgen wird super', tue), { offset: null, rest: 'Morgen wird super' }),
  'Titel kurz bleibt': () => assert.equal(V.title('Kunden anrufen.', 'x'), 'Kunden anrufen'),
  'Titel lang wird gekürzt': () => assert.ok(V.title('Zuerst den Nutzen zeigen, dann den Preis, dann sofort einen Termin vereinbaren', 'x').endsWith(' …')),
  'leerer Titel = Ersatz': () => assert.equal(V.title('', 'Sprachnotiz 21:00'), 'Sprachnotiz 21:00'),
  'Wellenform 0–9, höchstens 56': () => { const p = V.peaks(Array.from({ length: 300 }, (_, i) => Math.abs(Math.sin(i / 9)))); assert.ok(p.length <= 56 && /^[0-9]+$/.test(p) && p.includes('9')); },
};
let bad = 0;
for (const [name, fn] of Object.entries(tests)) { try { fn(); console.log('ok  ', name); } catch (e) { bad++; console.log('FAIL', name, '\n    ', e.message); } }
process.exit(bad ? 1 : 0);
