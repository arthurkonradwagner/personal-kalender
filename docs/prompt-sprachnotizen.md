# Bauplan: Sprachnotizen im Personal Kalender („Jawohl, Master“)

Geschrieben am 15.12.2026 aus Arthurs Sprachnachricht, danach sofort umgesetzt.

## Was Arthur will

Momente mit viel Energie und Ideen sollen nicht verloren gehen. Arthur spricht sie als **Sprachnotiz** ein und
bekommt sie **an dem Tag**, an dem er sie braucht (meist morgen), wieder vorgespielt, in seiner eigenen Stimme und mit
der Energie von heute. Das soll edel wirken (Matt-Gold/Silber, wie die Jarvis-Kugel), nicht wie ein Diktiergerät.

## Ablauf in der App (PC und Handy)

1. **Auslösen**: in der Jarvis-Kugel lange drücken (0,5 s) *oder* im Jarvis-Fenster auf „Sprachnotiz“ *oder* im
   Tagesfenster „Neue Sprachnotiz“.
2. Jarvis antwortet hörbar **„Jawohl, Master.“** (Sprachausgabe des Geräts, Deutsch).
3. **Piepton** (zwei kurze, helle Töne), ab da läuft die Aufnahme. Großes Aufnahmefenster: pulsierende Goldkugel nach
   Lautstärke, Uhr, mitlaufende Abschrift, Zieltag als Auswahl (Heute · Morgen · Übermorgen · Datum). Standard: **morgen**.
4. **Ende** auf drei Wegen, je nachdem was zuerst kommt:
   - Arthur sagt **„fertig“**, „Ende der Aufnahme“, „Aufnahme beenden“ o. ä. als letzte Worte (die Spracherkennung
     hört mit; das Schlusswort fliegt aus der Abschrift),
   - **6 Sekunden Stille**, nachdem schon gesprochen wurde,
   - Knopf **„Fertig“** (oder „Verwerfen“). Höchstens 10 Minuten.
5. Sagt er am Anfang „für heute / für übermorgen / für Freitag …“, wählt das den Tag (ohne Klick).
6. Gespeichert: Abschlusston, kurze Bestätigung „Gespeichert für Mittwoch, 16. Dezember“.

## Anzeige

- Tage mit Notizen tragen ein kleines goldenes Mikrofon (Woche/Tag im Tageskopf, Monat neben der Zahl).
- Klick öffnet das **Tagesfenster „Sprachnotizen“**: je Notiz eine Karte mit runder Gold-Play-Taste, Wellenform aus
  der Aufnahme (Fortschritt läuft darüber, Klick springt), Dauer, Uhrzeit, ausklappbarer Abschrift, Tag verschieben,
  Löschen. Text-Notizen ohne Ton (von Claude) bekommen „Vorlesen“ (Sprachausgabe).
- Beim ersten Öffnen des Tages: Hinweis „🎙 2 Sprachnotizen für heute“ zum Antippen.

## Daten und Sync

- **Liste** `voiceNotes` im bestehenden Kalender-Dokument (Firestore `users/{uid}`), wie Termine/To-dos mit `_u` und
  `_del` → zusammenführen über `Store.merge`, PC und Handy sind sofort gleich.
  Felder: `id, date (JJJJ-MM-TT), title, text, createdAt, source (app|claude|jarvis), audio: {mime, dur, size, peaks} | null`.
- **Ton** nicht ins Dokument (Grenze 1 MB): als Opus/AAC mit 32 kbit/s (≈ 240 KB je Minute) im Speicher des
  bestehenden Cloudflare-Workers `kalender-mcp` (KV, Schlüssel `stimme:<uid>:<id>`), Routen `PUT/GET/DELETE /stimme/<id>`,
  Anmeldung mit dem Firebase-ID-Token der App, nur das erlaubte Konto, höchstens 6 MB je Notiz.
  Begründung: Firebase Storage bräuchte den Blaze-Tarif und eine Konsolen-Freischaltung, der Worker läuft schon gratis.
- Auf dem Gerät liegt jede Aufnahme zusätzlich in IndexedDB (offline abspielbar; ohne Netz aufgenommen → wird
  nachgeladen, sobald wieder online).

## Connector (Claude-Chat und Jarvis)

- Neue Werkzeuge im MCP-Server, beide **nicht destruktiv** (in Claude auf „Immer erlauben“ stellbar):
  - `add_voice_note(text, datum?, titel?)` – Notiz an einen Tag (leer = morgen), Quelle „claude“.
  - `list_voice_notes(von?, bis?)` – Notizen mit Abschrift lesen.
- Ehrlich: Claude im Chat kann über einen Connector **keine Audiodatei** übergeben, nur Text. Diktiert Arthur in Claude
  per Spracheingabe, landet der Text als Notiz am Tag und die App kann sie **vorlesen**. Echte Aufnahme in eigener
  Stimme nur über den Jarvis-Knopf in der App.
- Jarvis (Kugel-Chat und Wealth) bekommt dieselben Werkzeuge: `sprachnotiz_anlegen`, `sprachnotizen_lesen`.
- Löschen nur in der App (kein Löschwerkzeug im Connector).

## Grenzen

- Abschrift nutzt die Spracherkennung des Browsers (Chrome/Edge/Safari). Wo es sie nicht gibt (z. B. Firefox), gibt es
  Aufnahme ohne Abschrift; das Ende kommt dann über Stille oder den Knopf.
- Am Handy muss das Mikrofon einmal erlaubt werden.
