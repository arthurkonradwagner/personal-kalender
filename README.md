# Persönlicher Kalender

Doppelklick auf **index.html** öffnet den Kalender im Browser (Chrome, Edge oder Firefox). Es braucht kein Internet und keinen Server.

## Was er kann
- **Ansichten:** Tag, Woche, Monat, Jahr und Liste, dazu ein Mini-Kalender links
- **Termine:** anlegen per Klick oder durch Ziehen im Raster, per Drag & Drop verschieben, unten an der Kante länger ziehen
- **Wiederholungen:** täglich, wöchentlich, an Werktagen, monatlich (z. B. „jeden letzten Freitag“), jährlich oder benutzerdefiniert, mit Enddatum oder Anzahl. Beim Ändern fragt er: nur dieser, dieser und folgende, oder alle
- **Farben:** jeder Kalender hat eine Farbe, jeder einzelne Termin kann eine eigene bekommen (16 Farben oder frei wählbar)
- **Unterkalender:** „Main“ und „Geburtstage“ sind schon da, mit **+** legst du weitere an. Haken setzen oder entfernen blendet sie ein und aus. Im Geburtstagskalender wiederholen sich Einträge jährlich und zeigen das Alter an, wenn du das Geburtsjahr einträgst
- **Feiertage:** gesetzliche Feiertage in Deutschland, je nach Bundesland (Einstellungen)
- **Erinnerungen:** Hinweis mit Ton, solange der Kalender im Browser offen ist
- **Aufgaben rechts:** Tabs Heute, Geplant, Alle, Erledigt, eigene Listen mit Farben, Priorität, Unteraufgaben, Notizen. Schnelleingabe versteht z. B. `Zahnarzt anrufen morgen 14:00 !1 #Privat`
- **Jarvis-Kugel:** unten rechts schwebt die schwarze Jarvis-Kugel mit Goldrand (wie in Wealth). Klick öffnet einen kleinen Chat: „Morgen 14 Uhr Zahnarzt“, „Was steht diese Woche an?“. Jarvis trägt über seinen eigenen Server ein (Adresse in `js/firebase-config.js`, überschreibbar unter ⚙ Einstellungen → „Adresse von Jarvis“), ändert oder löscht Bestehendes nur auf ausdrücklichen Wunsch. Ziehen verschiebt die Kugel, das Mikrofon diktiert.
- **KI-Eingabe:** Mit einem eigenen Claude- oder Gemini-Schlüssel (⚙ Einstellungen → „KI für Aufgaben“) kannst du ganz frei eintippen, z. B. „Freitag nach der Arbeit Geschenk für Mama kaufen und Dienstag 14 Uhr Zahnarzt“. Die KI legt daraus Aufgaben und Termine am richtigen Tag an. Ohne Schlüssel oder ohne Internet greift die normale Erkennung.
- **Tagesfortschritt:** der Ring oben rechts zeigt, wie viel Prozent von heute erledigt sind (Aufgaben von heute und vergangene Termine von heute)
- **Suche, Hell/Dunkel, Rückgängig (Strg+Z)** und Tastenkürzel (Taste **?**)
- **Import/Export:** .ics-Dateien aus Google oder Proton importieren, alles als .ics exportieren, Sicherung als .json

## Handy und Sync
Online gestellt läuft der Kalender als App auf dem Handy: Seite im Browser öffnen, dann „Zum Startbildschirm hinzufügen“ (iPhone: Safari → Teilen; Android: Chrome → Menü ⋮ → App installieren). Nach dem Anmelden werden Termine und Aufgaben über Firebase zwischen allen Geräten abgeglichen. Offline geht alles weiter und wird nachgeholt, sobald wieder Internet da ist.

Am Handy: nach links oder rechts wischen blättert zur nächsten Woche (bzw. Tag oder Monat), die neue Woche gleitet dabei mit herein. Einen neuen Termin legst du an, indem du kurz länger auf die gewünschte Uhrzeit drückst (danach ziehen = Dauer). Kurz auf einen Termin tippen zeigt ihn an; ein Termin lässt sich nach langem Druck verschieben. Kurz auf einen Tag in der Monatsansicht tippen öffnet die Tagesansicht.

Die Zugangsdaten für Firebase stehen in `js/firebase-config.js`. Steht dort `null`, läuft der Kalender nur lokal im Browser. Die Sicherheitsregeln für die Datenbank liegen in `firestore.rules`.

## Wichtig zu den Daten (ohne Sync)
Alles wird im Speicher des Browsers abgelegt, mit dem du die Datei öffnest. Öffne den Kalender also immer mit demselben Browser, und lösche dort nicht die Website-Daten. Unter ⚙ Einstellungen → „Sicherung speichern“ kannst du jederzeit eine Sicherungsdatei anlegen.

## Dateien
- `index.html` Startseite
- `css/style.css` Gestaltung
- `js/` Programmlogik (Ansichten, Aufgaben, Wiederholungen, Feiertage, Import/Export)

## Projekte
Oben in der Aufgabenleiste öffnet der silberne Reiter „◆ Projekte“ die Liste großer Vorhaben ohne festen Tag. Jedes Projekt hat einen Zeitraum mit Start und Ende (die Schnellwahl Monat/Jahr setzt beides, „Irgendwann“ lässt ihn offen), Schritte mit Fortschrittsbalken, Notizen und eine Farbe. Der Filter „Diesen Monat“ zeigt alle Projekte, die den laufenden Monat berühren.

Projekte erscheinen im Kalender als Band: in der Monatsansicht oben über alle Tage des Monats, in Woche und Tag als schmale Zeile über dem Raster (mit Klick auf „◆“ einklappbar, ganz ausschalten unter ⚙ Einstellungen → „Projekte im Kalender zeigen“). Klick auf einen Balken öffnet das Projekt.

Aufgaben können einem Projekt dienen: in der Aufgabe „Projekt“ wählen, in der Schnelleingabe `@Projektname` schreiben, oder die KI ordnet sie zu. Solche Aufgaben tragen ein kleines ◆ in Projektfarbe, das Projekt-Fenster zeigt sie unter „Aufgaben“.

Projekte kommen auf Wunsch auch aus einer verbundenen App (z. B. Wealth): sie tragen „aus Wealth“, und mit der Adresse unter ⚙ Einstellungen → „Adresse von Wealth“ erscheint der Link „In Wealth öffnen“. Änderungen auf beiden Seiten werden abgeglichen, der neuere Stand gewinnt. Alles wird wie sonst zwischen den Geräten abgeglichen.

## BOKU-Stundenplan und andere Kalender-Abos
Unter ⚙ Einstellungen → „Kalender-Abos“ fügst du einen iCal-Link ein (z. B. aus BOKUonline). Die Termine erscheinen als eigener, schreibgeschützter Kalender und werden alle 30 Minuten neu geladen. Weil viele Uni-Server keinen direkten Abruf aus dem Browser erlauben, holt der Kalender den Link notfalls über einen öffentlichen Vermittler (corsproxy.io bzw. allorigins.win).
