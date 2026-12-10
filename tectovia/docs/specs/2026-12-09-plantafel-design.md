# Plantafel – Design

Stand: 09.12.2026. Grundlage: Gespräch mit dem Inhaber und der von ihm in vielen Runden angepasste Entwurf
`tectovia/docs/entwuerfe/phase-5-plantafel.html`. Der Entwurf ist die verbindliche Vorlage für Aussehen und Bedienung;
wo dieses Dokument und der Entwurf abweichen, gilt dieses Dokument. Übergeordnet gilt
`tectovia/docs/specs/2026-12-08-betrieb-v1-design.md` (Spec v1, Abschnitte 4 „Termine“, 5 „Termin“, 6.4), soweit
hier nichts anderes steht.

## 1. Warum

Der Inhaber vergibt Termine **nach Wetter und danach, wann er in der Gegend ist**. Bevor Kunden online Termine wählen
können (Phase 6), braucht er eine Tafel, auf der er seine Woche plant, Lücken sieht und Aufträge in sinnvolle Blöcke
legt. Die Plantafel der alten tectovia-app gefällt ihm (markieren, verschieben, Woche/2 Wochen/Zeitleiste); sie ist
Vorbild für Bedienung und Ansichten, nicht für Code oder Aussehen.

## 2. Reihenfolge der Phasen (Änderung gegenüber dem Plan v1)

- **Phase 5: Plantafel** (dieses Dokument).
- **Phase 6: Angebot senden, Annahme und Terminwahl** (bisher Phase 5): nutzt die freien Blöcke dieser Tafel.
- Einsatz am Handy, Bericht, Abnahme, Nachtrag (bisher Teil von Phase 6) folgen danach.
Nichts geht vor dem Go-live online; Übergangslösungen sind nicht nötig (Entscheidung des Inhabers).

## 3. Ziele, Nicht-Ziele, Anti-Ziele

**Ziele:** Woche planen nach Blöcken mit Uhrzeiten; Fahrzeiten und freie Zeit sehen; Aufträge aus „Noch einzuplanen“
einplanen; Besichtigungen, private Termine, Mittagspause, Abwesenheiten, Feiertage, Regentage; Wetter und „in der Nähe“
als Entscheidungshilfe; eine Funktion „freie Blöcke für eine geschätzte Dauer“, die Phase 6 für Kunden nutzt.

**Nicht-Ziele:** Kunden-Terminwahl, Versand von Terminvorschlägen (Phase 6; „Tag fällt aus“ zeigt in Phase 5 nur den
Hinweis), Daueraufträge mit Rhythmus (später; Platz in „Noch einzuplanen“ vorgesehen), Mitarbeiter-Zeilen (später),
Einsatz am Handy mit Start/Ende (später; dann verbessern gemessene Zeiten die Schätzung).

**Anti-Ziele:** Kästen in Kästen; Matsch aus gleich aussehenden Elementen; Doppelbuchung eines Blocks für Kunden;
eine Uhrzeit, die Betrieb nicht erklären kann.

## 4. Begriffe

| Begriff | Bedeutung |
|---|---|
| **Block** | Zeitfenster eines Tages: **Vormittag** (Start aus Einstellungen, z. B. 8:00) und **Nachmittag** (z. B. 13:00), Länge aus Einstellungen (z. B. 4 Std.). Kunden wählen später Blöcke, nie Uhrzeiten. |
| **Einsatz** | Geplanter Termin eines **Auftrags** an einem Tag in einem Block, mit Reihenfolge (= Tour). Ein Auftrag entsteht bei der Annahme (Phase 6); bis dahin gibt es Aufträge nur aus Testdaten. Ein Auftrag kann mehrere Einsätze haben (Spec v1, Begriff „Auftrag“). |
| **Dauer eines Einsatzes** | Aufbau (Rüstzeit je Leistung) + Putzen (Minuten je Einheit × Menge) aus der Kalkulation + Abbau (Einstellung je Einsatz, z. B. 20 Min.). |
| **Fahrt** | Fahrzeit und km zwischen zwei aufeinanderfolgenden Orten eines Tages; vom Startort (Hausham) zum ersten Einsatz des Tages; nachmittags vom letzten Einsatz des Vormittags, sonst vom Startort. Rückfahrt zählt nicht. |
| **Besichtigung** | Termin vor Ort zu einer Anfrage im Status „Besichtigung nötig“, mit eigener Dauer (Vorgabe 30 Min.). Hat einen Ort. |
| **Blockiert** | Privater Eintrag mit Titel und Dauer (oder ganzer Tag); kein Ort; Kunden sehen nichts davon. |
| **Mittagspause** | Eintrag je Arbeitstag, ab Werk aus den Einstellungen (an/aus, ab 12:00, 60 Min.); verschiebbar, Dauer änderbar, löschbar, wieder einfügbar, durch Termin ersetzbar; kein Ort. |
| **Abwesenheit** | Urlaub, krank, sonstiges über einen oder mehrere Tage/Blöcke. |
| **Tag fällt aus** | Regentag: Einsätze wandern zurück nach „Noch einzuplanen“ mit Hinweis „Kunde bekommt neue Terminvorschläge“ (Versand in Phase 6). |
| **Freie Zeit** | Lücken ≥ 15 Min. in einem Block, als gestricheltes Kästchen. |
| **Blockstatus** | automatisch (aus Restzeit) / von Hand „voll“ / von Hand „offen“. |

