# Betrieb

Eigene App für Anfragen, Angebote und Termine eines kleinen Reinigungsbetriebs. Sie spricht über die REST-API mit Haben.
Ein Build läuft in zwei Teilen, gewählt mit `BETRIEB_TEIL`:

- `innen`: Oberfläche für den Betrieb, mit Zugriff auf Haben (`HABEN_API_TOKEN`).
- `kunde`: Seiten für Kunden aus dem Internet. Er kennt weder `HABEN_API_TOKEN` noch `BETRIEB_AUTH_SECRET` und startet nicht,
  wenn eine der beiden gesetzt ist.

## Start in der Entwicklung

Die Dienste stehen in `compose.override.yml` im Hauptordner und nutzen das Dev-Image von Haben:

```sh
docker compose up -d betrieb-innen betrieb-kunde
curl -s localhost:3100/gesund   # {"ok":true,"teil":"innen"}
curl -s localhost:3101/gesund   # {"ok":true,"teil":"kunde"}
```

Der Innenteil läuft auf `127.0.0.1:3100`, der Kundenteil auf `127.0.0.1:3101`, Haben auf `3000`. Den Dev-Start übernimmt
`dev-start.sh` (ohne Haben-Migrationen). Der Kundenteil wartet, bis der Innenteil `bun install` beendet hat.

Das echte Haben-Token gehört in `apps/betrieb/.env` (steht nicht im Repository, `.env` ist in `.gitignore`):

```
HABEN_API_TOKEN=haben_...
```

Ohne diese Datei setzt der Innenteil einen Platzhalter, mit dem er startet, aber Haben nicht erreicht.

## Verbindung zu Haben und Typen

Betrieb erreicht Haben im Compose-Netz unter `HABEN_API_URL=http://app:3000` (ohne `/api/v1`). Haben (Vite) lehnt fremde Hostnamen
ab; darum setzt `compose.override.yml` am Dienst `app` `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=app` (siehe `docs/entwicklung.md`).
Nach einer Änderung dort `docker compose up -d app`.

Die Typen der Haben-API entstehen aus der laufenden Instanz und liegen eingecheckt in `haben-api/` (`openapi.json`, `api.d.ts`;
außerhalb von `src`, weil die erzeugte Datei die Grenze von 400 Zeilen überschreitet):

```sh
docker compose run --rm -u bun -e HABEN_API_URL=http://app:3000 app bun run --cwd apps/betrieb haben:typen
```

## Datenbank und Rollen

Die Datenbank `betrieb` liegt auf dem Dienst `db`, mit den Schemata `innen` (nur Innenteil) und `kunde` (beide Teile). Rollen
legt der Betreiber an, nicht die App. In der Entwicklung einmal:

```sh
docker compose run --rm -u bun app bun apps/betrieb/scripts/rollen-dev.ts   # Rollen betrieb_innen, betrieb_kunde (Passwort betrieb) und Datenbank
docker compose run --rm -u bun -e BETRIEB_MIGRATION_DATABASE_URL=postgres://haben:haben@db:5432/betrieb app bun run --cwd apps/betrieb db:migrate
```

Die Rechte stehen in `drizzle/0001_rechte.sql`; die Rollen müssen vorher existieren.

**Kundenteil und Migration 0019 gehören zusammen.** Die Rolle `betrieb_kunde` hat auf `kunde.anfrage` seit Migration 0019 nur noch ein
INSERT auf Spalten (`id, kanal, name, email, telefon, plz, ort, leistungen, wunschzeitraum, nachricht`), nicht mehr auf die ganze Tabelle. Der
Code des Kundenteils (`anfrage-eingang.ts`) schreibt genau diese Spalten; Code und Migration müssen deshalb gemeinsam ausgerollt werden,
sonst scheitert das Anlegen einer Anfrage.

Startet Vite in der Entwicklung nach neuen Dateien nicht mehr sauber (Meldung über ein nicht ladbares Modul), hilft
`docker compose restart betrieb-innen`.

## Anmeldung und Zugang

Betrieb hat genau ein Konto, das des Inhabers. Die Ersteinrichtung läuft über `/einrichten` mit dem Einrichtungscode
(`BETRIEB_SETUP_CODE`, sonst steht ein erzeugter Code im Log des Innenteils); danach legt man einen Passkey an. Sitzungen
gelten 30 Tage und verlängern sich bei Benutzung.

**Ohne Passwort und Passkey kommt man nur über die Datenbank wieder hinein.** Zurücksetzen: Das Konto samt Passkeys und
Sitzungen löschen, dann geht `/einrichten` mit dem Einrichtungscode wieder. Das entfernt das Konto; Leistungen, Zuschläge und
die übrigen Einstellungen bleiben erhalten.

```sh
# als Eigentümer der Datenbank (nicht als betrieb_kunde); Sitzungen, Zugangsdaten und Passkeys fallen über ON DELETE CASCADE mit
docker compose exec db psql -U haben -d betrieb -c 'DELETE FROM innen."user";'
```

Danach den Innenteil neu starten, wenn der Einrichtungscode aus dem Log stammt, und `/einrichten` aufrufen.

## Datenbank-Migrationen

Aus dem Schema erzeugt `bun run db:generate` eine Migration. Von Hand geschriebene Migrationen (Rechte, Startdaten) legt man mit
`bunx drizzle-kit generate --custom --name=<name>` an und füllt die SQL-Datei selbst; der Befehl trägt sie in den Journal ein.
Eingespielt werden alle mit `bun run db:migrate` (als Eigentümer, siehe oben). Die Rechte für `betrieb_innen` und `betrieb_kunde`
stehen in den Migrationen `0001_rechte.sql` und `0002_rechte_knapp.sql`.

## Kalkulation und Angebot

Das Angebot ist ein Angebotsblatt unter `/anfragen/<id>/angebot`. Der Rechner steckt in der Position selbst: Man öffnet eine Position und
rechnet dort. Der Server rechnet bei jedem Speichern neu; ein Preis aus dem Browser gilt nur, wenn der Inhaber ihn bewusst überschreibt (dann
stehen Rechenergebnis, neuer Wert und Zeitpunkt in der Datenbank).

