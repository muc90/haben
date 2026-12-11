# Betrieb, Version 1: Funktionsbeschreibung

Stand: 08.12.2026 · Ergänzt `docs/architektur.md` (Architektur und Prüfung des Haben-Codes). Wo beide sich
widersprechen, gilt dieses Dokument.

## 1. Worum es geht und warum

Tectovia ist eine GmbH in Gründung für **Außenreinigung im Tegernseer Tal** (Sitz Hausham, Anfahrt bis 20 km
inklusive). Am Anfang arbeitet nur der Inhaber, später vielleicht ein bis zwei Mitarbeiter. Gereinigt wird **nur
von außen**, meist vom Boden mit Teleskopstange und Osmosewasser. Der Kunde muss deshalb nicht zu Hause sein.

Leistungen (Quelle: `tectovia-website/src/content/leistungen/`):

1. Fensterreinigung (außen, mit Rahmen und Fensterbänken, Glasgeländern und Vordächern; Preis nach Fenstertypen, siehe unten)
2. Wintergartenreinigung (Glasdach und Seitenwände außen, Profile und Rinne optional)
3. Solaranlagenreinigung (bis etwa 12 m)
4. Steinreinigung (Terrassen, Wege, Treppen; Verfugen und Imprägnieren optional)
5. Dachrinnenreinigung (vom Boden aus mit Sauger)

**Fenstertypen (Entscheidung vom 08.12.2026):** Fenster werden **nach Stück** in Typen berechnet, nicht nach m²,
weil Kunden Fenster zählen, aber kaum ausmessen können, und der Aufwand eher an der Zahl der Scheiben hängt. Typen
je Stück: Fenster klein (bis ca. 0,6 m²), Fenster normal (bis ca. 1,5 m², z. B. 0,80 × 1,20 m), Fenster groß /
bodentief (bis ca. 3 m²), Balkon- oder Terrassentür, Hebeschiebetür / große Schiebetür, Dachfenster. **Nach m²**
innerhalb der Fensterreinigung: Glasgeländer, Vordach, Schaufenster und alles, was in keinen Typ passt.
Wintergarten und große Glasflächen bleiben eigene Leistung nach m². Sprossen und schwer erreichbare Stellen sind
Zuschläge. Die Typen sind Preisregeln in Betrieb (je Typ Einheit Stück oder m², Preis, Zeitschätzung); in Haben bleibt
es ein Artikel „Fensterreinigung“, das Angebot zeigt weiter **eine Zeile** mit Festpreis und dem Umfang in der
Beschreibung (z. B. „8 × Fenster normal, 2 × Terrassentür, 6 m² Glasgeländer“). Das Anfrageformular fragt die
Anzahl je Typ ab. Betrieb braucht dafür die Einheit **Stück**.

Das Versprechen der Website ist **„Festpreis nach Fotos, ohne Besichtigung“**. Betrieb soll genau das tragen: Der
Kunde schickt Fotos, der Inhaber berechnet am Schreibtisch einen Festpreis, der Kunde nimmt online an, wählt einen
Termin, und nach der Reinigung bekommt er einen Bericht und die Rechnung. Daraus sollen Stammkunden werden.

**Warum eine eigene Software:** Die Kombination aus CRM und Lexware hätte zwei Systeme bedeutet, die sich abgleichen
müssen, und Lexware kann die gewünschte Rechnungsgestaltung nicht. Die frühere `tectovia-app` ist unübersichtlich
geworden. Aus ihr wird **nichts übernommen**, weder Design noch Abläufe. Die Abläufe orientieren sich an bewährter
Software für Fensterputzer und Außendienst (Jobber, Squeegee) und sollen **einfach** bleiben.

## 2. Ziele, Nicht-Ziele, Anti-Ziele

**Ziele**
- Ein durchgehender Ablauf von der Anfrage bis zur bezahlten Rechnung, ohne Abtippen.
- Angebote nach Fotos, ohne Anfahrt zur Besichtigung.
- Online-Annahme mit Unterschrift und Termin als Vorteil gegenüber Mitbewerbern mit Post und E-Mail.
- Stammkunden ohne Aufwand halten (Dauerauftrag und Erinnerung).
- Nachvollziehbar für den Kunden: Er weiß immer, wann jemand da war und was gemacht wurde.
- Steuerlich sauber: Alles, was Geld und Belege betrifft, liegt in Haben.

**Nicht-Ziele in Version 1** (siehe Abschnitt 11)
- Kundencenter oder Kundenkonto, automatische Tourenplanung, WhatsApp- oder Telefonanbindung, Mitarbeiter, Material,
  Fahrzeug.

**Anti-Ziele** (gilt als Fehlschlag, auch wenn es technisch funktioniert)
- Es wird so verschachtelt und unübersichtlich wie die alte App.
- Zwei Kunden bekommen denselben Termin, oder ein Kunde bucht einen Termin, der schon vergeben ist.
- Ein Kunde sieht die interne Preisberechnung.
- Daten müssen zwischen Betrieb und Haben von Hand abgeglichen werden, oder es entstehen Kopien, die
  auseinanderlaufen.
- Rechtlich angreifbare Verträge (Widerruf, Abnahme), weil Hinweise fehlen.

## 3. Rahmen

- **Haben** (Fork `muc90/haben`, Beta, AGPL) ist das Buchhaltungssystem. Am Haben-Code werden nur die zwei
  Schnittstellen-Erweiterungen aus Abschnitt 10a vorgenommen, sonst nichts.
- Betrieb spricht mit Haben **nur über die REST-API `/api/v1`** mit eigenem Token. Was die API kann und was nicht,
  steht in `docs/architektur.md`, Abschnitt 9. Für diese Beschreibung wichtig:
  - Angebote und Rechnungen legt Betrieb nur als **Entwurf** an.
  - **Rechnungen** schreibt der Inhaber in Haben fest (ein Klick pro Rechnung, vom Inhaber so entschieden).
  - **Angebote** festschreiben und als angenommen markieren kann die Original-API nicht; das ergänzt der Fork
    (Abschnitt 10a).
  - Ein Angebot lässt sich **nur einmal abrechnen**.
  - Haben benachrichtigt Betrieb nicht. Betrieb liest den Stand über die API, wenn es ihn braucht.
- **Kunden:** überwiegend Privatkunden, also Verbraucher. Verträge entstehen online (Fernabsatz) oder vor Ort
  (außerhalb von Geschäftsräumen). In beiden Fällen besteht ein 14-tägiges Widerrufsrecht.
- **Bezahlung:** fast immer Überweisung nach Rechnung. Kein Bargeld.
- **Benutzt wird Betrieb** am Schreibtisch (Kalkulation, Planung) und auf dem Handy vor Ort (Einsatz, Fotos,
  Unterschrift). Mobil ist gleichrangig.

## 4. Getroffene Entscheidungen und verworfene Wege

