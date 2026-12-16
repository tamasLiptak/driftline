# Kurogane Pass dichter, Grafik realistischer – Design

Datum: 2026-12-16. Markierungen: **[Nutzer]** = vom Nutzer entschieden, **[Vorschlag]** = mein Vorschlag, dem der Nutzer nicht widersprochen hat, **[Builder]** = bewusst dem Bauenden überlassen.

## Absicht und Warum

Der Nutzer sagt: Auf dem Touge-Pass (Kurogane Pass) spürt man die Geschwindigkeit nicht, weil die Strecke zu offen ist. Der Pass soll viel dichter werden, das Spiel soll insgesamt realistischer aussehen. Vorbild ist der Look moderner Open-World-Rennspiele (Forza Horizon 6, GTA 6): Straßenrand voller Details, die nah am Auto vorbeifliegen, weiches Licht, Bloom, Kino-Farbstimmung.

Befund heute (vor der Änderung):

- Straße 10–12 m breit (`trackDefs.js`, `KUROGANE.width = 10`, Kurven `w: 11–12.5`), dazu `runoff: 3.5` m Rasen pro Seite: rund 19 m offene Fläche. Ein echter japanischer Pass ist 6–8 m breit.
- Bäume stehen frühestens 6.5 m hinter der Straßenkante (`scenery.js`, `clear(x, z, 6.5)`), direkt am Rand steht nichts außer Leitplanke und alle 50 m eine Laterne.
- Bergseite: glatte Terrainfläche mit Felstextur. Talseite: Leitplanke und Himmel.
- Keine Nachbearbeitung (kein Bloom, keine Farbstimmung, keine Umgebungsverdeckung). `main.js` rendert direkt mit `renderer.render`, ACES-Tonemapping, MSAA über `antialias: true`.
- Die Welt wird immer mit `quality: 'medium'` gebaut (`main.js`), im Menü gibt es noch keine Grafik-Einstellung („Graphics and sound settings come later.“).

## Ziele

1. **Schmale Straße auf dem Pass [Nutzer, Variante B].** Fahrbahn etwa 8 m auf Geraden und schnellen Kurven, Kehren bleiben breiter (etwa 11–12 m), damit Drift durch die Kehren möglich bleibt. Rasen-Auslauf fällt weg: nur noch ein schmales Bankett (etwa 0.5–1 m), dann Rinne, Fels oder Leitplanke. Wenn die Balance bei 8 m nicht hält, darf die Fahrbahn außerhalb der Kehren auf **höchstens 9 m** wachsen [Nutzer]; reicht das nicht, werden einzelne Kurven umgebaut (Radius, Lage), nicht breiter gemacht.
1b. **Längerer Pass, etwa 5 km [Nutzer].** Heute 2.95 km (etwa 1:52 min). Neu etwa 5 km, etwa 3 min Fahrt, 7–8 Kehren statt 4, Start höher am Berg, unten weiter Dorf und Reisfelder. Die Streckenführung wird dafür neu angelegt (`KUROGANE.corners`, `start`, `finish`, `runout`, `checkpoints`), die Id `kurogane-pass` bleibt.
2. **Dichter Straßenrand auf dem Pass.** Dinge, die nah und regelmäßig am Auto vorbeiziehen, damit Tempo spürbar wird:
   - Bergseite: echte Felsanschnitte mit Relief (nicht nur Textur), Abschnitte mit Stützmauer oder Spritzbeton, Betonrinne am Fahrbahnrand, Unterholz (Farne, Bambus, Büsche), Baumstämme 1.5–3 m hinter der Kante.
   - Talseite: Leitplanke bleibt, Leitpfosten mit Reflektoren alle 10–15 m, Richtungstafeln (Chevrons) in den Kehren, Kurven-Warnschilder, Kilometertafeln, Strommasten mit durchhängenden Leitungen, überhängende Äste.
   - Wald bis an den Rand, wo das Gelände es erlaubt; dichte nahe Baumreihe plus ferne Waldkulisse.
   - Fahrbahn: geflickter, rissiger Asphalt, abgefahrene Mittellinie, Reifenspuren.
   - Blick ins Tal: gestaffelte Bergrücken, Nebel im Tal, Lichter des Dorfs unten (Dämmerung).
3. **Grafik-Effekte für alle Strecken [Nutzer].** Bloom, Kino-Farbstimmung (pro Stimmung day/afternoon/dusk), Umgebungsverdeckung (Schatten in Ecken, unter Büschen), leichte Tempo-Unschärfe am Bildrand bei hoher Geschwindigkeit und Boost. Gilt für Redline Circuit, Kurogane Pass, Proving Ground und den Showroom im Menü.
4. **Grafik-Stufe in den Einstellungen [Vorschlag].** Niedrig / Mittel / Hoch im Settings-Menü, gespeichert. Die Stufe steuert Effekte und Dichte.
5. **Dämmerung bleibt [Vorschlag].** Der Pass bleibt bei `mood: 'dusk'` mit Scheinwerfern und Laternen.

