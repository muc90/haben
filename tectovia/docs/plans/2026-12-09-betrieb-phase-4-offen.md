# Phase 4: Abweichungen, offene Punkte und Rückmeldung des Inhabers

Aus dem Protokoll der Umsetzung (Stand Abschluss Phase 4). Die Spec `2026-12-08-betrieb-v1-design.md` hatte beim Abschluss fremde, noch nicht committete Änderungen und wurde deshalb nicht angefasst. Diese Datei trägt die Abweichungen nach; die Spec zieht man später nach.

## Entscheidungen, die vom Plan oder der Spec abweichen oder sie ergänzen
- Zuschläge in der Eingabe des Rechenkerns haben ein optionales Feld `typ`. Mit `typ` rechnet der Prozentzuschlag auf Preis dieses Typs mal Teilmenge, ohne `typ` auf den gewichteten Durchschnitt. Nur so stimmt der Plantest „+10 % Höhe auf 3 Fenster normal = +2,40 €“ (Task 2).
- Die neuen Tabellen liegen, wenn `schema.ts` sonst über 400 Zeilen käme, in `schema-angebot.ts` und werden aus `schema.ts` re-exportiert (Task 3).
- Anfahrt als Schnappschuss: Neue Spalte `angebot.anfahrt_regel` (jsonb, Migration 0015). Sie wird beim Setzen der Kilometer gefüllt. `angebotStand` rechnet daraus, der Entwurf meldet `anfahrtGeaendert`. Ändert der Inhaber die Anfahrtspreise in den Einstellungen, bleibt ein bestehendes Angebot unverändert (Task 4).
- Überschreiben von Hand: Neue Spalte `kalkulation.ueberschrieben_von_cent` hält das Rechenergebnis zum Zeitpunkt des Überschreibens. So stehen alter und neuer Wert fest. Der Handpreis bleibt bei „Neu rechnen“ erhalten. Weicht `endpreis_cent` von `ueberschrieben_von_cent` ab, meldet `angebotStand` `ueberschriebenVeraltet` und die Seite zeigt einen Hinweis (Task 4).
- `angebotEntwurfHolen` legt nach dem Festschreiben nie einen Entwurf an. Gibt es schon ein festgeschriebenes oder ersetztes Angebot, kommt das neueste zurück. Einen neuen Entwurf erzeugt nur „Neues Angebot daraus“. `regelnGeaendert` gilt nur bei Status `entwurf` (Task 4, Task 8).
- Haben-Aufrufe sind wiederholbar über `externalSource: "betrieb"` und `externalId`. Beobachtet an der Dev-Instanz: Ein zweites `POST /angebote` mit derselben Referenz liefert 200 mit derselben ID und ignoriert den Body; Betrieb schickt danach ein `PATCH`. Nach einem `DELETE` des Entwurfs entsteht beim nächsten POST ein neuer Entwurf. `GET /angebote` kennt keinen Filter nach `externalSource`, darum gibt es keinen Abgleich über die Liste (Task 7).
- Kein eigener § 35a-Satz. Betrieb zeigt je Zeile nur die Arbeitskosten-Markierung, die Haben in der Zeile liefert. Den Betrag sieht der Inhaber erst im PDF aus Haben (Task 7).
- Festschreiben setzt `festgeschrieben_am` aus `lockedAt` von Haben (Rückfall: Uhr von Betrieb). Vor dem Festschreiben merkt sich Betrieb `geaendert_am` als Änderungsmarke. Nach dem Haben-Aufruf prüft eine Transaktion mit `FOR UPDATE` diese Marke. Hat sich das Angebot inzwischen geändert, wird nichts gespeichert und der Inhaber bekommt: „Das Angebot wurde gerade geändert. Bitte prüfe es und schreibe es noch einmal fest.“ Während des Festschreibens liegt keine Sperre über dem Haben-Aufruf (Task 8).
- Ein festgeschriebenes Angebot ist in Betrieb nicht mehr änderbar; `kalkulationSpeichern` und `angebotKmSetzen` lehnen es ab. „Neues Angebot daraus“ kopiert die Kalkulation (auch Überschreibungen) in einen neuen Entwurf und markiert das alte als „ersetzt“. In Haben wird nichts gelöscht oder gebucht (Task 8).
- Routen: Rechner `$id_.angebot.tsx` (`/anfragen/$id/angebot`), Kunde und Objekt `/anfragen/$id/angebot/kunde` (Datei `$id_.angebot_.kunde.tsx`), Haben-Seite `/anfragen/$id/angebot/haben` (`$id_.angebot_.haben.tsx`), PDF `/dateien/angebote/$id.pdf`. Das `_` vor `.angebot` und `.kunde` verhindert, dass die Seiten in einem Rechner ohne Outlet stecken.
- Auf Wunsch des Inhabers klappt die Navigationsleiste am Desktop auf allen Anfrage-Seiten automatisch ein. Die gespeicherte Vorliebe bleibt unverändert, `Strg+B` öffnet die Leiste dort vorübergehend. Am Handy ändert sich nichts (Task 5b).
- Preise sind Bruttopreise, das Angebot in Haben nutzt `priceMode: "brutto"`. Haben-Artikel liefern nur Text und Steuersatz, der Grundpreis liegt je Leistung in Betrieb (Task 1).