| Frage | Gewählt | Verworfen und warum |
|---|---|---|
| Wo liegen CRM und Planung? | Eigene App **Betrieb** mit eigener Datenbank, Verbindung zu Haben nur über die REST-API | CRM in Haben einbauen: Haben-Updates würden schwierig. Gemeinsame Datenbank: schwächt den GoBD-Nachweis von Haben. Lexware plus CRM: zwei Systeme mit Abgleich. |
| Wie kommt die Anfrage herein? | Kurzer Erstkontakt, danach ein **persönlicher Foto-Link** mit geführtem Hochladen | Ein großes Formular mit allen Fotos: Wer per Telefon oder WhatsApp kommt, schickt Fotos weiter ungeordnet. |
| Transport von der Website | **Direkt** an Betrieb, dazu eine Benachrichtigung an den Inhaber | Über ein E-Mail-Postfach (wie in der alten App): mehr Zwischenstationen, fehleranfälliges Auslesen, Größengrenzen für Fotos. |
| Preis für den Kunden | **Ein Festpreis pro Leistung** mit Umfangsangabe; die Berechnung bleibt intern | Aufgeschlüsselte Zuschläge auf dem Angebot. |
| Wo liegt der Preis? | **Alle Preise in Betrieb** (Grundpreis, Fenstertypen, Zuschläge, Mindestpreis, Anfahrt), alle **brutto** inkl. USt; der Haben-Artikel liefert nur Bezeichnung, Beschreibung, Steuersatz und den Haken „Arbeitskosten“ (§ 35a) *(Entscheidung des Inhabers vom 09.12.2026)* | Grundpreis im Haben-Artikel, Regeln in Betrieb: zwei Orte für Preise. Alles in Haben: Haben kennt nur einen festen Preis pro Artikel. Netto-Preise: krumme Endpreise für Privatkunden. |
| Festschreiben | **Angebote aus Betrieb** (Fork-Erweiterung), **Rechnungen in Haben** (ein Klick, letzte Kontrolle vor dem endgültigen Beleg) | Alles in Haben: zwei Klicks pro Auftrag. Rechnungen auch aus Betrieb: bräuchte zusätzlich eine Entwurfsvorschau über die API, doppelter Pflegeaufwand im Fork; später möglich. |
| Angebotsstatus „angenommen“ | Betrieb setzt ihn in Haben bei der Online-Annahme (Fork-Erweiterung) | Nur in Betrieb führen: Haben zeigt angenommene Angebote als „offen“. |
| Anfrage oder Projekt? | **Kein eigenes „Projekt“.** Die Anfrage bleibt die Akte; der **Auftrag entsteht automatisch, wenn der Kunde ein Angebot annimmt** (kein Umwandeln von Hand). Die Anfrage-Seite zeigt später den ganzen Verlauf (Fotos, Angebot, Annahme, Termine, Einsatz, Rechnung); die lange Geschichte steht bei Kunde und Objekt. Erinnerung und Dauerauftrag erzeugen Aufträge ohne neue Anfrage (Pflichtfelder `anfrage_id`/`angebot_id` am Auftrag spätestens in Phase 7 lockern) *(Entscheidung des Inhabers vom 10.12.2026)* | Projekt wie bei PlanCraft als eigene Stufe: zusätzliche Regeln, wann umgewandelt wird. Umwandeln mit einem Klick wie in der alten App: unnötig, Anfragen sollen Anfragen bleiben. |
| Teilleistung nicht erbracht | Der Inhaber zieht sie bei Klick 2 in Haben von Hand ab; Betrieb zeigt dabei den Hinweis | Immer voller Preis; automatische Minus-Zeile. |
| Termine | **Zwei Blöcke pro Tag** (vormittags, nachmittags); ein Auftrag belegt einen Block oder den ganzen Tag | Drei Blöcke oder freie Uhrzeiten: feiner, aber mehr Aufwand beim Vorschlagen. |
| Mehrere offene Terminvorschläge | **Wer zuerst wählt, bekommt ihn**, ohne Verzögerung und ohne Doppelbuchung | Termine reservieren: Der Kalender wäre voll mit „vielleicht“. |
| Daueraufträge | Rhythmus mit Spielraum, **keine Bestätigung pro Termin**, Ankündigung vorher, Bericht danach | Jeden Termin bestätigen lassen: zu viel Aufwand für beide Seiten. |
| Rechnung bei Daueraufträgen | **Rechnung pro Einsatz** aus Betrieb | Wiederkehrende Rechnung in Haben: läuft nach Kalender statt nach tatsächlichem Einsatz und kennt keine Objektadresse. |
| Kundenbereich | **Kein Kundencenter.** Einzelne Links für einzelne Aufgaben, Berichte per E-Mail | Kundencenter: zu aufwendig für Version 1. |
| Wochenplanung | **Plantafel, Inhaber plant selbst**; Betrieb gibt Hinweise | Automatische Tourenplanung: erst sinnvoll, wenn echte Zeiten pro Reinigung vorliegen. |

## 5. Begriffe

| Begriff | Bedeutung | Liegt in |
|---|---|---|
| **Leistung** | Eine der fünf Leistungsarten. Bezeichnung, Beschreibungstext, Steuersatz und Vorgabe für § 35a EStG (Haken „Arbeitskosten“) kommen aus dem Artikel in Haben; Eingabeeinheit und Preise stehen in Betrieb | Haben (Artikel) und Betrieb (Preise) |
| **Preisregeln** | Pro Leistung: Grundpreis je Eingabeeinheit bzw. Preis je Fenstertyp, Eingabegrößen (z. B. m², Anzahl Module, Meter Rinne, bei Fenstern Stück je Fenstertyp), Zuschläge (Höhe, Verschmutzung, Erschwernis, Erstreinigung) als % oder €, auch nur auf eine Teilmenge, Mindestpreis, Zeitschätzung; dazu Anfahrtspauschale ab 20 km. Alle Beträge brutto inkl. USt | Betrieb (Einstellungen) |
| **Kunde** | Kontakt mit Name, Rechnungsadresse, E-Mail, Telefon, Kundennummer | Haben (Kontakte). Betrieb speichert nur die ID. |
| **Interessent** | Kontaktdaten aus einer Anfrage, solange es noch keinen Kunden in Haben gibt | Betrieb |
| **Objekt** | Einsatzort eines Kunden: Adresse, Zugang und Hinweise (Tor, Hund, Wasser, Parken), Fotos | Betrieb |
| **Anfrage** | Erstkontakt: Kanal (Website, Telefon, WhatsApp, E-Mail, manuell), gewünschte Leistungen, Ort, Wunschzeitraum, Nachricht; Status | Betrieb |
| **Foto-Link** | Persönliche Seite zum geführten Hochladen der Fotos zu einer Anfrage | Betrieb |
| **Kalkulation** | Interne Berechnung pro Leistung: Eingaben, angewendete Zuschläge, Ergebnis, ein Schnappschuss der verwendeten Preise und ein von Hand überschriebener Endpreis. Bleibt nach dem Angebot gespeichert; spätere Preisänderungen ändern sie nicht. | Betrieb |
| **Angebot** | Das Dokument mit Nummer und PDF | Haben |
| **Angebotsversand** | Link zur Annahmeseite, Terminvorschläge, Stand (verschickt, angenommen, abgelaufen) und Annahme-Nachweis | Betrieb |
| **Auftrag** | Angenommene Arbeit an einem Objekt. Art: **Einzelauftrag** oder **Dauerauftrag** (Rhythmus, Spielraum, Preis pro Reinigung). Ein Einzelauftrag kann **mehrere Einsätze** haben (z. B. Abbruch wegen Regen, mehrere Objekte an verschiedenen Tagen, Nachbesserung). Abgerechnet wird er einmal, wenn alle Einsätze abgeschlossen sind; eine Nachbesserung erzeugt keine Rechnung. *(Entscheidung des Bauenden)* | Betrieb |
| **Termin** | Ein Block im Kalender: Datum und **vormittags** oder **nachmittags**. Ein Auftrag belegt einen Block oder beide Blöcke eines Tages; das legt der Inhaber beim Vorschlagen fest. Für Kunden gilt: Ein belegter Block wird nicht mehr angeboten. Auch Einsätze aus Daueraufträgen, die auf die Plantafel gelegt werden, belegen ihren Block. Der Inhaber selbst darf in der Plantafel mehrere kurze Einsätze in einen Block legen (z. B. zwei kleine Aufträge im selben Ort). Wie viele Blöcke ein Auftrag braucht, schlägt Betrieb aus einer groben **Zeitschätzung pro Leistung** vor (einstellbar, z. B. Stunden pro 10 m² bzw. pro 10 Module, mit Rüstzeit). Der Inhaber kann den Vorschlag ändern. Später verbessern die gemessenen Einsatzzeiten die Schätzung. | Betrieb |
| **Einsatz** | Eine konkrete Reinigung: geplanter Tag, Start- und Endzeit, Checkliste, Fotos, Bericht, Abnahme | Betrieb |
| **Nachtrag** | Zusätzliche Leistung, vor Ort oder später vereinbart, mit Bestätigung des Kunden | Betrieb, später als Zeile auf der Rechnung in Haben |
| **Rechnung** | Rechnungsdokument, Zahlstand | Haben |
| **Erinnerung** | „Wieder fällig“-Angebot an Einzelkunden nach einem einstellbaren Zeitraum pro Leistung | Betrieb |

## 6. Abläufe

### 6.1 Anfrage und Fotos
1. Der Erstkontakt kommt herein:
   - **Website:** Ein kurzes Formular (Name, E-Mail, Telefon optional, Ort, Leistungen, Wunschzeitraum, Nachricht)
     schickt die Daten **direkt** an Betrieb. Danach führt die Website den Kunden direkt in den Foto-Schritt
     (dieselbe Seite wie der Foto-Link).
   - **Telefon, WhatsApp, E-Mail:** Der Inhaber legt die Anfrage in Betrieb an, auch schnell am Handy.
