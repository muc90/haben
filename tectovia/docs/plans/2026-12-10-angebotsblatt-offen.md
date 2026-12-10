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
- **Leere hinzugefügte Leistung** verschwindet bei „Neu rechnen“. Darum fügt der Rechner sofort einen Baustein ein.
- **Umschalter heißt „Vorschau“** (vorher „Wie PDF“). Im Vorschau-Modus bleibt der Zuschlag-Streifen rechts sichtbar, das Banner nicht.
- **Zuschlag-Kachel antippen** wendet den Zuschlag auf den Ziel-Bereich an, wie im Entwurf. Ziehen bleibt möglich. Der Modus „scharf“
  für Einzelpositionen ist entfallen. Einzelne Positionen: ziehen oder die Zuschlagszellen der Zeile.
- **§35a-Satz** erscheint erst, wenn die Haben-Artikel geladen sind (vorher falsch angezeigt, weil ein Ersatz mit `arbeitskosten: true` galt).
- Fensterreinigung hat in Haben `arbeitskosten=false`. Darum fehlt der §35a-Satz dort zu Recht.
- Blattbreite und Spalten richten sich nach dem Entwurf (Blatt 720 bis 820 px, Fotos je nach Breite in der Spalte oder als Streifen).

## Offene Punkte

- **Anrede im echten Haben-PDF ansehen** (siehe oben).
- **Hinweis „Artikel aus Haben nicht erreichbar“** statt stillem Fallback (Task 6/7 vorgemerkt). Ohne Haben-Erreichbarkeit rechnet die
  Vorschau mit Ersatzwerten, auch mit §35a-Satz.
- **Toter Code:** `useScharf` in `use-zuschlaege.ts` und das „+“ in den Zuschlagszellen sind nach dem Entfernen des Modus „scharf“
  übrig geblieben.
- **`spaltenVorlage`** (`ansicht.ts`, um Zeile 495) hat noch die alten Breiten 102/58/64.
- **Bereichskopf mit Höhen-Chip:** Das Notizfeld bricht in eine zweite Zeile um.
- **Hover-Scope** `.in-arbeit` und ein Test für die Namen der Ebenen-Chips fehlen.
- **Griff zum Ziehen fehlt bei `hover:none`** (Tablets).
- **Flackern nach „Vorab“:** Es wird vor der Aktion geladen.
- **Fehlende Tests:** `freiePosition` ablegen per Ziehen und fehlgeschlagenes Entfernen.
- **Kleinigkeiten im Code:**
  - Freie Zeilen kommen nicht aus der Vorschau (Parallelrechnung).
  - `AngebotSeite` ist eine Funktion mit rund 100 Zeilen.
  - `TextFeld` zeigt nach fehlgeschlagenem Speichern den ungespeicherten Text.
  - Ein Stop-gap ohne Kalkulation tut nichts.
  - `positionAendern` lässt beim Art-Wechsel das Maß stehen.
  - Die Notiz-Länge wird vor dem Trim geprüft.
  - Der Zeittest nutzt 300 ms.
  - Der Kommentar zur ae/oe/ue-Faltung fehlt.
  - `use-bausteine` kehrt stillschweigend zurück.
  - Der Fallback-Text „zu neuer Position …“ ist holprig.
- **Testangebot „test“** wurde am 10.12. um 20:18 geändert (Höhe von Hand an EG Fenster klein aus, 182,24 auf 181,14 €). Beim Inhaber nachfragen.

## Bekannte Testprobleme

- `anfragen/eingang.test.ts` und `anfragen/hintergrund`: Hook-Timeouts mit „too many clients“. Bestanden schon vor dem Angebotsblatt.
- Die Suite hat Timeouts (flaky), wenn sie ohne `maxWorkers=2` läuft.

## Als Nächstes

1. **Plan 2:** Leistungen in den Einstellungen anlegen, Unterleistungen 4.1/4.2. Dazu der Fork-Endpunkt `groupedNumbering` in
   `apps/web/src/server/modules/api/tectovia-angebote.ts`, eingetragen in `tectovia/FORK-AENDERUNGEN.md`.
2. **Plan 3:** Anlage als PDF und Angebotsversand (Phase 6).
3. Die Aufmaß-Seite danach.
