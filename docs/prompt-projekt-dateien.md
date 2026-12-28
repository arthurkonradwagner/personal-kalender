# Bauplan: Dateien in Projekten (Bilder, Videos, Pläne)

Geschrieben am 28.12.2026 aus Arthurs Wunsch, danach sofort umgesetzt.

## Prompt

> Baue in den Personal Kalender (statische PWA, Vanilla JS, `js/projects.js`) Datei-Anhänge für **Projekte** ein.
>
> **Ziel:** Zu jedem Projekt (auch monatsübergreifend oder ohne Zeitraum) lassen sich Bilder, Videos, PDFs/Pläne und
> beliebige andere Dateien anhängen. Sie erscheinen auf PC und Handy gleich.
>
> **Im Projektfenster** gibt es den Abschnitt **„Dateien“**: eine Reihe Vorschaubilder (bis 6), Knopf „＋ Dateien“
> (am Handy auch Kamera/Fotomediathek) und „Alle ansehen (n)“. Am PC lassen sich Dateien auch hineinziehen.
> Die Projektkarte in der Übersicht zeigt dezent „📎 n“.
>
> **Galerie** („Alle ansehen“): großes Fenster, am Handy ganzer Bildschirm. Raster aus quadratischen Kacheln:
> Bilder als Vorschau, Videos mit Standbild und Play-Zeichen und Dauer, PDFs und andere Dateien als matte Kachel mit
> Endung (PDF, DWG, …) und Namen. Oben Zähler und „＋ Dateien“, Ablegen per Ziehen.
>
> **Großansicht** (Klick auf eine Kachel): schwarze Bühne über allem, Bild bzw. Video groß und mittig, Name und Größe
> unten, Pfeile links/rechts (Tastatur ← → und Wischen am Handy), Esc / ✕ schließt. Videos spielen mit
> Bedienleiste. PDFs werden im Fenster angezeigt; andere Dateien zeigen „Herunterladen“. In der Leiste: Herunterladen,
> Löschen (mit Rückfrage).
>
> **Design:** matt-schwarz mit Silber, kein Glanz; im Stil „Matt Gold“ goldene statt silberne Akzente. Ruhige
> Übergänge (Einblenden, leichtes Skalieren), `prefers-reduced-motion` beachten. Tasten erreichbar, `alt`/`aria-label`.
>
> **Speicher:** Dateien **nie** ins Firestore-Dokument `users/{uid}` (Grenze ~1 MB, sonst bricht der ganze Sync) und
> nie ins öffentliche Repo. Im Projekt steht nur eine kleine Liste `files: [{id, name, mime, size, w, h, dur, thumb, addedAt}]`.
> Der Inhalt liegt im bestehenden Cloudflare-Worker `kalender-mcp` (Repo wealth) wie die Sprachnotizen:
> neue Route `PUT/GET/DELETE /datei/<id>`, KV-Schlüssel `datei:<uid>:<id>`, Anmeldung mit dem Firebase-ID-Token,
> nur das Konto aus `ERLAUBTE_EMAIL`, höchstens 25 MB je Datei (Grenze eines KV-Werts), Bremse 300 Uploads je Tag.
> Bilder werden vor dem Hochladen auf höchstens 2560 px verkleinert (WebP/JPEG, spart Platz); zu jedem Bild und Video
> gibt es eine kleine Vorschau (`<id>-t`, ~400 px). Auf dem Gerät bleiben geladene Dateien im Cache `pk-dateien`
> (schnell, offline ansehbar).
>
> **Löschen:** einzelne Datei → sofort auch im Worker; ganzes Projekt → Dateien erst nach Ablauf von „Rückgängig“.
>
> **Grenzen ehrlich nennen:** Gratis-KV hat 1 GB Gesamtspeicher und 1000 Schreibvorgänge am Tag. Reicht das nicht
> (viele Videos), ist Cloudflare R2 (10 GB gratis, braucht aber ein hinterlegtes Zahlungsmittel) der nächste Schritt –
> das entscheidet Arthur.
>
> **Abschluss:** Tests (`node tests/…`), Prüfung im Browser am PC und Handy in beiden Stilen, `sw.js` VERSION erhöhen,
> Worker hochladen, live stellen.

## Warum dieser Speicher

- Firebase Storage verlangt inzwischen den Blaze-Tarif mit Zahlungsmittel → Arthurs Entscheidung, nicht nötig.
- Der Worker läuft schon gratis, kennt die Anmeldung und speichert bereits die Sprachnotizen. Kein Klick für Arthur.