- **Bereiche je Leistung:** Jede Leistung hat eigene Bereiche (z. B. Erdgeschoss, 1. Obergeschoss, Dach). Ein Bereich hat eine Ebene. Die Höhe
  je Ebene und ihr Zuschlag stehen unter Einstellungen › Höhe; der Rechner wendet sie an, sobald ein Bereich in dieser Ebene liegt. Fenster
  starten im Erdgeschoss, Solar und Dachrinne in „Dach“.
- **Reihenfolge:** Leistungen, Bereiche und Positionen lassen sich verschieben. Die Anfahrt steht immer zuletzt, so wie in Haben.
- **Maße im Mengenfeld:** Das Mengenfeld nimmt Maße an, z. B. „3 x 4“; daraus wird die Menge.
- **Bausteine und Favoriten:** Aus den Kacheln (Leistung und Art, z. B. Fenster normal) entstehen Positionen. Welche Bausteine oben als
  Favoriten stehen, legt man unter Einstellungen fest. Am Desktop zieht man Bausteine auf einen Bereich, am Handy tippt man. „Freie Position“
  steht in der Spalte „Sonstiges“.
- **Zuschläge:** Der Streifen rechts zeigt die Zuschläge als Kacheln. Antippen wendet einen auf den Ziel-Bereich an, Ziehen auf einen Bereich
  oder eine Position geht auch. An jeder Position lässt sich ein Zuschlag einzeln abschalten (auch der der Ebenenhöhe). Kennt eine Leistung einen
  Zuschlag nicht, bleibt die Zelle leer; das ist kein Fehler.
- **Höhe von Hand:** Statt der Ebenenhöhe kann man an der Position eine Höhe von Hand setzen. Die Höhe zählt nie doppelt: Gilt die Höhe der
  Ebene, zählt die von Hand 0 €; schaltet man die Ebenenhöhe an der Position ab, gilt die von Hand.
- **Vorschau:** Der Umschalter „Vorschau“ zeigt das Blatt wie das Angebot: Zeilen, Titel mit Menge, Einleitung, Schluss, Summe und Anfahrt,
  auf den Cent gleich mit Haben. Der Zuschlag-Streifen bleibt dabei sichtbar.
- **Rückgängig:** Änderungen lassen sich zurücknehmen, auch das Löschen einer Position oder eines Bereichs.
- **Leistungen ohne Menge:** Eine Leistung, deren Positionen alle Menge 0 haben, zählt 0 € und erscheint nicht als Zeile im Angebot; ein
  Festpreis von Hand bleibt erhalten. Mindestpreis und Rüstzeit gelten erst ab einer Position mit Menge.
- **Echtes PDF des Entwurfs:** Auf der Seite „Angebot in Haben“ (`/anfragen/<id>/angebot/haben`) liegt am Desktop das PDF des Entwurfs aus
  Haben (Endpunkt `GET /api/v1/angebote/{id}/vorschau`, „ENTWURF“ statt Nummer, nichts wird gespeichert). Am Handy ist das PDF nicht
  eingebettet.
- **Kunde vormerken:** Auf der Anfrage-Seite zeigt ein Hinweis „Passt zu Kunde X in Haben“, wenn ein Treffer da ist; „vormerken“ speichert
  den Kontakt (`anfrage.haben_kontakt_id`). Das Website-Formular legt nie einen Kunden in Haben an. Beim manuellen Anlegen einer Anfrage
  kann man einen vorhandenen Kunden wählen.
- **Einsatzort:** Der Einsatzort ist eine Zeile („wie Rechnungsadresse“ oder eigene Adresse), keine Felder mehr.
- **Stammdaten:** Leistungen, ihre Arten und Zuschläge pflegt man unter „Stammdaten“ (`/stammdaten`, links in der Navigation). Bearbeitet
  wird im Drawer von rechts. Jede Art hat eine Einheit (Stück, m², Meter, Pauschale), einen Preis und einen Materialanteil. Neue Leistungen
  erscheinen nur im Angebot (Bausteine), nicht im Formular der Website und nicht auf der Fotoseite; dort bleiben die fünf festen Leistungen.
- **Haben-Artikel automatisch:** Beim Anlegen einer Leistung legt Betrieb in Haben den Artikel „L-<Kürzel>“ an (Umlaute als AE/OE/UE,
  höchstens sechs Buchstaben, bei Gleichstand eine Ziffer) und einmal „L-MAT“ für Material. Klappt das nicht (Haben nicht erreichbar, Token
  ohne `artikel:schreiben`), bleibt die Leistung trotzdem angelegt; im Drawer steht dann „Artikel in Haben anlegen“ zum Wiederholen.
- **Material und § 35a:** Je Art steht ein Material in € je Einheit. Material = Grundmenge × Material der Art, ohne Zuschläge, höchstens
  der Festpreis. Ist Material da, gehen zwei Zeilen an Haben: die Leistung als Arbeit (Festpreis − Material, mit Arbeitskosten nach § 35a)
  und direkt darunter „Material: <Arten>“ ohne Arbeitskosten. Wäre die Arbeit 0 €, geht nur eine Zeile ohne Arbeitskosten. Der § 35a-Satz
  im Blatt zählt nur die Arbeit.
- **Unterleistungen:** Eine Leistung mit Hauptleistung (z. B. Fugen füllen unter Steinreinigung) steht im Angebot immer direkt unter ihrer
  Hauptleistung und wandert mit ihr. Sind beide mit Menge im Angebot, bilden sie in Haben eine Gruppe: Überschrift „2. Steinreinigung“,
  darunter 2.1, 2.2 … und eine Zwischensumme. Haben vergibt die Nummern; Betrieb schaltet die gegliederte Nummerierung über den
  Fork-Endpunkt `POST /api/v1/angebote/{id}/gliederung` ein oder aus. Festgeschriebene Angebote behalten ihre Gruppe
  (`kalkulation.fest_haupt_leistung_id`), auch wenn man die Hauptleistung später ändert.
- **Bereichsvorschläge:** Die fünf festen Leistungen haben eigene Vorschläge (z. B. Dachrinne: Nordseite, Südseite …). Selbst angelegte
  Leistungen bekommen Vorschläge nach ihrem Startbereich.