## 5. Zeiten und Restzeit

- Einstellungen „Planung“: Vormittag ab, Nachmittag ab, Blocklänge, Abbau je Einsatz, Puffer je Block (großzügig,
  Vorgabe 30 Min.), Startort (Hausham, aus den Firmendaten bzw. Anfahrt-Einstellung), **„Die Uhrzeit gilt für:
  Ankunft beim ersten Kunden / Abfahrt am Startort“**, Mittagspause (an/aus, ab, Dauer), Dauer einer Besichtigung.
- Uhrzeiten je Block: Bei „Ankunft“ beginnt der erste Eintrag zum Blockstart, die Fahrt davor liegt vor dem Block und
  zählt nicht zur Restzeit; bei „Abfahrt“ beginnt die Fahrt zum Blockstart und zählt. Jeder weitere Eintrag beginnt nach
  Ende (inkl. Abbau) + Fahrt. Der erste Nachmittagseintrag beginnt frühestens zum Nachmittagsstart.
- Restzeit = Blocklänge − Σ Dauer − Σ Fahrten im Block − Puffer − Mittagspause/Blockiert im Block. Anzeige nur über
  freie Kästchen; ein überlaufender Eintrag bekommt einen Warnrahmen und „über …“.
- **Puffer sichtbar (Entscheidung des Inhabers, 10.12.2026):** Der noch freie Teil des Puffers am Ende der freien Zeit
  eines Blocks erscheint in Woche, 2 Wochen und im Tag der Zeitleiste als leise schraffierte Fläche „Puffer · 30 Min.“
  (schmal nur „Puffer“), kein Ziel für Klick oder Ablage. Läuft der Block über oder bleiben unter 5 Min., fehlt sie;
  Restzeit und Status ändern sich nicht. Zeitleiste und Tagesliste am Handy zeigen keinen Puffer.
- **Für Kunden (Phase 6):** Ein Block wird für einen Auftrag mit Dauer D angeboten, wenn er nicht von Hand „voll“ ist,
  kein Feiertag/Abwesenheit/Ausfall ist und eine Lücke ≥ D + Fahrt (geschätzt) frei ist, oder wenn er von Hand
  „offen“ ist. Samstage und Sonntage nur, wenn von Hand „offen“. Phase 5 baut diese Funktion und testet sie; Phase 6 nutzt sie.
- **Wochenende (Entscheidung des Inhabers, 10.12.2026):** Samstag und Sonntag sind gleich und nicht gesperrt: der
  Inhaber plant dort wie an jedem Tag (Mittagspause aus den Einstellungen), die Tafel tönt sie nur anders ein; kein
  Schloss, keine Schraffur, kein „nur nach Absprache“.
- Alle Zeiten in ganzen Minuten, Anzeige auf 5 Min. gerundet („ca. 8:00–9:35“).

## 6. Fahrzeiten und Orte

- Orte: Einsatzort (Objekt) bzw. Adresse der Anfrage (Besichtigung); Startort aus den Einstellungen.
- **openrouteservice** (Karten von OpenStreetMap) wie in der alten App: Geokodierung einmal je Adresse (gespeichert mit
  Genauigkeit Adresse/Ort), Fahrzeit und km je Paar, zwischengespeichert. API-Schlüssel nur auf dem Server
  (`ORS_API_KEY`). Die Adressen der Kunden gehen dabei an openrouteservice (vom Inhaber wie bisher akzeptiert).
