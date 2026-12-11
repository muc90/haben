# Anfrage als Vorgang: Abweichungen und offene Punkte

Was an der Seite einer Anfrage vom Entwurf (`docs/entwuerfe/anfrage-ansicht.html`, Plan `2026-12-10-anfrage-ansicht.md`) abweicht oder offen bleibt.

## Abweichungen vom Entwurf
- Die Kopf-Knöpfe „Angebot kalkulieren“ und „Angebot ansehen“ stehen nur im Kopf, wenn das der nächste Schritt ist. Sonst liegen sie im Reiter Angebot.
- Der Hauptknopf kommt aus dem Stand der Arbeit (`eingang-stand.ts`): Bei „Foto-Link offen“, einer eingeplanten Besichtigung oder wenn der Kunde dran ist, gibt es keinen. Ohne E-Mail-Adresse heißt er „Foto-Link erstellen“ statt „senden“.
- „Als Nächstes“ nutzt die Sätze aus `eingangStand` statt der Demo-Texte; als Nebenaktion gibt es höchstens einen Link auf einen Reiter.
- Der Weg ist in Betrieb-Farben gebaut (Betrieb hat kein Grün): erledigt gedämpft in der Akzentfarbe mit Haken und „(erledigt)“ für Screenreader, aktuell in der Akzentfarbe.
- Reiter umbrechen statt zu rollen. Termine und Dokumente kamen mit Phase 6; die Nachkalkulation fehlt bis Phase 7.
- Im Reiter Angebot fehlen „geöffnet am“ und „Neues Angebot daraus“ (das steht auf „Angebot in Haben“). Seit Phase 6 zeigt er den Stand beim Kunden (verschickt, Mail nicht angekommen, angenommen mit Weg) mit dem Link zum Versand, und frühere Fassungen verlinken Angebot, Anlage und Nachweis ihres Versands.
- Positionen im Reiter Angebot ohne den Text der Haben-Artikel; der Titel ist Leistungsname und Menge.
- Der Kontakt hat keine Zeile „In Haben“; darunter stehen Treffer, Vormerkung oder Fehler (`KundeHinweis`).
- Die Verlaufstexte kommen aus `vorgangVerlauf` („Telefon: …“ statt „Telefonnotiz hinzugefügt“).
- Der Reiter Nachrichten ist nie leer, weil die Anfrage selbst als erste Nachricht steht; „Noch keine Nachrichten.“ ist gebaut, aber nur in Tests zu sehen.
- Fällige Wiedervorlage: Auf der Seite kommt der Hauptknopf aus dem Stand der Arbeit ohne Wiedervorlage (`standOhneWiedervorlage`), etwa „Weiterrechnen“; das Statuswort im Kopf bleibt „Wiedervorlage“, und „Als Nächstes“ nennt sie oben („Wiedervorlage: heute fällig“) mit „Erledigt“. Im Eingang bleibt der Schritt „Anfrage öffnen“.
- Eine fällige Wiedervorlage holt auch Anfragen mit eingeplantem Auftrag nach „Zu tun“. Gewollt: Der Inhaber hat den Tag bewusst gesetzt. Kosten bei Irrtum: eine Bedingung in `regel()`.
- Die Summe im Reiter Angebot kommt aus Haben, die Positionen rechnet Betrieb neu. Weichen beide ab, steht ein Hinweis darunter.

## Aufgaben für den Inhaber
- Erledigt mit Phase 6 (Entscheidung des Inhabers vom 11.12.2026): Eine abgesagte Anfrage bekommt keinen Foto-Link; der Server lehnt ihn ab, die Seite bietet ihn nicht an.
- Mit „Zusammenführen“ gibt es weiter kein Rückgängig; die Quelle wird gelöscht.
- Die Wiedervorlage fragt nicht nach, wenn sie bei einer abgesagten Anfrage steht; sie wirkt dort nicht und bleibt im Archiv.

## Zurückgestellt
- Die Detailseite lädt alle Anfragen, um Doppelte zu finden (`mitGleicherNummer`). Bei wenigen Anfragen kein Problem; bei vielen in SQL nach der Telefonnummer suchen.
- `MAIL_AN_KUNDE` (`src/lib/vorgang-nachrichten.ts`) ist eine Erlaubnisliste: Die Mailarten aus Phase 6 stehen drin; neue müssen dort eingetragen werden, sonst fehlen sie unter Nachrichten.
- `notizLoeschen` löscht nur nach ID; die Oberfläche darf einen Erfolg nicht als „Notiz existierte“ deuten. Die Längenprüfung zählt UTF-16-Einheiten.
- Die Pfeiltasten in der Reiterleiste ersetzen den Verlaufseintrag; ein Klick legt weiter einen an.
- Die Menüeinträge von „Mehr …“ haben keinen eigenen Test; ihre Dialoge schon. Ein Klick außerhalb schließt die Dialoge ohnehin nicht, Esc ist während des Speicherns gesperrt.
- Im Menü „Mehr …“ läuft die Tab-Taste durch die Einträge, statt das Menü zu verlassen, wie es das Menü-Muster vorsieht. Das Menü ist das des Rechners (`src/components/rechner/Menue.tsx`); die Änderung dort ist ein eigenes Thema.
- Der Weg am Handy lässt sich per Tastatur rollen (Fokus auf dem Rahmen); ein eigener Test dazu fehlt.
- Ob der Foto-Link gesendet oder nur erstellt wird, entscheidet `eingang-stand.ts`; `NaechstesKarte.tsx` prüft die E-Mail-Adresse noch einmal selbst. Beides auf eine gemeinsame Funktion legen.
- Ist eine E-Mail-Adresse da, aber kein Mailversand eingerichtet, heißt der Schritt trotzdem „Foto-Link senden“.
- Am Handy schneidet der Kopf eine lange Auskunft zum Status ab (der volle Text steht im Tooltip).

## Tests
- Erledigt mit Phase 6: `testDb.sql()` gibt je Rolle denselben Pool zurück; die Suite lief danach dreimal parallel grün.
