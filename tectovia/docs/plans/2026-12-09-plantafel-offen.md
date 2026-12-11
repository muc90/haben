# Plantafel: Abweichungen, Aufgaben und offene Punkte

Aus dem Protokoll der Umsetzung (Stand Abschluss Phase 5). Grundlage: `tectovia/docs/specs/2026-12-09-plantafel-design.md` (dort am Ende „Änderungen nach Abnahme (10.12.2026)“) und der Entwurf `tectovia/docs/entwuerfe/phase-5-plantafel.html`. Die Bedienung steht in der README von `apps/betrieb` unter „Plantafel“.

## Achtung vor dem Go-live: Rückstand im Hintergrundlauf
**Der Hintergrundlauf war bis zu dieser Phase nie registriert** (die Plugins fehlten in `vite.config.ts` unter `nitro.plugins`). Es wurden also nie automatisch verschickt:
- Benachrichtigungen an den Inhaber über neue Website-Anfragen,
- Erinnerungen an Kunden mit erneuertem Foto-Link.

**Der Anfragen-Lauf ist aus, bis `BETRIEB_ANFRAGEN_LAUF=an` gesetzt ist** (Umgebung des Innenteils; ab Werk aus, auch in der Entwicklung). Das Wetter läuft unabhängig davon stündlich. Eingeschaltet arbeitet der Lauf den Rückstand ab: Inhaber-Mails (höchstens 25 je Minute), Kunden-Erinnerungen und erneuerte Foto-Links für alle offenen Anfragen mit gültigem, unbenutztem Foto-Link. Das wären Mails an echte Kunden zu alten Anfragen.

**Bevor du ihn einschaltest:** alte Anfragen aufräumen (als erledigt markieren, z. B. `benachrichtigt_am` setzen und die Erinnerung als versendet vermerken). Das Vorgehen legen wir gemeinsam fest.

Hinweis: In der Entwicklung lief der Anfragen-Lauf am 10.12.2026 eine Weile ohne Schalter; dabei hat er in der Entwicklungs-Datenbank `benachrichtigt_am` und `mail_versand` geschrieben und Foto-Links erneuert (Mails gingen nur an Mailpit).

## Aufgaben für den Inhaber
- `ORS_API_KEY` ist gesetzt (`apps/betrieb/.env`, Konto bei HeiGIT). In Produktion muss er in der Umgebung des Innenteils stehen, nie im Kundenteil.
- Unter Einstellungen › Planung prüfen: Blockzeiten, Puffer, Abbau, Dauer einer Besichtigung, „Die Uhrzeit gilt für“ Ankunft oder Abfahrt, Mittagspause.
- Die Zeiten der Leistungen (Einstellungen › Leistungen) prüfen; sie bestimmen die Dauer der Einsätze.
- Unter Einstellungen › Anfahrt den Startort als vollständige Adresse eintragen; er wird geokodiert (Wetter und km-Vorschlag brauchen ihn).
- Das Ziehen mit der Maus gelegentlich von Hand prüfen (Tests im Browser-Werkzeug sind dafür unzuverlässig).
- Testdaten für die Entwicklung: `docker compose exec -T -u bun -w /app/apps/betrieb betrieb-innen bun scripts/plan-testdaten.ts anlegen|loeschen`.