2. Betrieb benachrichtigt den Inhaber über jede neue Anfrage.
3. Hat der Kunde noch keine Fotos geschickt, verschickt Betrieb den **Foto-Link** per E-Mail. Den Link kann der Inhaber
   auch kopieren und selbst per WhatsApp schicken.
   **Entscheidung vom 10.12.2026:** Nach dem Website-Formular bekommt der Kunde sofort eine Bestätigung mit dem
   Foto-Link. Formular und Foto-Seite zeigen den Fortschritt (Angaben, Fotos, Festpreis), der Knopf des Formulars heißt
   „Weiter zu den Fotos“, und die Foto-Seite fragt zuerst „Sind Sie gerade am Haus?“; wer es nicht ist, nutzt den Link
   aus der Mail später. An fehlende Fotos erinnert Betrieb nach 2 Tagen und noch einmal nach 7 Tagen, danach nicht mehr
   (die Erinnerung nach 2 Stunden entfällt). Einzelheiten: `docs/plans/2026-12-09-einstieg-website.md`.
4. Die Foto-Seite führt durch Schritte, die zu den gewählten Leistungen passen. Grundlage ist die Foto-Anleitung, die
   schon auf der Website steht: jede Hausseite einmal, ein Foto je Fensterart mit Anzahl, Verschmutzung aus der Nähe,
   Zugang und Besonderheiten als Text. Bei Solar Anzahl der Module und Dach, bei Stein und Dachrinne Fläche bzw.
   Meter.
5. Die Fotos landen **sortiert nach Schritt** bei der Anfrage.
6. Kann der Kunde nichts senden oder ist ein Fall unklar, legt der Inhaber einen Besichtigungstermin an. Die
   Kalkulation geht danach genauso weiter, nur dass er die Fotos selbst macht.

### 6.2 Kalkulation und Angebot
1. Am Schreibtisch öffnet der Inhaber die Anfrage. Fotos und Rechner liegen nebeneinander.
2. Pro gewünschter Leistung trägt er die Eingaben ein (z. B. 40 m², 2. OG für 12 m², Verschmutzung stark,
   Erstreinigung). Betrieb rechnet nach den Preisregeln und zeigt Zwischenschritte und Ergebnis. Den Endpreis kann er
   von Hand runden oder überschreiben; das wird vermerkt.
3. Optionale Zusatzleistungen (z. B. Laufschienen, Rinne am Wintergarten, Verfugen) kann er als **optionale
   Positionen** anbieten.
4. „Angebot erstellen“:
   - Gibt es den Kunden in Haben noch nicht, legt Betrieb ihn dort an (`POST /kontakte`) und verknüpft die ID.
   - Ein Objekt mit der Einsatzadresse wird angelegt oder gewählt.
   - Betrieb legt den **Angebotsentwurf** in Haben an (`POST /angebote`): **eine Zeile pro Leistung** mit Festpreis,
     Einheit Pauschale und Umfang in der Beschreibung (z. B. „ca. 40 m² Glas, außen, inkl. Rahmen und Fensterbänke“).
     Bei mehreren Objekten bekommt jedes eine Überschrift. § 35a wird pro Zeile gesetzt.
5. Betrieb zeigt die Zusammenfassung des Angebots (Positionen, Texte, Summe), wie sie in Haben steht. Mit **„Angebot
   festschreiben“** schreibt Betrieb es über die Fork-Erweiterung fest. Eine PDF-Vorschau vor dem Festschreiben gibt die
   API nicht her; der Link „In Haben ansehen“ führt bei Bedarf zur Vorschau dort. Ein fehlerhaftes festgeschriebenes
   Angebot wird durch ein neues ersetzt, gebucht wird dabei nichts.
6. Zurück in Betrieb: Der Inhaber wählt **drei Terminvorschläge**, oder er entscheidet, Termine erst nach der Annahme
   zu schicken. Der Wunschzeitraum aus der Anfrage steht dabei sichtbar daneben. Er kann ihn als „berücksichtigt“ oder
   „nicht möglich“ markieren.
7. „Angebot senden“: Betrieb holt das PDF aus Haben und schickt dem Kunden eine E-Mail mit dem PDF und dem Link zur
   Annahmeseite. Schritte 5 und 7 können ein Knopf sein („Festschreiben und senden“), mit einer Sicherheitsabfrage.

**Umsetzung (Stand 11.12.2026):** Phase 4 baute die Schritte 1 bis 5, Phase 6 die Schritte 6 und 7. Vorschläge gibt
es ab morgen, höchstens 60 Tage voraus, nur aus freien Blöcken; bei Privatkunden steht dabei, wie viele in der
Widerrufsfrist liegen. Festschreiben und Senden bleiben zwei Schritte. Die Mail hat zwei PDFs: das Angebot aus Haben und
die Anlage mit Mengen und Maßen ohne Preise, die Betrieb selbst setzt (die Haben-API kennt keine Anhänge). Nicht
verschickt wird ein Angebot ohne Arbeitszeit in der Kalkulation, ohne Bruttopreise in Haben oder dessen Zeilen nicht
zur Summe aus Haben passen; ohne E-Mail-Adresse bleibt die Zusage von Hand (6.3). Jeder Versand hat einen eigenen Link;
erneutes Senden macht den bisherigen ungültig. Preise im Rechner und im
Angebot sind brutto (`priceMode: brutto` in Haben). Eine Zeile je Leistung („Pauschale“) mit dem Umfang in der
Beschreibung; dazu bei Bedarf eine Zeile „Anfahrt“ (Arbeitskosten), freie Zusatzzeilen mit eigenem Haken
„Arbeitskosten“ (z. B. Material) und optionale Positionen. Ein Objekt je Angebot; mehrere Objekte später. Die
Entfernung für die Anfahrt trägt der Inhaber in km ein.

### 6.3 Online-Annahme und Termin
Die Annahmeseite zeigt das Angebot und das PDF, die optionalen Positionen zum Ankreuzen, AGB, die Belehrung zum
Widerrufsrecht und:

- die Wahl **„Sofort beginnen“**, also das ausdrückliche Verlangen nach Beginn vor Ablauf der Widerrufsfrist, oder
  **„Nach Ablauf der 14 Tage“**,
- die Terminvorschläge. Termine innerhalb der Widerrufsfrist sind nur mit „Sofort beginnen“ wählbar.
- die Unterschrift (mit Finger oder Maus) und den vollen Namen,
- den Knopf „Verbindlich annehmen“ (Firmenkunden; Privatkunden siehe unten).

**Termine, wer zuerst wählt:**
- Die Seite zeigt nur Termine, die beim Laden frei sind.
- Beim Absenden prüft der Server den Termin erneut und vergibt ihn im selben Schritt. Die Datenbank lässt technisch
  nur eine Buchung pro Termin zu.
- Ist der Termin inzwischen vergeben, sieht der Kunde sofort einen Hinweis und die noch freien Termine. Die Annahme
  ist erst abgeschlossen, wenn ein gültiger Termin gewählt ist. Sind alle vergeben, bittet die Seite den Kunden, sich
  zu melden (Telefon aus `BETRIEB_TELEFON`, sonst E-Mail).
- Ohne Terminvorschläge nimmt der Kunde nur an. Die Termine schickt der Inhaber danach als eigenen Link (gleiche
  Regeln).
- Trägt der Inhaber selbst einen Termin ein, verschwindet er sofort aus allen offenen Vorschlägen.

**Annahme-Nachweis:** Betrieb speichert Zeitpunkt, Namen, Unterschrift, IP-Adresse, die Wahl zur Widerrufsfrist,
die gewählten Optionen und den Termin, dazu den SHA-256 des angenommenen PDFs. Daraus entsteht ein **PDF-Nachweis**.
Der Kunde bekommt eine Bestätigung per E-Mail mit dem Angebots-PDF und dem Nachweis. Das ist der dauerhafte
Datenträger.

**Ablauf:** Läuft die Gültigkeit des Angebots ab, ist der Link nicht mehr annehmbar. Der Inhaber sieht „abgelaufen“
und kann nachfassen.

**Haben-Status:** Mit der Annahme setzt Betrieb das Angebot in Haben auf „angenommen“ (Fork-Erweiterung) und
übermittelt die gewählten optionalen Positionen. Schlägt der Aufruf fehl, bleibt die Annahme in Betrieb gültig, und
Betrieb wiederholt ihn.