- **Anlage und Versand:** Abschnitt „Versand und Annahme“. Offene Punkte: `tectovia/docs/plans/2026-12-10-angebotsblatt-offen.md` und
  `tectovia/docs/plans/2026-12-10-leistungen-offen.md`.

- **Bruttopreise:** Alle Preise sind Bruttopreise, inklusive 19 % USt, wie auf der Website. Die Felder heißen „€ inkl. USt“. Das Angebot in Haben
  nutzt `priceMode: "brutto"`. Geld steht in ganzen Cent, Prozente in Basispunkten, Mengen in Zehnteln.
- **Preise ändern sich später:** Gespeicherte Kalkulationen und Angebote behalten die Regeln, mit denen sie gerechnet wurden (Schnappschuss, bei
  der Anfahrt in `angebot.anfahrt_regel`). Weichen die Einstellungen ab, fragt die Seite „Neu rechnen?“.
- **Ablauf:** Anfrage-Seite (Kunde vormerken), Rechner, dann „Weiter“ zu Kunde und Objekt (Kunde in Haben wählen oder anlegen, Einsatzort festlegen), dann „Angebot in Haben anlegen“
  (Entwurf in Haben, Seite `/anfragen/<id>/angebot/haben`). Dort „Festschreiben“; Haben vergibt die Nummer. Danach ist das Angebot in Betrieb
  nicht mehr änderbar. Das PDF kommt aus Haben (`/dateien/angebote/<id>/pdf`). „Neues Angebot daraus“ kopiert die Kalkulation in einen neuen
  Entwurf und markiert das alte als „ersetzt“; in Haben wird nichts gelöscht.
- **Wiederholbar:** Das Angebot in Haben trägt `externalSource: "betrieb"` und die Angebots-ID als `externalId`. Ein zweiter Klick legt kein
  zweites Angebot an. Auch beim Kontakt verhindert die Zeilensperre einen zweiten bei Doppelklick. Ausnahme: Läuft `kundeAnlegen` in eine
  Zeitüberschreitung oder scheitert das Speichern nach dem Anlegen in Haben, kann ein erneuter Klick einen zweiten Kontakt anlegen, weil
  Kontakte in Haben keine externe Referenz haben. Der zweite Kontakt erscheint dann in den Vorschlägen; den überzähligen archiviert man in Haben.
- **Haben ist verbindlich:** Beim Festschreiben speichert Betrieb das Brutto aus Haben (`angebot.haben_brutto_cent`). Ab dann zeigen
  Anfrage-Seite, Haben-Seite und Rechner diese Summe. Weicht sie von der Rechnung in Betrieb ab (etwa nach einer Wiederholung oder wenn in
  Haben geändert wurde), erscheint die Warnung „In Haben mit X € festgeschrieben, Betrieb hatte Y €. Maßgeblich ist das Angebot in Haben.“
  Festschreiben gibt es nur, wenn der Entwurf in Haben aktuell ist; sonst zuerst „Entwurf aktualisieren“.
- **Preise setzen:** Unter Stammdaten für jede Art Preis und Material, für jede Leistung den Mindestpreis eintragen; ohne Preis rechnet der
  Rechner 0 €.
- **Haben-Artikel je Leistung:** Neue Leistungen bekommen ihren Artikel automatisch; die fünf festen sind verknüpft. Der Artikel liefert Text
  und Steuersatz, den Preis liefert Betrieb. Ändern lässt sich die Zuordnung im Drawer der Leistung.
- **Testdaten in Haben aufräumen:** Wer Betrieb gegen eine Haben-Instanz ausprobiert, räumt danach auf. Entwürfe löscht man über `DELETE /angebote/{id}`
  oder in Haben. Kontakte lassen sich über die API weder archivieren noch löschen; sie archiviert man in Haben von Hand
  (der Testkontakt der Entwicklung heißt „ZZ Test Betrieb (bitte archivieren)“).

## Plantafel

Die Plantafel liegt unter `/plan` (Navigation „Plantafel“). Sie zeigt, wann welcher Einsatz stattfindet, und plant Besichtigungen,
Blockiert-Zeiten, Abwesenheiten und Ausfälle.

**Ansichten** (in der Adresse: `?ansicht=2wochen|zeitleiste`, `?woche=<Montag>`, am Handy `?tag=`):
- **Woche** (Standard) und **2 Wochen** mit Zeitachse; die 2 Wochen rollen per Ziehen an der Kopfzeile.
- **Zeitleiste** (acht Wochen): Raster mit Tageshälften Vormittag/Nachmittag, gefüllt nach Belegung; Klick springt in die Woche, Doppelklick öffnet den Tag im Drawer, Ziehen aus „Noch einzuplanen“ auf eine Hälfte plant ein.
- **Handy** (< 900 px): Tagesliste mit wischbarem Tagesstreifen. Ziehen gibt es dort nicht; eingeplant wird über das Blatt
  „Noch einzuplanen“ › Details › „Einplanen in …“.

**Bedienung:** Klick wählt einen Auftrag oder Eintrag, dann zeigt die Tafel „passt“ und „in der Nähe“. Doppelklick, Alt+Enter oder ⋯ › Details
öffnet den Drawer. Ziehen verschiebt; ohne Ziehen geht es über ⋯ › „Verschieben nach …“. Durch Ziehen über freie Bereiche markiert man
Zeiten für Blockiert, Abwesenheit (nur ganze Tage) oder „Tag fällt aus“. Ein Auftrag, der länger als einen Tag dauert, lässt sich teilen.
Von der Seite einer Anfrage mit Status „Besichtigung nötig“ führt „Einplanen“ mit dieser Anfrage als gewähltem Kandidaten auf die Tafel
(`/plan?besichtigung=<anfrageId>`; eine unbekannte oder schon eingeplante Anfrage wird übergangen). Am Handy öffnet derselbe Link
die Details des Kandidaten im Blatt „Noch einzuplanen“.

**Einstellungen › Planung** (`/einstellungen?bereich=planung`): Blockzeiten (Vormittag ab, Nachmittag ab, Länge), Puffer, Abbau je Einsatz,
Dauer einer Besichtigung, ob die Uhrzeit für Ankunft oder Abfahrt gilt, Mittagspause. Die Zeiten der Leistungen stehen unter Einstellungen › Leistungen.
Der Startort ist der Text `startort` unter Einstellungen › Anfahrt; er wird geokodiert.

