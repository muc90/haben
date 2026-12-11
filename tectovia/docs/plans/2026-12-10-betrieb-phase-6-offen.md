# Phase 6: Entscheidungen, Abweichungen und offene Punkte

Stand Abschluss Phase 6, 11.12.2026, nach den Schlussprüfungen. Plan: `2026-12-10-betrieb-phase-6.md`, Spec
`2026-12-08-betrieb-v1-design.md` (6.2, 6.3, 8, 9 sind nachgezogen). Wie es sich bedienen lässt, steht in `apps/betrieb/README.md`
unter „Versand und Annahme“.

## Entscheidungen beim Bau
Was beim Bauen für dich entschieden wurde, jeweils mit dem Preis, falls es falsch ist.

- **Die Unterschrift ist nur online Pflicht.** Bei einer Zusage am Telefon, per Mail oder persönlich gibt es keine. Falsch, wenn
  der Anwalt auch dann eine Unterschrift verlangt: dann braucht die Zusage von Hand ein Unterschriftsfeld.
- **Jeder Versand hat seinen eigenen Link,** und die Bestätigung einer Zusage legt einen zusätzlichen Link zu „Ihr Auftrag“ an; der Link
  aus der Angebotsmail gilt weiter. So zeigt der Link eines ersetzten Angebots „Es gibt ein neueres Angebot“ (mit der Bitte, den Link aus der
  neuen E-Mail zu nutzen, ohne Link dorthin und ohne Daten des neuen) und der eines stornierten „storniert“ mit den Unterlagen, statt
  „ungültig“. Preis: Es gibt mehrere gültige Links je Auftrag; wer eine Mail weiterleitet, gibt auch den Link weiter.
- **Eine Annahme lässt sich nicht löschen,** auch nicht mit der Anfrage (die Datenbank verhindert es). Sie ist der Nachweis. Preis:
  Anfragen mit Annahme lassen sich nicht löschen; das Löschen alter Anfragen (Spec 6.9) muss das berücksichtigen.
- **Die Kundenseite liest von Annahme und Meldung nur, was sie anzeigt** (keine Unterschrift, keine IP, keinen Text). Das begrenzt den
  Schaden bei einer Lücke im Kundenteil. Preis: Braucht die Seite später mehr, braucht es eine Migration.
- **Kein Versand ohne Bruttopreise und passende Summe:** Betrieb legt Angebote in Haben mit Bruttopreisen an. Ein Angebot mit
  Nettopreisen, unbekannten Zeilenarten, Rabatt oder einer Summe, die die Zeilen nicht ergeben, verschickt Betrieb nicht. Lieber nicht
  senden als Zahlen, die nicht aufgehen. Preis: Ein in Haben von Hand geändertes Angebot musst du über „Neues Angebot daraus“ neu anlegen.
- **Terminvorschläge erst ab morgen** (von dir am 11.12. bestätigt). Für heute bleibt keine Vorlaufzeit. Ein neuer Vorschlag ist nur
  wählbar, solange sein Tag nach heute liegt, überall gleich (Kundenseite, Eingang, Karte „Auftrag“). Preis: Ein Vorschlag für heute
  verfällt am selben Morgen.
- **Keine Arbeitszeit, kein Versand:** Hat die Kalkulation keine Minuten, lässt sich das Angebot weder verschicken noch als Zusage
  eintragen; Betrieb erfindet keine Dauer. Preis: Du ergänzt die Zeiten erst im Rechner.
- **Die Mail „Angebot angenommen“ an dich geht gleich nach dem Anlegen des Auftrags,** unabhängig davon, ob die Bestätigung an den Kunden
  klappt. Preis: In einem kurzen Absturzfenster kann sie doppelt kommen.
- **„Eine Annahme hängt“:** Kein Auftrag nach 10 Minuten oder die Bestätigung dreimal gescheitert, dann schreibt Betrieb dir. Eine
  gescheiterte Mail versucht der Lauf nach 5 Minuten wieder, ab einer Stunde nach dem ersten Fehlschlag stündlich; die Bestätigung nach
  dem Hinweis stündlich und 24 Stunden nach diesem Hinweis nicht mehr. Haben fragt er ohne Ende, mit wachsendem Abstand. Preis: Ein Kunde
  ohne Bestätigung nach 24 Stunden, aber du weißt es und kannst sie erneut senden oder drucken.
