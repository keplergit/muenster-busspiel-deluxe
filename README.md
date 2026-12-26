# Münster Kinderhaus Busspiel (2D & 3D)

Ein Busspiel für Kinder ab etwa 4 Jahren im Stil der **Stadtwerke Münster**, rund um den **Eimermacherweg** und **Kinderhaus** (Linien 16, 9, 15, 17, 8, 6, N81) sowie die **Ringlinien 33 & 34**.

## Starten (PC, Tablet & Handy im selben WLAN)

```bash
npm install
npm start
```

Der Server zeigt eine lokale Adresse (`http://localhost:5173`) und die **Tablet-Adresse (WLAN)** (z. B. `http://192.168.x.x:5173`) an.
Die WLAN-Adresse auf dem Tablet oder Handy (iPad / iPhone / Android) im Browser öffnen, hochkant oder quer. Über „Zum Home-Bildschirm hinzufügen“ startet das Spiel wie eine App im Vollbild.
Das Spiel lädt nichts aus dem Internet nach.

## So wird gespielt
1. Im **Depot** Bus, Linie und Farbe antippen, dann auf den großen grünen Knopf.
2. **GAS** gedrückt halten. Der Bus bremst an Haltestellen und roten Ampeln von selbst und hält genau an der richtigen Stelle.
3. Den gelben **Türknopf** antippen: Leute steigen aus und ein, danach gibt es einen Stern.
4. Alle 5 Sterne steckt ein neuer Bus im Geschenk (Regenbogen, Marienkäfer, Dino, Biene, Weltraum).

Eine Hand zeigt immer, was als Nächstes dran ist. Lesen ist nicht nötig, und verlieren kann man nicht.

## Was es alles gibt
- **Drei Bilderwelten**, jederzeit mit einem Tipp umschaltbar, im Depot und während der Fahrt: **Bilderbuch** (gemalte Häuser und Himmel, Tuschelinien), **echt** (Ziegel, Asphalt, glänzender Lack) und **Schneewelt**. Der Knopf zeigt immer das Bild der Welt, in die er führt.
- **Schneewelt:** verschneite Dächer, Bäume und Straßen, Schneemänner, Tannen und Lichterketten, die abends leuchten, Leute mit Mütze und Schal, und statt des Müllautos kommt der **Schneepflug**. Aus dem Regenknopf wird ein Schneeflocken-Knopf.
- **2D und 3D**, jederzeit umschaltbar. Bus, Linie, Position und Fahrgäste bleiben erhalten.
- **3D-Kameras:** von hinten, von der Seite und vom Fahrersitz (dort auch mit Blick nach rechts zur Tür).
- **Echte Linien:** alle Haltestellen der Linien 16, 9, 15, 17, 8, 6, N81, 33 und 34 in der Reihenfolge aus dem Fahrplan der Stadtwerke Münster, auch dort, wo Hin- und Rückweg verschiedene Haltestellen haben. Die Ringlinien fahren am Ende einfach noch eine Runde.
- **Strecke:** gerade oder als echte Strecke mit Kurven und Stadtplan. Die Richtungen von Haltestelle zu Haltestelle stimmen, die Entfernungen sind verkürzt.
- **Busse:** E-Bus, Gelenkbus und Solo-Bus, dazu **Waschstraße** und **Ladestation**.
- **Räder-Werkstatt:** 6 Reifen und 8 Felgen zum Aussuchen. Im Depot auf den Rad-Knopf oder direkt auf ein Rad des Busses tippen.
- **Cockpit:** Gas, Bremse, Türen, Lenkrad, Hupe, Blinker, Licht, Abend, Regen mit Scheibenwischer, Ansagen, Wenden mit Pause (ein Tipp ins Bild blättert die Pause weiter).
- **Unterwegs:** Zebrastreifen mit Ampel und Enten, Radfahrer, Polizei, Feuerwehr, Rettungswagen, Müllauto.

## Für Eltern
Haus-Knopf und Wenden-Knopf wollen zweimal gedrückt werden, damit die Fahrt nicht aus Versehen endet.
Das **Zahnrad etwa eine Sekunde gedrückt halten**. Dort gibt es Haltehilfe, langsames Fahren (30 statt 50 km/h), Stimme, Geräusche, Bilderbuch-Stil, Schneewelt, echte Strecke, Vollbild und das Zurücksetzen der Sterne.
Sterne und Einstellungen werden nur auf dem Gerät gespeichert.

## Für Entwickler
```bash
npm test        # Fahrlogik testen
npm run build   # statische Version in dist/ (z. B. für Vercel)
```

