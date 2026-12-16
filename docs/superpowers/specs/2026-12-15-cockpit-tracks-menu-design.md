# DRIFTLINE: Cockpit, zwei Strecken und Menü

Stand 2026-12-15. Baut auf `2026-12-14-driftline-design.md` auf (im Folgenden „Hauptdesign“). Was hier nicht steht, gilt von dort.
Markierung: **[Nutzer]** = vom Nutzer entschieden, **[Vorschlag]** = mein Vorschlag, vom Nutzer bestätigt, **[Annahme]** = meine Entscheidung, nicht ausdrücklich bestätigt.

## 1. Worum es geht

Der fahrbare Prototyp steht: Proving Ground, Kaido 86, Brawler V8, Arcade und Sim, Kameras inkl. Cockpit, Sichtfeld 80–120°, Handbremshebel. Der Nutzer hat die Fahrprobe gemacht und will jetzt drei Dinge, in dieser Wichtigkeit **[Nutzer]**:

1. Ein Cockpit, das nicht mehr grob und kantig wirkt, mit echten Händen. Das Lenkrad wird gedreht wie von einem echten Fahrer. Vorbild ist der Innenraum von CarX Drift Racing Online.
2. Einen Touge (Bergpass) und eine Rennstrecke ähnlich der jetzigen.
3. Ein Menü mit Startbildschirm, dann Streckenwahl, dann Autowahl.

Warum: Das Spiel soll sich wie ein fertiges Drift-Spiel anfühlen, nicht wie eine Testfahrt auf einer Strecke.

## 2. Ziele

- Im Cockpit sieht man Handschuhe mit Fingern, die den Lenkradkranz umgreifen, Unterarme mit Ärmeln, ein Schalenlenkrad mit Lederkranz und Naht, runde Instrumente, Oberflächen mit Struktur (Leder, Stoff, Carbon, Nähte).
- Die Hände lenken **Hand über Hand** **[Nutzer]** (Einzelheiten in Abschnitt 5).
- Zwei neue Strecken nach Hauptdesign Abschnitt 9: **Redline Circuit** und **Kurogane Pass**. Proving Ground bleibt als Übungsstrecke **[Vorschlag]**.
- Menüablauf Start → Strecke → Auto → Rennen, Autowahl mit **3D-Drehteller** **[Nutzer]**.
- Alles bleibt flüssig auf dem Rechner des Nutzers (NVIDIA RTX 4060 Laptop, Full HD, Bildschirm mit etwa 165 Hz).

## 3. Nicht jetzt

- Garage mit Tuning, Lackierung, Münzen, Medaillen, Geist, Driftmodus ohne Uhr, Neon District, Rainport, weitere Autos. Sie bleiben im Hauptdesign für spätere Phasen.
- Grafikstufen-Einstellung (kommt später in die Einstellungen).
- KI-Gegner (nie, Hauptdesign).

## 4. Das darf nicht passieren

- Das Cockpit verdeckt wieder die Sicht. Die Scheibe muss bei 90° Sichtfeld etwa die Hälfte des Bildes zeigen, wie jetzt.
- Arme oder Hände kreuzen beim normalen Fahren mitten durch die Windschutzscheibe.
- Die Bildrate fällt spürbar. Budget: Auf dem Rechner des Nutzers hält das Spiel heute in Verfolger- und Cockpit-Ansicht die volle Bildwiederholrate des Bildschirms (6,1 ms pro Bild, volle Auflösung). Das muss so bleiben: im neuen Cockpit und auf allen drei Strecken, im Median und bei den 5 % langsamsten Bildern höchstens 7 ms, ohne dass die automatische Auflösungssenkung anspringt.
  Gemessen wird auf der RTX 4060, die der Nutzer für das Spiel eingestellt hat **[Annahme]**. Die eingebaute Radeon 780M ist kein Maßstab mehr; dort darf die automatische Auflösungssenkung greifen.
- Auf dem Touge stürzt man ohne Ausweg ins Tal. Zum Tal hin stehen Leitplanken.
- Echte Marken, Logos, Strecken- oder Modellnamen (Hauptdesign).
- kickmx-Dateien werden geändert (Hauptdesign).

## 5. Cockpit und Lenken

### Lenken Hand über Hand **[Nutzer]**

- Bis etwa 90° Lenkradwinkel bleiben beide Hände am Kranz und drehen mit (Grundstellung „Viertel vor drei“).
- Darüber lässt die Hand los, die nach oben über die Mitte wandern würde. Sie greift über die andere Hand auf der Gegenseite neu und zieht weiter. Bei großem Einschlag wiederholt sich das. Zurück in die Mitte läuft es genauso, bis beide Hände wieder in der Grundstellung sind.
- Beim schnellen Gegenlenken im Drift öffnen sich die Hände kurz, das Lenkrad dreht frei durch, und die Hände fangen es wieder **[Vorschlag]**. Schwelle: Lenkrad dreht schneller als etwa 3 Umdrehungen pro Sekunde; spätestens nach 0,4 s greifen die Hände wieder zu **[Annahme]**. Ursprünglich 2 Umdrehungen; beim Zusammensetzen waren die Hände damit im Drift ein Viertel der Zeit und bis 1,5 s am Stück vom Lenkrad, das wirkt nicht wie ein echter Fahrer.
- Ein Umgreifen dauert etwa 0,12–0,2 s. Die Hände bewegen sich auf Bögen, nicht durch das Lenkrad hindurch.
- Die Handbremse bleibt wie jetzt: Die rechte Hand greift zum Hebel und zieht. Ist sie gerade beim Umgreifen, hat die Handbremse Vorrang.
- Bei Gamepad-Lenkung mit kleinen Winkeln bleiben die Hände ruhig am Kranz.
- Die Lenkradübersetzung bleibt wie jetzt: Lenkradwinkel = 7,5 × Radwinkel.