- **Keine Mail „angenommen“ bei einer Zusage von Hand:** Du hast sie selbst eingetragen. Belegter Termin bei einer Zusage: Die Mail dazu
  kommt auch dann, wenn du es im Dialog schon gesehen hast (harmlos, spart eine Spalte).
- **Der Link zu „Ihr Auftrag“ in der Bestätigung einer Zusage** wird aus `BETRIEB_AUTH_SECRET` und der Annahme gebildet. Preis: Nach einem
  Wechsel des Geheimnisses bekommt die nächste Bestätigung einen neuen Link; alte gelten weiter.
- **Sperren in der Datenbank** (Migrationen 0034 und 0037): Die Kundenrolle legt nur Foto-Links an; eine Annahme gibt es nur für einen
  offenen Versand (nicht nach Storno oder Ersetzen). Als Kundenrolle nimmt die Datenbank eine Annahme nur online, mit Unterschrift und
  IP und für einen heute gültigen Versand an, eine Meldung nur nach der Annahme und eine Buchung oder Meldung nur zu einem nicht beendeten
  Versand. So fälscht auch eine Lücke im Kundenteil keine Zusage „am Telefon“. Preis: Nur der Trigger „offener Versand“ auf `annahme`
  läuft mit erhöhten Rechten (fester Suchpfad, Test); die übrigen laufen als die Rolle, die einfügt, und vergleichen ihren Namen fest mit
  `betrieb_kunde`.
- **Widerrufsfrist mit § 193 BGB:** Endet die Frist an einem Samstag, Sonntag oder Feiertag, endet sie am nächsten Werktag; es zählen die
  Feiertage in Bayern wie auf der Plantafel. Ohne „Sofort beginnen“ ist der erste Termin der Tag danach. Der Plan rechnete mit 15
  Kalendertagen und verschob nicht über Wochenende und Feiertage. Preis: Arbeiten beginnen bis zu vier Tage später als nötig. Der Anwalt
  bestätigt es (Liste unten).
- **Ein Widerruf wird nie abgewiesen.** Nach Ablauf der Frist nimmt Betrieb ihn auf, bestätigt nur den Eingang und meldet ihn dir als
  „nach Ablauf“; du entscheidest. Preis: Du bekommst verspätete Widerrufe zur Entscheidung.
- **„Erledigt, Auftrag bleibt“** am Widerruf: setzt ihn auf erledigt, ohne Mail und ohne Rechtstext; danach läuft alles normal weiter, und
  der Kunde kann erneut widerrufen. Preis: Du kannst einen wirksamen Widerruf wegklicken; die Verantwortung liegt bei dir.
- **Der Kunde sieht nur den gespiegelten Termin:** Betrieb schreibt bei jeder Änderung auf der Plantafel, beim Storno und bei neuen
  Vorschlägen den geltenden Termin an den Versand; die Plantafel selbst liest der Kundenteil nicht. Preis: Vergisst ein neuer Weg auf der
  Tafel das Spiegeln, sieht der Kunde den alten Termin.
- **Kein Foto-Link für eine abgesagte Anfrage** (deine Entscheidung vom 11.12.).
- **Zusammenführen** lehnt eine Anfrage ab, zu der schon ein Angebot verschickt ist (Versand, Link und Annahme hängen an ihr). Preis: Eine
  doppelte Anfrage mit verschicktem Angebot bleibt stehen; du sagst sie ab.
- **Eingang und „Angebot in Haben“** beurteilen „Mail nicht angekommen“ mit derselben Regel (eine Mail kam seit
  dem letzten Senden an; ohne jeden Versuch nach zwei Minuten gescheitert; eine Zusage von Hand nie). Zwischendateien (`*.neu`), die ein
  Absturz beim Senden liegen lässt, räumt das nächste Senden desselben Versands nach einer Viertelstunde weg. Die Dateien eines Versands
  liefert Betrieb nur unter dem Pfad aus, der aus seiner ID folgt.

### Nach den Schlussprüfungen (11.12.2026)
- **Plantafel in der Widerrufsfrist: Warnung, kein Verbot** (Entscheidung). Liegt ein neuer Termin vor dem ersten Tag nach der Frist und
  hat der Kunde „Sofort beginnen“ nicht verlangt, zeigt die Tafel dort kein „passt“, und die Frage „Kunde informieren?“ warnt; „Abbrechen“
  ist vorgewählt, „Nur einplanen“ und „Trotzdem informieren“ gehen. Preis: Du kannst einen Termin in der Frist setzen; die Verantwortung
  liegt bei dir.
