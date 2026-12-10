# Einstieg über die Website: Formular und Fotos

Stand: 10.12.2026 · **Entschieden am 10.12.2026:** Punkte 1 bis 4 gelten, dazu sofort eine Bestätigung mit dem
Foto-Link an jeden Kunden, die Änderung am Formular der Website und das Nachfassen nach 2 und nach 7 Tagen. Offen sind
der Preisrahmen auf der Website und das Antwortversprechen der Danke-Seite (Punkt 6). Eingetragen in der
Funktionsbeschreibung (`docs/specs/2026-12-08-betrieb-v1-design.md`, 6.1 und 10c).

## Anlass

Ohne Fotos gibt es kein Angebot, und ein einzelnes Foto vom Haus reicht nicht. Der Kunde muss also Arbeit investieren.
Der heutige Ablauf (Phase 3) macht das schwerer als nötig:

- **Die Foto-Seite überrascht.** Der Kunde drückt „Absenden“, hält sich für fertig und landet auf einer weiteren Seite.
- **Fotos gehen nur am Haus.** Wer das Formular abends auf dem Sofa oder im Büro ausfüllt, kann keine Hausseiten
  fotografieren, bekommt aber nichts zum Mitnehmen.
- **Keine Bestätigung.** Die erste Mail an den Kunden kommt frühestens nach 2 Stunden Untätigkeit und klingt wie eine
  Mahnung („Ihre Fotos sind noch nicht bei mir angekommen“).
- **Kein Preisrahmen.** Der Kunde macht 15 Fotos, ohne zu wissen, ob es 150 € oder 600 € kostet.

## Heute (Phase 3)

1. Formular auf der Website, Knopf „Absenden“.
2. Betrieb speichert die Anfrage und einen Foto-Link (30 Tage gültig) in einer Transaktion und gibt die Adresse der
   Foto-Seite zurück; die Website leitet sofort dorthin weiter.
3. Hintergrundlauf jede Minute: Mail an den Inhaber bei neuer Anfrage und bei abgeschickten Fotos; nach 2 Stunden ohne
   Abschicken einmal eine Nachfass-Mail an den Kunden mit neuem Link (bisherige Fotos bleiben).

## Vorschlag

Ein Ablauf in zwei Schritten, der von Anfang an als solcher erkennbar ist. Die Fotos sind der Preis für das Versprechen
„Festpreis ohne Besichtigung“; das sagt die Seite auch so.

1. **Fortschrittsanzeige** auf Formular und Foto-Seite: ① Ihre Angaben → ② Fotos (ca. 5 Minuten) → ③ Ihr Festpreis per
   E-Mail. Sie läuft auf beiden Seiten einen Punkt weiter, damit der Wechsel von `www.tectovia.de` zu
   `kunde.tectovia.de` nicht wie ein Bruch wirkt (gleiche Gestaltung gibt es schon, 10d).
2. **Knopf „Weiter zu den Fotos“** statt „Absenden“. Technisch bleibt alles: Die Anfrage ist nach Schritt 1 gespeichert.
3. **Wahl am Anfang der Foto-Seite:** „Sind Sie gerade am Haus?“
   - Ja: Die geführten Schritte starten („Schritt 1 von 6: Vorderseite des Hauses“).
   - Nein: Sofort eine Mail mit dem Link („gern später bei Tageslicht“), Seite zeigt „Link ist unterwegs, Sie können die
     Seite schließen“.
4. **Ein Satz zum Nutzen** oben auf der Foto-Seite: „Mit diesen Fotos berechne ich Ihren Festpreis, ohne dass ich
   vorbeikommen muss.“ Fortschritt je Schritt sichtbar.
5. **Nachfassen** erst nach 1 bis 2 Tagen statt nach 2 Stunden und freundlicher formuliert.
6. **Danke-Seite** nach dem Abschicken mit einem Antwortversprechen, z. B. „Ihren Festpreis bekommen Sie bis morgen per
   E-Mail.“

Bewusst nicht: alles in ein großes Formular mit Fotos (in 4 verworfen: wer am Upload scheitert, verliert auch die
Kontaktdaten), weniger Fotos verlangen (ein ungenaues Angebot schadet mehr als ein Abbruch), die Foto-Seite in die
Website einbetten (Website soll kaum angefasst werden, Uploads in eingebetteten Fenstern machen am Handy Ärger).

## Wo es liegt

| Punkt | Ort | Freigabe nötig |
|---|---|---|
| 1 (Anzeige auf dem Formular), 2 | Website (`tectovia-website`) | Ja: zusätzliche Änderung an der Website neben dem Ziel des Formulars (10c) |
| 1 (Anzeige auf der Foto-Seite), 3, 4, 6 | Kundenteil von Betrieb | Nein |
| 5 | Hintergrundlauf von Betrieb | Nein |

## Offene Entscheidungen des Inhabers

- ~~Website-Änderung aus Punkt 1 und 2 freigeben?~~ Ja.
- Preisrahmen auf der Website (z. B. „Fenster ab … € pro Stück, Mindestauftrag … €“): senkt die Hürde vor dem
  Foto-Schritt. Die Preise liegen ab Phase 4 in Betrieb (brutto).
- Welches Antwortversprechen ist haltbar (24 Stunden, 2 Werktage)?
- ~~Zeitpunkt der Nachfass-Mail.~~ Nach 2 und nach 7 Tagen.

## Weitere Punkte aus der Durchsicht

- **Antwortzeit:** Jedes Angebot wird von Hand gerechnet; ob aus einer Anfrage ein Auftrag wird, hängt stark davon ab,
  wie schnell es kommt. Eine Push-Benachrichtigung aufs Handy wäre wichtiger als weitere Funktionen.
- **Widerrufswahl auf der Annahmeseite (6.3):** rechtlich nötig, für Privatkunden verwirrend. Ein einfacher Satz statt
  Juristendeutsch, z. B. „Termin in den nächsten 14 Tagen? Dann hier ankreuzen.“ Mit dem Anwalt abstimmen (9).
- **Früher live gehen:** Laut Plan schickt die Website erst nach Phase 8 an Betrieb. Nach Phase 5 (Angebot, Annahme,
  Termin) wäre der Einstieg mit echten Kunden prüfbar; Planung und Rechnung gingen anfangs von Hand. Schützt auch vor
  dem Anti-Ziel „verschachtelt wie die alte App“.

## Nächster Schritt

Klickbarer Entwurf der drei Bildschirme (Formular mit Fortschritt, Wahl „Sind Sie gerade am Haus?“, Danke-Seite) wie
`docs/entwuerfe/phase-3-fotoseite.html`, am Handy durchtippen, dann entscheiden.
