# Rechner nach Geschossen, Anfrage-Seite und Angebotsvorschau – Design

Stand: 09.12.2026. Grundlage: Rückmeldungen des Inhabers zur ersten Rechner-Seite (Phase 4, Task 5) und der klickbare
Entwurf `tectovia/docs/entwuerfe/phase-4-rechner.html`, den der Inhaber in mehreren Runden ausprobiert und angepasst hat.
Der Entwurf ist die verbindliche Vorlage für Aussehen und Verhalten; wo dieses Dokument und der Entwurf abweichen, gilt
dieses Dokument. Übergeordnet gilt `tectovia/docs/specs/2026-12-08-betrieb-v1-design.md` (Spec v1).

## 1. Warum

Der Inhaber findet die Anfrage-Seite und den Rechner aus Phase 4 unübersichtlich: rechts viele einzelne Boxen und eine
lange Auflistung, Zuschläge über „Teilmengen“ sind zu kompliziert. Er rechnet vor Ort **Geschoss für Geschoss**, nicht
Leistung für Leistung. Gut findet er, dass die Fotos beim Kalkulieren daneben offen sind. Ziel: Ein Angebot entsteht
schnell, wie man ein Haus abläuft, und vor dem Festschreiben sieht er das echte Angebot.

## 2. Ziele, Nicht-Ziele, Anti-Ziele

**Ziele**
- Rechner nach Bereichen (Geschosse und weitere Bereiche) mit Positionen; Artikel als Kacheln per Ziehen oder Klick.
- Zuschläge per Ziehen oder Antippen an Positionen oder ganze Geschosse; je Position einzeln abschaltbar.
- Höhenzuschlag automatisch aus der Ebene des Geschosses.
- Ruhige Anfrage-Seite mit einem nächsten Schritt.
- Kunde: bestehenden Haben-Kunden schon beim manuellen Anlegen wählen; Hinweis „Passt zu Kunde … in Haben“; Einsatzort als
  eine Zeile.
- Vorschau des Angebots: schnell beim Rechnen (nachgebaut) und echt aus Haben vor dem Festschreiben.

**Nicht-Ziele**
- Angebot senden, Terminvorschläge, Annahmeseite (Phase 5).
- Mehrere Objekte in einem Angebot.
- Zuschläge beeinflussen die Zeitschätzung (bleibt wie heute: nein).

**Anti-Ziele** (wäre ein Fehlschlag, auch wenn es technisch läuft)
- Der Kunde sieht im Angebot die Aufschlüsselung nach Geschossen oder Zuschlägen als Preise. Er sieht je Leistung **einen**
  Festpreis; der Umfang steht als Text darunter.
- Eine Formular-Anfrage legt automatisch einen Kontakt in Haben an (vom Inhaber ausgeschlossen).
- Preise in Betrieb und im Haben-PDF weichen ohne Hinweis voneinander ab.
- Ziehen ist der einzige Weg (Barrierefreiheit, Handy).

## 3. Rahmen

- Alles aus Spec v1 und den Global Constraints des Phase-4-Plans gilt weiter: Preise brutto in Betrieb, Geld in Cent,
  Prozente in Basispunkten, Mengen in Zehnteln; der Server rechnet selbst und speichert einen Schnappschuss der Regeln;
  Haben-Aufrufe wiederholbar; Innenteil wie Haben (DESIGN.md), Desktop und Handy getrennt geplant und geprüft.
- Haben-Dateien bleiben unverändert, **außer** einer kleinen Fork-Erweiterung (Abschnitt 9), eingetragen in
  `tectovia/FORK-AENDERUNGEN.md` wie die Erweiterungen aus Phase 1.
- Bestehende Angebote: Es gibt nur Testdaten in der Dev-Datenbank und noch keine festgeschriebenen echten Angebote.

## 4. Ansätze