**Annahmeseite nach dem Entwurf `docs/entwuerfe/phase-6-annahme.html` (Entscheidung vom 10.12.2026):** Am Desktop liegt
links das Angebot, rechts Beginn, Termin, Unterschrift und Knopf. Optionale Positionen kreuzt der Kunde im Angebot an,
der Festpreis rechnet sofort mit. „Sofort beginnen“ ist ein einzelner Haken mit dem vollen Wortlaut; ohne Haken gilt
„nach Ablauf der 14 Tage“. Der Name ist vorbelegt und änderbar. Kunden sehen zu „vormittags“ und „nachmittags“ den
Zeitraum des Blocks aus Einstellungen › Planung (Beginn bis Beginn plus Blocklänge, ab Werk 8–12 und 13–17 Uhr), keine
genaue Ankunftszeit.

**Knopf (Entscheidung vom 10.12.2026):** Für Privatkunden heißt der Knopf „Zahlungspflichtig beauftragen“, der Preis
steht direkt darüber (§ 312j Abs. 3 BGB). Ob „Verbindlich annehmen“ genügt, klärt der Anwalt (Abschnitt 9).

**Privatkunde oder Firmenkunde (Entscheidung vom 10.12.2026):** Am Angebot steht, ob der Kunde Privatkunde oder
Firmenkunde ist; ohne Angabe Privatkunde. Bei Firmenkunden entfallen Widerrufsbelehrung, die Wahl „Sofort beginnen“
und der Widerrufslink, alle freien Termine sind wählbar, und der Knopf heißt „Verbindlich annehmen“.

**Zusage ohne Annahmeseite (Entscheidung vom 10.12.2026):** Sagt der Kunde am Telefon, per E-Mail oder persönlich zu,
trägt der Inhaber das am festgeschriebenen Angebot ein („Kunde hat zugesagt“): Weg der Zusage, gewählte optionale
Positionen, Termin. Betrieb legt den Auftrag an, meldet die Annahme an Haben und schickt dem Kunden eine Bestätigung
mit Angebots-PDF und Widerrufsbelehrung. Ohne E-Mail-Adresse übergibt der Inhaber die Bestätigung auf Papier; bis
dahin zeigt Betrieb „Bestätigung noch nicht zugestellt“.
- **Sofort beginnen:** Die Bestätigung enthält bei Privatkunden den Link zu „Ihr Auftrag“ mit dem Knopf „Bitte schon
  vor Ablauf der 14 Tage beginnen“. Solange der Kunde ihn nicht drückt, sind nur Termine nach der Widerrufsfrist ab dem
  Tag der Zusage möglich. Ohne E-Mail steht derselbe Link im gedruckten Nachweis; eine Unterschrift am Handy des
  Inhabers gibt es nicht.
- **Abgelaufenes Angebot:** Die Zusage lässt sich trotzdem eintragen. Betrieb zeigt „Angebot ist seit dem …
  abgelaufen“ und bietet „Trotzdem zum alten Preis annehmen“ oder „Neues Angebot daraus“.

**Nach der Annahme (Entscheidung vom 10.12.2026):**
- **Termin passt nicht:** Jede Terminmail enthält den Link „Termin passt nicht“. Die Meldung erscheint im Eingang, der
  Termin bleibt bestehen. Der Inhaber verschiebt auf der Plantafel oder schickt neue Vorschläge (gleiche Regeln wie
  oben); der Kunde bekommt den neuen Termin per E-Mail. Selbst umbuchen kann der Kunde nicht.
- **Widerruf per Link:** Die Annahmebestätigung an Privatkunden enthält den Link „Vertrag widerrufen“, der während der
  Widerrufsfrist gilt (Richtlinie (EU) 2023/2673, anzuwenden seit 19.06.2026; Umfang der Pflicht klärt der Anwalt). Der
  Kunde bestätigt mit seinem Namen und bekommt sofort eine Eingangsbestätigung per E-Mail. Der Widerruf steht im Eingang
  ganz oben; storniert wird erst, wenn der Inhaber es bestätigt. Betrieb weist einen Widerruf nie ab: Nach Ablauf der
  Frist wird er aufgenommen, nur sein Eingang bestätigt und dem Inhaber als „nach Ablauf“ gemeldet; der Inhaber
  entscheidet. Statt zu stornieren kann er ihn mit „Erledigt, Auftrag bleibt“ abschließen (keine Mail); der Kunde kann
  danach erneut widerrufen.
- **Auftrag stornieren:** Knopf am Auftrag mit Grund (Widerruf, Absage des Kunden, Absage des Inhabers). Der Termin
  wird frei, der Kunde bekommt eine Bestätigung per E-Mail, und Betrieb setzt das Angebot in Haben auf „abgelehnt“.
  Gibt es schon eine Rechnung, weist Betrieb deutlich darauf hin; storniert wird sie nur in Haben, nie von Betrieb
  (der Hinweis kommt mit den Rechnungen in Phase 7).
- **Schon gearbeitet:** Gibt es beim Stornieren einen begonnenen oder abgeschlossenen Einsatz, bietet Betrieb
  „Rechnungsentwurf über das Geleistete in Haben anlegen“ an. Den Betrag trägt der Inhaber in Haben ein; Betrieb rechnet
  keinen Wertersatz (Phase 7).

**Umsetzung (Stand 11.12.2026, Phase 6):** gebaut wie oben, mit diesen Entscheidungen beim Bau:
- **Widerrufsfrist:** 14 Tage ab dem Tag der Annahme. Fällt das Ende auf Samstag, Sonntag oder einen Feiertag, endet sie
  am nächsten Werktag (§ 193 BGB); es zählen die Feiertage des Bundeslands des Betriebs (Bayern, wie auf der Plantafel).
  Ohne „Sofort beginnen“ ist der erste mögliche Termin der Tag nach dem Ende der Frist.
- **Neue Vorschläge** (nach „Termin passt nicht“, Ausfall oder ohne Termin) schickt der Inhaber ab morgen; wählbar ist ein
  Vorschlag nur, solange sein Tag nach heute liegt, nicht gebucht ist und nicht vor der Frist liegt, auf der Seite des
  Kunden, im Eingang und auf der Karte gleich. Der bisherige Termin geht dabei zurück nach „Noch einzuplanen“.
- **Links:** Jeder Versand hat seinen Link; die Bestätigung einer Zusage von Hand legt einen zusätzlichen Link zu „Ihr
  Auftrag“ an, der Link aus der Angebotsmail gilt weiter. Nach der Annahme zeigt der Link „Ihr Auftrag“, nach einem Storno
  „storniert“, nach „Neues Angebot daraus“ „ungültig“; annehmen lässt sich dann nichts mehr.
- **Was der Kunde vom Termin sieht:** nur den Termin, den Betrieb aus der Plantafel spiegelt (bei jeder Änderung auf der
  Tafel, bei Storno und neuen Vorschlägen). Die Plantafel selbst liest der Kundenteil nicht.
- **Nachweis:** Eine Annahme lässt sich nicht löschen (die Datenbank verhindert es, auch beim Löschen der Anfrage).
  Angebot, Anlage und Nachweis liegen als Dateien bei Betrieb; der Reiter Dokumente zeigt sie für jedes Angebot der
  Anfrage, auch nach Storno und neuem Angebot.
- **Kein Versand ohne Arbeitszeit:** Hat die Kalkulation keine Minuten, lässt sich das Angebot weder verschicken noch als
  Zusage eintragen; der Lauf erfindet keine Dauer.
- **Abgesagte Anfrage:** bekommt keinen Foto-Link (Entscheidung des Inhabers vom 11.12.2026).
- **Verschieben auf der Plantafel:** Die Tafel fragt „Kunde über den neuen Termin informieren?“ (Standard ja); die Seite
  „Ihr Auftrag“ zeigt den neuen Termin in jedem Fall.

### 6.4 Wochenplanung (Plantafel)
- Wochenansicht mit Tagen, je Tag das Wetter als Hinweis, sofern ein Wetterdienst angebunden ist (siehe Abschnitt 12).
- **Feste Termine** stehen an ihrem Tag.
- Die Spalte **„Noch einzuplanen“** enthält Einsätze aus Daueraufträgen, die in dieser oder der nächsten Woche fällig
  sind, mit Fälligkeit und Spielraum. Der Inhaber zieht sie auf einen Tag.