## Nicht-Ziele

- Kein neues Fahrgefühl: `js/physics/*` bleibt unverändert.
- Keine neuen Strecken, keine Änderung an Redline Circuit und Proving Ground außer den Effekten.
- Keine KI-Gegner, kein Verkehr auf dem Pass.
- Keine Asset-Dateien: alles weiter im Code erzeugt. Ausnahme sind die three.js-Zusatzmodule (Code, siehe unten).

## Anti-Ziele (wäre ein Fehlschlag, auch wenn es technisch läuft)

- Driften ist auf dem Pass nicht mehr schneller als Grip.
- Der Pass ruckelt oder sprengt das Zeitbudget.
- Der Rand wirkt wie wiederholte Kopien (gleiches Objekt im gleichen Abstand, sichtbare Muster).
- Objekte stehen auf der Fahrbahn oder durchdringen Leitplanke oder Wand; man fährt durch etwas hindurch, das wie ein festes Hindernis aussieht.
- Bloom und Farbstimmung machen das Bild matschig, überstrahlt oder schwer lesbar (Kurven, HUD).
- Flimmern oder Rauschen der Umgebungsverdeckung beim Fahren.

## Randbedingungen

- `js/physics/*` nicht ändern. Wenn Drift nicht schneller ist als Grip: zuerst die Streckenführung anpassen (Breiten, Radien), Boost-Werte nur als letztes Mittel und nur durch den Koordinator.
- Keine echten Marken, Logos, Automodelle oder Ortsnamen. Schilder mit erfundenem Text oder reinen Symbolen.
- three.js r170 bleibt. Plain ES Modules, kein Build-Schritt, Import-Map in `index.html`.
- Zeitbudget: Median und p95 höchstens 7 ms pro Bild bei 1920×1080, Pixel-Ratio 1, RTX 4060, gemessen GPU-synchron (render + 1-Pixel-`readPixels`), in Verfolger- und Cockpit-Kamera. Für welche Grafik-Stufe das gilt: siehe „Offene Punkte“.
- Kein Speicherleck: 10 Streckenwechsel, danach gleiche Anzahl Geometrien, Texturen, Programme.
- `npm test` grün; `CONTRACT.md` aktuell halten.
- Die alte Regel „`day` ist der Phase-1-Look und muss genau so bleiben“ (`moods.js`) entfällt: Die Effekte ändern bewusst den Look aller Strecken [Nutzer].

## Ansätze

| Ansatz | Was | Abwägung |
|---|---|---|
| **A) Fertige three.js-Effekte** | `EffectComposer`, `RenderPass`, `UnrealBloomPass`, `GTAOPass`, `OutputPass` aus three.js r170, dazu eigene `ShaderPass`-Shader für Farbstimmung und Tempo-Unschärfe | Schnell gebaut, erprobt. Kostet etwa 2–3 ms (vor allem GTAO und Bloom); mit dem dichteren Pass wird 7 ms knapp. |
| B) Eigene schlanke Effekte | Ein eigener Durchgang mit Halbauflösungs-Bloom, Farbstimmung, Vignette, Unschärfe; Umgebungsverdeckung beim Laden vorberechnet | Etwa 1 ms, ruhig; mehr eigener Code. |
| C) Keine Effekte | Nur Dichte und Lichtwerte | Billig, erfüllt den Wunsch nach besserer Grafik nicht. |

**Gewählt: A [Nutzer].** Der Straßenumbau (Ziele 1, 2) ist in allen Ansätzen gleich.

## Wie es gebaut wird (entschieden)

### Effekte (alle Strecken)

- Die three.js-Zusatzmodule aus dem Paket `three@0.170.0` (Ordner `examples/jsm/`) werden nach `vendor/addons/` kopiert, mit allem, was sie selbst importieren (z. B. `Pass.js`, `ShaderPass.js`, `MaskPass.js`, `CopyShader.js`, `LuminosityHighPassShader.js`, `GTAOShader.js`, `PoissonDenoiseShader.js`, `SimplexNoise.js`, `OutputShader.js`). Import-Map bekommt `"three/addons/": "./vendor/addons/"`. Lizenzkopf (MIT) bleibt in den Dateien.
- Reihenfolge: `RenderPass` → `GTAOPass` (nur Stufe Hoch) → `UnrealBloomPass` → Farbstimmung + Vignette (`ShaderPass`) → Tempo-Unschärfe (`ShaderPass`, radial, nur außerhalb des Cockpits stark, Stärke aus Tempo und Boost) → `OutputPass` (Tonemapping und Farbraum).
- Kantenglättung: Das Canvas-MSAA greift mit Composer nicht mehr. Der Render-Target des Composers bekommt MSAA (`samples: 4`, WebGL2).
- Farbstimmung kommt pro Stimmung aus `moods.js` (neues Feld, z. B. `grade`), damit day, afternoon und dusk eigene Looks bekommen.
- Die automatische Auflösungsanpassung in `main.js` muss mit dem Composer zusammenarbeiten (`composer.setPixelRatio` / `setSize`).
- Der Showroom im Menü nutzt dieselbe Kette.

