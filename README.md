# Pubquiz

Web-App für ein Pubquiz mit Beamer, Team-Handys und Quizmaster-Steuerung.

- `#/host` – Quizmaster: Fragenkatalog (Excel-Vorlage) laden, Fragen einzeln freigeben, Runde schließen, Freitext bewerten, Rangliste zeigen
- `#/beamer?code=XXXX` – Beamer-Ansicht (wird aus der Steuerung geöffnet)
- `#/play?code=XXXX` – Team-Gerät (per QR-Code)
- `#/korrektur?code=XXXX&key=…` – Korrektur-Helfer: sieht alle Antworten und Lösungen, bewertet Freitexte, korrigiert Punkte (auch bei automatisch gewerteten Fragen) und vergibt Bonuspunkte. Den Link (mit QR-Code) gibt es in der Steuerung unter »👥 Korrektur-Zugang«; er läuft über einen eigenen geheimen Kanal, den die Teams nicht kennen, und lässt sich dort jederzeit erneuern.

Fragetypen: ABCD, Freitext, Schieberegler, Reihenfolge, Zuordnen. Medien: Bild, Audio, Video.

## Technik

Statische Vite/React-Seite. Die Live-Verbindung läuft über Supabase Realtime (Broadcast), der Spielstand liegt im Browser des Quizmasters (und in dessen localStorage).

```
cp .env.example .env   # VITE_SUPABASE_URL und VITE_SUPABASE_ANON_KEY eintragen
npm install
npm run dev
```

Ohne Supabase-Daten läuft die App im Offline-Modus: Steuerung, Beamer und Teams funktionieren dann nur in Tabs desselben Browsers (zum Ausprobieren).

## Medien

Bilder, Songs und Videos liegen **nicht** im Repo, sondern privat im Supabase-Storage-Bucket `quiz-media`. Der Quizmaster meldet sich in der Steuerung an (`#/host`, Bereich »Medien«) und lädt die Dateien dort hoch, mit genau dem Dateinamen aus der Excel-Spalte »Mediendatei«. Während des Quiz erzeugt die Steuerung signierte Links (24 h gültig, alle 6 h erneuert) und schickt sie an Beamer und Teams, jeweils erst wenn die Frage freigegeben ist.

Optional gibt es die Spalte »Lösungsmedium«: ein zweites Bild (oder Audio/Video), das bei der Auflösung neben dem Fragebild erscheint.

## Mehrere Antworten

- ABCD: Mehrere Buchstaben in »Lösung« (z. B. »A, C«) erlauben Mehrfachauswahl. Punkte: richtige minus falsche Kreuze, anteilig, nie unter 0.
- Freitext: »Anzahl Antworten« > 1 gibt den Teams so viele Eingabefelder. In »Lösung« trennt `;` die richtigen Antworten und `/` die Schreibweisen. Vorschlag: anteilige Punkte je verschiedener richtiger Antwort, der Quizmaster bewertet in Schritten.

## Auflösung

Nach dem Schließen einer Runde zeigt der Beamer in der Auflösung jede Frage zunächst ohne Lösung. Erst mit »💡 Lösung zeigen« erscheinen Lösung, Lösungsmedium und Punkte auf Beamer und Handys. »Nächste Frage« geht weiter, ohne die Lösung automatisch aufzudecken.

Einrichtung (einmalig): `supabase/media.sql` im SQL Editor ausführen, unter Authentication die Registrierung neuer Nutzer abschalten und einen Quizmaster-Nutzer (E-Mail + Passwort) anlegen.

In `public/media/` liegen nur die selbst erstellten Dateien des Demo-Quiz.