- Ist der Dienst nicht erreichbar oder fehlt der Schlüssel: Luftlinie × Faktor (z. B. 1,3) bei 50 km/h, gekennzeichnet
  als „geschätzt“.
- Nebenbei: Betrieb schlägt im Rechner die km für die Anfahrt aus dem Startort vor (übernehmbar, nicht automatisch).

## 7. Wetter, Feiertage, „in der Nähe“

- **Wetter:** Hinweis je Tag (Symbol, Regenwahrscheinlichkeit, Wind) aus **Bright Sky** (freie Schnittstelle auf Daten
  des Deutschen Wetterdienstes, ohne Schlüssel) für den Startort, 7–10 Tage voraus, im Hintergrund zwischengespeichert.
  Fällt der Dienst aus, fehlt der Hinweis still. *(Entscheidung des Bauenden; Spec v1 §13 ließ den Dienst offen.)*
- **Feiertage:** gesetzliche Feiertage in Bayern (inkl. Heilige Drei Könige, Fronleichnam, Mariä Himmelfahrt,
  Allerheiligen; Ostern-abhängige berechnet), schraffiert, nehmen keine Einträge an.
- **In der Nähe:** Ist ein Auftrag oder Einsatz gewählt, zeigt die Tafel Blöcke, in denen schon ein Ort ≤ 10 Min.
  Fahrt entfernt liegt, und markiert freie Kästchen, in die der Auftrag passt („passt“, grün gestrichelt mit Haken).

## 8. Bildschirm (Vorlage: Entwurf)

**Desktop (≥ 900 px; geprüft bei 1280 und 1568):**
- Links „Noch einzuplanen“ (Aufträge ohne Termin: Kunde, Ort, Dauer, Wunschzeitraum, Hinweis „Sofort beginnen“ bzw.
  „ab …“), Mitte die Tafel, Details im **Drawer** (Base UI, `@base-ui/react/drawer`) von rechts, am Handy als Blatt von
  unten. Base UI kommt dafür als neue Abhängigkeit in `apps/betrieb` (Wunsch des Inhabers).
- Ansichten **Woche** (Standard; Zeitachse 7–18 Uhr links, stehen bleibend), **2 Wochen** (dichter, ohne Achse,
  Startzeiten auf den Karten), **Zeitleiste** (6–8 Wochen Überblick, Klick auf Tag springt in die Woche, Doppelklick zeigt den Tag im Drawer). ‹ Heute ›,
  KW. Bei 1280 rollt die Woche waagrecht (Mindestbreite je Tag), ab ca. 1440 passt sie.
- **Aufbau Woche:** Tage sind Spalten ohne Rahmen, getrennt durch eine feine Linie, gemeinsames Kopfband (Wochentag,
  Datum fett, Wetter klein; heute getönt mit „Heute“; Wochenende leicht getönt). Keine Beschriftung „Vormittag/
  Nachmittag“ auf der Tafel; Blockfenster fast unsichtbar.
- **Einträge als Rechtecke** auf der Zeitachse, volle Spaltenbreite mit 2 px Abstand zur Linie, 3 px Lücken und 3 px
  Ecken; **ein Rechteck je Einsatz** über die ganze Dauer (Aufteilung Aufbau/Putzen/Abbau nur im Drawer und Tooltip).
  Farben (Werte im Entwurf, `--t-*`, hell und dunkel, Text ≥ 4,5 : 1):
  Einsatz ruhiges Blau aus dem Akzent mit Haus-Zeichen · Besichtigung blasses Violett mit Auge · Blockiert neutral
  schraffiert mit Schloss · Mittagspause weiß mit feiner Kontur und Tasse · Fahrt grau, ohne Rahmen, kleine Schrift,
  mit Auto · Freie Zeit nur gestrichelte Kontur, „passt“ grün gestrichelt mit Haken · gewählt kräftigere Tönung und
  Ring innen · überbucht Warnrahmen.
- **Bedienung:** Klick wählt/abwählt (Karte und „passt“/„in der Nähe“); Doppelklick, Alt+Enter oder ⋯ › Details
  öffnet den Drawer; Ziehen verschiebt (auf Block, innerhalb des Blocks, zurück nach links); ohne Ziehen: ⋯ ›
  „Verschieben nach …“ (nächste 14 Tage mit „passt“/„in der Nähe“), Nach oben/unten, Zurück zu „Noch einzuplanen“.
  Klick auf freies Kästchen → Liste der passenden Aufträge. **Markieren** durch Ziehen über freie Bereiche → Blockiert,
  Abwesenheit, Tag fällt aus. ⋯ im Tageskopf: Vormittag/Nachmittag automatisch/voll/offen, Mittagspause einfügen,
  Tag fällt aus. Fahrt-Rechtecke sind nicht verschiebbar.