### Aussehen **[Vorschlag]**

- **Hände:** Handschuhe mit Daumen und vier Fingern, die sich um den Kranz schließen und beim Loslassen öffnen. Unterarm mit Ärmel des Fahreranzugs und Bündchen. Weich gerundete Formen.
- **Lenkrad:** Schalenform, drei Speichen, Lederkranz mit sichtbarer Naht, Mittelmarke.
- **Instrumente:** Drehzahlmesser und Tacho als runde Uhren mit Chromrand und Glas. Gang groß in der Mitte. Schaltlichter bleiben.
- **Oberflächen:** runde Kanten an Armaturenbrett, Türen, Konsole und Sitzen. Muster und Struktur aus Code (Leder, Stoff, Carbon, Nähte), keine Bilddateien.
- Beide Autos bekommen ihr eigenes Cockpit nach den eigenen Maßen. Der Kaido ist schlicht mit Käfig, der Brawler breiter mit Akzenten in Orange.
- Kopfposition, Sichtfeld, Blick in den Drift und die Handbremse bleiben wie jetzt.

## 6. Strecken

### Redline Circuit (Rundstrecke) **[Hauptdesign]**

- Sonniger Nachmittag, trocken. Etwa 2,2 km, 14–16 m breit, 3 Runden.
- Weite Kurven zum Lernen, Randsteine, Kiesbetten, Tribünen.
- „Ähnlich wie jetzt“ **[Nutzer]**: gleiche Art wie Proving Ground, aber eine eigene Streckenführung.

### Kurogane Pass (Touge) **[Hauptdesign]**

- Dämmerung im Wald, trocken. Etwa 3 km, 9–11 m breit, bergab, **ein Lauf von Start bis Ziel** (keine Runde).
- Haarnadeln, Leitplanken, Laternen, Wald. Zum Tal hin durchgehend Leitplanke, zum Hang hin Fels oder Böschung.
- Scheinwerfer leuchten die Straße aus (Hauptdesign 10: Dämmerung).
- Dafür müssen Strecken auch offen sein können: Start und Ziel liegen an verschiedenen Orten. Wer über das Ziel fährt, ist fertig.

### Für alle Strecken

- Jede Strecke hat ihre feste Stimmung (Tageszeit, Licht, Nebel, Himmel). Die Umgebung (Wald, Tribünen, Laternen) gehört zur Strecke.
- Checkpoints, Wrong Way, Zurücksetzen und Bestzeiten funktionieren auf allen drei Strecken.
- Der automatische Testfahrer fährt alle drei Strecken zu Ende. Im Arcade-Modus ist er mit Drift und Boost schneller als mit reinem Grip, mit jedem Auto (Hauptdesign 2).
- Das Fahrgefühl hat der Nutzer abgenommen, es bleibt unverändert. Gewinnt Drift auf einer neuen Strecke nicht, wird zuerst die Streckenführung angepasst (Kurvenradien, Breite, Gefälle). Erst wenn das nicht reicht, dürfen die Boost-Werte angepasst werden, weil sie nur das Verhältnis Drift zu Grip ändern, nicht das Lenk- und Rutschgefühl. Reifen und Fahrhilfen bleiben, wie sie sind **[Annahme]**. Das weicht von Hauptdesign 2 ab („zuerst Reifen“), weil das Fahrgefühl inzwischen abgenommen ist.

### Ende eines Rennens **[Annahme]**

- Proving Ground bekommt wie der Redline Circuit 3 Runden, ein Ende und Bestzeiten. Der Übungsplatz neben der Strecke bleibt zum freien Driften **[Annahme]**.
- Nach der letzten Runde bzw. am Ziel des Passes stoppt die Uhr. Ein einfacher Ergebnis-Bildschirm zeigt Gesamtzeit, beste Runde und ob es eine neue Bestzeit ist, mit **Nochmal**, **Strecke wählen** und **Hauptmenü**.
- Das ausführliche Ergebnis mit Medaille, Münzen und Driftpunkten aus Hauptdesign 11 kommt mit der Garage.

## 7. Menü **[Vorschlag]**

