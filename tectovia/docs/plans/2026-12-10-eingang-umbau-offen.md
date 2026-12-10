# Eingang-Umbau: Abweichungen und offene Punkte

Aus dem Protokoll der Umsetzung (Stand Abschluss Eingang-Umbau). Grundlage: `docs/entwuerfe/phase-6-eingang.html` und `2026-12-10-eingang-umbau.md`.

## Abweichungen vom Entwurf
- Keine Toasts (Haben kennt keine): Ergebnisse und Fehler stehen als Banner (`MeldungBanner`) über der Liste.
- „Absagen“ fragt mit `ConfirmDialog` nach, statt zu archivieren und ein Rückgängig anzubieten.
- Zusammenführen hat kein Rückgängig, weil die Quelle gelöscht wird; bestätigt wird im Dialog.
- Der Umschalter „Feine Gruppen“ und die Entwurfsleiste sind nur Entwurf und nicht gebaut.
- Die Klasse heißt `.ziel-zeile` statt `.ziel`.
- Die Suche der Liste durchsucht Leistungen nicht (der Entwurf tat es). Offene Frage an den Inhaber.
- „Kalkulieren“ führt zur Angebotsseite, die zuerst „Angebot kalkulieren“ zeigt (ein Klick mehr). Offene Frage an den Inhaber.
- Der Status steht in den Karten am Handy links (Haben setzt ihn rechts).
- Die Zahl am Link „Eingang“ in der Navigation weicht von Haben ab (Entscheidung vom 10.12.2026): Kreis in `--accent` mit `--accent-fg` (im dunklen Modus dunkle Schrift, wegen des Kontrasts auf dem hellen Blau).

## Offene Punkte
- Die Stände der Phasen 6 und 7 (Angebot verschickt, läuft ab, abgelaufen; Termin passt nicht; Neue Vorschläge; Mangel gemeldet) fehlen, bis es ihre Daten gibt. Wo sie einzuordnen sind, steht als Kommentar in `src/lib/eingang-stand.ts`.
- Sammelaktionen (mehrere Anfragen auf einmal) fehlen.
- Kunden sind in der Schnellsuche nicht enthalten.
- Schuld: `anfragenSuchen` und `kundeWartetZahl` laden bei jedem Aufruf den ganzen Eingang. Bei vielen Anfragen in SQL zählen und filtern.
- Die Abfrage der Besichtigungen lädt alle vergangenen Einträge.
- `test-db.ts` öffnet pro `sql()`-Aufruf einen neuen Client; unter Last laufen die DB-Tests in erschöpfte Verbindungen und Zeitüberschreitungen. Einen gemeinsamen Client verwenden.
- Das Limit der Fotos kann nach einem Zusammenführen überschritten sein.
- `fotos_gemeldet_am` und `benachrichtigt_am` der Quelle gehen beim Zusammenführen verloren.

## Kleine Aufgaben aus den Prüfungen
- Die Hervorhebung des Ziels kann nach dem Entfernen der Ansicht hängen bleiben.
- `.chip:hover` braucht `(pointer: fine)`.
- Nach einem Fehler beim Zusammenführen wird der Fokus nicht zurückgesetzt.
- `aria-busy` bleibt nach einem gescheiterten ersten Laden der Kandidaten gesetzt.
- Tooltips unter `.row-link::after` sind nicht erreichbar.