## Rückmeldung und Entscheidungen des Inhabers vom 09.12.2026 (nächster Schritt)
- Der Rechner ist unübersichtlich. Umbau nach Phase 4 mit Aufbau nach Geschossen und Zuschlägen je Position: am Desktop per Drag and Drop, am Handy per Tippen. Vorher eine Vorschau zeigen, dann erst umbauen.
- Die Anfrage-Seite soll klarer werden.
- Das Website-Formular legt keinen Kunden in Haben automatisch an.
- Beim manuellen Anlegen einer Anfrage kann der Inhaber einen vorhandenen Kunden wählen.
- Auf der Anfrage-Seite erscheint ein Hinweis „Passt zu Kunde X in Haben“, wenn ein Treffer da ist.
- Der Einsatzort ist eine Zeile statt mehrerer Felder.

## Aufgaben für den Inhaber
- In den Einstellungen jeder Leistung einen Haben-Artikel zuordnen, bevor Betrieb echt benutzt wird. Ohne Artikel fehlen Text und Steuersatz im Angebot.
- Den Testkontakt „ZZ Test Betrieb (bitte archivieren)“ (ID `05dfa234-dc94-4b7b-bb5c-26746d94fd97`) in Haben von Hand archivieren. Die API kann Kontakte weder archivieren noch löschen.
- Testentwürfe in Haben wurden über `DELETE /angebote/{id}` entfernt. Der Entwurf `f32bbbf7` in Betrieb (Anfrage „test“) verweist auf einen gelöschten Test-Zuschlag; neu rechnen oder verwerfen.

## Zurückgestellt
Gruppiert aus den Prüfungen der Tasks. Reine Kleinigkeiten stehen nicht hier.

### Rechenkern und Daten
- Kein Halbcent-Test für Prozentzuschläge (Basis 5 bei 1000 bp ergibt 1).
- Zuschlag mit `typ` und Menge 0 erzeugt einen 0-Cent-Schritt; `cent_fest` wird ohne Prüfung von `typ` und Menge berechnet und auch bei Menge 0.
- Dieselbe Zuschlag-ID doppelt in der Eingabe wird doppelt berechnet.
- Pauschale mit `cent_je_einheit` und Menge: Der Text „1×“ passt nicht zum Betrag.
- Meldung „Der Typ … gibt es nicht mehr“ zeigt den Schlüssel statt des Namens (und „Den Typ“ wäre richtig).
- Keine Indizes auf `angebot.anfrage_id`, `angebot.objekt_id`, `kalkulation.leistung_id`. Keine Prüfungen, dass `status`, `ersetzt_durch` und `festgeschrieben_am` zusammenpassen; die Logik liegt in den Server-Funktionen.
- Migration 0015 hat keinen Backfill für `anfahrt_regel`, alte Überschreibungen ohne `ueberschrieben_von_cent` gelten als veraltet. Beide Tabellen waren leer.
- Der Schnappschuss-Vergleich meldet auch Umbenennung oder Aktiv-Änderung unbenutzter Typen. `ustEnthalten` setzt gerade Steuersätze voraus (nicht dokumentiert).
- `zeileLoeschen` liest vor der Sperre und ignoriert unbekannte IDs still, anders als `zeileSpeichern`.

