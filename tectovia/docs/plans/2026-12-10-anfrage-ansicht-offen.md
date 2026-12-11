# Anfrage als Vorgang: Abweichungen und offene Punkte

Grundlage: `docs/entwuerfe/phase-6-anfrage.html` und `2026-12-10-anfrage-ansicht.md`. Die Seite einer Anfrage ist die Akte des Vorgangs: Kopf mit einem Hauptknopf, Weg in acht Schritten, Reiter Übersicht, Fotos, Angebot, Nachrichten, Verlauf, dazu Telefonnotizen, Wiedervorlage und Hinweise zum Objekt.

## Abweichungen vom Entwurf
- Die Kopf-Knöpfe „Angebot kalkulieren“ und „Angebot ansehen“ stehen nur im Kopf, wenn das der nächste Schritt ist. Sonst liegen sie im Reiter Angebot.
- Der Hauptknopf kommt aus `eingangStand`, wie im Eingang: Bei „Foto-Link offen“, einer eingeplanten Besichtigung oder wenn der Kunde dran ist, gibt es keinen.
- „Als Nächstes“ nutzt die Sätze aus `eingangStand` statt der Demo-Texte; als Nebenaktion gibt es höchstens einen Link auf einen Reiter.
- Der Weg ist in Betrieb-Farben gebaut (Betrieb hat kein Grün): erledigt gedämpft in der Akzentfarbe mit Haken und „(erledigt)“ für Screenreader, aktuell in der Akzentfarbe.
- Reiter umbrechen statt zu rollen. Termine, Dokumente und Nachkalkulation fehlen, bis es ihre Daten gibt (Phase 6 und 7).
- Im Reiter Angebot fehlen Versand, Annahme, „geöffnet am“, „Neues Angebot daraus“ und „ansehen“ an früheren Fassungen.
- Positionen im Reiter Angebot ohne den Text der Haben-Artikel; der Titel ist Leistungsname und Menge.
- Der Kontakt hat keine Zeile „In Haben“; darunter stehen Treffer, Vormerkung oder Fehler (`KundeHinweis`).
- Die Verlaufstexte kommen aus `vorgangVerlauf` („Telefon: …“ statt „Telefonnotiz hinzugefügt“).
- Der Reiter Nachrichten ist nie leer, weil die Anfrage selbst als erste Nachricht steht; „Noch keine Nachrichten.“ ist gebaut, aber nur in Tests zu sehen.
- Bei fälliger Wiedervorlage zeigt „Als Nächstes“ nur sie; der eigentliche Schritt (z. B. Foto-Link senden) erscheint wieder nach „Erledigt“, und der Kopf hat dann keinen Hauptknopf.
- Eine fällige Wiedervorlage holt auch Anfragen mit eingeplantem Auftrag nach „Zu tun“. Gewollt: Der Inhaber hat den Tag bewusst gesetzt. Kosten bei Irrtum: eine Bedingung in `regel()`.
- Die Summe im Reiter Angebot kommt aus Haben, die Positionen rechnet Betrieb neu. Weichen beide ab, steht ein Hinweis darunter.
- Tag und Uhrzeit der Seite kommen mit den Daten vom Server (`jetzt`), damit Server, Browser und Eingang dieselbe Fälligkeit sehen.
- Wortwahl: Für den Foto-Link steht überall „senden“; „schicken“ bleibt für anderes (Angebot, Antworten des Kunden).

## Aufgaben für den Inhaber
- Foto-Link bei einer abgesagten Anfrage: Heute lässt er sich noch senden. Soll das gesperrt sein?
- Mit „Zusammenführen“ gibt es weiter kein Rückgängig; die Quelle wird gelöscht.
- Die Wiedervorlage fragt nicht nach, wenn sie bei einer abgesagten Anfrage steht; sie wirkt dort nicht und bleibt im Archiv.

## Zurückgestellt
- Die Detailseite lädt alle Anfragen, um Doppelte zu finden (`mitGleicherNummer`). Bei wenigen Anfragen kein Problem; bei vielen in SQL nach der Telefonnummer suchen.
- `MAIL_AN_KUNDE` (`src/lib/vorgang-nachrichten.ts`) ist eine Erlaubnisliste: Neue Mailarten aus Phase 6 (Angebot, Termine, Storno) müssen dort eingetragen werden, sonst fehlen sie unter Nachrichten.
- `notizLoeschen` löscht nur nach ID; die Oberfläche darf einen Erfolg nicht als „Notiz existierte“ deuten. Die Längenprüfung zählt UTF-16-Einheiten.
- Die Pfeiltasten in der Reiterleiste ersetzen den Verlaufseintrag; ein Klick legt weiter einen an.
- Die Menüeinträge von „Mehr …“ haben keinen eigenen Test; ihre Dialoge schon. Ein Klick außerhalb schließt die Dialoge ohnehin nicht, Esc ist während des Speicherns gesperrt.
- Die Meldung nach dem Zusammenführen kann beim Wechsel auf die Ziel-Anfrage verloren gehen.
- Der Weg am Handy lässt sich per Tastatur rollen (Fokus auf dem Rahmen); ein eigener Test dazu fehlt.

## Tests
- Die Vitest-Suite von `apps/betrieb` scheitert zufällig, wenn die Dateien in einem Container parallel laufen (17 bis 27 Postgres-Tests). Mit `--no-file-parallelism` ist alles grün. Das gab es schon vor diesem Zweig; Ursache: `testDb.sql()` öffnet bei jedem Aufruf einen neuen Pool. Ein gemeinsamer Client je Datei, wie in `eingang.test.ts`, räumt das auf.
