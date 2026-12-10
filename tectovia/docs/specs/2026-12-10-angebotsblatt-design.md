# Kalkulation als Angebotsblatt – Design

Stand: 10.12.2026. Grundlage ist der klickbare Entwurf `tectovia/docs/entwuerfe/phase-6-kalkulation-als-angebot.html`. Der Inhaber
hat ihn am 10.12.2026 in vielen Runden angepasst und dann abgenommen („so sieht es gut aus“). Der Entwurf gilt als Vorlage für
Aussehen, Texte und Verhalten. Wo dieses Dokument vom Entwurf abweicht, gilt dieses Dokument.

Übergeordnet gelten weiter:
- `2026-12-08-betrieb-v1-design.md` (Spec v1),
- `2026-12-09-rechner-umbau-design.md` (Positionsmodell, Zuschläge, Höhen).

Dieses Dokument ersetzt dort nur, was hier ausdrücklich steht.

## 1. Warum

Der Rechner nach Bereichen (Phase 4b) funktioniert, aber der Inhaber sieht beim Rechnen nicht, wie das Angebot aussieht. Der Text
„EG: 1 × Fenster klein, 2 × Fenster normal … · 1. OG: …“ ist bei einem normalen Haus lang und unübersichtlich, und eine Gesamtzahl
fehlt. Ziel ist, dass er direkt im Angebot rechnet: Das Blatt sieht aus wie das PDF, und der Rechner ist die Position.

## 2. Entscheidungen des Inhabers (10.12.2026)

| Thema | Entscheidung |
| --- | --- |
| Aufbau | In der Mitte das Blatt wie das PDF: Kopf, Einleitung, Positionen, Summen, Satz zu § 35a, Schlusstext. Ein Klick in eine Position öffnet ihren Rechner. Die offene Position ist hellblau getönt und hat links einen Balken. Zugemacht wird sie mit „Fertig“ unten rechts. |
| Seiten | Links Fotos wie heute, zuklappbar. Dazwischen ein schmaler Streifen „Zuschläge · nur intern“ mit gleich großen Kacheln. Rechts „Bausteine“. Gebaut wird für den PC; das Handy muss nur benutzbar bleiben. |
| Jede Leistung gleich | Jede Leistung wird eine Zeile: Titel „Fensterreinigung, 16 Stück“, darunter der änderbare Text, 1 Psch., Preis = Gesamt = Festpreis. Die Gesamtzahl zählt alles in der Haupteinheit; Türen und Dachfenster zählen als Stück mit. |
| Kein Umfangtext | Die Aufteilung nach Geschossen steht nicht mehr im Angebot. Sie steht später in der Anlage (Plan 3). |
| Zuschläge | Sie sind nur intern und erscheinen nie im Kundentext. |
| Text unter der Position | Er ist im Angebot direkt änderbar. Die Vorgabe kommt aus dem Haben-Artikel. |
| Reihenfolge | Positionen lassen sich verschieben. Die Anfahrt steht immer zuletzt, auch hinter optionalen Positionen. |
| Entfernen | Rotes × rechts neben der Position, danach „Position entfernt · Rückgängig“. |
| Neue Positionen | Nur über die Bausteine rechts. Eine fehlende Leistung kommt dabei als neue Position dazu; „Freie Position“ ist eine Kachel unter „Sonstiges“. |
| Bereiche | Sie sind frei benennbar (Klick auf den Namen), mit Vorschlägen je Leistung (Hof, Einfahrt, Süddach …). Gleiche Arten darf es mehrfach geben. Ebene (Höhe) wird im ⋮-Menü gesetzt. Jeder Bereich lässt sich kopieren. |
| Maße | Im Mengenfeld geht auch „10 × 5 + 3 × 2“. Die Menge wird ausgerechnet, das Maß bleibt gespeichert (für die Anlage). Drückt man danach + oder −, fällt das Maß weg. |
| 10-%-Regel | Der Festpreis gilt, außer das Aufmaß weicht um mehr als 10 % ab. Der Satz steht im Schlusstext. Bei der Rechnung wird die Regel erst in der Rechnungs-Phase angewandt. |
| Unterleistungen | Fugen füllen (Varianten Sand, Harz, Polymersand) und Imprägnierung stehen als 4.1/4.2/4.3 unter Steinreinigung. Dazu kommt eine Fork-Erweiterung für die gegliederte Nummerierung (Plan 2). |
| Leistungen anlegen | Der Inhaber legt Leistungen, Arten bzw. Varianten und die Zuordnung zu einer Hauptleistung künftig selbst in den Einstellungen an (Plan 2). |
| Anlage | Die Aufstellung je Leistung und Bereich (ohne Preise, mit Maßen) wird ein PDF. Betrieb hängt es beim Versand an die eigene Mail und zeigt es auf der Annahmeseite (Plan 3, Phase 6). Die Haben-API kennt keine Anhänge an Angebote. |
| Aufmaß | Maße kommen vom Kunden (Anfrage), aus der Besichtigung oder vom Nachmessen bei der Ausführung, die Rechnung nimmt das neueste. Die Aufmaß-Seite fürs Handy ist ein eigener Schritt nach Plan 3; im Entwurf ist sie nur eine Platzhalter-Kachel. |