### Haben-Anbindung
- Kontakt anlegen hält Sperre und Pool-Verbindung während des Haben-POST. Ein Retry nach Timeout oder Commit-Fehler kann einen zweiten Kontakt erzeugen. Kommentar dazu fehlt.
- Der PATCH-Zweig für Kontakte ist noch ungenutzt. `slice(0,200)` kann ein Surrogatpaar zerschneiden (URIError).
- Der Hinweis „geändert“ vergleicht zwei Uhren. Beim Bau des Bodys gibt es ein kleines Rennen.
- `gueltigBisSetzen` schreibt per PATCH vor dem lokalen Update und erhöht `geaendert_am` nicht. Eine gleichzeitige Änderung kann verloren gehen, ohne dass etwas inkonsistent wird.
- `neuesAngebotDaraus` übernimmt die alten Zeitstempel in den Entwurf.
- `angebotStand` in `detail.ts` fragt sequentiell und doppelt ab.
- Die Haben-Ansicht des Entwurfs wurde nur über die API geprüft, nicht in der Haben-Oberfläche (Browser dort nicht angemeldet). Die echte PDF-Datei konnte nicht abgerufen werden, weil in Haben nichts festgeschrieben wurde; die Route ist getestet (401, 404, Header, Fehlerfälle).

### Oberfläche (für den Umbau des Rechners)
- Seitenfehler-Banner bleibt nach späterem Erfolg stehen; die Live-Region wiederholt denselben Text.
- Zusatzzeile löschen ohne Rückfrage; Zusatzzeilen speichern und löschen arbeiten mit veralteter Liste.
- Ein leeres Endpreis-Feld gilt als Fehler. `startPosten` verwirft eine Kalkulation ohne Leistung.
- Bereinigungshinweise bleiben bis zum Neuladen; die Bereinigung läuft nur beim ersten Mount.
- Globale CSS-Klassen `.tabs` und `.tab`; die Höhe der klebenden Leiste ist geschätzt; keine Tests für `use-ketten` und `use-rechner`.
- Leistungen-Tabelle zeigt „0,00 € je m²“, wenn kein Preis gesetzt ist.
- Text „sobald Haben antwortet“ bei gelöschtem Kontakt ist irreführend.
- Anfahrt-Detail zeigt Kilometer ohne deutsches Zahlenformat. `AngebotKarte` übernimmt `gueltigBis` nur beim ersten Rendern.
- Navigation: Beim Wechsel per Client-Navigation zeigt der erste Frame die volle Leiste (`useLayoutEffect` wäre glatter). Das Skript beim ersten Aufruf nach `/anmelden` ist ungetestet.
- Es gibt keinen Komponententest für die Arbeitskosten-Marke. Nach dem Fix wurde die Marke im Browser nicht erneut angesehen (reines CSS-Label).

### Tests
- Cascade-Tests prüfen nicht, dass vorher Zeilen da waren, und nicht den Fall mit `ersetzt_durch`.
- Tests für Eingang mit „ersetzt“ und „festgeschrieben“ fehlen. `gruppeVon` stellt Angebot vor Besichtigung (gewollt, aber nicht dokumentiert).
- Die volle Suite hat gelegentlich Zeitüberschreitungen bei der Datenbank (viele ruhende Verbindungen von `betrieb_innen`); einzelne Läufe bestehen.