- **Hinweise von Betrieb:** Wer am selben Tag in der Nähe ist (gleicher Ort), wann ein Einsatz aus seinem
  Spielraum fällt, welche Tage laut Wetter ungünstig sind.
- **Tag fällt aus (Regen):** Der Inhaber markiert den Tag. Einsätze mit Spielraum wandern zurück nach „Noch
  einzuplanen“. Kunden mit festem Termin bekommen eine Nachricht mit Link zu neuen Terminvorschlägen (gleiche Regeln
  wie 6.3). Verschiebt sich ein Dauerauftrag über seinen Spielraum hinaus, bekommt der Kunde eine kurze Nachricht mit
  dem neuen Zeitraum.

### 6.5 Arbeitstag und Einsatz (Handy)
1. **Tagesliste** in der Reihenfolge der Plantafel: Adresse mit Link zur Navigation, Leistungen, Hinweise zum Objekt
   (Tor, Hund, Wasser), Fotos vom Objekt.
2. **„Einsatz beginnen“** setzt die Startzeit.
3. Checkliste pro Leistung, Vorher- und Nachher-Fotos, Notiz und Hinweise für den Kunden (z. B. „Dachfenster links
   nicht sicher erreichbar, nicht gereinigt“).
4. **Nachtrag** bei Bedarf (6.6).
5. **„Einsatz abschließen“** setzt die Endzeit und erzeugt den **Reinigungsbericht** (Datum, Uhrzeit von bis,
   Adresse, gereinigte Leistungen, Hinweise, Fotos) als PDF.
6. **Abnahme:**
   - **Kunde vor Ort:** Unterschrift auf dem Handy direkt im Bericht.
   - **Kunde nicht da:** Betrieb schickt den Bericht per E-Mail mit dem Link „Bitte bestätigen“. Antwortet der Kunde
     nicht innerhalb der Frist, gilt die Abnahme nach dem vereinbarten Hinweis als erfolgt. Der Hinweis steht in
     Angebot und Dauerauftrag, und der Kunde wird in der E-Mail erneut darauf hingewiesen. Rügt der Kunde einen Mangel,
     sieht der Inhaber das in Betrieb und kann reagieren (Nachbesserung als Einsatz einplanen).
7. Die erfasste Zeit wird pro Einsatz gespeichert. Sie ist die Grundlage für eine spätere Nachkalkulation und
   Tourenplanung.

### 6.6 Nachtrag
- Am Einsatz: „Nachtrag hinzufügen“, Leistung wählen, Rechner wie in 6.2, Festpreis.
- **Kunde vor Ort:** Auf dem Handy bestätigt er mit Unterschrift und Häkchen „Ich beauftrage den Nachtrag und verlange
  den sofortigen Beginn“, dazu die Belehrung zum Widerrufsrecht. Danach bekommt er sofort eine Kopie per E-Mail.
- **Kunde nicht da** (z. B. telefonisch vereinbart): Betrieb schickt einen Link mit derselben Bestätigung. Ausgeführt
  wird erst nach der Bestätigung.
- Auf der Rechnung erscheint der Nachtrag als eigene Zeile, z. B. „Nachtrag vom 12.05.2026: Wintergartenreinigung,
  ca. 18 m²“. Das Nachtragsprotokoll hängt an der Rechnung.

### 6.7 Rechnung
- **Zeitpunkt** *(Entscheidung des Bauenden)*: Die Rechnung wird direkt nach dem Abschluss erstellt, nicht erst nach
  Ablauf der Abnahmefrist. Die Abnahmefrist (Standard 7 Tage) ist kürzer als das Zahlungsziel (Standard 14 Tage), so
  dass die Zahlung ohnehin erst nach der Abnahme fällig wird (§ 641 BGB). Meldet der Kunde vor Klick 2 einen Mangel,
  zeigt Betrieb beim Entwurf „Mangel gemeldet, nicht festschreiben“. Meldet er ihn danach, wird nachgebessert; ein
  Storno oder eine Korrektur erfolgt bei Bedarf in Haben.
- Nach dem Abschluss eines Einzelauftrags (alle Einsätze) bzw. eines Einsatzes eines Dauerauftrags zeigt Betrieb
  **„Rechnung erstellen“**. Für Daueraufträge gibt es auch eine Liste
  „abgeschlossen, noch nicht abgerechnet“, um mehrere nacheinander zu erledigen.
- **Einzelauftrag:** `POST /angebote/{id}/rechnung` mit den gewählten Optionen (`choices`), den Nachträgen als
  Zusatzzeilen (`lines`) und der Objektadresse (`deliveryAddress`). Haben setzt das Angebot dabei auf angenommen bzw.
  abgerechnet.
- **Dauerauftrag, erster Einsatz:** Ist der Dauerauftrag aus einem Angebot in Haben entstanden, wird der erste
  Einsatz wie ein Einzelauftrag aus dem Angebot abgerechnet. So steht das Angebot in Haben danach auf
  abgerechnet. *(Entscheidung des Bauenden)*
- **Dauerauftrag ab dem zweiten Einsatz, und Erinnerung:** `POST /rechnungen` mit den Zeilen und Preisen des Auftrags, der Objektadresse und
  der Einsatz-ID als externer Referenz (`externalSource`/`externalId`), damit keine Rechnung doppelt entsteht.
- **Risiko, vor dem Bauen zu testen:** Laut API-Doku bearbeitet nur Haben selbst Entwürfe, die aus einem Angebot
  entstanden sind (409). Möglicherweise lehnt Haben deshalb auch Anhänge an solchen Entwürfen ab. Falls ja, wird jede
  Rechnung über `POST /rechnungen` erzeugt (mit „Gemäß Angebot AN-…“ im Text), und das Angebot setzt der Inhaber in
  Haben von Hand auf angenommen. Das ist der erste Test gegen eine lokale Haben-Instanz.
- Betrieb hängt an den Entwurf (`POST /rechnungen/{id}/anhaenge`): Reinigungsbericht mit Abnahme, Nachtragsprotokolle,
  beim ersten Einsatz zusätzlich den Annahme-Nachweis.
- **Nicht erbrachte Teilleistung:** Hat der Einsatz einen solchen Hinweis (z. B. „Dachfenster links nicht
  erreichbar“), zeigt Betrieb beim Rechnungsentwurf deutlich „Teilleistung nicht erbracht, Abzug prüfen“. Den Abzug
  trägt der Inhaber bei Klick 2 in Haben von Hand ein.
- **Klick 2** in Haben: Leistungsdatum prüfen, gegebenenfalls Abzug eintragen, festschreiben, per E-Mail senden.
- Der Zahlungseingang wird in Haben über den Bankabgleich zugeordnet. Betrieb zeigt beim Kunden und beim Einsatz
  „offen“ oder „bezahlt“, gelesen aus Haben.

### 6.8 Stammkunden
**Dauerauftrag**
- Entsteht entweder aus einem Angebot, das ausdrücklich als Dauerauftrag formuliert ist (Preis pro Reinigung,
  Rhythmus, Spielraum, Abnahme-Hinweis, jederzeit kündbar), oder aus einer Erinnerung über „Lieber regelmäßig?“.
- Angenommen wird wie in 6.3, einmalig, mit Widerrufswahl. Den ersten Termin wählt der Kunde. Danach plant Betrieb die
  Folgetermine aus Rhythmus und Spielraum (Fälligkeit = letzter Einsatz + Rhythmus).
- **Vor jedem Einsatz** (einstellbar, Standard: an, z. B. zwei Tage vorher): Ankündigung per E-Mail „Ich komme
  voraussichtlich am … oder …. Sie müssen nichts tun.“ Der Kunde antwortet nur, wenn es nicht passt.
- **Nach jedem Einsatz:** Reinigungsbericht wie in 6.5 und Rechnung pro Einsatz wie in 6.7.
- **Pausieren und Kündigen** setzt der Inhaber in Betrieb, wenn der Kunde sich meldet.
- **Preisänderung:** Ein neuer Preis gilt für einen Dauerauftrag erst nach Zustimmung des Kunden, also als neues
  Angebot und neue Annahme.

**Erinnerung (Einzelkunden)**
- Nach einem abgeschlossenen Einzelauftrag legt Betrieb eine Erinnerung an. Der Zeitraum ist pro Leistung einstellbar,
  als Startwerte z. B. Fenster 3 Monate, Wintergarten 6 Monate, Solar 12 Monate, Stein 12 Monate, Dachrinne jeden
  Oktober.