- Abwesenheit, Feiertag, Regentag: Schraffur auf der Spaltenfläche, keine Einträge möglich.

**Handy (< 900 px; geprüft bei 390):** Tagesliste mit wischbarem Tagesstreifen (Wetter klein), Abschnitte Vormittag/
Nachmittag mit kleinen Überschriften und ⋯, Karten mit „ca. von–bis“, Fahrt als leiser Text, Mittagspause als Zeile;
Tipp öffnet das Blatt; „Noch einzuplanen“ als Blatt; „Eintragen“-Knopf für Blockiert/Abwesenheit/Tag fällt aus; kein
Ziehen.

## 9. Daten (Entscheidung des Bauenden, im Plan festzulegen)

- `auftrag` (aus angenommenem Angebot; Felder für Phase 6 vorbereitet, Testdaten bis dahin) mit geschätzter Dauer aus
  der Kalkulation, Wunschzeitraum, Objekt.
- `planeintrag` (Art einsatz|besichtigung|blockiert|mittagspause, Datum, Block, Reihenfolge, Dauer, Bezug auf
  Auftrag/Anfrage, Titel) und `abwesenheit` (von–bis, Art), `tagstatus` (Ausfall, Blockstatus je Block).
- Geodaten und Fahrzeiten zwischengespeichert; Wetter zwischengespeichert.
- Jede Änderung in einer Transaktion; die Prüfung „passt in den Block“ und eine eindeutige Belegung für Kunden-
  Buchungen (Phase 6) liegen in der Datenbank (Spec v1 §10 „Termine ohne Doppelbuchung“).

## 10. Dem Bauenden überlassen

- Tabellenzuschnitt, Zwischenspeicher, Aufteilung der Komponenten; Ziehen mit HTML5 wie im Rechner.
- Genaue Abstände und Farbwerte innerhalb der Vorlage.

## 11. Klärungen (Entscheidungen des Bauenden nach der Prüfung)

1. **Lage der Einträge:** Ein Eintrag gehört zu Datum + Block (Vormittag/Nachmittag) und hat eine Reihenfolge;
   Einsätze und Besichtigungen folgen der Reihenfolge (Uhrzeit wird berechnet). Mittagspause und Blockiert haben eine
   feste Startzeit (Minuten ab Mitternacht) oder „ganzer Tag“; sie können auch zwischen den Blöcken liegen.
2. **Dauer eines Einsatzes:** Minuten aus der Kalkulation des Auftrags (`minutenGesamt`, also Rüstzeit einmal je
   Leistung + Putzen; optionale Positionen nur, wenn angenommen) + Abbau je Einsatz aus den Einstellungen. Der Inhaber
   kann die Dauer je Einsatz von Hand ändern (vermerkt).
3. **Aufträge in Phase 5:** Die Tabelle `auftrag` entsteht jetzt; angelegt werden Aufträge in Phase 5 nur über ein
   Entwicklungs-Skript aus festgeschriebenen Test-Angeboten. In Phase 6 legt die Annahme sie an. Keine Übergangs-
   Oberfläche.
4. **Wunschzeitraum** kommt aus der Anfrage (Text); „Sofort beginnen“ und das frühestmögliche Datum stehen am Auftrag
   (Spalten jetzt, befüllt ab Phase 6).
   **Auf der Tafel (Wunsch des Inhabers, 10.12.2026):** Gängige Wendungen („Frühjahr“, „vor Ostern“, „ab März“, „KW 12“ …)
   werden zu einem Zeitraum (nächstes Vorkommen). Ist ein Auftrag mit erkanntem Wunsch gewählt oder gezogen, sind Tage
   außerhalb abgeblendet (nur Anzeige, alles bleibt bedienbar) und im Kopf steht „Wunsch von …: Frühjahr (1.3.–31.5.)“;
   an der Karte führt „Zum Wunsch →“ in die Woche des Beginns.