**Dienste von außen** (nur im Innenteil; die Adressen der Kunden gehen dorthin):
- **openrouteservice** (HeiGIT, `https://api.heigit.org`): Orte, Fahrzeiten und -strecken, km-Vorschlag im Rechner. Schlüssel `ORS_API_KEY`.
  Nach einem Ausfall (kein Netz, Zeitlimit 3 s, HTTP 429, 401/403, 5xx) ruht der Dienst 5 Minuten für den ganzen Prozess.
  Ohne Schlüssel oder bei Ausfall schätzt Betrieb aus der Luftlinie (× 1,3 bei 50 km/h, als „geschätzt“ gekennzeichnet; geschätzte Fahrten
  werden nicht gespeichert, Orte und Fahrten sonst schon). Ohne geokodierten Startort gibt es auch kein Wetter und keinen km-Vorschlag.
- **Bright Sky** (`https://api.brightsky.dev`, Daten des Deutschen Wetterdienstes): Wetter am Startort, höchstens etwa 10 Tage voraus. Kein Schlüssel nötig.
  Fällt der Dienst aus, fehlt das Wetter, und die Tafel funktioniert weiter.

**Hintergrundlauf** (Nitro-Plugin `src/server/plugins/hintergrund.ts`, nur im Innenteil, nie unter vitest): stündlich der Wetterlauf; jede
Minute Benachrichtigungen, Foto-Erinnerungen an Kunden und das Erneuern der Foto-Links, aber nur mit `BETRIEB_ANFRAGEN_LAUF=an` (ab Werk aus);
immer jede Minute der Versand-Lauf (Abschnitt „Versand und Annahme“). Die Plugins müssen in `vite.config.ts` unter `nitro.plugins` stehen
(Test `plugins.test.ts`).

**Testdaten** (nur Entwicklung; legt Testkunden mit Angebot, Auftrag und zwei Besichtigungs-Anfragen an, `loeschen` entfernt nur sie):

```sh
docker compose exec -T -u bun -w /app/apps/betrieb betrieb-innen bun scripts/plan-testdaten.ts anlegen
docker compose exec -T -u bun -w /app/apps/betrieb betrieb-innen bun scripts/plan-testdaten.ts loeschen
```

Abweichungen, Aufgaben und offene Punkte: `tectovia/docs/plans/2026-12-09-plantafel-offen.md` (dort auch die Warnung vor dem ersten Start des Hintergrundlaufs in Produktion).

## Versand und Annahme

Ein festgeschriebenes Angebot verschickt der Inhaber auf „Angebot in Haben“ (`/anfragen/<id>/angebot/haben`).

- **Versenden:** Kundenart (im Zweifel Privatkunde), bis zu drei Terminvorschläge aus den freien Blöcken des Wochenausschnitts (ab morgen,
  höchstens 60 Tage voraus) oder „Termine erst nach der Annahme schicken“, dazu der Wunschzeitraum des Kunden mit „berücksichtigt“ oder
  „nicht möglich“. Rechts steht, was rausgeht: Mail, Angebot als PDF aus Haben und die Anlage (Mengen und Maße ohne Preise). Bei
  Privatkunden steht unter der Auswahl, wie viele Vorschläge in der Widerrufsfrist liegen; die kann der Kunde nur mit „Sofort beginnen“
  wählen. Ohne Arbeitszeit in der Kalkulation, ohne Bruttopreise in Haben oder ohne E-Mail-Adresse des Kontakts geht nichts raus, die
  Seite nennt den Grund. Solange die Rechtstexte nicht als geprüft markiert sind, steht ein Hinweis darüber (Senden bleibt möglich).
  Kommt die Mail nicht an, stehen „Mail nicht angekommen“, der Grund und „Erneut senden“; erneut senden macht den alten Link ungültig.
  Ist das Angebot schon angenommen, lehnt erneutes Senden ab, auch wenn die Annahme im selben Augenblick entsteht.
- **Annahmeseite** (`/k/a/<token>`, ein Link je Versand): das Angebot, optionale Positionen zum Ankreuzen, der Festpreis mit
  Umsatzsteuer, Termin, Unterschrift, Name und der Knopf „Zahlungspflichtig beauftragen“ (Firmenkunden: „Verbindlich annehmen“, ohne
  Widerruf). AGB, Widerrufsbelehrung und Datenschutz kommen aus Einstellungen › Rechtstexte und tragen „Entwurf“, bis dort „Vom Anwalt
  geprüft“ gesetzt ist; ändert der Inhaber einen Text, setzt er den Haken neu. Wählen zwei Kunden denselben Block, bekommt ihn einer; der
  andere sieht die noch freien. Ein ersetztes Angebot zeigt „Es gibt ein neueres Angebot“ (ohne Link dorthin), ein storniertes
  „storniert“ mit den Unterlagen.
- **Zusage ohne Annahmeseite:** „Kunde hat zugesagt …“ für Telefon, E-Mail oder persönlich, mit Kundenart, Optionen und Termin oder
  „Termin später“. Bei Privatkunden geht der Termin erst ab dem Tag nach der Widerrufsfrist; früher nur, wenn der Kunde es auf „Ihr
  Auftrag“ verlangt. Ohne E-Mail-Adresse druckt der Inhaber die Bestätigung (der Nachweis, mit dem Link zu „Ihr Auftrag“) und trägt
  „Übergeben“ ein.
- **Ihr Auftrag:** Nach der Annahme zeigt derselbe Link den Auftrag; die Bestätigung einer Zusage bringt einen eigenen Link mit. Der
  Kunde sieht den Termin, wie er auf der Plantafel steht, und seine Unterlagen (Angebot, Anlage, Nachweis). Er kann melden, dass der Termin
  nicht passt, als Privatkunde in der Frist den Vertrag widerrufen und den Beginn vor Ablauf der 14 Tage verlangen. Neue Vorschläge wählt
  er dort, oder er meldet „Keiner passt“.