- **Senden mit ungeprüften Rechtstexten: Warnung** (Entscheidung). Vor dem Senden und im Dialog der Zusage steht „Die Rechtstexte sind
  noch nicht geprüft; dein Kunde sieht Platzhalter.“ mit dem Weg zu den Einstellungen; senden geht. Willst du es sperren, ist das eine
  Zeile. Ändert sich ein Text, nimmt die Karte „Rechtstexte“ den Haken „Vom Anwalt geprüft“ weg, du bestätigst neu.
- **Link eines ersetzten Angebots: „Es gibt ein neueres Angebot“** (Entscheidung), siehe oben.
- **Später gewählter Termin:** Die Buchung fällt beim Eintragen weg. Scheitert „Ihr Termin“, holt der Lauf die Mail aus dem Protokoll nach
  (5 Minuten, dann stündlich, 24 Stunden nach dem ersten Fehlschlag nicht mehr), nur solange der Einsatz noch dort steht; hast du ihn
  inzwischen verschoben, informierst du über die Tafel.
- **Mail „angenommen“ an dich:** 24 Stunden nach dem ersten Fehlschlag und nach einem Storno kein Versuch mehr.
- **„Termin belegt“** gilt nur, bis der Auftrag einen Termin bekommt (Tafel oder neu gewählt); nimmst du ihn danach von der Tafel, steht
  „Noch einzuplanen“, nicht wieder „Termin belegt“.
- **`ausgefallen_am`** bleibt bei neuen Vorschlägen stehen: Es heißt „ausgefallen und nicht wieder eingeplant“ und wird erst beim
  Einplanen leer. Ob „Termin ausgefallen“ oder „Vorschläge verschickt“ dasteht, entscheidet die Regel des Eingangs (wählbare Vorschläge
  gehen vor); Kopf, Eingang und Karte „Auftrag“ nennen dasselbe Wort.
- **Hängende Annahme:** Ist der Auftrag zwei Minuten nach der Annahme nicht angelegt, sagt die Karte „Annahme“ den Grund, soweit Betrieb
  ihn aus den Daten sieht (etwa keine Arbeitszeit in der Kalkulation), sonst „Betrieb versucht es weiter“, und bietet „Jetzt noch einmal
  versuchen“. Im Eingang heißt der Schritt „Annahme prüfen“. Betrieb speichert dafür keinen eigenen Fehler.
- **Unterschrift:** nur ein PNG bis 2000 × 1000 Pixel mit 8 Bit RGBA (was das Feld liefert; größere Felder verkleinert die Seite vor
  dem Senden), nur mit den Abschnitten IHDR, IDAT und IEND (so schreibt Chrome sie) und kleinen Angaben zu Farbe und Auflösung (sRGB,
  gAMA, cHRM, pHYs, ein Farbprofil bis 4 KB). Preis: Schriebe ein anderer Browser weitere Abschnitte, lehnte der Server seine
  Unterschrift ab; geprüft ist nur Chrome. Eine Annahme ohne erkennbare IP nimmt die Seite nicht an.

## Aufgaben für den Inhaber
- **Rechtstexte:** AGB, Widerrufsbelehrung und Datenschutz vom Anwalt schreiben oder prüfen lassen, unter Einstellungen › Rechtstexte
  eintragen und erst danach „Vom Anwalt geprüft“ setzen. Bis dahin tragen alle Kundenseiten „Entwurf, noch nicht rechtlich geprüft“.
- **Fragen an den Anwalt:** die Liste in der Spec, Abschnitt 9, „Aus dem Bau von Phase 6“: Ende der Frist nach § 193 und welche
  Feiertage zählen; Wortlaut „Trotzdem Widerruf erklären“ und der Eingangsbestätigung; Umgang mit verspäteten Widerrufen; die
  Eingangsbestätigung per Mail als dauerhafter Datenträger; der frühere Beginn bei einer Zusage am Telefon (Knopf auf „Ihr Auftrag“);
  Inhalt des Nachweises; Beschriftung des Knopfs.
