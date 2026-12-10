# Angebotsblatt: offene Punkte und Ergebnisse

- **Anrede vor der Einleitung (Task 3):** Haben setzt vor `intro` eines Angebots keine Anrede. Geprüft im Quelltext von Haben:
  `packages/dokumente/templates/layout-basis.typ`, `einleitung()` druckt nur die Einleitung; eine Anrede (`salutation`) gibt es nur
  bei Mahnungen. Darum beginnt `VORGABE_EINLEITUNG` jetzt mit „Guten Tag,“ und einer Leerzeile. Offen: einmal in der
  Haben-Vorschau (`/angebote/{id}/vorschau`) mit echtem Entwurf ansehen (nicht im Browser geprüft).

## Abweichungen vom Entwurf

Bewusst, aus Spec §5:

- Briefkopf, Fußzeile und Betreff zeigt das Blatt in Betrieb nicht. Die setzt Haben. Im Blatt stehen Empfänger, Datum, gültig bis und
  Leistungsort. Das fertige Blatt sieht man über „Echtes PDF aus Haben“.
- „Die genaue Aufstellung … in der Anlage“ kommt erst mit Plan 3 in den Schlusstext, wenn es die Anlage gibt.
- Unterleistungen, Varianten und Gruppen-Nummern kommen mit Plan 2, die Anlage mit Plan 3.
- Die Spalte „Sonstiges“ enthält „Freie Position“ und die gesperrte Platzhalter-Kachel „Aufmaß übernehmen“.
- Zuschlagsspalten bleiben je Gruppe wie in der App (HÖ, VS, EW, ER; voller Name im Tooltip). Die Kacheln im Streifen zeigen das Kürzel.

## Entscheidungen beim Bauen

- **Solar und Dachrinne starten in „Dach“.** Die Vorbelegung legt ihre Angaben in „Dach“ an, damit die Höhe Dach (30 %) greift. Vorher
  lagen sie im Erdgeschoss ohne Höhe. Preise neuer Entwürfe für Solar und Dachrinne sind dadurch um 30 % höher. Dem Inhaber melden.
- **Fenster starten immer im „Erdgeschoss“.** Die Angaben der Anfrage kennen keine Geschosse.
- **Bereichsname bestimmt die Art.** `bereichAnlegen` leitet Art und Ebene aus dem Namen ab, wenn sie fehlen (Geschossname gibt Geschoss
  mit Ebene, sonst Startbereich der Leistung). Aliase: „Keller“ gibt Untergeschoss, „Wintergarten“ gibt Wintergarten.
- **Eigener Helfer für die Reihenfolge** (`reihenfolge.ts`). Die Zeilen eines Angebots werden gemeinsam gezählt, die Anfahrt steht zuletzt.
- **Leistung ohne Position bleibt stehen** (Wunsch des Inhabers, 10.12.): Die Vorbelegung legt je angefragter Leistung eine Kalkulation
  an, auch ohne Menge. Im Blatt steht dann nur der Name mit „angefragt, noch keine Menge“, ohne Nummer und Preise; sie zählt nicht zur
  Summe und geht nicht an Haben (Stand `leer`). Die Neuberechnung löscht keine Kalkulation mehr, auch nicht nach dem Entfernen der
  letzten Position; weg ist eine Leistung nur mit dem roten × (mit Rückgängig). Gibt es noch keine Position mit Menge, ist beim Öffnen
  der Seite die erste solche Leistung offen.
- **Baustein auf dem Bereich einer anderen Leistung** wird angenommen (leise getönt) und geht wie beim Antippen in einen Bereich seiner
  Leistung; deren Position ist danach offen. Ist die Leistung nicht im Angebot, legt der Server sie an. Antippen mit einem Ziel in einer
  anderen Leistung öffnet ebenso die Position der Kachel.
- **Bereiche und Bereichszuschläge prüfen die Leistung:** `bereichAnlegen` nur für eine aktive Leistung mit Kalkulation im Angebot,
  `bereichZuschlag` nur mit einem Zuschlag, den die Leistung des Bereichs kennt. Ein Art-Wechsel einer Position löscht ihr Maß.