- **Widerrufsfrist:** 14 Tage ab dem Tag der Annahme. Endet sie an einem Samstag, Sonntag oder Feiertag in Bayern (Ort des Betriebs),
  endet sie am nächsten Werktag (§ 193 BGB). Ohne „Sofort beginnen“ ist der erste mögliche Termin der Tag danach.
- **Widerruf:** Betrieb weist ihn nie ab. Der Kunde bekommt sofort eine Eingangsbestätigung, der Inhaber eine Mail, und im Eingang steht
  „Widerruf“ ganz oben. Im Reiter Termine gibt es „Widerruf bestätigen und stornieren …“ oder „Erledigt, Auftrag bleibt …“ (etwa wenn der
  Kunde ihn zurücknimmt; keine Mail, der Kunde kann erneut widerrufen). Ein Widerruf nach Ablauf der Frist wird aufgenommen, nur sein
  Eingang bestätigt und dem Inhaber als „nach Ablauf“ gemeldet; er entscheidet.
- **Storno:** „Auftrag stornieren …“ mit Grund (Widerruf, Absage des Kunden, Absage von mir). Der Termin wird frei, der Kunde bekommt eine
  Mail, Haben führt das Angebot als „abgelehnt“. Ein erledigter Auftrag lässt sich nicht stornieren. Danach zeigt der Link „storniert“
  und nimmt nichts mehr an; „Neues Angebot daraus“ geht wieder.
- **Neue Terminvorschläge:** „Neue Terminvorschläge schicken …“ mit ein bis drei freien Blöcken ab morgen (bei Privatkunden ohne „Sofort
  beginnen“ nach der Frist). Der bisherige Termin geht zurück nach „Noch einzuplanen“. Wählt der Kunde, trägt der Lauf den Termin ein und
  schickt „Ihr Termin“. Ein Vorschlag für heute ist nicht mehr wählbar, auch nicht im Eingang und auf der Karte.
- **Plantafel:** Verschiebt der Inhaber den Einsatz eines angenommenen Auftrags oder plant ihn ein, fragt die Tafel „Kunde über den neuen
  Termin informieren?“; „Informieren“ schickt „Ihr neuer Termin“. „Ihr Auftrag“ zeigt den neuen Termin in jedem Fall. Liegt der Termin
  in der Widerrufsfrist und der Kunde hat „Sofort beginnen“ nicht verlangt, zeigt die Tafel dort kein „passt“, und die Frage warnt;
  „Abbrechen“ ist vorgewählt, einplanen bleibt möglich.
- **Reiter der Anfrage:** Termine mit der Karte „Auftrag“ (Stand, Termin, Meldungen des Kunden mit „Erledigt“, Storno, neue Vorschläge) und
  Dokumente: je Angebot, auch für frühere, ersetzte oder stornierte, das Angebot und die Anlage wie verschickt und der Nachweis der
  Annahme. „Frühere Fassungen“ im Reiter Angebot verlinkt dieselben Dateien; der Verlauf nennt Versand, Annahme und Storno jedes Angebots.
- **Eingang und Kopf der Anfrage:** die Stände ab dem Versand stehen unter „Eingang und Schnellsuche“; die Karte „Auftrag“ nennt dasselbe
  Statuswort. Ist der Auftrag zwei Minuten nach der Annahme nicht angelegt, heißt der Schritt „Annahme prüfen“: Die Karte „Annahme“ sagt,
  woran es liegt (soweit Betrieb es sieht), und bietet „Jetzt noch einmal versuchen“; Meldungen des Kunden stehen dann im Reiter Termine
  mit „Erledigt“.

**Versand-Lauf** (`src/server/versand/lauf.ts`, läuft wie unter „Hintergrundlauf“ beschrieben): Er legt aus einer Annahme den Auftrag an (mit dem
gewählten Termin gleich auf der Plantafel; ist der Block inzwischen belegt, bleibt der Auftrag unter „Noch einzuplanen“, und der Inhaber
erfährt es), meldet „angenommen“ mit den gewählten Optionen an Haben, schickt dem Kunden die Bestätigung mit Angebot und Nachweis und
dem Inhaber eine Mail. Dazu kommen die Eingangsbestätigung eines Widerrufs, die Mails zu Meldungen des Kunden, das Eintragen eines neu
gewählten Termins und das Nachmelden eines Stornos an Haben. Kommt eine Annahme nicht weiter (kein Auftrag nach 10 Minuten, Bestätigung
dreimal gescheitert), schreibt er dem Inhaber „Eine Annahme hängt“. Eine gescheiterte Mail versucht er nach 5 Minuten wieder, ab einer
Stunde nach dem ersten Fehlschlag stündlich; die Bestätigung nach dem Hinweis stündlich und 24 Stunden nach diesem Hinweis nicht mehr
(dann „Erneut senden“ oder drucken und „Übergeben“), die Mail „angenommen“ an den Inhaber und „Ihr Termin“ 24 Stunden nach dem ersten
Fehlschlag nicht mehr. Nach einem Storno geht keine Bestätigung mehr hinaus. Haben fragt er mit wachsendem Abstand ohne Ende.

**Dateien:** Unter `BETRIEB_DATEIEN` liegen `angebote/<Versand-ID>.pdf` (das Angebot, wie es rausging; sein SHA-256 steht im Nachweis),
`angebote/<Versand-ID>-anlage.pdf` und `nachweise/<Annahme-ID>.pdf`. Sie belegen die Annahme: zusammen mit der Datenbank sichern und nie
einzeln löschen. Eine Annahme lässt sich nicht löschen, das verhindert die Datenbank.

**PDF und Unterschrift:** Anlage und Nachweis setzt Typst (`@myriaddreamin/typst-ts-node-compiler`, ein natives Modul). Wo der Innenteil
läuft, muss das Paket mit dem Teil für die Plattform installiert sein (linux-x64); der Build bündelt es nicht (`vite.config.ts`). Die
Unterschrift zeichnet `signature_pad` im Browser.

