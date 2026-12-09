# Rechner nach Geschossen: Abweichungen, offene Punkte und Aufgaben

Aus dem Protokoll der Umsetzung (Stand Abschluss Rechner-Umbau). Die Spec `2026-12-08-betrieb-v1-design.md` hat fremde, noch nicht committete Änderungen und wurde nicht angefasst. Diese Datei trägt die Abweichungen nach; die Spec zieht man später nach. Grundlage des Umbaus: `2026-12-09-rechner-umbau-design.md` und der Plan `2026-12-09-rechner-umbau.md`.

## Entscheidungen, die vom Plan oder der Spec abweichen oder sie ergänzen
- Schlüssel einer Kachel (Baustein) und der Favoriten ist `<leistung>:<art>` mit Doppelpunkt, z. B. `fenster:normal`. Die Angaben der Kunden nutzen weiter Punkt-Schlüssel (`fenster.normal`); bei der Vorbelegung wird gemappt (Task 2, Task 4).
- Eine Leistung, deren Positionen alle Menge 0 haben, zählt 0 € und liefert keine Angebotszeile. Die Kalkulation bleibt bestehen, solange die Leistung mindestens eine Position hat, und mit ihr ein Festpreis von Hand. Gelöscht wird nur ohne jede Position. Leistungen ohne Position, aber mit Menge zählen nicht in Summe und Zeilen (Task 2, Task 4).
- Mindestpreis und Rüstzeit gelten nur bei mindestens einer gerechneten Position mit Menge größer 0. Der Umfangstext kommt nur aus gerechneten Positionen, damit Text und Preis zusammenpassen (Task 2).
- Die Übernahme der Kundenangaben in den Rechner liefert einen Hinweis, der nur einmal zurückkommt; Task 6 zeigt ihn an.
- Der Rechner speichert vor „Weiter“ und beim Verlassen; eine offene Menge geht nicht verloren. Wird der letzte Bereich gelöscht, kommt keine Vorbelegung zurück (Task 6, Fix).
- Seitenrand des Rechners 12 px statt 16 px, damit Zeilen bei 1280 px einzeilig bleiben (Task 6).
- Der Kopf der Rechner-Seite bleibt am Handy statisch (nicht angeheftet) (Task 7b).
- Zusatz-Task 7b: In `innen.css` überschrieb ein `:root` nach dem `@import` die Handy-Werte von `--main-pad-x` und `--nav-height` auf allen Seiten. Das ist zentral behoben, die Umgehungen im Rechner sind entfernt. Dazu die Wiederholung der Kilometer in `fertig()` (`use-anfahrt`) (Task 7b).
- Handy-Grenze der Anfrage-Seite ist 860 px (nicht 900 px), passend zu den übrigen Seiten (Task 9).
- Das PDF der Seite „Angebot in Haben“ liegt unter den Summen und wird nur am Desktop eingebettet (am Handy kein `iframe`). Es nutzt Habens eigenes `quoteDraftPdf` (neuer Fork-Pfad `GET /angebote/{id}/vorschau`, in `FORK-AENDERUNGEN.md` eingetragen), also kein eigener PDF-Bau in Betrieb (Task 8).
- Die Rolle `kunde` hat auf `kunde.anfrage` ein INSERT nur auf Spalten (Migration 0019, neue Spalte `haben_kontakt_id`). Kundenteil und Migration müssen gemeinsam ausgerollt werden; `anfrage-eingang.ts` schreibt über eine schmale Tabellendefinition (Task 9).
- Einsatzort ist eine Zeile („wie Rechnungsadresse“ oder eigene Adresse); ohne gewählten Einsatzort legt „Weiter zum Angebot“ ihn mit der Rechnungsanschrift an (Task 9). „Wie Rechnungsadresse“ gilt nur mit dem Kontakt aus Haben; ist Haben nicht erreichbar, ist der Einsatzort festzulegen (Abschluss-Review).
- „Neues Angebot daraus“ übernimmt das gespeicherte Ergebnis (nicht neu gerechnet) und schreibt darin die IDs der kopierten Positionen um (Abschluss-Review).
- Ein Baustein einer Pauschal-Leistung bleibt bei erneutem Klick bei einer Pauschale (Abschluss-Review).

