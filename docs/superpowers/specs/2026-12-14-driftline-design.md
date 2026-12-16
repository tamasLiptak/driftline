# DRIFTLINE: Design für Version 1

Stand: 14.12.2026. „DRIFTLINE“ ist ein Arbeitstitel.

Markierung: **[Nutzer]** = so entschieden. **[Vorschlag]** = im Gespräch vorgeschlagen, kein Widerspruch. **[Annahme]** = beim Schreiben festgelegt, bitte prüfen.

## 1. Was und warum

Ein 3D-Autorennspiel im Browser, bei dem man driftend durch die Kurven fährt. Es soll wirken wie CarX Drift Racing Online **[Nutzer]**: schwere Hecktriebler, viel Lenkwinkel, dichter Reifenrauch, Autos zum Umbauen. Anders als in CarX geht es ums Rennen **[Nutzer]**: Die Zeit zählt, und saubere Drifts laden einen Boost auf, der schneller macht **[Nutzer]**.

Die Idee folgt DIRTLINE 3D (kickmx) **[Nutzer]**: ein Browser-Spiel, das sofort startet, mit Garage, Münzen, Geist und mehreren Strecken.

Das Fahrgefühl ist das Wichtigste. Wenn Driften keinen Spaß macht, ist das Spiel gescheitert, auch wenn alles andere funktioniert.

## 2. Ziele

- Drift einleiten, halten, umsetzen und beenden fühlt sich kontrolliert und gewichtig an.
- Wer gut driftet, fährt schnellere Zeiten als jemand, der nur Grip fährt. Das gilt im Arcade-Modus auf allen Strecken und für jedes Auto im Serienzustand. Reicht der Boost dafür nicht, werden zuerst die Reifen angepasst, sodass ein sauberer Drift wenig Tempo kostet, danach die Boost-Werte **[Annahme]**.
- Schicker Look, komplett aus Code erzeugt **[Nutzer]**: glatte Autos mit glänzendem Lack, Schatten, Nachtlicht, Rauch, nasser Asphalt.
- Der Aufbau macht Online-Rennen in Version 2 möglich, ohne Physik oder Ablauf neu zu schreiben.

## 3. Nicht in Version 1

- KI-Gegner **[Nutzer]**. Es gibt auch keine Vorbereitung dafür im Menü.
- Online-Modus **[Nutzer: erst allein]**. Kommt in Version 2 mit Raum-Codes und Stößen zwischen Autos.
- Split-Screen, Touch-Steuerung, Kupplungstaste, Schadensmodell, Wetterwechsel während der Fahrt **[Annahme]**.

## 4. Das darf nicht passieren

- Das Auto fährt wie auf Schienen, oder es dreht sich bei jedem Gasstoß.
- Das Spiel sieht aus wie kickmx mit Autos.
- Echte Marken, Logos, Modell- oder Streckennamen. Die Autos erinnern nur an Japan- und US-Sportwagen **[Vorschlag]**.
- Dateien in kickmx werden verändert. Alles Neue liegt in `driftline/` **[Vorschlag: eigener Ordner; Annahme: als Unterordner]**.

## 5. Spielmodi

### Rennen gegen die Uhr
- Countdown, dann die feste Rundenzahl der Strecke (siehe Abschnitt 9). Sie ist nicht wählbar, damit Zeiten, Medaillen und Geister vergleichbar bleiben **[Annahme]**. Der Bergpass ist eine Punkt-zu-Punkt-Strecke mit einem Lauf.
- Gegner sind die Medaillenzeiten (Gold, Silber, Bronze) und der eigene beste Geist.
- Es zählt die Gesamtzeit. Die beste Runde wird zusätzlich gespeichert.
- Geschwindigkeitsabkürzungen sind ausgeschlossen: Checkpoints müssen der Reihe nach durchfahren werden. Ein verpasster Checkpoint wird angezeigt, die Runde zählt erst nach dem Nachholen.
- Zurücksetzen stellt das Auto stehend an den letzten Checkpoint, die Uhr läuft weiter. Neustart beginnt das ganze Rennen von vorn.
- Bestzeit und Geist werden je Strecke und je Fahrmodus (Arcade/Sim) getrennt gespeichert **[Annahme]**. Das benutzte Auto steht dabei. Alle Autos teilen sich eine Bestenliste.

### Freies Driften
- Dieselben vier Strecken ohne Uhr, Runden und Checkpoints.
- Driftpunkte und Kombos werden angezeigt, die beste Einzel-Drift-Punktzahl je Strecke wird gespeichert.
- Zum Üben und zum Testen von Tuning.