- **Unterschreiben am echten Handy ausprobieren,** auch an einem iPhone (Safari). Getestet ist nur Chrome mit nachgestellter Berührung.
- **`BETRIEB_TELEFON` setzen** (Kundenteil), sonst verweisen die Kundenseiten nur auf die E-Mail.
- **Kundenart je Angebot prüfen:** Vor dem Senden steht „Privatkunde“ vorgewählt. Vermieter oder Hausverwaltung? Im Zweifel Privatkunde.
- **Den Ordner `BETRIEB_DATEIEN` sichern,** zusammen mit der Datenbank: Unter `angebote/` und `nachweise/` liegen die Belege der Annahmen.
- **Testdaten der Entwicklung** (Anfragen „ZZ …“, Angebote AN-2026-001 bis 018 in der Test-Instanz von Haben) gehören nur zur
  Entwicklungsumgebung; in deinen echten Daten gibt es sie nicht.

## Abweichungen vom Plan
- **Widerrufsfrist:** nicht „Annahme + 15 Kalendertage“, sondern das Ende nach § 193 BGB (siehe oben); die Werte der Tests zur Frist
  änderten sich bewusst.
- **Link:** einer je Versand statt einer je Angebot, dazu der Link zu „Ihr Auftrag“ in der Bestätigung einer Zusage.
- **Annahme:** hängt ohne Kaskade am Versand (nicht löschbar), statt `on delete cascade`.
- **Schnappschuss:** zusätzlich Blockzeiten, Steuersatz und die Aufstellung der Anlage, damit die Kundenseite echte Zeiten, die
  Umsatzsteuer und die Mengen zeigen kann. Der Reiter „Aufstellung der Mengen“ ist HTML aus dem Schnappschuss, kein eingebettetes PDF
  (der Kundenteil verbietet Rahmen).
- **Freie Blöcke:** Ein schon von einem Kunden gebuchter, noch nicht eingetragener Block gilt als belegt. Belegte Vorschläge verschwinden
  aus dem Versand, statt durchgestrichen zu bleiben. „Link kopieren“ gibt es nicht: Betrieb speichert nur den Hash des Tokens.
- **Alle Termine vergeben:** Die Seite bittet den Kunden, sich zu melden (Telefon oder E-Mail), statt „Neue Termine anfragen“ mit
  Nachricht an dich.
- **Zusage am Telefon ohne E-Mail:** Den früheren Beginn verlangt der Kunde über den Link im gedruckten Nachweis, nicht mit einer
  Unterschrift an deinem Handy.
- **Bestätigung:** frühestens fünf Minuten nach einem Fehlversuch wiederholt; sie geht an die Adresse, an die das Angebot ankam (sonst die
  der Anfrage). Die Bestätigung einer Zusage hat auch den Nachweis im Anhang. Der Termin in Mails kommt von der Plantafel, der im Nachweis
  aus der Annahme.
- **Plantafel:** Die Frage „Kunde informieren?“ kommt auch beim Einplanen aus „Noch einzuplanen“, nicht nur beim Verschieben; nicht bei
  „Teilen …“ und „Durch Termin ersetzen“. Neue Vorschläge nehmen einen geplanten Termin zurück nach „Noch einzuplanen“.
- **Eingang:** „Angenommen“ gilt bis zwei Minuten nach der Annahme, danach „Bestätigung offen“ mit „Auftrag nicht angelegt“ (Schritt
  „Annahme prüfen“). „Abgelaufen“ geht vor „Versand gescheitert“. „Termin belegt“ ist ein eigener Stand. Meldungen tragen ihren Tag.
- **Storno:** Die rote Aktion in der Karte ist umrandet, gefüllt rot nur im Dialog (DESIGN.md). Hinweis auf eine vorhandene Rechnung und
  „Rechnungsentwurf über das Geleistete“ kommen mit Phase 7.
- **Testdaten des Durchgangs:** blieben auf Anweisung in der Wegwerf-Instanz der Entwicklung stehen.

## Zurückgestellt
Geprüft gegen den Code beim Abschluss; was später behoben wurde, steht nicht mehr hier.

### Kundenseiten
- „Ihr Auftrag“ weiß nicht, ob der Kunde eine E-Mail-Adresse hat. Nach der Wahl eines neuen Termins steht „Die Bestätigung folgt in
  Kürze“ auch bei einem Kunden ohne Adresse.