## Aufgaben für den Inhaber
- Unter Einstellungen › Höhe die Höhenzuschläge je Ebene prüfen und anpassen. Migration 0017 hat Startwerte eingetragen; der Rechner rechnet mit ihnen, bis du sie änderst.
- In den Einstellungen für jede Leistung Grundpreis und Mindestpreis setzen. Ohne Grundpreis rechnet der Rechner 0 €.
- Jeder Leistung einen Haben-Artikel zuordnen, bevor Betrieb echt benutzt wird. Ohne Artikel fehlen Text und Steuersatz im Angebot, und der Entwurf in Haben kann nicht angelegt werden.
- Die Favoriten der Bausteine in den Einstellungen prüfen.
- Den Testkontakt „ZZ Test Betrieb (bitte archivieren)“ (ID `05dfa234-dc94-4b7b-bb5c-26746d94fd97`) in Haben von Hand archivieren.
- Beim Ausrollen: Migration 0019 und den Kundenteil zusammen einspielen und starten.

## Zurückgestellt
Gruppiert aus den Prüfungen der Tasks. Reine Kleinigkeiten stehen nicht hier.

### Datenfehler und Rennen (zuerst ansehen)
- „Neu anlegen“ für den gewählten Kunden ist nicht atomar.
- Favoriten: Reihenfolge `max+1` ist nicht nebenläufigkeitsfest; die Höhenkarte speichert Felder einzeln.
- „Höhe von Hand“ für einen ganzen Bereich ist nicht atomar.
- „Weiter“ navigiert auch bei einem Speicherfehler (`fertig()` ohne Ergebnis); `fertig()` wiederholt die Kilometer nicht bei `km = null`.
- Alle Leistungen leer: Der Haben-Abgleich schickt leere oder teilweise Zeilen. Die Seite braucht ein „Weiter“ nur mit mindestens einer nicht-leeren Leistung und der Server einen Eingabefehler in `entwurfInHaben`.

### Rechenkern und Daten
- Übernommene Positionen mit abgeschaltetem Typ verschwinden ohne Hinweis; ein Eingabefehler bei der Übernahme blockiert das Öffnen; deaktivierte Leistungen werden nicht bereinigt.
- Die Meldung bei unbekanntem Typ zeigt den Schlüssel statt des Namens; „je Leistung“ im Text.
- Gruppenregeln (Dach, Weitere) sind hart codiert; die Gruppen-Union steht als String-Literal. Eine Zelle zeigt „aus“ statt „nicht möglich“ bei unbekanntem Bereichszuschlag.
- `testdaten.ts` liegt im Produktionsordner. „Höhe von Hand“ bei wirksamer Ebenenhöhe ist nur im Rechenweg sichtbar.
- Ein eigener Zuschlag mit anderem Namen derselben Gruppe wird zur Kopie des Bereichs.
- Rechte-Test räumt bei Fehlschlag nicht auf; `leistungId` stammt aus `limit 1`.
- Der Test der Vorschau-Summe prüft nur 19 % USt; `leer?` ist in `ZeilenStand` optional.

### Rechner-Oberfläche
- Flackern beim Ziehen; Ansage aus dem Render-Stand bei Doppelklick, Ziel doppelt angesagt.
- Einzelpreis von Hand über `querySelector.click`; „Neu rechnen“ läuft außerhalb der Warteschlange; `setMeldung(null)` räumt fremde Banner.
- Reiter ohne `tabpanel` und Pfeiltasten; Blatt-Radius fest 16 px; `Rechner.tsx` hat 365 Zeilen; die Vorschau nutzt kein `memo`.
- Der `rahmen`-Test vergleicht String-Offsets.

### Angebot in Haben und Anfrage-Seite
- Das Handy lädt das `iframe` evtl. trotzdem (lazy) wegen `display:none`; zwei Haben-Aufrufe je Vorschau; der 403-Text ist knapp. Das PDF liegt unter den Summen, nicht neben „Festschreiben“.
- `AnfrageFormular` löscht Eingaben beim Kundenwechsel; die PLZ-Regex ist grob.
- Barrierefreiheit: `h2` in `label` (Notiz), Foto-Link ohne Überschrift, `aside`-Label, `display: contents`; `KundeHinweis` mit `role=status` um den Knopf, „lösen“ ohne Kontext, Fehlertext; Fokus der `ActionBar` nur für `button`.
- Reihenfolge am Handy; `KundeAusHaben` hat etwa 88 Zeilen.
- `minutenGesamt` filtert „leer“ nur implizit (`rechnen` liefert 0).