## 6. Fahren

### Grundregeln
- Alle Autos haben Heckantrieb **[Vorschlag]**.
- Eigene Physik in reinem JavaScript: starrer Körper, vier Räder mit Feder und Dämpfer, Reifenkräfte längs und quer mit gemeinsamer Haftgrenze, Gewichtsverlagerung, Motor mit Drehmomentkurve, Sperrdifferential, 5 bis 6 Gänge.
- Haftung fällt nach dem Maximum sanft ab, damit ein Drift haltbar bleibt.
- Automatikgetriebe ist Standard, manuelles Schalten ist einstellbar **[Annahme]**.
- Fester Zeitschritt von 1/120 s, bei Bedarf unterteilt. Gleiche Eingaben ergeben gleiche Fahrt.

### So startet ein Drift
- Handbremse beim Einlenken, Gasstoß bei eingeschlagenen Rädern oder Gewichtsverlagerung durch schnelles Umlenken.
- Gehalten wird er mit Gegenlenken und Gas. Weniger Gas verkleinert den Winkel.
- Richtungswechsel (S-Kurven) ohne Grip-Pause muss möglich sein.

### Zwei Fahrmodi **[Vorschlag]**
| | Arcade (Standard) | Sim |
|---|---|---|
| Gegenlenken | Hilfe lenkt einen großen Teil automatisch | nur leichtes Rückstellmoment |
| Dreher | Hilfe bremst das Überdrehen ab, sehr grobe Fehler drehen trotzdem | Dreher jederzeit möglich |
| Haftung | etwas höher, gutmütiger Abfall | realistischer, nasser Asphalt deutlich rutschiger |

Beide Modi nutzen dieselbe Physik. Nur Hilfen und Kennwerte unterscheiden sich.

### Drift-Erkennung
- Ein Drift zählt ab 12° Winkel zwischen Fahrtrichtung und Auto, bei mehr als 35 km/h und mindestens zwei Rädern auf Asphalt.
- Er endet, wenn die Bedingung länger als 0,6 s fehlt. Ein schneller Richtungswechsel hält ihn am Leben.
- Über 100° oder rückwärts gilt als Dreher: Der Drift endet ohne Boost.

### Boost **[Nutzer]**
- Während des Drifts wächst ein **vorläufiger** Wert. Mehr Winkel (Höchstwert ab 45°) und mehr Tempo füllen schneller.
- Endet der Drift sauber, wandert der Wert in den Boost-Balken (0 bis 100 %).
- Bei Wandkontakt ist der vorläufige Wert weg, der Balken bleibt erhalten **[Vorschlag]**. Leichtes Streifen unter 1,5 m/s Aufprall quer zur Wand zählt nicht **[Annahme]**.
- Zünden geht per Taste ab 10 % Füllung und so lange die Taste gehalten wird. Ein voller Balken reicht für etwa 3 s.
- Wirkung (Startwerte, dürfen beim Feintuning geändert werden): rund 40 % mehr Motorkraft, dazu ein direkter Schub von 2,5 m/s² in Fahrtrichtung, der nahe der Höchstgeschwindigkeit ausläuft, und etwa 12 % höhere Höchstgeschwindigkeit. Der Schub kam beim Prototyp dazu: Mit Motorkraft allein sparte ein voller Balken nur 0,3 bis 0,4 s auf der langen Geraden, jetzt rund 1 s. Im Drift ist er benutzbar, verlangt dann aber mehr Kontrolle.
- Richtwert: Eine gut gedriftete mittlere Kurve bringt 25 bis 35 %.
- Der Boost gilt in beiden Fahrmodi.

### Wände und Gelände
- Leitplanken, Mauern und Container sind feste Wände. Das Auto prallt mit Tempoverlust ab oder schleift daran entlang, mit Funken und Geräusch. Kein Schaden, kein Aus.
- Gras und Kies neben der Strecke bremsen stark und haben wenig Haftung.
- Liegt das Auto länger als 2 s auf der Seite oder dem Dach, wird es automatisch zurückgesetzt.

## 7. Autos

Fünf erfundene Autos **[Vorschlag: Anzahl; Annahme: Werte]**. Die Werte sind Startwerte fürs Feintuning; der Charakter ist verbindlich.