| Ansatz | Kurz | Bewertung |
|---|---|---|
| A. Nur neue Oberfläche über dem heutigen Modell | Geschosse werden auf „Teilmengen“ der Kalkulation je Leistung abgebildet | Verworfen: Zuschläge je Position, Abschalten je Position und Kopieren lassen sich mit Teilmengen nicht sauber ausdrücken; der Rechenweg würde unverständlich. |
| **B. Positionsmodell** (gewählt) | Ein Angebot hat Bereiche, ein Bereich hat Positionen (Art, Menge, Preis, Zuschläge, Abschaltungen). Der Festpreis je Leistung ist die Summe ihrer Positionen, dann Mindestpreis. | Bildet genau ab, was der Inhaber im Entwurf bedient. Rechenkern und Speicherung werden umgebaut; Angebotszeilen an Haben bleiben wie heute (eine Zeile je Leistung). |
| C. Positionen als eigene Angebotszeilen in Haben | Jede Position wird eine Zeile im Haben-Angebot | Verworfen: widerspricht „ein Festpreis je Leistung“ (Spec v1) und zeigt dem Kunden die Aufschlüsselung. |

Gewählt: **B** (Entscheidung des Bauenden; der Inhaber hat die Technik überlassen).

## 5. Begriffe

| Begriff | Bedeutung |
|---|---|
| **Bereich** | Teil eines Angebots: ein **Geschoss** (Art `geschoss`) oder ein weiterer Bereich: Dach, Außenflächen, Wintergarten, Keller. Hat einen frei wählbaren **Namen** und bei Geschossen eine **Ebene**. |
| **Ebene** | EG, 1. OG, 2. OG, 3. OG, Dachgeschoss; bestimmt den Höhenzuschlag des Geschosses. Mehrere Geschosse dürfen dieselbe Ebene haben (z. B. „Haupthaus“ und „Anbau“, beide EG). Der Bereich „Dach“ hat eine eigene Höhe. |
| **Position** | Zeile in einem Bereich: Art (Fenstertyp bzw. Einheit einer Leistung), Menge, Einzelpreis (Liste oder von Hand), eigene Zuschläge, abgeschaltete Zuschläge. Gehört genau zu einer Leistung. |
| **Bereichszuschlag** | Zuschlag am ganzen Bereich; gilt für alle Positionen darin, je Position abschaltbar. |
| **Positionszuschlag** | Zuschlag an einer einzelnen Position. |
| **Höhe** | Zuschlag aus der Ebene (automatisch, Bereichszuschlag) oder als „Höhe von Hand“ an einer Position in einem Bereich ohne Höhe. Zählt nie doppelt. |
| **Baustein** | Kachel einer Art in der rechten Spalte; Favoriten oben. |
| **Ziel** | Bereich, in den ein Klick auf einen Baustein einfügt; markiert nur mit der Marke „Ziel“ im Kopf. |

## 6. Rechner

### 6.1 Regeln der Berechnung
- Grund je Position = Menge × Einzelpreis (Zehntel, je Schritt auf ganze Cent kaufmännisch gerundet).
- Prozentzuschläge auf den Grund der Position; Zuschläge in € je Einheit × Menge; Zuschläge mit festem Betrag einmal je
  Position (bleibt möglich, im Entwurf nicht gezeigt).
- Höhe: Bereichszuschlag aus der Ebene; Höhe von Hand nur, wenn die Position keine Bereichshöhe hat (Bereich ohne Höhe oder
  dort abgeschaltet).
- Festpreis je Leistung = Summe der Positionen dieser Leistung über alle Bereiche, mindestens Mindestpreis der Leistung.
  Ein von Hand überschriebener Festpreis je Leistung bleibt möglich (wie heute, mit Rechenergebnis zum Zeitpunkt).
- Zeit = Rüstzeit je Leistung + Σ Minuten je Art × Menge (wie heute).
- Umfangstext je Leistung für das Angebot: nach Bereichen gruppiert, nur Mengen > 0, z. B.
  „EG: 6 × Fenster normal, 1 × Balkontür · 1. OG: 4 × Fenster normal · 6 m² Glasgeländer“; bei nur einem Bereich ohne
  Bereichsnamen. Name des Bereichs im Text: Ebene-Kurzform für unbenannte Geschosse, sonst der Name.
- Anfahrt wie heute (Schnappschuss am Angebot), immer die **letzte** Zeile vor der Summe, auch im Haben-Angebot.
- Weitere Zeilen (Material, Sonderwunsch, optionale Positionen) wie heute, vor der Anfahrt.

### 6.2 Einstellungen
- Neu: Höhenzuschlag je Ebene (Vorgabe EG 0 %, 1. OG 20 %, 2. OG 25 %, 3. OG 30 %, Dachgeschoss 25 %, Dach 30 %).
- Der bisherige Zuschlag der Gruppe „Höhe“ entfällt als freie Gruppe; „Höhe von Hand“ nutzt einen einstellbaren Satz
  (Vorgabe 20 %).