## Entscheidungen und Abweichungen gegenüber Spec und Entwurf
- Der Startort ist der Text `startort` der Anfahrt-Einstellungen, geokodiert; es gibt keine eigene Spalte.
- Abwesenheit gilt nur für ganze Tage; halbe Tage über „Blockiert“.
- Eine Besichtigung bekommt keinen Abbau (nur ein Einsatz).
- Der Puffer wird zusätzlich zur Mittagspause abgezogen (Formel der Spec). Liegt die Mittagspause um 11:00, bleiben 10 Minuten frei statt 40 wie im Entwurf; ein leerer Block fasst 3½ Stunden. Der Puffer ist als leise Fläche „Puffer · 30 Min.“ sichtbar, auch bei Blöcken „voll“.
- „Offen“ von Hand überschreibt nie Feiertag, Abwesenheit oder Ausfall.
- Wochenende: Samstag und Sonntag sind normal planbar (der Sonntag ist nicht mehr gesperrt), nur dezent getönt; „nur nach Absprache“ entfällt. Für Kunden (Phase 6, `freieBloecke`) gelten Samstag und Sonntag nur bei Block „offen“.
- „2 Wochen“ hat eine Zeitachse wie die Woche (Entwurf: ohne Achse); Rollen per Ziehen an der Kopfzeile.
- Zeitleiste: durchgehendes Raster mit feinen Linien, Tageshälften mit Füllung nach Belegung, freie Hälften leer, Orte als Schilder, Monate abwechselnd getönt, Doppelklick öffnet den Tag im Drawer, Ziehen aus „Noch einzuplanen“ auf eine Hälfte.
- Lange Aufträge: passt ein Auftrag in einen Tag, gilt „passt · ganzer Tag“; länger als ein Tag: „Teilen …“ (auch beim Ablegen auf einen Block oder im Dialog „Einplanen in …“: es öffnet „Teilen …“ mit diesem Tag vorgewählt statt einer Buchung über den ganzen Tag). Teilt man einen Einsatz über den ganzen Tag und passt Teil 1 in einen Block, läuft Teil 1 nicht mehr über den ganzen Tag.
- Wunschzeitraum mit Verneinung („nicht im Mai“, „kein Mai“, „außer im Mai“) wird nicht erkannt (null statt des Gegenteils); „nicht vor Mai“ heißt weiter „ab Mai“.
- openrouteservice: Zeitlimit 3 s; nach einem Ausfall (kein Netz, 429, 401/403, 5xx) ruht der Dienst für den ganzen Prozess 5 Minuten, Fahrt-Paare ohne Ergebnis werden gemerkt. Die Anfrage-Seite rechnet die Uhrzeit der Besichtigung nur aus dem Zwischenspeicher (kein Aufruf, nichts geschrieben).
- Der Wunschzeitraum wird aus dem Freitext erkannt (Frühjahr, vor Ostern, ab März …); bei gewähltem Auftrag werden Tage außerhalb abgeblendet, der Knopf „Zum Wunsch →“ springt hin.
- Uhrzeitfelder sind 24-Stunden-Textfelder statt `type=time`.
- openrouteservice läuft über `api.heigit.org`; die alte Adresse `api.openrouteservice.org` ist seit 24.11.2026 abgeschaltet.
- Wetter von Bright Sky gibt es nur rund 10 Tage voraus und nur mit geokodiertem Startort (also mit `ORS_API_KEY`).
- Anbindungen (Task 8): „Einplanen“ auf der Anfrage-Seite öffnet `/plan?besichtigung=<anfrageId>` und wählt den Kandidaten vor; ist die Besichtigung eingeplant, steht dort der Termin („Mi 16.12., ca. 9:00–9:30“) mit Link auf die Woche. Am Handy steht der Link ebenso; dort öffnet die Tafel die Details des Kandidaten im Blatt „Noch einzuplanen“ (eingeplant wird mit „Einplanen in …“). Im Rechner steht unter dem km-Feld „Vorschlag: 12 km · übernehmen“ (bei geschätzter Strecke „ca. 12 km (geschätzt)“; nur mit bekanntem Ort; übernommen wird nur auf Klick, bei Gleichheit „= Vorschlag“).

## Bekannte kleine offene Punkte
- Alte Wetterzeilen werden nie gelöscht (eine Zeile je Tag).
- In Safari ist das Ende des Ziehens per `pointermove` ungetestet.
- Phase 6 nutzt `freieBloecke` für die Terminvorschläge an Kunden; bis dahin entstehen Aufträge nur über das Testdaten-Skript.
- Die Tabelle `auftrag` verlangt heute genau ein Angebot und eine Anfrage und hat einen Status für alle Einsätze. Für Phase 6 reicht das. Für Dauerauftrag und Erinnerung (Spec 6.8) braucht Phase 7 einen Stand je Einsatz und einen Weg ohne Angebot in Haben; der Plan für Phase 7 legt das fest.