5. **Datenbank-Absicherung:** In Phase 5 plant nur der Inhaber; jede Änderung eines Tages sperrt den Tag
   (Zeile in `tagstatus`, FOR UPDATE). Die Prüfung „passt“ und die eindeutige Kunden-Buchung je Block kommen in Phase 6
   über dieselbe Sperre; Überbuchen von Hand bleibt erlaubt (Warnung).
6. **Daueraufträge:** in Phase 5 nichts.
7. **Orte:** Koordinaten in einer Zwischenspeicher-Tabelle je normalisierter Adresse (mit Genauigkeit), Fahrzeiten
   je Ortspaar ebenso. ORS wird nur für aufeinanderfolgende Einträge und die Startfahrt abgefragt; „in der Nähe“ nutzt
   die Luftlinie aus den gespeicherten Koordinaten (keine ORS-Abfragen).
8. **Zeit:** Datum (date) + Block + Minuten ab Mitternacht, alles in Europe/Berlin; kein timestamptz für Planzeiten.
9. **Lange Einsätze (Entscheidung des Inhabers, 09.12.2026):** Ziel ist, einen Auftrag an einem Tag abzuschließen.
   - Passt ein Einsatz nicht in einen Block, kann er **über den ganzen Tag** laufen: er belegt Vormittag und Nachmittag,
     die Mittagspause liegt dazwischen (Einsatz wird auf der Tafel um sie herum gezeichnet). Für Kunden sind dann beide
     Blöcke belegt.
   - Für sehr große Aufträge gibt es zusätzlich ⋯ › **„Einsatz teilen“**: zwei Einsätze mit wählbarer Aufteilung, die
     sich unabhängig verschieben lassen (auch auf andere Tage).
   - Reicht es im Notfall nicht, darf ein Tag länger werden: der Einsatz läuft über das Blockende hinaus und zeigt den
     Warnrahmen „über …“; nichts wird verhindert.
   - **Auf der Tafel (Wunsch des Inhabers, 10.12.2026):** Ist ein Auftrag (mit Abbau) länger als ein leerer Block fasst
     (Vorgabe 240 − 30 Puffer = 210 Min.), aber nicht länger als ein leerer Tag (Vorgabe 8–12 Uhr ohne Puffer, 13–16:30 =
     450 Min.), zeigt die Tafel ganze Tage als „passt · ganzer Tag“ (beide Blöcke als Einheit, nie einzelne Kästchen). Ob er
     passt, entscheidet der Planungskern mit dem Einsatz am Ende des Vormittags (kein Block danach überbucht; der Puffer des
     Vormittags darf dabei aufgehen, eine verschobene Mittagspause gibt die Zeit zwischen den Blöcken frei). Ablegen oder Einplanen legt ihn gleich über den ganzen Tag
     (`einplanen` mit `ganzerTag`, ein Aufruf unter der Tagsperre). Länger als ein Tag: kein „passt“, an der Karte
     „Länger als ein Tag“ und „Teilen …“: Teil 1 (Vorgabe: was ein Tag fasst, ohne Abbau, auf 5 Min. abgerundet, also 430) über den
     ganzen Tag an einem gewählten Tag, der Rest bleibt als „2/2“ in „Noch einzuplanen“. Überbuchen von Hand bleibt.

## 12. Änderungen nach Abnahme (10.12.2026)

Die Abschnitte oben bleiben als Verlauf stehen. Nach der Abnahme am Bildschirm gilt, wo sie widersprechen:
- **Wochenende:** Samstag und Sonntag sind für den Inhaber normal planbar (§5, bereits oben vermerkt). Für Kunden (Phase 6, `freieBloecke`) bieten sie nur Blöcke an, die von Hand „offen“ sind.
- **2 Wochen** (§8): mit Zeitachse wie die Woche (statt „ohne Achse“); die Ansicht rollt per Ziehen an der Kopfzeile.
- **Zeitleiste** (§8): durchgehendes Raster mit feinen Linien, Tageshälften Vormittag/Nachmittag gefüllt nach Belegung (freie Hälften leer), Orte als Schilder, Monate abwechselnd getönt; Ziehen aus „Noch einzuplanen“ auf eine Hälfte plant ein.
- **Puffer** (§5): sichtbar in Woche, 2 Wochen und im Tag der Zeitleiste, auch bei Blöcken „voll“; er wird zusätzlich zur Mittagspause abgezogen (Formel wie in §5).
- Weitere Abweichungen von Entwurf und Spec stehen in `tectovia/docs/plans/2026-12-09-plantafel-offen.md`.