## 3. Datenmodell

| Änderung | Warum |
| --- | --- |
| `angebot_bereich.leistung_id` (NOT NULL, FK `leistung`) | Ein Bereich gehört zu **einer** Leistung. Spec Rechner-Umbau §11.1 hatte Positionen jeder Leistung in jedem Bereich erlaubt. Der abgenommene Entwurf zeigt aber jeden Rechner in seiner Position mit eigenen Bereichen (Hof, Einfahrt …), und die Anlage gliedert je Leistung. Die Migration teilt geteilte Bereiche je Leistung auf. |
| `angebot_position.mass` (text, null) | Maß wie getippt, normiert („10 × 5 + 3 × 2 m“) |
| `angebot_bereich.notiz` (text, null) | Notiz für die Anlage („Terrasse hinten, Gefälle“) |
| `kalkulation.reihenfolge` (int) und `angebot_zeile.reihenfolge` in **einer** Zählung je Angebot | Leistungen und freie Zeilen lassen sich gemeinsam verschieben. Die Anfahrt hat keine Zeile und steht immer zuletzt. |
| `kalkulation.text` (text, null) | Text unter der Position; null bedeutet Detail des Haben-Artikels |
| `angebot.einleitung`, `angebot.schluss` (text, null) | Texte des Angebots; null bedeutet Vorgabe aus `lib/angebot-texte.ts`. Sie gehen als `intro`/`note` an Haben. |

Der Bereich behält `art` und `ebene`. Das Menü „Ebene (Höhe)“ setzt beide zusammen:
- EG, 1. OG, 2. OG, 3. OG, DG bzw. UG: `geschoss` mit der passenden Ebene,
- Dach: `dach`,
- Boden: `aussen`,
- Wintergarten: `wintergarten`.

Der Name bleibt dabei unverändert.

## 4. Was an Haben geht

Je Leistung eine Zeile:
- `description` = „<Artikelbezeichnung oder Leistungsname>, <Menge> <Einheit>“,
- `detail` = `kalkulation.text` ?? Artikeldetail,
- `quantity` 1000, `unit` „Psch.“, `unitPrice` = Festpreis,
- Steuersatz und § 35a aus dem Artikel.

Die freien Zeilen behalten ihre Werte (Zusatz oder optional) und stehen in der gemeinsamen Reihenfolge. Die Anfahrt kommt als
letzte Zeile, nach den optionalen. `intro` und `note` gehen dazu mit.

Menge und Einheit im Titel kommen aus `leistung.eingabeEinheit`:

| Einheit | Gezählt wird | Im Titel |
| --- | --- | --- |
| `typen` | Positionen mit Typ-Einheit `stueck` | „16 Stück“ |
| `modul` | alle | „24 Stück“ |
| `m2` | alle | „95 m²“ |
| `meter` | alle | „32 m“ |
| `pauschale` | – | ohne Menge, nur der Name |

Zehntel werden mit Komma geschrieben („12,5 m²“).

## 5. Abweichungen vom Entwurf (bewusst)

- **Briefkopf, Fußzeile und Betreff** zeigt das Blatt in Betrieb nicht: Die setzt Haben, und Betrieb kennt die Firmendaten nicht.
  Über „Echtes PDF aus Haben“ sieht man das fertige Blatt. Im Blatt stehen Empfänger, Datum, gültig bis und Leistungsort.
- **„Die genaue Aufstellung … in der Anlage“** kommt erst mit Plan 3 in den Schlusstext, wenn es die Anlage gibt.
- **Unterleistungen, Varianten und Gruppen-Nummern** kommen mit Plan 2, die **Anlage** mit Plan 3.
- **Die Spalte „Sonstiges“** enthält in Plan 1 „Freie Position“ und die Platzhalter-Kachel „Aufmaß übernehmen“ (gesperrt).
- **Zuschlagsspalten** im Rechner bleiben je Gruppe wie in der App: Höhe, Verschmutzung, Erschwernis, Erstreinigung. Ihre Kürzel
  lauten HÖ, VS, EW, ER, der volle Name steht im Tooltip. Die Kacheln im Streifen zeigen den Zuschlag mit dem Kürzel seiner Gruppe.