- Favoriten der Bausteine werden gespeichert (gelten für alle Angebote).
- Alle Regeln (Preise, Zuschläge, Höhen) gehen in den Schnappschuss des Angebots; Änderungen danach zeigen wie heute
  „Preise haben sich geändert. Neu rechnen?“.

### 6.3 Desktop (≥ 900 px; geprüft bei 1280 und 1568)
- **Drei Spalten:** Fotos links (einklappbar zu einem schmalen Streifen; Breite clamp 330–370 px, bis 1366 px 240 px),
  Rechner in der Mitte (Rest), Bausteine rechts (fest 294 px).
- **Bildlauf:** Die Seite scrollt nicht; Kopf und Zuschlagleiste stehen. Jede Spalte scrollt für sich bis zum unteren
  Fensterrand, ohne Weitergabe an andere Spalten (`overscroll-behavior: contain`). Schmale Bildlaufleisten wie in Haben.
- **Zuschlagleiste** oben im Rechner: gleich große Marken (Höhe von Hand, Verschmutzung, Erschwernis, Erstreinigung).
  Ziehen auf Position oder Bereichskopf; oder antippen → Ziele antippen → „Fertig“/Esc.
- **Bereiche** als gerahmte Gruppen mit Kopf (Name, Anzahl, Marke „Ziel“, Höhe und Bereichszuschläge als Marken mit ×,
  Summe, ⋯). ⋯: Umbenennen, Ebene (Höhe), Nach oben/unten, Geschoss kopieren, Bereich entfernen. „+ Geschoss“ legt das
  nächste Geschoss mit passender Ebene an; „+ Bereich“ die übrigen Bereiche.
- **Positionszeile, eine Zeile:** Griff · Name der Art (Klick öffnet kurze Liste) · Menge (ein Feld mit − | Zahl+Einheit
  | +, Pfeiltasten) · je Zuschlagsart in Verwendung eine Spalte (Abstand 10 px nach der Menge) · Einzelpreis (Klick: von
  Hand) · Betrag (Klick: Rechenweg) · ⋯ (Verschieben nach …, Teil verschieben …, Position kopieren, Einzelpreis von Hand,
  Listenpreis nutzen, Position entfernen). Alle Bereiche haben dieselben Spalten. Der Name kürzt mit „…“ (voller Name im
  title); die Zeile bleibt bei 1280 px mit vier Zuschlagsspalten einzeilig.
- **Zuschlagszelle:** Bereichszuschlag „15 %“ (Klick: „aus“ für diese Position, gestrichelt, erneut: an); Positionszuschlag
  hervorgehoben (Klick entfernt); sonst „–“, im Anhänge-Modus „+“. Schrift 13 px, Höhe 26 px.
- **Bausteine:** gleich große Kacheln (2 Spalten, 65 px hoch), Gruppen: Favoriten, Fenster und Türen, Glasflächen (m²),
  Dach, Außenflächen, Wintergarten; Stern schaltet Favorit. Ziehen auf einen Bereich legt eine Position mit Menge 1 an oder
  erhöht dieselbe Art dort um 1; Klick fügt im Ziel ein. Einen Knopf „+ Position“ in den Bereichen gibt es am Desktop
  nicht (Wunsch des Inhabers); hinzugefügt wird nur über die Bausteine.
- **Vorbelegung:** Die Angaben des Kunden stehen zuerst im Erdgeschoss mit dem Hinweis „Vom Kunden: bitte auf die Geschosse
  verteilen“ (wegklickbar).
- **Unten:** schmale Leiste am Fuß der mittleren Spalte mit Gesamt, Zeit und „Weiter zu Kunde und Angebot“; am Ende der
  Spalte die **Angebotsvorschau** (6.5).

### 6.4 Handy (< 900 px; geprüft bei 390)
- Reiter „Rechner“ / „Fotos“; normaler Bildlauf der Seite.
- Zuschlagleiste seitlich wischbar; nur Antippen (kein Ziehen).
- Bereiche einklappbar; Zeile zweizeilig (Name, Betrag, ⋯ / Menge, Einzelpreis); Zuschläge als kleine Schalter unter dem
  Namen mit denselben drei Zuständen.