- Zum Termin schickt Betrieb dem Kunden eine E-Mail: „Wieder fällig? Gleicher Preis, hier drei Termine“, mit Link
  zu einer Annahmeseite wie 6.3 mit den bisherigen Leistungen und Preisen. Der Inhaber sieht die anstehenden
  Erinnerungen vorher und kann Termine vorschlagen, Preise anpassen oder die Erinnerung aussetzen.
- Auf derselben Seite steht **„Lieber regelmäßig?“**: Wahl des Rhythmus, danach Annahme als Dauerauftrag.
- Für eine Erinnerung wird **kein neues Angebot in Haben** angelegt. Die Annahme in Betrieb ist der Vertrag; die
  Rechnung entsteht wie beim Dauerauftrag.

**Neues Angebot für einen bekannten Kunden (Entscheidung vom 10.12.2026):** Von der Kundenseite legt der Inhaber ein
neues Angebot an, ohne eine Anfrage von Hand anzulegen; eine frühere Kalkulation kann als Vorlage dienen. Die Arbeit
erscheint im Eingang mit dem Kanal „Stammkunde“.

### 6.9 Löschen alter Anfragen (Entscheidung vom 10.12.2026)
- Anfragen, aus denen kein Auftrag wurde, löscht Betrieb sechs Monate nach der letzten Bewegung: Fotos, Angaben,
  Kontaktdaten und Kalkulation.
- Zwei Wochen vorher stehen sie in der Liste „Wird bald gelöscht“; „Behalten“ verschiebt die Frist um sechs Monate.
- Betrieb löscht nur bei sich. Ein festgeschriebenes Angebot und der Kontakt bleiben in Haben; die Liste zeigt dann
  „Kontakt in Haben bitte selbst archivieren“.
- Alles mit Auftrag bleibt gespeichert. Die Aufbewahrungsfristen dafür klären Anwalt und Steuerberater (Abschnitt 9).

## 7. Bildschirme

**Für den Inhaber (Betrieb)**

| Bildschirm | Inhalt |
|---|---|
| Eingang | Neue und offene Anfragen, wartend auf Fotos, Kalkulation offen, Angebot verschickt, abgelaufen; dazu Rückmeldungen von Kunden (Termin passt nicht, Mangel gerügt, neue Termine gewünscht). Umgebaut nach `docs/entwuerfe/phase-6-eingang.html` mit drei Gruppen nach „Wer ist dran?“: Zu tun, Wartet, Angenommen (noch einzuplanen); Abweichungen und offene Punkte in `docs/plans/2026-12-10-eingang-umbau-offen.md` |
| Anfrage | Seite des Vorgangs: Kopf mit Status und einem Hauptknopf (nächster Schritt wie im Eingang), Weg in acht Schritten, Reiter Übersicht (Kunde, Wunsch, Objekt mit Hinweisen), Fotos nach Schritten, Angebot, Nachrichten (Mails, Eingänge des Kunden, Telefonnotizen), Verlauf; Wiedervorlage (fällig = „Zu tun“ im Eingang). Termine und Dokumente folgen in Phase 6, Nachkalkulation in Phase 7; Abweichungen in `docs/plans/2026-12-10-anfrage-ansicht-offen.md` |
| Kunden | Liste mit Suche: Kunden mit mindestens einem Angebot oder Auftrag in Betrieb; die Suche findet zusätzlich alle Kunden aus Haben, um ein erstes Angebot anzulegen |
| Kunde | „Neues Angebot“ (6.8); Daten aus Haben (nur lesend mit Link nach Haben), Objekte, Aufträge, Einsätze mit Berichten, Angebote und Rechnungen mit Status aus Haben |
| Objekt | Adresse, Zugang und Hinweise, Fotos, letzte Kalkulation |
| Plantafel | Woche wie in 6.4 |
| Tagesliste (mobil) | Wie in 6.5 |
| Einsatz (mobil) | Checkliste, Fotos, Notiz, Nachtrag, Abschließen, Unterschrift |
| Abrechnen | Abgeschlossene, noch nicht abgerechnete Einsätze |
| Einstellungen | Preisregeln pro Leistung, Anfahrtsregel, Erinnerungszeiträume, Ankündigung an/aus und Vorlauf, Abnahmefrist, Textvorlagen für E-Mails und Rechtstexte, Verbindung zu Haben (Adresse, Token) |

**Für Kunden** (nur über persönliche Links, ohne Anmeldung)

| Seite | Zweck |
|---|---|
| Fotos | Geführtes Hochladen (6.1) |
| Angebot annehmen | 6.3, auch für Erinnerung und Dauerauftrag |
| Vor Fristablauf beginnen | Verlangen nach einer Zusage ohne Annahmeseite (6.3) |
| Termin passt nicht | Meldung an den Inhaber (6.3) |
| Vertrag widerrufen | Widerruf mit Eingangsbestätigung (6.3) |
| Termin wählen | Neue Vorschläge nach Absage oder Ausfall |
| Nachtrag bestätigen | 6.6 |
| Abnahme bestätigen | 6.5, mit Bericht und der Möglichkeit, einen Mangel zu melden |

## 8. Nachrichten an Kunden (E-Mail)

Bestätigung der Anfrage mit Foto-Link · Erinnerung an Fotos · Angebot mit Link und Anlage · Annahmebestätigung mit Angebot
und Nachweis · Bestätigung einer Zusage ohne Annahmeseite · neue Terminvorschläge · Ihr Termin (nach der Wahl) · Ihr neuer
Termin (verschoben) · gewählter Termin nicht mehr frei · Eingang des Widerrufs · Storno · Ankündigung (Dauerauftrag) ·
Reinigungsbericht mit Abnahme-Link · Nachtrag zur Bestätigung und als Kopie · Wieder fällig.
An den Inhaber (Phase 6): Angebot angenommen · Eine Annahme hängt · Widerruf eingegangen · Termin passt nicht · keiner der
neuen Termine passt · früher beginnen verlangt · gewählter Termin nicht eingetragen.
Rechnungen verschickt Haben. Alle Texte sind als Vorlagen in den Einstellungen änderbar. Versand über den SMTP-Zugang
der Firma.

Stand Phase 6: Die Texte sind fest im Code (`src/server/mail/texte.ts`, `texte-auftrag.ts`). Als Vorlagen in den
Einstellungen änderbar werden sie in einem späteren Plan.

## 9. Rechtliches: vor dem Echtbetrieb vom Anwalt prüfen lassen

- Widerrufsbelehrung und Muster-Widerrufsformular für Fernabsatz (Online-Annahme) und für Verträge außerhalb von
  Geschäftsräumen (Nachtrag vor Ort), mit dem ausdrücklichen Verlangen nach sofortigem Beginn und der Folge für das
  Widerrufsrecht.
- AGB inklusive Wetter- und Spielraumklausel, Leistungsumfang „nur außen“, Umgang mit nicht erreichbaren Flächen.
- Abnahme durch Fristablauf (§ 640 Abs. 2 BGB) inklusive des Hinweises an Verbraucher in Textform.
- Dauerauftrag: Laufzeit und Kündigung, Preisänderung.
- Datenschutz: Fotos von Häusern, Unterschrift, IP-Adresse; Aufbewahrungsfristen; Datenschutzhinweise auf den
  Kundenseiten.