- **Umschalter heißt „Vorschau“** (vorher „Wie PDF“). Im Vorschau-Modus bleibt der Zuschlag-Streifen rechts sichtbar, das Banner nicht.
- **Zuschlag-Kachel antippen** wendet den Zuschlag auf den Ziel-Bereich an, wie im Entwurf. Ziehen bleibt möglich. Der Modus „scharf“
  für Einzelpositionen ist entfallen. Einzelne Positionen: ziehen oder die Zuschlagszellen der Zeile.
- **§35a-Satz** erscheint erst, wenn die Haben-Artikel geladen sind, und nicht bei 0 € (etwa nur eine neue freie Position). Ein
  Ersatz-Artikel zählt nur dann als Arbeitskosten, wenn Haben nicht erreichbar ist (vorläufig); ist eine Leistung nur nicht verknüpft,
  zählt sie nicht.
- Blattbreite und Spalten richten sich nach dem Entwurf (Blatt 720 bis 820 px, Fotos je nach Breite in der Spalte oder als Streifen).

## Offene Punkte

- **Anrede im echten Haben-PDF ansehen** (siehe oben).
- **Bereichskopf mit Höhen-Chip:** Das Notizfeld bricht in eine zweite Zeile um.
- **Hover-Scope** `.in-arbeit` und ein Test für die Namen der Ebenen-Chips fehlen.
- **Griff zum Ziehen fehlt bei `hover:none`** (Tablets).
- **Flackern nach „Vorab“:** Es wird vor der Aktion geladen.
- **Fehlende Tests:** `freiePosition` ablegen per Ziehen und fehlgeschlagenes Entfernen.

### Kann warten (aus der Abschlussprüfung)

- **Freie Position in zwei Aufrufen:** Anlegen und Verschieben an die Stelle sind zwei Server-Aufrufe (`use-eintraege.ts`,
  `freiePosition`); scheitert der zweite, steht die Zeile hinten.
- **Blatt-Datum bei festgeschriebenem Angebot:** Der Blattkopf zeigt immer das heutige Datum, nicht das Datum des Festschreibens.
- **Empfänger aus der Anfrage statt Haben-Kontakt:** Ohne gewählten Haben-Kontakt steht „Kunde noch nicht gewählt“; Name und Anschrift
  aus der Anfrage wären ein besserer Vorschlag.
- **Überlange Funktionen:** `standAus` (stand.ts), `PositionZeile`, `FotoSpalte`, `FreieZeile`, `AngebotSeite` liegen über ~80 Zeilen.
- **intro/note überschreiben Texte in Haben:** Einleitung (`intro`) und Schluss (`note`) gehen an Haben und ersetzen dort geänderte
  Texte.
- **19-%-Aufteilung:** Hinweis aus der Abschlussprüfung, noch nicht näher untersucht.
- **Kleinigkeiten im Code:**
  - Freie Zeilen kommen nicht aus der Vorschau (Parallelrechnung).
  - `TextFeld` zeigt nach fehlgeschlagenem Speichern den ungespeicherten Text.
  - Die Notiz-Länge wird vor dem Trim geprüft.
  - Der Zeittest nutzt 300 ms.
  - Der Kommentar zur ae/oe/ue-Faltung fehlt.
  - `use-bausteine` kehrt stillschweigend zurück, wenn es die Gruppe einer Kachel nicht gibt.
  - Der Fallback-Text „zu neuer Position …“ ist holprig.
  - Ein Festpreis von Hand lässt sich auch an einer Leistung ohne Position setzen; er zählt erst mit einer Menge.

## Bekannte Testprobleme

- `anfragen/eingang.test.ts` und `anfragen/hintergrund`: Hook-Timeouts mit „too many clients“. Bestanden schon vor dem Angebotsblatt.
- Die Suite hat Timeouts (flaky), wenn sie ohne `maxWorkers=2` läuft.

## Als Nächstes

1. **Plan 2:** Leistungen in den Einstellungen anlegen, Unterleistungen 4.1/4.2. Dazu der Fork-Endpunkt `groupedNumbering` in
   `apps/web/src/server/modules/api/tectovia-angebote.ts`, eingetragen in `tectovia/FORK-AENDERUNGEN.md`.
2. **Plan 3:** Anlage als PDF und Angebotsversand (Phase 6).
3. Die Aufmaß-Seite danach.