```
START          DRIFTLINE (Logo)
               im Hintergrund driftet ein Auto über die Strecke
               [ Play ]  [ Settings ]  [ Controls ]
      ↓
STRECKE        Karten: Redline Circuit · Kurogane Pass · Proving Ground
               je Karte: Streckenumriss, Länge, Runden, Stimmung, Bestzeit
               Umschalter Arcade / Sim
      ↓
AUTO           3D-Auto auf Drehteller, ← → wechselt das Auto
               PS, Gewicht, Charakter · Automatik / Schaltung
               [ Race ]
      ↓
RENNEN         Pause: Weiter · Neustart · Einstellungen · Zurück zum Menü
```

- **Startbildschirm:** Im Hintergrund fährt der automatische Testfahrer echte Drifts mit Rauch, aus einer langsamen, filmischen Kamera. Das ändert die Regel aus Hauptdesign 9, nach der der Testfahrer nie im Spiel zu sehen ist **[Vorschlag, vom Nutzer bestätigt]**. Er ist hier nur Kulisse, nie Gegner.
- **Streckenwahl:** Arcade/Sim wird hier gewählt, weil Bestzeiten je Strecke und Modus gelten. Die Bestzeit zeigt das benutzte Auto.
- **Autowahl:** Das gewählte Auto steht in einer ruhigen Garagen- oder Showroom-Szene mit gutem Licht und dreht sich langsam. Werte als Balken (Leistung, Gewicht, Driftfreude). Gang: Automatik oder Schaltung.
- **Einstellungen:** Sichtfeld (der Regler wandert aus dem heutigen Startfeld hierher). Platz für spätere Einstellungen.
- **Steuerung:** die heutige Tabelle.
- **Pause:** Weiter, Neustart, Einstellungen, Zurück zum Menü.
- **Bedienung:** Maus, Tastatur und Gamepad überall. Esc bzw. B geht einen Schritt zurück.
- **Gespeichert** (im Browser): zuletzt gewählte Strecke, Modus, Auto, Getriebe, Kamera, Sichtfeld und Bestzeiten je Strecke und Modus.
- Texte im Spiel auf Englisch (Hauptdesign 11).

## 8. Wie gebaut wird **[Nutzer: Weg A]**

### Wege

| Weg | Ablauf | Vorteil | Nachteil |
|---|---|---|---|
| **A, parallel** (gewählt) | Schnittstellen festlegen, dann drei Helfer gleichzeitig: Cockpit, Strecken, Menü; zusammensetzen, unabhängige Prüfung | am schnellsten | Fahrprobe erst am Ende |
| B, nacheinander | Cockpit → Probe → Strecken → Probe → Menü | Umsteuern nach jedem Schritt | etwa dreimal so lange |
| C, gemischt | erst Cockpit allein, dann Strecken und Menü parallel | frühe Cockpit-Probe | dazwischen |

Gewählt: A, weil die drei Teile kaum dieselben Dateien berühren und der Nutzer parallele Helfer wollte.

### Look-Probe **[Annahme]**

Die Look-Probe aus Hauptdesign 14, Reihenfolge Schritt 3, fällt mit der Fahrprobe am Ende zusammen. Der Nutzer will ausdrücklich keinen groben Look mehr, deshalb werden Cockpit und Strecken gleich in fertiger Qualität gebaut, nicht als einfache Vorstufe. Gefällt der Look nicht, wird nachgebessert, bevor weitere Strecken entstehen.

### Aufteilung **[Annahme]**

- **Koordinator** legt vorher fest: wie eine Strecke offen oder geschlossen beschrieben wird, wie ein Rennen endet (Ereignis „fertig“), welche Stimmung eine Strecke mitbringt, wie das Menü Strecke, Auto, Modus und Getriebe ans Spiel übergibt, wo der Testfahrer im Spiel liegt. Das steht danach in `CONTRACT.md`.
- **Helfer Cockpit:** `js/car/` (Cockpit, Hände, Lenkrad, Innenraum, Texturen).
- **Helfer Strecken:** `js/track/`, `js/game/race.js`, `js/world/`, Tests für Strecken und Rennen.
- **Helfer Menü:** `js/ui/`, `css/`, Startbildschirm, Drehteller, Ablauf in `js/main.js`.
- Danach setzt der Koordinator alles zusammen, prüft im Browser und lässt einen unabhängigen Prüfer drüberschauen. Dann Fahrprobe durch den Nutzer.

## 9. Woran man sieht, dass es fertig ist

- Alle Tests grün, dazu neue Tests: Hand-über-Hand-Zustände, offene Strecke, Rennende auf beiden Streckenarten, Testfahrer auf allen drei Strecken (Drift schlägt Grip in Arcade).
- Im Browser durchgespielt: Start → Strecke → Auto → Rennen → Ergebnis → Menü, für alle drei Strecken, mit Tastatur und Maus, ohne Fehler in der Konsole.
- Bildzeit auf dem Rechner des Nutzers gemessen und innerhalb des Budgets aus Abschnitt 4.
- Fahrprobe durch den Nutzer.

## 10. Dem Bauenden überlassen

Genaue Streckenführung und Höhenverlauf, Form der Hände und Finger, Texturmuster, Farben und Schrift der Menüs, Kamerafahrt im Startbildschirm, Aufbau des Showrooms, interne Dateiaufteilung.