- Ob die elektronische Unterschrift in dieser Form als Nachweis genügt.
- Beschriftung des Annahme-Knopfs (§ 312j Abs. 3 BGB) und ob die Ausnahme für individuelle Kommunikation greift.
- Elektronische Widerrufsfunktion (Richtlinie (EU) 2023/2673): ob und in welcher Form sie hier Pflicht ist.
- Zusage am Telefon: Bestätigung, Beginn der Widerrufsfrist und Nachweis des Verlangens nach sofortigem Beginn.
- Abgrenzung Privatkunde und Firmenkunde (z. B. Vermieter, Hausverwaltung).
- Wertersatz nach Widerruf oder Absage, wenn schon gearbeitet wurde.
- Löschfrist für Anfragen ohne Auftrag (geplant: sechs Monate) und Aufbewahrung bei Aufträgen.
- Aus dem Bau von Phase 6 (Dezember 2026):
  - Ende der Widerrufsfrist nach § 193 BGB: Gilt die Verschiebung auf den nächsten Werktag hier, und zählen die Feiertage
    am Ort des Betriebs (so gebaut: Bayern) oder am Ort des Kunden?
  - Wortlaut „Trotzdem Widerruf erklären“ (Link nach Ablauf der Frist) und die Texte der Eingangsbestätigung des
    Widerrufs (auf der Seite und per Mail).
  - Umgang mit verspäteten Widerrufen: Betrieb nimmt sie auf und bestätigt den Eingang, der Inhaber entscheidet (stornieren
    oder „Erledigt, Auftrag bleibt“). Genügt das, und was sagt man dem Kunden?
  - Die Eingangsbestätigung des Widerrufs per E-Mail als dauerhafter Datenträger.
  - Zusage am Telefon: Der Kunde verlangt den früheren Beginn auf „Ihr Auftrag“ per Knopf (ohne E-Mail über den Link im
    gedruckten Nachweis). Reicht das als Verlangen auf einem dauerhaften Datenträger?
  - Inhalt des Nachweises der Annahme: Name, Zeitpunkt, Weg, IP-Adresse, die Erklärung zum Beginn im Wortlaut, Optionen,
    Festpreis, Termin, SHA-256 des Angebots-PDF, Unterschrift.
  - AGB, Widerrufsbelehrung und Datenschutz sind Platzhalter (Einstellungen › Rechtstexte); erst nach der Prüfung setzt der
    Inhaber dort „Vom Anwalt geprüft“, dann fällt die Marke „Entwurf“ weg.
  - Nach einer Annahme mit „Sofort beginnen“ sagt „Ihr Auftrag“: „Sie können … bis zum <Tag> widerrufen“, ohne den Hinweis,
    dass das Widerrufsrecht mit vollständiger Leistung endet. Muss der Hinweis dort stehen, und in welchem Wortlaut?
  - Nach „Erledigt, Auftrag bleibt“ an einem Widerruf erfährt der Kunde auf der Seite nichts darüber. Was darf oder muss man ihm
    sagen (die Aussage wäre eine rechtliche)?

Bis zur Prüfung sind alle Rechtstexte Platzhalter und deutlich als Entwurf gekennzeichnet.

## 10. Technik

Die Technik hat der Inhaber dem Bauenden überlassen. Folgende Entscheidungen habe ich getroffen:

- **Gleicher Technik-Stack wie Haben**, damit ein Repo, ein Werkzeugsatz und vertraute Muster: TypeScript, Bun,
  TanStack Start, Drizzle, PostgreSQL. Als installierbare Web-App (PWA) für das Handy, keine native App.
- **Ort:** `apps/betrieb` im Haben-Fork, eigener Container, eigene Postgres-Datenbank, in derselben `compose.yml`.
- **Zwei Teile von Betrieb** (gleicher Code, zwei getrennte Container): der **Kundenteil** (öffentlich, nur Seiten hinter
  persönlichen Links und der Formular-Endpunkt, **ohne** Haben-Token, ohne Zugriff auf fremde Kunden) und der
  **Innenteil** (privat, alle übrigen Funktionen und die Verbindung zu Haben). Getrennt über die Datenbank: Beide
  nutzen dieselbe Datenbank von Betrieb, der Kundenteil aber mit einer Rolle, die nur das Schema `kunde` sieht (Links,
  hochgeladene Fotos, Annahmen, Bestätigungen). Der Innenteil liest von dort und erledigt die Aufrufe an Haben.
  *(Entscheidung des Bauenden, 08.12.2026 präzisiert im Plan für Phase 2)*
- Der Innenteil ist in Haben über „Eigene Seiten“ eingebunden. Weil der Rahmen in Haben eingeschränkt ist und Passkeys
  darin vermutlich nicht funktionieren, öffnet der Menüeintrag Betrieb **in einem neuen Tab**. Vom Entwurf in Betrieb
  führt ein Link direkt zum Entwurf in Haben und zurück.
- **Anmeldung:** ein Konto (Inhaber) mit Passkey. SSO erst mit dem ersten Mitarbeiter.
- **Kundenseiten:** öffentlich, nur über zufällige, nicht erratbare Token pro Zweck, mit Ablaufdatum. Begrenzung von
  Anfragen und Uploads, Spam-Schutz am Website-Formular (die Website nutzt bereits Turnstile).
- **Persönliche Links (vom Inhaber am 08.12.2026 bestätigt):** 32 zufällige Bytes (base64url, 43 Zeichen), gespeichert nur
  als SHA-256; ein Link je Zweck; nach Erledigung nur noch Ansicht des Ergebnisses; in Betrieb sperrbar; `noindex`,
  `Referrer-Policy: no-referrer`; Begrenzung der Fehlversuche je IP. Gültigkeit als Einstellung mit den Startwerten:
  Fotos 30 Tage, Angebot bis „Gültig bis“, Nachtrag und Abnahme 14 Tage, Termin neu wählen bis zum ersten möglichen
  Termin. Kein zusätzlicher E-Mail-Code in Version 1.
- **Anmeldung des Inhabers:** Haben und Betrieb haben je eine eigene Passkey-Anmeldung mit langer Sitzung (30 Tage je
  Gerät) und verlinken sich gegenseitig; gemeinsame Anmeldung (SSO) erst mit dem ersten Mitarbeiter.
- **Fotos:** auf dem Server verkleinert und ohne Standortdaten (EXIF) gespeichert, im Dateispeicher von Betrieb, im
  Backup enthalten.
- **Haben-Anbindung:** eine Zwischenschicht (`src/haben/`), erzeugt aus `/api/v1/openapi.json`. Das Token liegt nur
  auf dem Server und hat die Rechte `kontakte:schreiben`, `angebote:entwuerfe`, `rechnungen:entwuerfe`,
  `artikel:lesen` sowie die beiden neuen Rechte aus Abschnitt 10a. **Nicht** `rechnungen:festschreiben`. Externe Referenzen sorgen dafür, dass Aufrufe gefahrlos wiederholbar sind. Den Stand von Haben
  (festgeschrieben, bezahlt) liest Betrieb beim Anzeigen und regelmäßig im Hintergrund.
- **Termine ohne Doppelbuchung:** eindeutiger Datenbank-Index auf den Termin bzw. die Belegung, Vergabe in einer
  Transaktion. Test mit gleichzeitigen Anfragen.
- **Website:** siehe Abschnitt 10c (Übergang). Zum Go-live wird das Formular in `tectovia-website` auf den
  Erstkontakt verkürzt und schickt direkt an einen öffentlichen Endpunkt von Betrieb (Herkunftsprüfung, Turnstile-Prüfung in Betrieb, Begrenzung der
  Anfragen). Danach leitet die Website den Besucher auf die Foto-Seite seiner neuen Anfrage weiter. Ob und wie die
  Website Preise zeigt, ist **offen**: Die Preisanzeige auf der Website ist ein unveröffentlichter Entwurf, die Beträge
  dort sind Platzhalter. Der Inhaber entscheidet das vor dem Go-live (siehe Abschnitt 13). Falls Preise gezeigt werden,
  kommen sie beim Bauen der Website aus Betrieb (brutto).

## 10a. Erweiterungen im Haben-Fork

Zwei zusätzliche Endpunkte der REST-API, vom Inhaber so entschieden:

1. **Antwort des Kunden setzen:** ein Angebot auf „angenommen“ (mit der Auswahl optionaler Positionen) oder
   „abgelehnt“ setzen. Neues Recht, z. B. `angebote:antwort`.
2. **Angebot festschreiben:** einen Angebotsentwurf festschreiben, wie der Knopf in Haben. Neues Recht, z. B.
   `angebote:festschreiben`. Nur für Entwürfe mit der externen Quelle `betrieb` (fest im Fork; bei Rechnungen wählt man
   die Quelle am Token). Gleichzeitige und wiederholte Aufrufe liefern das festgeschriebene Angebot; eine wiederholte
   Antwort mit gleichem Inhalt ändert nichts, auch nicht den Zeitpunkt der Annahme.

Regeln, damit Updates aus dem Original-Projekt möglich bleiben:
- Beide Endpunkte rufen die **vorhandenen Funktionen** der Haben-Module auf (dieselben wie die Knöpfe in Haben). Keine
  eigene Logik, keine Änderung an der Datenbank oder an Migrationen, Audit-Log wie bei jedem API-Aufruf.
- Der Code liegt in **eigenen Dateien**. In den Haben-Dateien (Routen-Tabelle, Rechte-Liste) steht nur je eine
  Zeile, die ihn einbindet.
