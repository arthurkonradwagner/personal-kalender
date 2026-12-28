# Personal Kalender – Hinweise für Claude

- Reine statische PWA ohne Build: `index.html`, `css/`, `js/` (je Datei ein Modul als IIFE, z. B. `const Jarvis = (() => { … })()`).
  Neue Dateien in `index.html` einbinden und in `sw.js` (`SHELL`) eintragen; bei jeder Änderung `VERSION` in `sw.js` erhöhen.
- Daten: ein Firestore-Dokument `users/{uid}` (Feld `data` = JSON). Jeder Eintrag trägt `_u` (Änderungszeit), Löschen über
  `_del["<sammlung>:<id>"]`; zusammenführen nur über `Store.merge`/`mergeRemote`, nie überschreiben.
- Sicherheitsregel (Arthur): bestehende Termine und To-dos nie in Tests ändern, abhaken oder löschen; Tests nur mit einem
  eigenen Probe-Eintrag, der genau per ID wieder entfernt wird.
- Jarvis-Kugel `js/jarvis.js`: spricht mit `window.JARVIS_URL` (Worker `kalender-mcp/` im Repo wealth, Route `/jarvis`,
  Vertrag `{messages}` → `{text, changed}`). Kalender-Logik für Claude und Jarvis liegt im Repo wealth
  (`src/modules/calendar/`), nicht hier.
- Sprachnotizen `js/voice.js` (Bauplan `docs/prompt-sprachnotizen.md`): Liste `voiceNotes` im Dokument (synct wie
  Termine), Ton im Worker unter `/stimme/<id>` (Adresse aus `JARVIS_URL` ohne `/jarvis`) plus IndexedDB `pk-stimme`.
  Auslösen: Jarvis-Kugel lange drücken, „Sprachnotiz“ im Jarvis-Fenster oder Tagesfenster.
- Projekt-Dateien `js/files.js` + `css/files.css` (Bauplan `docs/prompt-projekt-dateien.md`): im Projekt nur `files`
  (Metadaten), Inhalt im Worker unter `/datei/<id>` (Vorschau `<id>-t`, KV, höchstens 25 MB), auf dem Gerät Cache `pk-dateien`
  (wird in `sw.js` beim Aufräumen ausgelassen).
- Tests: `node tests/<datei>.test.js` (alle in `tests/`).
- graphify: `graphify extract . --code-only` baut `graphify-out/` (nicht im Repo). Wegen der IIFE-Module kennt der Graph
  nur die Modul-Objekte (`graphify outline js/<datei>.js`); innere Funktionen mit `grep -n` suchen.