| Name | Vorbild-Typ | Leistung | Gewicht | Charakter | Preis |
|---|---|---|---|---|---|
| Kaido 86 | kleines Japan-Coupé, 80er | 170 PS | 980 kg | leicht, wendig, verzeiht viel | Startauto |
| Sable S2 | Japan-Coupé, 90er | 280 PS | 1250 kg | ausgewogen, der Drift-Allrounder | 2.500 |
| Rotary FD-K | flacher Japan-Sportler | 330 PS | 1260 kg | dreht hoch, reagiert nervös und schnell | 6.000 |
| Brawler V8 | US-Muscle-Car | 460 PS | 1680 kg | schwer, viel Drehmoment, große träge Winkel | 10.000 |
| Titan GT | moderner Japan-GT | 560 PS | 1550 kg | sehr schnell, viel Haftung, braucht Mut zum Drift | 16.000 |

- Jedes Auto hat eine eigene Silhouette, eigene Lichter und einen eigenen Motorklang.
- Karosserien entstehen aus Code als glatte, geschwungene Flächen mit Fugen, Scheiben, Scheinwerfern, Rücklichtern, Spiegeln, Auspuff und Felgen. Kein Flat-Shading.

## 8. Garage **[Vorschlag]**

Auto auf einer Drehscheibe in einer beleuchteten Halle. Kaufen, auswählen, umbauen. Tuning gilt pro Auto.

| Bereich | Was es tut | Stufen |
|---|---|---|
| Motor | mehr Leistung | 0 bis 3 |
| Reifen | mehr Haftung | 0 bis 3 |
| Fahrwerk | weniger Wanken, schnellere Reaktion; Regler weich bis hart | 0 bis 3 |
| Lenkwinkel | mehr Einschlag, größere Drifts haltbar; Regler bis zum gekauften Maximum | 0 bis 3 |
| Lack | freie Farbe, glänzend, matt oder metallic | kostenlos |
| Felgen | 5 Formen, freie Farbe | kostenlos |

Stufenpreise je Bereich: 600, 1.500, 3.500 Münzen **[Annahme]**.

### Münzen **[Annahme: Werte]**
- Rennen beendet: 150. Medaille dazu: Bronze 150, Silber 300, Gold 600. Die volle Medaillenprämie gibt es je Strecke und Fahrmodus einmal, danach die Hälfte.
- Drift gibt ein paar Münzen dazu **[Vorschlag]**: 1 je 200 Driftpunkte, höchstens 300 pro Rennen. Im freien Driften gilt derselbe Satz, höchstens 300 pro Sitzung.
- Ziel: zweites Auto nach etwa 30 Minuten Spielzeit.
- Alle Strecken sind von Anfang an offen.

## 9. Strecken

Vier Strecken **[Vorschlag]**. Breiter Asphalt, lange und wechselnde Kurven, keine Sprünge. Fester Tageszeit- und Wetterzustand je Strecke.

| Strecke | Stimmung | Länge | Breite | Runden | Besonderheit |
|---|---|---|---|---|---|
| Redline Circuit | sonniger Nachmittag, trocken | ca. 2,2 km | 14 bis 16 m | 3 | Randsteine, Kiesbett, Tribünen, weite Kurven zum Lernen |
| Kurogane Pass | Dämmerung im Wald, trocken | ca. 3,0 km | 9 bis 11 m | 1 (bergab) | Haarnadeln, Leitplanken, Laternen |
| Neon District | Nacht, feuchte Stellen | ca. 1,9 km | 12 bis 14 m | 3 | 90-Grad-Kurven, Hochhäuser, Leuchtreklame, Spiegelungen |
| Rainport | Regen, graues Licht | ca. 1,7 km | 14 bis 20 m | 3 | nass, Container als Wände, großer offener Platz zum freien Driften |

Medaillenzeiten **[Annahme]**:
- Je Strecke gibt es einen Satz für Arcade und einen für Sim. Wie in kickmx gilt er unabhängig vom Tuning, hier also für alle Autos. Stärkere Autos und Tuning machen Medaillen leichter; das ist der Fortschritt im Spiel.
- Bronze ist mit dem Startauto leicht zu schaffen. Gold ist mit dem Startauto nur mit sehr sauberen Drifts und gutem Boost möglich.
- Grundlage ist ein automatischer Testfahrer im Startauto. Er ist nur ein Entwicklerwerkzeug im Testordner und nie im Spiel zu sehen. Der Nutzer kann die Zeiten nach eigenen Probefahrten anpassen lassen; alle stehen in einer Datei.

## 10. Bild und Klang