**Ausrollen:** Die Migrationen 0029 bis 0037 (Tabellen für Versand, Vorschläge, Buchung, Annahme, Meldung und Rechtstexte, Spalten an
`auftrag` und `mail_versand`, Rechte der Kundenrolle, Trigger) gehen mit dem Code zusammen raus: Der Kundenteil schreibt genau die
freigegebenen Spalten, und die Trigger lassen ihn nur Foto-Links anlegen, nur einen offenen, heute gültigen Versand online mit
Unterschrift und IP annehmen und Meldungen und Terminwahlen nur zu einem nicht beendeten Versand eintragen (Meldungen nur nach der
Annahme). Die Unterschrift nimmt der Server nur als PNG bis 2000 × 1000 Pixel (RGBA, 8 Bit) mit einer festen Liste von Abschnitten an.

## Token-Rechte in Haben

Unter Einstellungen › API-Token in Haben ein Token anlegen und in `apps/betrieb/.env` als `HABEN_API_TOKEN` eintragen. Nötige Rechte:

- `kontakte:schreiben`
- `angebote:entwuerfe`
- `angebote:festschreiben`
- `angebote:antwort`
- `rechnungen:entwuerfe`
- `artikel:lesen`
- `artikel:schreiben` (Betrieb legt für neue Leistungen den Artikel „L-<Kürzel>“ und einmal „L-MAT“ für Material an)

Bewusst nicht dabei: `rechnungen:festschreiben`. Rechnungen schreibt der Inhaber in Haben selbst fest. Versand und Annahme brauchen keine weiteren Rechte
(`angebote:antwort` meldet „angenommen“ und „abgelehnt“).

## Einbindung in Haben als „Eigene Seite“

In Haben unter Einstellungen › Eigene Seiten Betrieb eintragen: Adresse des Innenteils (Entwicklung `http://localhost:3100`),
Öffnen **In neuem Tab**. Die Einbettung im Rahmen taugt hier nicht: Haben sperrt den Rahmen mit `sandbox`, und Passkeys
funktionieren in diesem Rahmen nicht. Betrieb öffnet sich deshalb als eigener Tab. Der Innenteil sendet
`Content-Security-Policy: frame-ancestors 'self'` (wie Haben); unter einer anderen Adresse als Haben lässt er sich daher nicht
einbetten. Der Kundenteil sendet `frame-ancestors 'none'` und `X-Frame-Options: DENY`.

## E-Mail in der Entwicklung (Mailpit)

`docker compose up -d mailpit betrieb-innen` startet Mailpit mit. Der Innenteil schickt dorthin (`BETRIEB_SMTP_HOST=mailpit`, Port 1025
nur im Compose-Netz, ohne Verschlüsselung); keine Mail verlässt den Rechner. Alle Mails stehen unter http://localhost:8025. Jeder
Versuch, auch ein gescheiterter, steht zusätzlich in der Tabelle `innen.mail_versand`.

## Umgebungsvariablen

| Variable | Teil | Bedeutung |
| --- | --- | --- |
| `BETRIEB_TEIL` | beide | `innen` oder `kunde` |
| `BETRIEB_DATABASE_URL` | beide | Datenbank `betrieb`, mit der Rolle des Teils |
| `BETRIEB_MIGRATION_DATABASE_URL` | nur Migrationen | Eigentümer der Datenbank |
| `BETRIEB_AUTH_URL` | beide | Öffentliche Adresse des Teils |
| `BETRIEB_AUTH_SECRET` | nur innen | mindestens 32 Zeichen; daraus entsteht auch der Link zu „Ihr Auftrag“ in der Bestätigung einer Zusage (nach einem Wechsel bekommt die nächste Bestätigung einen neuen Link, alte gelten weiter) |
| `HABEN_API_URL` | nur innen | Adresse der Haben-API |
| `HABEN_OEFFENTLICHE_URL` | nur innen, optional | Adresse von Haben im Browser (http oder https); ohne sie zeigt Betrieb keinen Link „Zu Haben“ |
| `HABEN_API_TOKEN` | nur innen | API-Token aus Haben |
| `BETRIEB_SETUP_CODE` | nur innen, optional | Code für die Ersteinrichtung (mindestens 12 Zeichen); ohne ihn erzeugt der Innenteil einen und schreibt ihn ins Log |
| `BETRIEB_DATEIEN` | beide | Ordner für Fotos der Kunden, verschickte Angebote mit Anlage und Nachweise der Annahme (in Compose das Volume `betrieb_dateien` unter `/daten`) |
| `BETRIEB_KUNDE_URL` | nur innen | Öffentliche Adresse des Kundenteils (http oder https), für persönliche Links in Mails und im Nachweis (Foto-Link, Angebot, „Ihr Auftrag“) |
| `BETRIEB_SMTP_HOST`, `BETRIEB_SMTP_PORT` | nur innen, optional | Mailserver; ohne Host verschickt Betrieb nichts und sagt das auf der Seite. Port ohne Angabe: 465 (`tls`), 587 (`starttls`) |
| `BETRIEB_SMTP_SICHERHEIT` | nur innen, optional | `tls` (Standard), `starttls` oder `keine`; `keine` nur bei den Hosts `mailpit` und `localhost` |
| `BETRIEB_SMTP_BENUTZER`, `BETRIEB_SMTP_PASSWORT` | nur innen, optional | Zugangsdaten, nur zusammen |
| `BETRIEB_MAIL_ABSENDER` | nur innen, Pflicht mit `BETRIEB_SMTP_HOST` | Absender, z. B. `Tectovia <info@tectovia.de>` |
| `BETRIEB_MAIL_INHABER` | nur innen, optional | Empfänger der Benachrichtigungen; ohne Angabe die E-Mail des Kontos |
| `BETRIEB_ANFRAGEN_LAUF` | nur innen, optional | `an` schaltet den Anfragen-Hintergrundlauf ein (Benachrichtigungen an den Inhaber, Erinnerungen an Kunden, Erneuern der Foto-Links); ohne Angabe oder `aus`: aus. Erst nach dem Aufräumen alter Anfragen einschalten |
| `ORS_API_KEY` | nur innen, optional | Schlüssel für openrouteservice (Orte, Fahrzeiten, km-Vorschlag der Plantafel); ohne ihn oder bei Ausfall schätzt Betrieb aus der Luftlinie (× 1,3 bei 50 km/h, „geschätzt“). Die Adressen der Kunden gehen dabei an openrouteservice. Geschätzte Fahrten werden nicht gespeichert |
| `BETRIEB_FORMULAR_HERKUNFT` | nur kunde, optional | Erlaubte Origin des Website-Formulars (z. B. `https://tectovia.de`, ohne Pfad); ohne Angabe ist `/api/kunde/anfrage` aus (404) |
| `BETRIEB_TURNSTILE_SECRET` | nur kunde | Cloudflare-Turnstile-Secret; Pflicht, sobald `BETRIEB_FORMULAR_HERKUNFT` gesetzt ist |
| `BETRIEB_TELEFON` | nur kunde, optional | Telefonnummer für „Rufen Sie mich an“ auf Annahmeseite, „Ihr Auftrag“ und „Link ungültig“ (z. B. `08151 123456`); ohne sie verweisen die Seiten auf die E-Mail |
| `BETRIEB_PORT` | nur Entwicklung | Port des Dev-Servers (Innenteil 3100, Kundenteil 3101) |