- Am Handy fehlt der Satz „Im Betrag enthalten: … Umsatzsteuer“; er steht nur im Angebotsblatt am Desktop (dort rechnet er die gewählten
  Optionen mit).
- Unterschreiben nur in Chrome mit nachgestellter Berührung geprüft (siehe Aufgaben); die Kundenseiten überhaupt nicht an einem echten
  Handy oder iPhone, nur in Chrome mit nachgestellter Größe (auch 150 und 200 % Schrift).
- Nach „Erledigt, Auftrag bleibt“ erfährt der Kunde nicht, was aus seinem Widerruf wurde. Der Wortlaut wäre eine rechtliche Aussage: erst
  nach der Prüfung durch den Anwalt.
- Große Schrift: geprüft nur in Chrome mit 150 und 200 % auf 390 px (Annahmeseite, „Ihr Auftrag“, Dialoge Widerruf und
  Widerrufsbelehrung). Ist die Seite im Verhältnis zur Schrift schmal, rücken Abstände zusammen; ein einzelnes Wort, das länger ist als
  die Zeile, bräche weiter ohne Trennstrich (Chrome unter Linux trennt nicht nach Silben). Andere Seiten und Breiten sind nicht geprüft.

### Sicherheit
- Eine Annahme ohne erkennbare IP lehnt die Seite ab. Ob die IP ankommt, hängt vom Proxy ab (`client-ip.ts` nimmt den letzten Eintrag
  von X-Forwarded-For aus einem privaten Netz): beim Aufsetzen des Servers einmal online annehmen und die IP im Nachweis prüfen.
- Als Kundenrolle nimmt die Datenbank auch eine leere Unterschrift oder IP (`''`) an (0037 prüft nur auf NULL), und eine Buchung zu
  einem abgelaufenen, nie angenommenen Versand belegt den Block; die Seiten schicken beides nie.
- Die Kundenrolle liest alle Schnappschüsse (`versand`); enger ginge es über eine Funktion, die nur mit dem Token liefert.
- Buchungen für Versände, die nie angenommen werden, altern nicht aus.
- Den Nachweis liefert jeder gültige Link des Versands aus (auch der zusätzliche aus der Bestätigung einer Zusage).
- Der HMAC der Links zu „Ihr Auftrag“ nutzt `BETRIEB_AUTH_SECRET` mit Präfix; ein eigener abgeleiteter Schlüssel wäre sauberer.

### Termine und Plantafel
- Der gespiegelte Termin zeigt bei geteilten oder mehrtägigen Aufträgen einen Teil und wird nur bei einer Änderung auf der Tafel neu
  geschrieben; nach dem Tag des ersten Teils zeigt die Seite ihn weiter. Die Mails „Ihr Termin“ und „Ihr neuer Termin“ nennen nur diesen
  Teil. Ein Einsatz über den ganzen Tag erscheint als „vormittags“.
- Storno und neue Vorschläge löschen alle Einsätze des Auftrags, auch schon gearbeitete Teile.
- „Teilen …“ und „Durch Termin ersetzen“ fragen nicht nach der Mail an den Kunden.
- Der Dialog „Neue Terminvorschläge“ zeigt den Block des eigenen, noch geplanten Termins als belegt und beginnt mit der laufenden Woche
  (die vergangenen Tage sind gesperrt).
- Vorschläge anderer angenommener Versände auf inzwischen belegten Blöcken bleiben angeboten; der Lauf prüft beim Eintragen und bittet den
  Kunden dann, neu zu wählen.
- Die Plantafel ist am Handy nicht geprüft (Ziehen, Menüs, die Frage „Kunde informieren?“).
- Für das Anbieten freier Blöcke rechnet Betrieb die Fahrt mit der Luftlinie; am Rand eines Blocks kann ein Vorschlag knapp zu
  optimistisch sein.
- `vorschlaegeAbgleichen` liest nach jeder Änderung der Tafel bis zu 61 Tage und je offenem Angebot dessen Bedarf (eine Abfrage je
  Angebot).

### Lauf und Mails
- Eine stornierte Annahme ohne Bestätigung oder ohne Meldung an Haben bleibt Kandidat des Laufs (jede Minute einige Abfragen), auch wenn
  dort nichts mehr zu tun ist.