- Three.js wie in kickmx, dazu die mitgelieferten Nachbearbeitungs-Module (Leuchten heller Lichter).
- Lack mit Klarlack-Effekt und Umgebungsspiegelung; die Umgebungskarte wird je Strecke aus der Himmel-Szene erzeugt.
- Nasser Asphalt: geringe Rauheit, Pfützenmuster, Spiegelung über Umgebungskarte und vorgetäuschte Lichtstreifen. Echte Spiegelungen in Echtzeit sind nicht nötig.
- Schatten folgen dem Auto. Scheinwerfer leuchten die Straße bei Dämmerung, Nacht und Regen aus.
- Rauch: weich, dicht, bleibt einige Sekunden stehen, nimmt Licht und Farbe der Umgebung an. Auf nasser Straße kommt Gischt statt Rauch.
- Dazu Reifenspuren, Funken, Auspuffflammen, Boost-Flammen, Regen.
- Klang aus Code wie in kickmx: Motor mit Schaltvorgängen, Turbopfeifen, Reifenquietschen nach Schlupf, Boost, Aufprall, Regen, Menütöne, eine ruhige elektronische Musikschleife.
- Kameras: Verfolger (folgt der Fahrtrichtung, damit Drifts seitlich sichtbar werden), weiter weg, Motorhaube.
- Grafikstufen: Niedrig, Mittel, Hoch. Ziel: 60 Bilder pro Sekunde in Full HD auf Mittel mit einem mittleren Laptop mit eigener Grafikkarte; Niedrig für schwächere Geräte **[Annahme]**.

## 11. Anzeige und Menüs

Im Rennen:

```
 ZEIT 01:12.48   RUNDE 2/3                       GOLD 02:58.00
 GEIST -0.34
                        38°   DRIFT 4.250  x3
                        + 22 % BOOST

 [Streckenkarte]                         4.  142 km/h
                                         BOOST ███████░░░
```

- Menüs: Start, Modus, Strecke, Garage, Einstellungen, Steuerung, Pause, Ergebnis.
- Ergebnis zeigt Gesamtzeit, beste Runde, Medaille, Abstand zur Bestzeit, Driftpunkte und Münzen.
- Menüs sind mit Maus, Tastatur und Gamepad bedienbar.
- Spieltexte sind Englisch wie in kickmx **[Annahme]**. Alle Texte liegen in einer Datei.
- Einheit km/h.

### Steuerung **[Annahme]**

| Aktion | Tastatur | Gamepad |
|---|---|---|
| Gas | W / ↑ | RT |
| Bremse, rückwärts | S / ↓ | LT |
| Lenken | A D / ← → | linker Stick |
| Handbremse | Leertaste | A |
| Boost | Umschalt | X |
| Hoch/runter schalten (manuell) | E / Q | RB / LB |
| Kamera | C | Steuerkreuz hoch |
| Zurücksetzen | Rücktaste | B |
| Neustart | T | Y |
| Pause | Esc / P | Start |

Tastatur-Lenkung wird geglättet und hängt vom Tempo ab, damit Drifts auch ohne Gamepad haltbar sind. Tastatur ist gleichwertig, kein Notbehelf.

## 12. Speichern

Im Browser (localStorage) unter eigenem Schlüssel `driftline.save.v1`, getrennt von kickmx. Gespeichert werden Münzen, Autos mit Tuning und Aussehen, Bestzeiten mit Geist, beste Driftpunkte und Einstellungen. Beschädigte Daten führen nie zum Absturz, sondern zu Standardwerten. Geister werden mit 15 Bildern pro Sekunde und gerundeten Zahlen gespeichert; reicht der Platz nicht, bleibt die Zeit erhalten und nur der Geist entfällt.

## 13. Ansätze

1. **Neues Spiel, gute Teile aus kickmx übernehmen. Gewählt [Nutzer].** Volle Kontrolle über das Fahrgefühl, keine Bike-Reste. Mehr Arbeit am Anfang.
2. **kickmx kopieren und das Bike ersetzen.** Schnell sichtbar. Das Bike steckt aber in Physik, Kamera, Anzeige, Garage und Ablauf, und der Look bliebe nah an kickmx.
3. **Neues Spiel mit fertiger Physik-Engine.** Stöße wären gelöst. Das Driftgefühl müsste trotzdem selbst entstehen, und das Feintuning wird schwerer.

## 14. Technischer Aufbau

- JavaScript-Module ohne Build-Schritt, Three.js 0.170 lokal in `driftline/vendor/`, einfacher Node-Server, Start mit `npm start`. Port 5174, damit kickmx parallel laufen kann.
- Keine weiteren Laufzeit-Bibliotheken, kein Nachladen aus dem Netz, keine Modell-, Bild- oder Tondateien.

