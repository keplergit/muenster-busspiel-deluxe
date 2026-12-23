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
- **2D und 3D**, jederzeit umschaltbar. Bus, Linie, Position und Fahrgäste bleiben erhalten.
- **3D-Kameras:** von hinten, von der Seite und vom Fahrersitz (dort auch mit Blick nach rechts zur Tür).
- **Strecke:** gerade oder als echte Strecke mit Kurven und Stadtplan.
- **Busse:** E-Bus, Gelenkbus und Solo-Bus, dazu **Waschstraße** und **Ladestation**.
- **Räder-Werkstatt:** 6 Reifen und 8 Felgen zum Aussuchen. Im Depot auf den Rad-Knopf oder direkt auf ein Rad des Busses tippen.
- **Cockpit:** Gas, Bremse, Türen, Lenkrad, Hupe, Blinker, Licht, Abend, Regen mit Scheibenwischer, Ansagen, Wenden mit Pause.
- **Unterwegs:** Zebrastreifen mit Ampel und Enten, Radfahrer, Polizei, Feuerwehr, Rettungswagen, Müllauto.

## Für Eltern
Das **Zahnrad etwa eine Sekunde gedrückt halten**. Dort gibt es Haltehilfe, langsames Fahren (30 statt 50 km/h), Stimme, Geräusche, echte Strecke, Vollbild und das Zurücksetzen der Sterne.
Sterne und Einstellungen werden nur auf dem Gerät gespeichert.

## Eigene 3D-Busse aus Blender
1. `blender/build_muenster_bus.py` in Blender im Tab **Scripting** öffnen und ausführen (oder: `blender --background --python blender/build_muenster_bus.py`).
2. Das Skript exportiert `public/models/bus-ebus.glb`.
3. Auch `bus-gelenk.glb` und `bus-solo.glb` sind möglich. Die 3D-Ansicht lädt sie automatisch und passt die Länge an.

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