- Hängt eine Annahme, weil die Kalkulation keine Arbeitszeit hat, nennt die Karte den Grund, aber keinen Ausweg: Die Kalkulation eines
  festgeschriebenen Angebots ist gesperrt, „Jetzt noch einmal versuchen“ scheitert dann immer (nur bei Altdaten möglich, Senden und
  Zusage verlangen Arbeitszeit).
- Wartezeiten von Schritt 1 und Haben und „Haben lehnt die Absage ab“ liegen nur im Speicher des Prozesses; nach einem Neustart steht bis
  zum nächsten Versuch „Haben noch nicht informiert“.
- Ein dauerhaft scheiternder Schritt 1 wird stündlich ohne Ende versucht (mit einer Logzeile je Versuch); du hast den Hinweis.
- Der Lauf liest alle offenen Annahmen mit einigen kleinen Abfragen je Kandidat; für einen Ein-Personen-Betrieb unkritisch.
- Ohne Adresse des Inhabers (`BETRIEB_MAIL_INHABER` oder Konto) gibt es keinen Hinweis „Eine Annahme hängt“.
- Ein Absturz zwischen Mailversand und Commit kann eine Bestätigung doppelt schicken (ohne Ausgangsliste nicht vermeidbar).
- Nicht wiederholt, wenn sie scheitern: die Storno-Mail (die Karte zeigt es), die Mails „Termin nicht mehr frei“ und „Gewählter Termin
  nicht eingetragen“, die Mail zum belegten Termin einer Zusage.
- Eine gescheiterte Eingangsbestätigung eines Widerrufs, nachdem du ihn erledigt oder storniert hast, siehst du nur über die Hinweismail.
- Gelingt das Umbenennen der Dateien nach dem Speichern nicht (Platte voll), meldet das Senden einen Fehler, obwohl der Versand steht.
- Betrieb nennt jeden Fehler beim Lesen des Angebots aus Haben „Angebote lesen“, auch wenn ein anderer Teil scheiterte.

### Seite der Anfrage
- Meldet der Kunde einen Terminwunsch, bevor der Auftrag angelegt ist (Lauf hängt), zeigt der Kopf „Termin passt nicht“ mit „Vorschläge
  schicken“; im Reiter Termine geht das noch nicht, und „Annahme prüfen“ mit dem Grund ist verdeckt.
- Ein Storno ohne Auftrag (Widerruf, während der Auftrag noch nicht angelegt ist) gibt es nicht; der Reiter Termine zeigt die Meldung mit
  „Erledigt“, storniert wird, sobald der Auftrag steht.
- Kleine Angaben (12 px) in der Karte „Auftrag“ und im Terminraster sind am Handy knapp lesbar.
- Der Verlauf nennt das Festschreiben nur für das aktuelle Angebot, nicht für frühere.
- Rabatte erkennt Betrieb nur an der Summe; Habens Antwort weist sie nicht aus.

### Anlage und Rechner
- Unterleistungen stehen in der Anlage flach nach der Reihenfolge der Leistungen, nicht unter der Hauptleistung; Mengen ohne Tausenderpunkt.
- Andere Steuersätze als 19 % gibt es im Rechner nicht (freie Positionen haben keinen Satz zur Wahl). Mehrere Sätze sind nur in der
  Anzeige der Umsatzsteuer getestet, nicht im Schnappschuss und nicht gegen das echte Haben. Mit drei Zeilen und einer optionalen
  stimmten Betrieb, Kundenseite und Haben beim Abschluss auf den Cent.

### Technik
- Über der Längenregel: `rechte.test.ts` (rund 690 Zeilen), `annahme.test.ts` (über 400), und schon vorher lange Funktionen, die mit Phase
  6 länger wurden (`AnnahmeKarte`, `VersandStand`, `AnfrageSeite`, `anfrageDetail`, `VorschlaegeInhalt`).
- Einige Exporte nutzen nur Tests (`terminGeaendertMelden`, `stornoHabenMelden`, `versandTerminAusTafel`, `nachweisFuerAnnahme`,
  `ortsname` und andere); sie bleiben, sind aber nicht als Testnaht gekennzeichnet.
- Die Trigger aus 0037 vergleichen die Uhr der Datenbank (Tag in Berlin) mit `gueltig_bis`; Tests, die als Kundenrolle annehmen, brauchen
  darum einen Versand, der heute noch gilt (`GUELTIG_BIS` in den Testdaten).