- **Eigene Tests** für beide Endpunkte, dazu laufen die vorhandenen Tests von Haben (Rollen, OpenAPI). Nach jedem
  Update aus dem Original-Projekt läuft der gesamte Testlauf; erst dann wird aktualisiert.
- Die Änderungen stehen in einer Liste „Änderungen am Fork“ in der Dokumentation.
- Parallel werden beide Endpunkte dem Original-Projekt als Vorschlag angeboten. Werden sie übernommen, entfällt die
  eigene Fassung.
- Aktivität des Original-Projekts zur Einordnung: über 100 Commits im Monat vor dem 08.12.2026, die Routen-Tabelle
  der API 16-mal geändert.

## 10b. Server und Betrieb (vom Inhaber am 08.12.2026 bestätigt)

| Thema | Entscheidung |
|---|---|
| Server | Ein VPS in Deutschland (z. B. Hetzner Cloud), **x86** (ELSTER/ERiC läuft nur auf x86), etwa 4 vCPU, 8 GB RAM, 80 GB oder mehr |
| Datenbanken | PostgreSQL von Haben (eigener Container, unverändert) und eine **zweite, eigene PostgreSQL** für Betrieb. Kein Supabase. |
| Bereitstellung | **Docker Compose ohne Coolify**, die Konfiguration des Servers liegt im Repo. Eigenes Image aus dem Fork (wegen 10a) und Images von Betrieb werden per GitHub Actions gebaut und in einer Registry abgelegt; der Server zieht feste Versionen. |
| Öffentlich | `www.tectovia.de` (Website, bleibt bei Vercel) und `kunde.tectovia.de` (nur der Kundenteil von Betrieb). Von außen sind am Server nur 80/443 offen und nur für diesen Host. |
| Privat | Haben und der Innenteil von Betrieb sind **nur über Tailscale** erreichbar (HTTPS über Tailscale-Namen oder eine eigene interne Domain). SSH ebenfalls nur über Tailscale, nur mit Schlüssel. |
| Absicherung | Automatische Sicherheitsupdates, getrennte Datenbankrollen für Haben, Speicherlimits pro Container, Begrenzung von Anfragen am Kundenteil, kein Cloudflare-Proxy |
| Backup | Täglich, verschlüsselt mit restic auf ein zweites System (z. B. Hetzner Storage Box): beide Datenbanken, Dateien von Haben, Fotos von Betrieb. Schlüssel zusätzlich im Passwortmanager. Wiederherstellung einmal testen. |
| Überwachung | Statusseite mit Benachrichtigung aufs Handy (z. B. Uptime Kuma) für Erreichbarkeit und Backup-Erfolg; Log-Ansicht im Browser (z. B. Dozzle), beide nur über Tailscale |
| Steuerberatung | Zugang über eine Tailscale-Freigabe nur für Haben oder über den DATEV-Export |
| Updates von Haben | Original-Projekt in den Fork übernehmen, gesamter Testlauf inklusive 10a, Image bauen, Backup, dann einspielen |

## 10c. Übergang: alte App und Website (vom Inhaber am 08.12.2026 entschieden)

- **Die alte `tectovia-app` läuft weiter** für alles, woran die Website hängt: Orts- und Aktionsseiten, signierte
  Vorschauen, die Kundenlinks `/f/…` und `/b/…` und die Ab-Preise beim Bauen der Website.
- **An der Website wird bis zum Go-live von Betrieb nichts geändert.** Betrieb baut den Formular-Endpunkt trotzdem
  (Phase 3), damit er getestet bereitsteht.
- **Zum Go-live genau eine Änderung an der Website:** Das Anfrageformular schickt an Betrieb statt an die alte App.
  Seit 10.12.2026 gehören dazu der Knopf „Weiter zu den Fotos“ und die Fortschrittsanzeige am Formular (6.1).
  Alles andere an der Website bleibt bei der alten App, bis der Marketing-Teil (Abschnitt 11) es übernimmt.
- Kommen vor dem Go-live echte Anfragen über die Website, landen sie wie bisher in der alten App und werden bei Bedarf
  in Betrieb von Hand angelegt.

## 10d. Gestaltung (vom Inhaber am 08.12.2026 bestätigt)

- **Innenteil:** nach den Gestaltungsregeln von Haben (`DESIGN.md` im Fork: schlichtes CSS mit Variablen, keine
  Komponentenbibliothek, Farbe nur mit Bedeutung, hell und dunkel), damit Haben und Betrieb wie ein Programm wirken.
  Farbthema passend zu Tectovia (in Haben „Ozean“).
- **Kundenteil:** im Erscheinungsbild der Website (`tectovia-website`: Farben `ink`, `lake`, `water`, `mist`, `snow`,
  `foehn` aus `src/styles/global.css`, dieselben Schriften und dieselbe Ansprache), mobil zuerst. Entwürfe der
  Kundenseiten werden dem Inhaber vor dem Bauen gezeigt (Phase 3 und 5).

## 11. Bewusst nicht in Version 1

- Kundencenter und Kundenkonto
- Automatische Touren- und Wochenplanung; Routenoptimierung (erst mit echten Zeiten pro Reinigung)
- WhatsApp-, SMS- und Telefonanbindung (der Foto-Link kann von Hand per WhatsApp geschickt werden)
- Mitarbeiter, Rollen, Zeiterfassung für andere
- Material, Fahrzeug, Lager
- Online-Zahlung, Lastschrift
- KI-Auslesung von Fotos
- Statistiken und Auswertungen über den Kundenstand hinaus
- Rechnungen aus Betrieb festschreiben und eine Entwurfsvorschau über die API (später möglich, siehe Abschnitt 4)
- **Marketing-Teil** (geplant als eigenes Projekt nach Version 1): Flyer, Aktionen, Website-Inhalte (Orts- und
  Aktionsseiten), Content, Karte, Wachstum. Die Inhalte der alten App werden dabei neu und besser durchdacht
  abgebildet; danach kann die alte App abgeschaltet werden. Wird eigens geplant, bevor gebaut wird.

## 12. Dem Bauenden überlassen

- Aufbau der Datenbank und Namen im Code
- Gestaltung der Bildschirme im Rahmen dieser Beschreibung, mobil zuerst, schlicht
- Wetter-Hinweise: welcher Dienst, ob überhaupt in Version 1 (nur ein Hinweis, keine Automatik)
- „In der Nähe“-Hinweis: über den Ort bzw. die PLZ reicht für Version 1
- Wie die Kundenseiten technisch abgesichert werden, solange die Anforderungen aus Abschnitt 10 erfüllt sind
- Reihenfolge der Umsetzung

## 13. Noch zu klären

- Der Leistungstag lässt sich bei Rechnungen aus einem Angebot nicht über die API setzen; der Inhaber trägt ihn bei
  Klick 2 ein. Betrieb zeigt ihn dafür gut sichtbar neben dem Link nach Haben an.
- ~~Ob `POST /rechnungen` eine Lieferanschrift annimmt~~: ja, `deliveryAddress` (API-Doku).
- ~~Ob Anhänge an Rechnungsentwürfen aus einem Angebot möglich sind~~: ja, geprüft am 08.12.2026 durch `tectovia-vertrag.test.ts`. Der Ausweichweg in 6.7 wird nicht gebraucht.
- Konkrete Grundpreise und Zuschläge: Das entscheidet der Inhaber vor dem Start; Betrieb braucht nur die Regeln.
- Ob und wie die Website Preise zeigt (z. B. „ab … je Einheit“, Mindestauftrag): Die heutige Anzeige ist ein Entwurf
  mit Platzhaltern. Entscheidet der Inhaber vor dem Go-live.
- ~~Einstieg über die Website~~: entschieden am 10.12.2026 (6.1). Offen bleiben dort der Preisrahmen auf der Website
  und das Antwortversprechen auf der Danke-Seite.
- Ob der ganze Preis einer Reinigung als Arbeitskosten nach § 35a gilt oder ein Materialanteil abzuziehen ist (vor
  allem bei Stein mit Imprägnierung): klärt der Inhaber mit dem Steuerberater. Betrieb kann Material als eigene Zeile
  ohne Arbeitskosten führen.
- Eingang: „Zu bestehender Anfrage hinzufügen“, damit derselbe Kunde über mehrere Kanäle (Formular, Anruf, WhatsApp)
  nicht mehrere Anfragen erzeugt. Zusammen mit einem Gesamtentwurf des Eingangs mit allen Gruppen planen (10.12.2026).
