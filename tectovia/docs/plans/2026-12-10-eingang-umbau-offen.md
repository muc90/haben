# Eingang-Umbau: Abweichungen und offene Punkte

Aus dem Protokoll der Umsetzung (Stand Abschluss Eingang-Umbau). Grundlage: `docs/entwuerfe/phase-6-eingang.html` und `2026-12-10-eingang-umbau.md`.

## Abweichungen vom Entwurf
- Keine Toasts (Haben kennt keine): Ergebnisse und Fehler stehen als Banner (`MeldungBanner`) über der Liste.
- „Absagen“ fragt mit `ConfirmDialog` nach, statt zu archivieren und ein Rückgängig anzubieten.
- Zusammenführen hat kein Rückgängig, weil die Quelle gelöscht wird; bestätigt wird im Dialog.
- Der Umschalter „Feine Gruppen“ und die Entwurfsleiste sind nur Entwurf und nicht gebaut.
- Die Klasse heißt `.ziel-zeile` statt `.ziel`.
- „Kalkulieren“ führt zur Angebotsseite, die zuerst „Angebot kalkulieren“ zeigt (ein Klick mehr). So gewollt (Entscheidung des Inhabers vom 10.12.2026).
- Der Status steht in den Karten am Handy links (Haben setzt ihn rechts).
- Die Zahl am Link „Eingang“ in der Navigation weicht von Haben ab (Entscheidung vom 10.12.2026): Kreis in `--accent` mit `--accent-fg` (im dunklen Modus dunkle Schrift, wegen des Kontrasts auf dem hellen Blau).

## Offene Punkte
- Die Stände der Phase 7 (Mangel gemeldet u. a.) fehlen, bis es ihre Daten gibt. Erledigt mit Phase 6: Angebot verschickt, läuft ab, abgelaufen, Mail nicht angekommen, Widerruf, Termin passt nicht, neue Termine gewünscht, Termin ausgefallen oder belegt, Bestätigung offen, Storniert.
- Sammelaktionen (mehrere Anfragen auf einmal) fehlen.
- Kunden sind in der Schnellsuche nicht enthalten.
- Schuld: `anfragenSuchen` und `kundeWartetZahl` laden bei jedem Aufruf den ganzen Eingang. Bei vielen Anfragen in SQL zählen und filtern. Die Zahl am Eingang lädt seit der Abschlussprüfung nur noch nach Aktionen (`router.invalidate()`) und bei einem Seitenwechsel, wenn sie älter als 30 s ist; Tippen im Filter und Vorladen laden sie nicht mehr.
- Die Abfrage der Besichtigungen lädt alle vergangenen Einträge.
- Erledigt mit Phase 6: `test-db.ts` gibt je Rolle denselben Client zurück; die Suite läuft parallel stabil.
- Das Limit der Fotos kann nach einem Zusammenführen überschritten sein.
- `fotos_gemeldet_am` und `benachrichtigt_am` der Quelle gehen beim Zusammenführen verloren.

## Kleine Aufgaben aus den Prüfungen
- Tooltips unter `.row-link::after` sind nicht erreichbar.
