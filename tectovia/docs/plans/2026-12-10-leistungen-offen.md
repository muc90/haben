# Leistungen selbst anlegen (Plan 2): offene Punkte und Ergebnisse

## Geprüft am 11.12.2026 (Browser: Desktop 1516 und 1280 px, Handy 390 px, hell und dunkel)

Testanfrage „Prüfung Plan 2“ mit Steinreinigung 40 m², Fugen füllen (Polymersand) 40 m², Imprägnierung 40 m², Anfahrt 30 km:

- Blatt in Betrieb: 1. Steinreinigung, 1.1 Reinigung 280 €, 1.2 Fugen füllen 360 €, 1.3 Material: Polymersand 200 €,
  1.4 Imprägnierung 240 €, 1.5 Material: Imprägnierung 80 €, Zwischensumme 1.160 €, 2. Anfahrt 45 €, gesamt 1.205 €.
- § 35a-Satz: 925 € (nur Arbeit und Anfahrt, ohne Material). Stimmt.
- Echtes PDF aus Haben zeigt dieselbe Gruppe mit denselben Nummern, Zwischensumme und Anfahrt als 2.
- Materialzeilen ohne Artikelnummer nimmt Haben an.
- Danach aufgeräumt: Entwurf in Haben gelöscht, Anfrage in Betrieb gelöscht. **Der Testkontakt „Prüfung Plan 2“ bleibt in Haben**
  (Kontakte sind dort nur ergänzbar, die API kann nicht archivieren) und muss in Haben von Hand archiviert werden.

## Offen

- **Anfahrt unter 20 km:** In den Einstellungen sind 20 km frei. Unter 20 km kommt keine Anfahrt ins Angebot, auch nicht die 45 €-Pauschale.
  Das stammt aus Plan 1. Mit dem Inhaber klären, ob die 45 € immer gelten sollen.
- **Anzeigetexte festgeschriebener Angebote:** Die Gruppe ist eingefroren, Namen und Gruppenüberschrift kommen aber aus den heutigen
  Einstellungen. Benennt man eine Leistung um, zeigt Betrieb bei alten Angeboten den neuen Namen; maßgeblich bleibt das PDF aus Haben.
- **Kleinkram aus den Reviews:** Schlüssel-Kollision beim gleichzeitigen Anlegen zweier gleichnamiger Leistungen (23505 statt deutscher
  Meldung); Haben-Abfragen unter offener Zeilensperre bei L-MAT (wartet bei langsamem Haben); Kürzel-Prüfung nur gegen aktive Artikel;
  beim ersten Abgleich mit Gruppe ein überflüssiges PATCH.
- **Test `anfragen/eingang.test.ts`** läuft auch allein rot („too many clients“, Zeitüberschreitung im Setup). War schon vor Plan 2 so.

## Entscheidungen beim Bauen

- **Unterleistung übernimmt die Menge** (Wunsch des Inhabers, 11.12.): Die erste Position einer Unterleistung startet mit der Menge
  ihrer Hauptleistung in derselben Einheit (Steinreinigung 40 m² → Fugen füllen 40 m²). Sonst, und für jede weitere Art, wie bisher.
- **Seite „Angebot in Haben“ zeigt „1.“** wie das Blatt in Betrieb; das PDF von Haben druckt „1“.

- **Fork-Endpunkt ist `POST /angebote/{id}/gliederung`**, nicht PUT: Der Router von Haben nimmt einen Body nur bei POST und PATCH; so bleibt
  es bei einer eigenen Fork-Datei.
- **Materialzeile ohne Artikel:** Die Zeile „Material: …“ geht mit Text, Einheit und Steuersatz direkt an Haben. „L-MAT“ gibt es nur als
  Stammdatum in Haben.
- **Material ohne Zuschläge:** Material = Grundmenge × Material je Art. Zuschläge und Höhe erhöhen nur die Arbeit. Höchstens der Festpreis.
- **Arbeit 0 €:** Ist das Material so hoch wie der Festpreis, geht nur eine Zeile ohne Arbeitskosten an Haben.
- **Unterleistung allein:** Tippt man eine Unterleistung an, ohne dass ihre Hauptleistung im Angebot ist, kommt nur die Unterleistung
  dazu, ohne Gruppe.
- **Die fünf festen Leistungen** lassen sich ausblenden, aber nicht löschen (Formular und Fotoseite brauchen sie). Sie behalten ihre
  Bereichsvorschläge.
- **Arten aus der Migration 0024 heißen „Fläche“ (Stein) und „Solarmodul“.** Die internen Umfang-Texte in Betrieb lauten darum
  „50 m² Fläche“ statt „50 m² Steinfläche“; die Zeilen an Haben bleiben unverändert.
- **Seite „Angebot in Haben“ nummeriert wie das PDF:** gegliedert mit Gruppenkopf „1.“, 1.1 … und Zwischensumme. Die Antwort `Quote` der
  API nennt `groupedNumbering` nicht; Betrieb leitet „gegliedert“ wie beim Abgleich aus den Überschriften ab (`istGegliedert`).
- **Material Harz 12 € statt 10 € je m²** nach Händlerpreisen (siehe `tectovia/docs/katalog-2026-12.md`).

## Für Phase 6

- Migrationen von Plan 2: `0024`–`0027`. Phase 6 muss ihre Migrationen danach nummerieren.
