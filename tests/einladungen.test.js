// Einladungen aus Google/Outlook: Beitritts-Link, Organisator, Teilnehmer; abgesagte fallen weg.
// Start: node tests/einladungen.test.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const src = ['util', 'ics'].map((f) => fs.readFileSync(path.join(__dirname, '../js', f + '.js'), 'utf8').replace("'use strict';", '')).join('\n');
const { ICS } = new Function('window', 'document', src + '\nreturn { ICS };')({ addEventListener() {} }, {});

const feed = (...evs) => ['BEGIN:VCALENDAR', 'X-WR-CALNAME:arthur@example.com', ...evs.flat(), 'END:VCALENDAR'].join('\r\n');
const ev = (uid, extra) => ['BEGIN:VEVENT', 'UID:' + uid, 'DTSTART:20261216T150000Z', 'DTEND:20261216T163000Z', 'SUMMARY:Meeting mit Studierenden', ...extra, 'END:VEVENT'];

const out = ICS.importText(feed(
  ev('meet', ['X-GOOGLE-CONFERENCE:https://meet.google.com/abc-defg-hij',
    'ORGANIZER;CN=Christoph Kogler:mailto:kogler@boku.ac.at',
    'ATTENDEE;CN=Christoph Kogler;PARTSTAT=ACCEPTED:mailto:kogler@boku.ac.at',
    'ATTENDEE;CN=Arthur Wagner;PARTSTAT=ACCEPTED:mailto:arthur@example.com',
    'ATTENDEE;CN="Devid Platzgummer";PARTSTAT=NEEDS-ACTION:mailto:devid@x.at',
    'DESCRIPTION:Hallo\\n\\n-::~:~::~:~:~:~::~:~::-\\nPlease do not edit this section.\\n-::~:~::~:~::-']),
  ev('zoom', ['LOCATION:https://boku.zoom.us/j/123456789?pwd=xyz', 'DESCRIPTION:Meeting-ID: 123 456 789\\nKenncode: 42']),
  ev('nein', ['ATTENDEE;CN=Arthur;PARTSTAT=DECLINED:mailto:arthur@example.com'])), 'g');

const by = (t) => out.find((e) => e.uid === t);
assert.equal(out.length, 2, 'abgesagte Einladung fällt weg');
assert.equal(by('meet').notes, 'Beitreten: https://meet.google.com/abc-defg-hij\n\nHallo\n\nOrganisator: Christoph Kogler\nTeilnehmer: Arthur Wagner, Devid Platzgummer');
assert.equal(by('zoom').notes, 'Beitreten: https://boku.zoom.us/j/123456789?pwd=xyz\n\nMeeting-ID: 123 456 789\nKenncode: 42');
console.log('einladungen: ok');