- `src/sim.js`, `state.js`, `track.js`, `traffic.js`: Fahrlogik ohne Grafik, in Metern und Sekunden
- `src/renderer2d.js`, `topdown2d.js`, `*2d.js`: 2D-Ansichten
- `src/renderer3d.js`, `world3d.js`, `*3d.js`: 3D-Ansicht (three.js, wird erst bei Bedarf geladen)
- `src/framing.js`: Kamera-Abstand, damit der Bus auf jedem Bildschirm ganz zu sehen ist
- `src/wheels.js`, `wheels3d.js`: Reifen und Felgen
- `src/main.js`: Knöpfe, Anzeigen, Ton und Spielablauf
- `src/visualStyle.js`: alle Farben und Lichtwerte der drei Bilderwelten
- `src/materials3d.js`, `winter3d.js`: Schnee auf den 3D-Flächen; Schneemänner, Tannen, Lichterketten und Schneewälle
- `src/assets.js`: lädt die gemalten Bilder; solange eins fehlt, wird eine gezeichnete Fassung gezeigt
- `src/voiceLines.js`: was wann gesagt wird; `voiceQueue.js`: Reihenfolge, damit nie zwei Sätze gleichzeitig laufen

### Fahrplan
`src/routeData.js` entsteht aus den offiziellen Fahrplandaten (GTFS), derzeit Version 1.48, gültig vom 18.11.2026 bis 21.03.2027. Nach einem Fahrplanwechsel die Datei „GTFS Open Data“ von [stadtwerke-muenster.de](https://www.stadtwerke-muenster.de/unterwegs/fahrplan/fahrplaene-zum-herunterladen) laden, dann

```bash
pip install numpy
python scripts/process_gtfs.py feed.zip              # Haltestellen beider Richtungen und Streckenverlauf
python scripts/synthesize_voices.py --only-missing   # Ansagen für neue Haltestellen
npm test
```

Welche Variante einer Linie das Spiel fährt (erste und letzte Haltestelle), steht oben in `process_gtfs.py`. Namen und Farben der Linien stehen in `src/routes.js`.

### Stimme
Alle Sätze sind fertige Aufnahmen in `public/audio/voice/`. Die Stimme des Geräts wird nie benutzt.
Die Haltestellen kommen aus `src/routeData.js`. Einen neuen Satz in `scripts/synthesize_voices.py` ergänzen, dann

```bash
pip install edge-tts
python scripts/synthesize_voices.py --only-missing   # nimmt nur Neues und Geändertes auf
npm test                                             # prüft, ob jeder Satz seine Aufnahme hat
```

Das braucht einmalig Internet, das Spiel selbst nicht.

### Geräusche
Martinshorn, Hupe, Türen, Motor, Regen, Enten, Waschstraße und so weiter sind echte Aufnahmen in `public/audio/sfx/` (das sanfte Zischen beim Türschließen und das Bürstenrauschen erzeugt das Skript selbst), Lautstärken und Schleifen stehen in `src/sounds.js`. Geräusche werden nie gesprochen (kein „Tatütata“), ein Test achtet darauf. Nur der Elektromotor, das Rollen der Reifen und die kleinen Töne der Knöpfe entstehen im Browser.
Die Originale liegen in `art/sounds/`. So werden daraus die fertigen Dateien:

```bash
pip install numpy soundfile av
python scripts/process_sounds.py
```

### Bilder
Die Originale liegen in `art/source/`. `scripts/process_assets.py` macht daraus alles in `public/assets/` und `src/wimmelData.js`: Ränder nahtlos, Häuser freigestellt, erleuchtete Fenster für den Abend, kleine WebP-Dateien.

```bash
pip install pillow numpy
python scripts/process_assets.py
python scripts/winter_assets.py   # danach: legt Schnee auf die Bilderbuch-Bilder (snow-*.webp)
```

`art/`, `blender/`, `scripts/` und `test/` gehören nicht zum fertigen Spiel und werden von `npm run build` nicht mitkopiert. In `blender/legacy/` liegen die früheren Blender-Busse, das Spiel benutzt sie nicht mehr.

## Quellen
- Fahrplandaten: [Stadtwerke Münster GmbH](https://www.stadtwerke-muenster.de/unterwegs/fahrplan/fahrplaene-zum-herunterladen), GTFS Open Data. Haltestellen und Reihenfolge sind unverändert, der Streckenverlauf ist für das Spiel vereinfacht. Weitergabe nur kostenlos und mit Nennung der Quelle.
- 3D: [three.js](https://threejs.org) (MIT-Lizenz, liegt dem Spiel bei)
- Stimme: mit `edge-tts` erzeugte Aufnahmen (Microsoft-Stimme). Vor einer Veröffentlichung die Nutzungsbedingungen prüfen.
- Geräusche: [BigSoundBank.com](https://bigsoundbank.com) von Joseph Sardin (CC0, die Dateinamen in `art/sounds/` sind die Nummern dort)
- Enten: „Anas platyrhynchos – Mallard XC62258“ von Jonathon Jongsma, [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Anas_platyrhynchos_-_Mallard_XC62258.mp3) / xeno-canto, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/), gekürzt und in der Lautstärke angepasst; `quack.mp3` steht unter derselben Lizenz
- Gemalte Bilder in `art/source/`: mit einem KI-Bildgenerator erstellt
- Privates Projekt, keine Verbindung zu den Stadtwerken Münster