Im Kundenteil sind `HABEN_API_TOKEN`, `BETRIEB_AUTH_SECRET`, `ORS_API_KEY`, `BETRIEB_ANFRAGEN_LAUF` und alle `BETRIEB_SMTP_*` verboten; sind sie gesetzt, bricht er beim Start mit einer
deutschen Meldung ab. **Keine `.env` im Kundenteil.** `apps/betrieb/.env` (Geheimnisse des Innenteils) darf der Kundenteil nie laden. In der Entwicklung
verhindern das drei Dinge: Der Dienst `betrieb-kunde` legt in `compose.override.yml` eine leere Datei (`tectovia/leere.env`) über
die `.env` (Nitro lädt sie im Dev-Server selbst), `bunfig.toml` schaltet Buns Laden von `.env` ab, und `bun run start` ruft
`bun --no-env-file` auf. Im Betrieb kommt die Umgebung allein von außen (Dienstverwaltung, Compose), nie aus einer Datei neben der App.
Gebaut wird mit `bun run build`, gestartet mit `bun run start` (`.output/server/index.mjs`, Port über `PORT`).

## Konto und Passkeys

Unter Einstellungen › Konto (`/einstellungen?bereich=konto`) steht die E-Mail des Kontos (nur lesend) und die Karte „Passkeys“ wie in
Haben: Liste mit Name und Anlegedatum, „Umbenennen“, „Entfernen“ (mit Rückfrage) und „Passkey hinzufügen“. Der letzte Passkey lässt
sich nur entfernen, solange es ein Passwort gibt; das prüft der Server (`src/server/passkey-regeln.ts`), nicht nur die Seite.

## Eingang und Schnellsuche

Der Eingang (`/eingang`) hat drei Gruppen nach „Wer ist dran?“: Zu tun (darin „Kunde wartet auf Antwort“), Wartet und Angenommen. Jede Zeile nennt Status und nächsten Schritt; Gruppe, Status und Schritt leitet die reine Funktion `src/lib/eingang-stand.ts` aus den Fakten ab, die der Server in `eingang.ts` sammelt (eine Abfrage je Tabelle für alle Anfragen). Ab dem Versand zählen auch das verschickte Angebot (verschickt, läuft ab in höchstens drei Tagen, abgelaufen, Versand gescheitert; „Abgelaufen“ geht vor „Versand gescheitert“), die Annahme („Angenommen“, bis zwei Minuten danach auch, solange der Auftrag noch angelegt wird) und was der Kunde meldet: Ein Widerruf und ein Terminwunsch („Termin passt nicht“, neue Termine gewünscht, Termin ausgefallen oder belegt) stehen unter „Kunde wartet auf Antwort“, „Bestätigung offen“ (keine Adresse, Mail kam nicht an, oder der Auftrag ist nicht angelegt: Schritt „Annahme prüfen“) unter „Zu tun“, dann Vorschläge verschickt und eingeplant, stornierte Aufträge im Archiv. Ob die Mail mit dem Angebot ankam, beurteilen Eingang und „Angebot in Haben“ gleich: angekommen, sobald eine Mail seit dem letzten Senden ankam. Dazu kommen Filter mit Zähler, die Suche in der Liste (Name, Ort, E-Mail, Leistungen, Telefon) und „Zusammenführen“ doppelter Anfragen (eine Transaktion; die Quelle wird gelöscht, es gibt kein Rückgängig). Die Zahl am Link „Eingang“ in der Navigation sind die Anfragen, bei denen der Kunde wartet (`kundeWartetZahlFn`, geladen in `routes/_innen.tsx`, nach Aktionen über `router.invalidate()` aktualisiert).

Die Seite einer Anfrage (`/anfragen/$id`) ist die Akte des Vorgangs. Oben stehen Name, Status und höchstens ein Hauptknopf, der nächste Schritt aus `eingang-stand.ts`; ist der Kunde dran oder die Anfrage abgesagt, gibt es keinen. Eine fällige Wiedervorlage verdrängt ihn hier nicht, sie steht in „Als Nächstes“; alles andere (Status ändern, zusammenführen, Telefonnotiz, Wiedervorlage, absagen) liegt unter „Mehr …“. Darunter zeigt der Weg in acht Schritten, wo die Anfrage steht (`src/lib/vorgang-weg.ts`). Der Kopf nennt denselben Status wie der Eingang; Widerruf und Terminwünsche führen in den Reiter Termine, Versand und Bestätigung auf „Angebot in Haben“. Einer abgesagten Anfrage bietet die Seite keinen Foto-Link an (der Server lehnt ihn ab, der Lauf erneuert keinen); „Wieder öffnen“ gibt ihn frei. Die Reiter Übersicht, Fotos, Angebot, Termine, Dokumente, Nachrichten und Verlauf stehen in der Adresse (`?reiter=fotos`); die Übersicht hat keinen Parameter, Unbekanntes zeigt sie auch.