- „+ Hinzufügen“ öffnet die Bausteine als Blatt von unten (Ziel wählbar, Favoriten zuerst, Antippen fügt hinzu).
  Zusätzlich hat jeder Bereich am Ende „+ Position“, das dasselbe Blatt mit diesem Bereich als Ziel öffnet.
- Feste Leiste unten mit Gesamt, Zeit, „+ Hinzufügen“, „Weiter“, mit Abstand für `safe-area-inset-bottom`, verdeckt keine
  Eingabe.

### 6.5 Angebotsvorschau beim Rechnen (nachgebaut)
- Ersetzt den bisherigen Summenkasten: ein Blatt im Stil eines Angebots, das sich beim Rechnen sofort ändert.
- Inhalt: je Leistung Bezeichnung und Beschreibung aus dem Haben-Artikel (wie im späteren Angebot), darunter der
  Umfangstext, rechts der Festpreis; dann weitere Zeilen, optionale Positionen gedämpft („nicht in der Summe“), Anfahrt;
  Summe inkl. USt, darin USt je Satz (Satz aus dem Artikel, wo bekannt), Zeitschätzung außerhalb des Blatts.
- Kennzeichnung „Vorschau – das verbindliche Angebot erstellt Haben“. Kein Briefkopf, keine Textbausteine.
- Eingaben (km der Anfahrt, weitere Zeilen) stehen über dem Blatt, nicht darin.

## 7. Anfrage-Seite

- Kopf: Name, Status, Leistungen, Kanal, Eingang; **ein** Hauptknopf „Angebot kalkulieren“ (bzw. „Angebot weiter
  bearbeiten“ / Stand des Angebots); Status ändern im Menü.
- Desktop: links Angaben des Kunden (kompaktes Raster) und Fotos nach Schritten; rechts **eine** Seitenspalte mit Trennlinien
  statt vieler Karten: Kontakt mit Hinweis „Passt zu Kunde … (K-…) in Haben · übernehmen“ (Treffer über E-Mail, dann Name),
  Wunschzeitraum und Nachricht, Foto-Link als eine Zeile, Notiz, ggf. Angebot (Status, Nummer, Summe).
- „übernehmen“ merkt den Haben-Kunden an der Anfrage vor; beim Angebot ist er dann gewählt. Es wird nichts in Haben
  angelegt.
- Handy: eine Spalte (Kontakt, Angaben, Fotos, Nachricht, Notiz), Hauptknopf unten fest.
- Die Leiste klappt auf Anfrage-Seiten weiter automatisch ein (Phase 4).

## 8. Kunde und Einsatzort

- Formular-Anfragen legen **nie** automatisch einen Kontakt in Haben an.
- Beim manuellen Anlegen einer Anfrage kann ein bestehender Haben-Kunde gesucht und gewählt werden; Kontaktfelder werden
  dann daraus vorbelegt.
- Schritt „Kunde“ vor dem Angebot: Kunde als eine Zeile „Maria Huber (K-1042) aus Haben · ändern“, darunter
  „Einsatzort: wie Rechnungsadresse · ändern“; „ändern“ klappt das Formular auf. Kein eigener Block „Einsatzort“.
  Vorhandene Einsatzorte des Kunden stehen beim Ändern zur Auswahl.

## 9. Echtes PDF vor dem Festschreiben (Fork-Erweiterung)

- Neuer Endpunkt im Haben-Fork: **`GET /api/v1/angebote/{id}/vorschau`** liefert das PDF eines **Entwurfs**, so wie Haben
  es beim Festschreiben erzeugen würde (Briefkopf, Textbausteine, Layout), ohne Nummer zu vergeben und ohne etwas zu
  speichern. Nur für Entwürfe mit `externalSource = "betrieb"`; Recht wie `angebote:entwuerfe`. Vertragstest wie in Phase 1.
- Betrieb zeigt auf der Seite „Angebot in Haben“ dieses PDF eingebettet neben „Festschreiben“; nach „Entwurf
  aktualisieren“ wird es neu geholt. Ohne aktuellen Entwurf in Haben gibt es kein PDF, nur die Vorschau aus 6.5.
- Die Route in Betrieb ist nur mit Sitzung erreichbar, `Cache-Control: private, no-store` (wie das PDF aus Phase 4).

## 10. Daten und Übergang