### Grafik-Stufe

| Stufe | Effekte | Pass-Dichte |
|---|---|---|
| Niedrig | Farbstimmung + Tonemapping | reduziert |
| Mittel | + Bloom + Tempo-Unschärfe | voll |
| Hoch | + GTAO | voll + Extras (z. B. mehr Unterholz) |

Die Stufe steuert nur die Effekte und die Dichte des Passes. Redline Circuit und Proving Ground behalten ihre heutigen Szenerie- und Schattenwerte (heute `medium`), egal welche Stufe gewählt ist [meine Entscheidung]: so ändern sich dort wirklich nur die Effekte.

Effekte wechseln sofort. Die Dichte gilt ab dem nächsten Streckenstart (die Welt wird nicht neu gebaut, während man fährt). `createWorld(scene, track, { quality })` bekommt die Stufe aus der Einstellung (`'low' | 'medium' | 'high'`); heute ist sie fest `'medium'`.

### Pass

- `KUROGANE`: neue Streckenführung mit etwa 5 km, `width` etwa 8 (höchstens 9 außerhalb der Kehren), Kurven-`w` passend (schnelle Kurven etwa 8, Kehren etwa 11–12), `runoff` etwa 0.5–1. Bestehende Streckentests (z. B. Breitenbereich in `tests/track.test.mjs`, Abstand der Kurven, Gelände) werden an die neuen Werte angepasst, nicht abgeschaltet.
- Die gespeicherte Bestzeit für `kurogane-pass` gilt nach dem Umbau nicht mehr: `save.js` verwirft sie beim Laden (z. B. über eine Layout-Version pro Strecke) [Vorschlag, meine Entscheidung].
- Ladezeit der Strecke messen; sie soll nicht spürbar länger werden als heute für Redline Circuit plus Pass zusammen [Builder: genauer Wert].
- Der Straßenrand wird aus der Streckenlinie gebaut (pro Meter entlang der Strecke, Seite aus Hang und Wandart), nicht zufällig über die Fläche gestreut, damit Abstände zur Fahrbahn stimmen. Für Abwechslung: mehrere Varianten pro Objektart, unregelmäßige Abstände, Seeds.
- Alles Feste steht hinter der Wandlinie (Kollisionen laufen über `track.walls`); Dinge davor sind flach (Rinne, Bankett, Gras), damit nichts Festes durchfahren wird.
- Instanzierung und Entfernungsstufen über `instances.js` (`scatter`), damit die Draw-Calls im Rahmen bleiben.
- Prüfung mit `node dev/balance.mjs kurogane-pass`: für beide Autos ist Drift schneller als Grip und Drift + Boost schneller als Drift.

## Arbeitsteilung [Vorschlag]

Zwei Helfer parallel, getrennte Dateien:

- **Pass-Helfer:** `js/track/trackDefs.js` (nur `KUROGANE`), `js/world/scenery.js` und neue Pass-Dateien unter `js/world/`, bei Bedarf `js/world/road.js`, `terrain.js`, `walls.js`, `textures.js`; Tests unter `tests/` für Strecke und Pass (z. B. `tests/track.test.mjs`), `dev/balance.mjs`.
- **Effekt-Helfer:** `vendor/addons/`, `index.html` (Import-Map), neue Datei `js/fx/post.js`, `js/main.js` (Render-Aufruf, Stufe an `createWorld`), `js/menu/showroom.js`, `js/ui/menu.js` (Settings), `js/save.js` (Stufe speichern und alte Pass-Bestzeit verwerfen), `js/world/moods.js` (nur das neue `grade`-Feld), `css/style.css`, `CONTRACT.md`.
- Der Koordinator integriert, misst und prüft am Ende.

## Dem Bauenden überlassen [Builder]

- Formen, Anzahl, Abstände und Varianten der Rand-Objekte.
- Bloom-Schwelle, -Stärke, -Radius; Werte der Farbstimmung; Unschärfe-Stärke.
- GTAO-Auflösung und -Qualität.
- Wie Felsanschnitte und Stützmauern geometrisch entstehen.
- Genaue Breiten pro Kurve, solange die Balance hält.

## Offene Punkte

Keine. Entschieden nach der Builder-Prüfung:

- **Zeitbudget [Nutzer]:** Das 7-ms-Budget gilt für die Standard-Stufe. Standard ist Hoch, wenn Hoch auf dem Pass unter 7 ms bleibt; sonst ist Standard Mittel, und Hoch darf darüber liegen. Gemessen wird auf allen drei Strecken in Verfolger- und Cockpit-Kamera beim Fahren [meine Entscheidung]; der Menü-Hintergrund zeigt dieselben Szenen und wird nicht extra gemessen.
- **Breite gegen Balance [Nutzer]:** höchstens 9 m außerhalb der Kehren, dann Kurven umbauen.
- **Länge [Nutzer]:** etwa 5 km.