- **Telefonnotiz:** Gespräche am Telefon oder vor Ort hält man als Notiz fest. Sie steht unter Nachrichten und im Verlauf und lässt sich löschen.
- **Wiedervorlage:** Ein Tag, an dem man die Anfrage wieder ansehen will. Ab diesem Tag (Berliner Zeit) steht sie im Eingang unter „Zu tun“, vor den anderen Ständen außer Storno, Widerruf, Terminwunsch des Kunden und offener Bestätigung, auch bei einem eingeplanten Auftrag. Abgesagte und erledigte Anfragen bleiben im Archiv.
- **Hinweise zum Objekt:** Zugang, Hund, Wasser, Parken; sie hängen am Einsatzort und gelten für alle Anfragen dazu.

Die Schnellsuche öffnet sich mit Strg/⌘+K oder `/` (nicht in Eingabefeldern) und findet Anfragen, Seiten und Aktionen; Esc schließt sie. Die Treffer der Anfragen liefert `anfragenSuchenFn`.

## Fotos (Dateiordner)

`BETRIEB_DATEIEN` ist der Ordner für die Fotos der Kunden; beide Teile brauchen ihn (in Compose das Volume `betrieb_dateien` unter
`/daten`). Der Kundenteil legt dort Fotos ab, der Innenteil liest sie. Den Ordner muss der Benutzer der App beschreiben können, und er
gehört ins Backup (zusammen mit der Datenbank `betrieb`).

Testlink für die Foto-Seite, nur in der Entwicklung (legt eine Testanfrage mit Foto-Link an und gibt die Adresse aus; `loeschen` räumt
sie samt Dateien wieder auf; `rechner` legt eine Testanfrage mit Angaben und Testfotos für den Rechner an):

```sh
docker compose exec -T -u bun -w /app/apps/betrieb betrieb-innen bun scripts/foto-testlink.ts anlegen
docker compose exec -T -u bun -w /app/apps/betrieb betrieb-innen bun scripts/foto-testlink.ts rechner
docker compose exec -T -u bun -w /app/apps/betrieb betrieb-innen bun scripts/foto-testlink.ts loeschen
```

## Formular-Endpunkt für die Website

`POST /api/kunde/anfrage` (nur Kundenteil). Aus, solange `BETRIEB_FORMULAR_HERKUNFT` fehlt (404). Sonst:

- Erlaubt ist nur die Origin aus `BETRIEB_FORMULAR_HERKUNFT`; sie bekommt `Access-Control-Allow-Origin` (Preflight `OPTIONS` ebenso). Jede andere: 403.
- Body: JSON bis 16 KB mit `name`, `email`, `ort`, `leistungen` (1 bis 5 Schlüssel), `turnstile` (Token) und optional `telefon`, `plz`,
  `wunschzeitraum`, `nachricht`; das Feld `website` ist ein Honigtopf und muss leer bleiben.
- Das Turnstile-Token prüft der Server bei Cloudflare (`BETRIEB_TURNSTILE_SECRET`).
- Je IP höchstens 5 Anfragen in der Stunde (sonst 429).
- Antwort bei Erfolg: `201 {"fotoAdresse":"/k/f/<token>"}`. Die Adresse hängt man an die öffentliche Adresse des Kundenteils.

Die Website ruft den Endpunkt noch nicht auf.

## Kundenteil öffentlich betreiben

Checkliste für den Host, der den Kundenteil aus dem Internet erreichbar macht:

- [ ] Der Proxy leitet **nur** `/gesund`, `/k`, `/api/kunde` und `/assets` weiter; alles andere (insbesondere `/_serverFn`, `/api/auth`, `/dateien`) bleibt auf dem öffentlichen Host unerreichbar. Der Kundenteil sperrt es zusätzlich selbst (404), aber das ist die zweite Linie.
- [ ] Antworten tragen `X-Robots-Tag: noindex`, `Referrer-Policy: no-referrer` und `Content-Security-Policy: frame-ancestors 'none'` (setzt der Kundenteil; der Proxy darf sie nicht entfernen oder ersetzen).
- [ ] **Genau ein** Reverse-Proxy vor dem Kundenteil: Die Client-IP wird mit `maxProxies: 1` aus `X-Forwarded-For` gelesen. Mit zwei Proxys oder ohne erkennbare Adresse landen alle Anfragen in einem gemeinsamen Zähler der Begrenzung (Foto-Links und Formular).
- [ ] Zeitgrenzen des Proxys für Uploads mindestens so lang wie die des Kundenteils: Der Body eines Foto-Uploads wird höchstens 3 Minuten gelesen (20 Sekunden ohne neues Stück).
- [ ] Arbeitsspeicher des Containers einplanen: Die Verkleinerung eines Fotos braucht kurzzeitig etwa 200 bis 400 MB.
- [ ] `BETRIEB_DATEIEN` ist für den Benutzer der App beschreibbar und im Backup.
- [ ] `BETRIEB_TURNSTILE_SECRET` ist gesetzt (Pflicht mit `BETRIEB_FORMULAR_HERKUNFT`).
- [ ] Kein SMTP (`BETRIEB_SMTP_*`), kein `HABEN_API_TOKEN` und kein `BETRIEB_AUTH_SECRET` im Kundenteil; er startet sonst nicht. Auch keine `.env` neben der App; die Umgebung kommt von außen.
- [ ] Rechte je Tabelle: Die Rolle `betrieb_kunde` hat in `kunde` nur die ausdrücklich vergebenen Rechte (`INSERT` auf `anfrage` nur für die Spalten des Formulars (Migration 0019), `SELECT`/`INSERT` auf `link` mit `UPDATE` nur der Spalten `erledigt_am` und `zuletzt_benutzt_am`, `SELECT`/`INSERT`/`UPDATE` auf `angabe`, `SELECT`/`INSERT`/`DELETE` auf `foto`; lesen auf `versand`, `terminvorschlag` und `buchung`, dazu `INSERT` auf `buchung`; auf `annahme` und `meldung` nur
  die Spalten der Kundenseite lesen und schreiben, ohne Unterschrift, IP und Text beim Lesen) und nichts im Schema `innen`. Jede neue
  Tabelle braucht eine eigene Freigabe und einen Test in `rechte.test.ts`.
- [ ] Die Pfade bleiben dieselben, auch für Annahme und „Ihr Auftrag“: `/k/a/<token>` und `/api/kunde/angebot/<token>/…` liegen unter
  `/k` und `/api/kunde`.