- Neues Speichermodell für Bereiche und Positionen je Angebot (Tabellen oder strukturiertes JSON – Entscheidung des
  Bauenden), Kalkulation je Leistung bleibt als Ergebnis mit Schnappschuss, Festpreis und Handpreis bestehen.
- Der Server rechnet aus Bereichen und Positionen neu; der Browser rechnet live mit demselben reinen Rechenkern.
- Zuschlag-Gruppe „Höhe“ und `Eingabe.zuschlaege[].mengeZehntel/typ` (Teilmengen) entfallen.
- Bestehende Entwürfe im alten Format: nur Testdaten. Sie werden beim Öffnen in einen Bereich „Erdgeschoss“ übernommen
  (Mengen als Positionen, Zuschläge auf ganze Mengen als Positionszuschläge, Teilmengen verfallen mit Hinweis), oder sie
  werden verworfen, wenn das einfacher ist – Entscheidung des Bauenden, im Bericht nennen.
- Festgeschriebene Angebote bleiben unverändert lesbar.

## 11. Klärungen (Entscheidungen des Bauenden nach der Prüfung des Dokuments)

1. **Art und Leistung:** Jede Art gehört genau zu einer Leistung: Fenstertypen und Glasflächen → Fensterreinigung,
   Solarmodule → Solarreinigung, Meter Rinne → Dachrinnenreinigung, m² Stein → Steinreinigung, m² Wintergarten →
   Wintergartenreinigung. Positionen jeder Leistung dürfen in jedem Bereich stehen. Eine Leistung mit Einheit „pauschal“
   ist eine Position „Pauschale“ mit Menge 1. Mindestpreis und Rüstzeit gelten einmal je Leistung, der Grundpreis je
   Position.
2. **Neue Leistung beim Rechnen:** Ein Baustein einer Leistung, die der Kunde nicht angefragt hat, ist erlaubt (etwas
   vor Ort mitanbieten). Die Leistung erscheint dann mit eigener Zeile im Angebot. Fehlt ihr der Haben-Artikel, zeigt
   der Rechner den Hinweis aus Phase 4, bevor ein Entwurf in Haben entsteht.
3. **Zuschläge:** Die Marken der Leiste stehen für Zuschläge nach Name (z. B. „Starke Verschmutzung“). Der Wert kommt aus
   den Einstellungen der Leistung der jeweiligen Position; hat eine Leistung diesen Zuschlag nicht, lässt er sich dort nicht
   anhängen (Hinweis statt Ablegen) und die Zelle bleibt leer. Je Gruppe höchstens ein Zuschlag an einer Position;
   Prozentzuschläge werden addiert, alle auf den Grund der Position (nicht aufeinander).
4. **Höhe je Bereich:** Geschosse nach Ebene, zusätzlich Ebene „UG/Keller“ mit 0 %. Dach hat seine eigene Höhe.
   Außenflächen und Wintergarten haben keine Höhe; dort ist „Höhe von Hand“ möglich.
5. **Preise von Hand:** Ein Einzelpreis von Hand ist der Grund für die Prozentzuschläge der Position. „Neu rechnen“ nach
   geänderten Preisen behält Einzelpreise von Hand. Ein Festpreis je Leistung von Hand bleibt bei späteren Änderungen
   stehen und wird wie in Phase 4 als veraltet gemeldet („Von Hand gesetzt, als die Rechnung … ergab“).
6. **PDF aus Haben:** Die Vorschau zeigt immer den Stand des Entwurfs in Haben. Ist Betrieb neuer als der Entwurf in Haben,
   steht statt des PDFs „Erst Entwurf aktualisieren“ (wie beim Festschreiben in Phase 4).
7. **„Passt zu Kunde“:** nutzt die vorhandene Suche über die Haben-Schnittstelle (`GET /kontakte?q=`), keine weitere
   Fork-Erweiterung. Bei mehreren Treffern steht der beste Treffer (E-Mail vor Name) da, dazu „weitere Treffer“.

## 12. Dem Bauenden überlassen

- Tabellen vs. JSON für Bereiche/Positionen; Aufteilung der Komponenten und Hooks.
- Bibliothek für Ziehen (Haben nutzt dnd-kit in `useSortableList`; wiederverwenden, wenn passend).
- Genaue Breiten innerhalb der genannten Grenzen; Text der Hinweise im Stil von DESIGN.md.