| Bereich | Aufgabe | Aus kickmx |
|---|---|---|
| `js/physics/` | Auto-Physik, Reifen, Wände, Zustand als Zahlenpaket | neu; Vektor-Helfer und Idee des Zahlenpakets übernehmen |
| `js/game/` | Rennablauf, Runden, Drift-Erkennung, Boost, Belohnungen | Runden und Geist als Vorlage |
| `js/track/` | Streckenform, Wände, Untergrund (reines JS) | Spline-Berechnung übernehmen |
| `js/world/` | Darstellung von Strecke, Umgebung, Himmel, Licht | neu |
| `js/car/` | Automodelle, Lack, Felgen, Lichter | neu |
| `js/fx/` | Rauch, Spuren, Funken, Regen, Kamera | Reifenspuren übernehmen |
| `js/ui/`, `js/input.js`, `js/audio/`, `js/storage.js` | Menüs, Anzeige, Eingabe, Ton, Speichern | Menü-Steuerung, DOM-Helfer, Eingabe, Tonaufbau und Speichern anpassen |

Regeln:
- `physics`, `game` und `track` laufen ohne Three.js und ohne Browser, damit sie in Node testbar sind und später auf einem Server laufen können.
- Physik kennt nur Eingaben, Untergrund und Wände. Sie weiß nichts von Punkten, Boost-Regeln oder Anzeige. Boost kommt als Zahl in den Eingaben an.
- Die Physik verwaltet von Anfang an eine Liste von Autos. In Version 1 steht darin genau eines.
- Es gibt zwei Formate **[Annahme]**: ein kleines Bildpaket fester Länge (Lage, Räder, Lenkung, Lichter, Rauch) für Geist und spätere Online-Anzeige, und einen vollständigen Physikzustand, der sich speichern und exakt wiederherstellen lässt.
- Version 2 soll wie kickmx arbeiten: Jeder Spieler rechnet sein eigenes Auto, der Server verteilt die Bildpakete. Stöße rechnet jeder Spieler für sein Auto. „Gleiche Eingaben ergeben gleiche Fahrt“ gilt deshalb nur auf demselben Gerät und Browser.
- Schnittstellen werden vor der Umsetzung in `driftline/CONTRACT.md` festgelegt, damit mehrere Agents parallel arbeiten können **[Nutzer]**. Jede Datei hat genau einen zuständigen Agent.

### Reihenfolge
1. Schnittstellen, dann ein fahrbarer Prototyp mit einfacher Grafik: zwei Autos (Kaido 86 und Brawler V8), eine Teststrecke mit Kurven, S-Kurve, Gefälle und nassem Stück, Wände, Boost, beide Fahrmodi, Tastatur und Gamepad, einfacher Rauch und Motorton.
2. **Fahrprobe durch den Nutzer.** Erst wenn sich der Drift gut anfühlt, geht es weiter.
3. Ein fertiges Auto auf einem fertigen Streckenabschnitt. **Look-Probe durch den Nutzer**, bevor der Rest in diesem Stil entsteht.
4. Parallel: Strecken, Autos, Effekte und Ton, Menüs und Garage.
5. Zusammenführen, Feinabstimmung, Medaillenzeiten, Abschlussprobe durch den Nutzer mit allen Autos.

## 15. Fertig, wenn

- Automatische Tests belegen: Ein geskripteter Fahrer hält im Arcade-Modus einen 30-Grad-Drift mindestens 5 s; ein Richtungswechsel gelingt; die Physik bleibt bis 300 km/h stabil ohne ungültige Werte; gleiche Eingaben ergeben gleiche Fahrt; kein Auto fährt durch Wände.
- Der Testfahrer beendet alle vier Strecken. Mit Drift und Boost ist er im Arcade-Modus mit jedem Auto im Serienzustand schneller als mit reinem Grip.
- Boost, Wandverlust, Runden, Medaillen, Münzen und Speichern sind getestet.
- Alle Menüs und beide Modi sind im Browser durchgespielt, ohne Fehler in der Konsole.
- Der Nutzer hat Fahrgefühl und Look abgenommen.

## 16. Dem Umsetzer überlassen

Reifenformeln und Kennwerte, genaue Streckenführung, Karosserieformen, Farben und Schrift der Menüs, Punkteformel und Kombos, Aufbau von Effekten und Tönen, interne Dateiaufteilung.