- Der Trigger „nur Foto-Links für die Kundenrolle“ vergleicht mit dem festen Rollennamen `betrieb_kunde`.
- Der Schutz in `lauf.ts` (Abgleich der Vorschläge auch nach einem Fehler beim Sammeln) hat einen Test über `vi.mock`, keinen über den
  echten Fehlerweg.

## Für den Betrieb
Ausrollen (Migrationen 0029 bis 0037, vorher sichern), Typst auf dem Server, Versand-Lauf, `BETRIEB_DATEIEN` und `BETRIEB_KUNDE_URL`:
`apps/betrieb/README.md`, Abschnitt „Versand und Annahme“. Proxy und Token: keine neuen Pfade, keine neuen Rechte.

## Für die Beschreibung des Pull Requests

### Neue Abhängigkeiten
- `@myriaddreamin/typst-ts-node-compiler` (`^0.7.0`, dieselbe Version wie `packages/dokumente`): Betrieb baut die Anlage zum Angebot
  (Mengen und Maße je Leistung und Bereich, ohne Preise) und den Nachweis der Annahme selbst als PDF, weil die Haben-API keine Anhänge an
  Angebote kennt. Eigener Code reicht dafür nicht: ein PDF mit sauberem Seitenumbruch, Tabellen und eingebetteter Schrift ist ohne
  Satzprogramm nicht in vertretbarem Aufwand zu schreiben. Das Paket ist schon Abhängigkeit von Haben; im Lockfile kommt nur der Eintrag
  für `apps/betrieb` dazu.
- `signature_pad` (`^5.1.9`, MIT, ohne eigene Abhängigkeiten; nur in `apps/betrieb`, im Browser per dynamischem Import geladen): Die
  Unterschrift ist der Nachweis der Annahme und kommt ins Nachweis-PDF. Geglättete, druckabhängige Linien, hochauflösende Bildschirme,
  Drehen und Größenänderung, Maus, Finger und Stift über Pointer Events und „leer oder nicht“ sind dort gelöst; eigener Code dafür wäre
  deutlich mehr und fehleranfälliger. Entscheidung des Inhabers vom 10.12.2026.

### Aufgeräumt
- Test-Helfer `betriebTestDb().sql(rolle)`: eine Verbindungsgruppe je Rolle statt einer je Aufruf; die Suite läuft parallel stabil (vorher
  zufällige Zeitüberschreitungen, weil `max_connections` voll lief). `rechte.test.ts` öffnet je Rolle eine Gruppe.
- Die Marke „einmal“ der Mails an den Inhaber zog aus `mail_versand.fehler` in die neue Spalte `mail_versand.kennung`.
- `eingang-stand.ts` nach Zuständigkeit geteilt (`eingang-auftrag.ts`, `eingang-anfrage.ts`, `eingang-text.ts`); veralteter Kommentar
  ersetzt. `NaechstesKarte`: `naechstesAus` in kleine Funktionen je Ziel zerlegt, vor dem Angebot mit `never`-Prüfung.
- `vorgang-testdaten.ts` baut `eingang` aus `fakten()` statt einer zweiten Kopie; `foto-link.test.ts` mit einer Verbindung je Rolle.
- `widerrufMoeglich` (toter Code) entfernt, Kommentare über `bestaetigungAn` und in `termin-neu.ts` berichtigt.
- `VersendenFormular` (Props-Typ, `vorher` entfernt), `annahmeBestaetigen` in kleine Funktionen geteilt.
- Überlauf des Wegs am Handy (`.vorgang-weg-rahmen { position: relative }`), abgeschnittenes Statuswort in Tabellenzeilen.
- „Als Nächstes“ bei einer doppelten Anfrage ohne doppelten Punkt; Pfade der Versanddateien aus einer Funktion (`versandDatei`).
- Nach den Schlussprüfungen: eine Schreibweise für Termine (Eingang und Terminwahl nutzen `terminText` aus `annahme-anzeige.ts`); die
  Karte „Auftrag“ hat keine eigene Statusregel mehr (`auftragStatus` entfernt); `meldung.ts` prüft den Stand nicht mehr doppelt (die
  Datenbank lehnt seit 0037 ab); die Karte „Annahme“ nimmt den Termin wie der Eingang (`auftragTermin`); `VersendenFormular` geteilt.