## 6. Pläne

1. `tectovia/docs/plans/2026-12-10-angebotsblatt.md`: Blatt, Rechner in der Position, Datenmodell aus §3, Haben-Zeilen aus §4,
   Bereiche, Maße, Bausteine, Fotos, Rückgängig.
2. Leistungen in den Einstellungen anlegen, Varianten, Unterleistungen mit 4.1/4.2. Dazu der Fork-Endpunkt in
   `apps/web/src/server/modules/api/tectovia-angebote.ts`, der `groupedNumbering` am Angebot setzt, eingetragen in
   `tectovia/FORK-AENDERUNGEN.md`. Plan 2 wird nach Plan 1 geschrieben.
3. Anlage als PDF und Angebotsversand (Phase 6). Wird mit Phase 6 geplant.

## 7. Plan 2: Leistungen selbst anlegen (Entscheidungen 10.12.2026)

| Thema | Entscheidung |
| --- | --- |
| Wo | Neue Leistungen gibt es nur im Angebot (Bausteine im Rechner). Anfrageformular, Website-Schnittstelle und Foto-Seite bleiben bei den fünf festen Schlüsseln (fenster, wintergarten, solar, stein, dachrinne). |
| Anlegen | In Einstellungen › Leistungen: „+ Leistung“ mit Name, Startbereich (Geschoss, Dach, Außenbereich, Wintergarten), optional Hauptleistung, Mindestpreis, Rüstzeit. Umbenennen, Reihenfolge ändern, ausblenden. Löschen nur, solange kein Angebot sie nutzt. Der Schlüssel wird aus dem Namen gebildet und ist danach fest. |
| Arten | Jede Leistung hat Arten (bisher nur Fenster): Name, Einheit (Stück, m², Meter, Pauschale), Preis je Einheit (brutto), Material je Einheit (brutto, Vorgabe 0), Minuten je 10 Einheiten, aktiv. Anlegen, umbenennen, ausblenden, ordnen. Die bisherigen Leistungen mit einer Einheit werden zu einer Art (Solarmodul je Stück, Glasfläche je m², Fläche je m², Dachrinne je Meter). Titelmenge im Angebot: Haupteinheit = Einheit der ersten Art. |
| § 35a | Arbeitsanteil = Preis − Material; Zuschläge, Höhe und Mindestpreis zählen zur Arbeit. Hat eine Leistung Material > 0, gehen zwei Haben-Zeilen: „<Titel>“ (Arbeit, § 35a wie Artikel) und „Material: <Arten>“ (ohne § 35a, Artikel „Material“). Summe beider = Festpreis. Ohne Material eine Zeile wie bisher. |
| Haben-Artikel | Beim Anlegen einer Leistung legt Betrieb in Haben einen Artikel an (Nummer L-<Kürzel>, Name, Text leer, 19 %, brutto, § 35a an) und verknüpft ihn; für Materialzeilen einmalig einen Artikel „Material“ (L-MAT, § 35a aus). Auswahl eines vorhandenen Artikels bleibt möglich. |
| Unterleistungen | Eine Leistung kann einer Hauptleistung zugeordnet sein (Fugen füllen, Imprägnierung → Steinreinigung). Im Angebot stehen sie direkt unter der Hauptleistung; in Haben als Gruppe: erste Zeile mit Überschrift = Name der Hauptleistung, Hauptleistung selbst als erste Unterposition mit ihrem Gruppennamen (Vorgabe „Reinigung“), letzte Zeile der Gruppe mit Zwischensumme, damit Folgendes wieder oben zählt. Nummern vergibt Haben (z. B. 2. / 2.1 / 2.2). |
| Fork | Neuer Endpunkt in `apps/web/src/server/modules/api/tectovia-angebote.ts`: `POST /angebote/{id}/gliederung` (POST statt PUT: Habens Router nimmt Körper nur bei POST und PATCH) mit `{ gegliedert: boolean }`, setzt `groupedNumbering` eines Entwurfs der Quelle „betrieb“; Recht `angebote:entwuerfe`. Eintrag in `tectovia/FORK-AENDERUNGEN.md`. Betrieb setzt ihn bei jedem Abgleich (gegliedert, sobald eine Gruppe existiert). |
| Nicht in Plan 2 | Anlage, Versand, Annahme (Phase 6, anderer Agent). Kein Anfassen des Satzes „Die genaue Aufstellung … in der Anlage“. |
