# Betrieb Phase 4: Kalkulation und Angebot – Bauplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Aus einer Anfrage rechnet der Inhaber in Betrieb den Festpreis je Leistung, wählt oder legt den Kunden in Haben an, legt das Objekt fest, legt den Angebotsentwurf in Haben an, sieht ihn so, wie Haben ihn gespeichert hat, und schreibt ihn fest. Alle Preise liegen dafür in Betrieb.

**Architecture:** Ein reiner Rechenkern (`src/lib/kalkulation.ts`) läuft im Browser für die Live-Anzeige und auf dem Server für das Speichern. Der Server rechnet immer selbst und übernimmt vom Browser nur die Eingaben und ein ausdrücklich überschriebenes Ergebnis. Kalkulation, Objekt und Angebot liegen in `innen`. Von Haben speichert Betrieb nur IDs. Haben wird über die vorhandene Zwischenschicht `src/server/haben/client.ts` angesprochen: `/kontakte`, `/angebote` und die Fork-Endpunkte `festschreiben` und `pdf`. Jede Leistung wird **eine** Angebotszeile „Pauschale“ mit dem Umfang in `detail`. Text, Steuersatz und § 35a kommen aus dem Haben-Artikel, der Preis kommt aus Betrieb.

**Tech Stack:** wie Phase 3, keine neuen Abhängigkeiten.

**Spec:** `/home/niels/Projects/haben/tectovia/docs/specs/2026-12-08-betrieb-v1-design.md`. Es gelten 1 (Fenstertypen), 5 (Leistung, Preisregeln, Kunde, Objekt, Kalkulation, Angebot), 6.2 Schritte 1–5, 7 (Anfrage, Objekt) und 10a. Dazu die Entscheidungen des Inhabers vom 09.12.2026:
- **Alle Preise liegen in Betrieb.** Der Haben-Artikel liefert nur Bezeichnung, Beschreibung, Steuersatz und den Haken „Arbeitskosten“ (§ 35a).
- **Eine Zeile je Leistung** mit Festpreis. Der Umfang steht aufgeschlüsselt in der Beschreibung, z. B. „9 × Fenster normal, 2 × Balkon- oder Terrassentür, 6 m² Glasgeländer“.
- **Zusatzzeilen** mit eigenem Haken „Arbeitskosten“ sind möglich, z. B. Material, falls der Steuerberater das verlangt.

**Nicht in Phase 4 (eigene Entscheidung, Begründung im Ledger):**
- **Angebot senden (6.2.7) und Terminvorschläge (6.2.6) kommen in Phase 5.** Die Mail an den Kunden braucht den Link zur Annahmeseite, und die entsteht erst dort. Phase 4 endet mit dem festgeschriebenen Angebot und dem PDF in Betrieb.
- **Die Kunden-Seite (Spec 7)** kommt mit den Aufträgen in Phase 6.
- **Mehrere Objekte in einem Angebot** sind nicht dabei. Phase 4 kennt ein Objekt je Angebot.

---

## Global Constraints

- Repo `/home/niels/Projects/haben`, Branch `tectovia/phase-4` von `main`. Abkürzungen wie in Phase 3:
  - `B` = `docker compose run --rm -u bun -e TEST_DATABASE_URL=postgres://haben:haben@db:5432/haben_test app`
  - `TEST` = `B bun --bun vitest run`
  - `MIGRATE` = `docker compose run --rm -u bun -e BETRIEB_MIGRATION_DATABASE_URL=postgres://haben:haben@db:5432/betrieb app bun run --cwd apps/betrieb db:migrate`
- **Haben-Dateien bleiben unverändert.** Geändert werden nur `apps/betrieb/**`, `tectovia/**` und bei Bedarf `compose.override.yml`.
- **Niemals `docker compose down -v`.** In der Dev-Datenbank `betrieb` und in Haben stehen echte Daten des Inhabers: sein Konto, sein Token und sein Artikel „Fensterreinigung“. Tests nutzen `betriebTestDb()` und einen Haben-Client mit Test-`fetch`. In der Dev-Instanz von Haben legt kein Task Kontakte oder Angebote an, die liegen bleiben. Dazu gehört auch die Browser-Prüfung: Testdaten in Haben danach wieder löschen (Entwurf über `DELETE /angebote/{id}`, Testkontakt archivieren).
- Prüfungen: `TEST apps/betrieb`, `B bun run lint`, `B bun run typecheck`. Dateien höchstens 400 Zeilen, Funktionen ab etwa 80 Zeilen teilen.
- **Geld in ganzen Cent, Prozente in Basispunkten, Mengen in Zehnteln** (`numeric(8,1)` wie die Angaben, im Rechenkern als ganze Zehntel).
- **Preise sind Bruttopreise** (inkl. 19 % USt). So stehen sie auf der Website, und die Kunden sind Privatleute. Das Angebot in Haben nutzt deshalb `priceMode: "brutto"`. Die Felder heißen in der Oberfläche „€ inkl. USt“. *(vom Inhaber am 09.12.2026 bestätigt)*
- **Rundung:** Jeder Zwischenschritt wird auf ganze Cent gerundet, kaufmännisch (halbe Cent aufwärts). Der Endpreis je Leistung ist mindestens der Mindestpreis. Ein Überschreiben oder Runden von Hand wird mit altem und neuem Wert gespeichert.
- **Innenteil wie Haben** (verbindlich): Bausteine aus Haben übernehmen, keine Toasts, „du“. Jede neue Seite wird für **Desktop (1280 px) und Handy (390 px)** getrennt geplant, gebaut und geprüft. Die Layouts stehen im Task.
- Server Functions nur mit `inhaberMiddleware` und `fehlerMiddleware`. Validierung mit Zod an der Grenze, Meldungen auf Deutsch (`EingabeFehler`).
- Haben-Aufrufe sind **wiederholbar**:
  - Angebote tragen `externalSource: "betrieb"` und `externalId` = ID des Angebots in Betrieb.
  - Eine Haben-ID wird gespeichert, **bevor** der nächste Haben-Aufruf startet.
  - Fehler von Haben erscheinen als Seitenstatus mit dem Grund aus `grundAus`/`habenMeldung`. Die Hinweise aus einer 422-Antwort stehen als Liste darunter.
- Die vorhandenen Rechte des Tokens genügen (`kontakte:schreiben`, `angebote:entwuerfe`, `angebote:festschreiben`). Kein neues Recht.
- Nichts pushen ohne Freigabe des Inhabers.

## Review Focus

1. **Preis aus dem Browser:** Ein manipulierter Aufruf mit falschem `endpreisCent` ohne `ueberschrieben: true` darf nicht gespeichert werden. Der Server rechnet aus den gespeicherten Regeln neu. Ein überschriebener Preis wird mit Rechenergebnis, neuem Wert und Zeitpunkt protokolliert. Test in Task 4.
2. **Doppelklick oder Wiederholung bei „Angebot anlegen“:** Es entsteht kein zweites Angebot in Haben. Die Zwischenschicht erkennt die vorhandene externe Referenz (`externalSource`/`externalId`) und nutzt sie. Es entsteht auch kein zweiter Kontakt, wenn nach dem Anlegen des Kontakts der Angebotsaufruf scheitert und der Inhaber erneut klickt. Tests in Task 6 und 7.
3. **Preise ändern sich nachträglich:** Ändert der Inhaber Preise in den Einstellungen, bleiben gespeicherte Kalkulationen und Angebote unverändert. Die Kalkulation speichert die verwendeten Regeln als Schnappschuss. Ein Hinweis „Preise haben sich seit der Kalkulation geändert. Neu rechnen?“ erscheint, wenn der Schnappschuss abweicht. Test in Task 4.
4. **Rundung und Grenzen:** Prozentzuschlag auf Teilmengen, Mindestpreis nach den Zuschlägen, Menge 0, nur Teilmenge mit Zuschlag, sehr große Mengen (9999 m²) ohne Überlauf, Zehntel-Mengen (6,5 m²). Tests in Task 2.
5. **Angebot schon festgeschrieben:** Ein festgeschriebenes Angebot ist in Betrieb nicht mehr änderbar. Ein Ändern-Versuch über die API wird abgelehnt. „Neues Angebot daraus“ legt einen neuen Entwurf mit kopierter Kalkulation an und markiert das alte als „ersetzt“. In Haben wird dabei nichts gelöscht oder gebucht. Test in Task 8.

---

### Task 1: Alle Preise in Betrieb

**Files:**
- Modify:
  - `src/server/db/schema.ts`: `innen.leistung.grundpreis_cent int not null default 0`, Check ≥ 0
  - `drizzle/0012_*.sql` (erzeugt)
  - `src/server/einstellungen/{schema,leistungen}.ts` und Test
  - `src/components/einstellungen/{PreisKarte,leistung-formular,leistungen-tabelle}.tsx` und Tests
- Modify: `src/lib/katalog.ts` mit `PREISE_BRUTTO = true` und `preisEinheitText(einheit)`, z. B. „€ je m²“, „€ je Modul“, „€ je Meter“, „€ pauschal“

**Interfaces:**
- Produces: `LeistungEingabe` bekommt `grundpreisCent: number`. Bei `eingabeEinheit = 'typen'` wird `grundpreisCent` ignoriert und bleibt 0.
- Produces: Der Haben-Artikel heißt in der Oberfläche „Text und Steuer aus Haben“. Die Karte zeigt Bezeichnung, Steuersatz und „Arbeitskosten (§ 35a): ja/nein“ aus dem Artikel. Steht „nein“, erscheint ein dezenter Hinweis: „In Haben beim Artikel den Haken ‚Arbeitskosten‘ setzen, damit der Kunde die Reinigung nach § 35a absetzen kann.“ Der Artikelpreis wird nirgends mehr angezeigt oder benutzt.

- [ ] **Step 1: Tests.**
  - `leistungSpeichern` mit `grundpreisCent: -1` → deutsche Meldung.
  - Gültiger Wert wird gespeichert.
  - Bei Fenster (`typen`) bleibt der Wert 0.
  - Übersicht: Grundpreis aus Betrieb, z. B. „4,50 € je m²“. Bei `typen` steht „nach Typen“ wie bisher.
  - Die Karte zeigt den Hinweis bei `arbeitskosten: false`.
- [ ] **Step 2–4:** FAIL, umsetzen und `MIGRATE`, PASS.
- [ ] **Step 5: Layout.**
  - Desktop: In „Grundangaben“ steht als erstes Feld „Grundpreis“ mit dem Suffix aus `preisEinheitText`.
  - Handy: dasselbe Feld in voller Breite.
  - Im Browser bei 1280 und 390 px prüfen, einen Preis speichern und wieder auf 0 setzen.
- [ ] **Step 6: Commit** `feat(betrieb): Grundpreis je Leistung in Betrieb, Artikel nur für Text und Steuer`

---

### Task 2: Rechenkern

**Files:**
- Create: `src/lib/kalkulation.ts` und `kalkulation.test.ts`. Reine Funktionen, keine Importe aus `server/`.

**Interfaces:**
- Produces:
  ```ts
  type Regeln = {
    leistung: { schluessel: LeistungSchluessel; eingabeEinheit: "m2" | "modul" | "meter" | "pauschale" | "typen"; grundpreisCent: number; mindestpreisCent: number; minutenJe10Einheiten: number; ruestzeitMinuten: number };
    typen: { schluessel: string; name: string; einheit: "stueck" | "m2"; preisCent: number; minutenJe10Einheiten: number; aktiv: boolean }[];
    zuschlaege: { id: string; gruppe: string; name: string; art: "prozent" | "cent_je_einheit" | "cent_fest"; wert: number }[];
  };
  type Eingabe = {
    mengen: Record<string, number>;            // Zehntel; Schlüssel "menge" bzw. Typschlüssel
    zuschlaege: { id: string; mengeZehntel?: number }[]; // ohne mengeZehntel = ganze Menge
  };
  type Ergebnis = {
    schritte: { text: string; betragCent: number }[]; // für die Anzeige, z. B. "9 × Fenster normal à 8,00 €"
    grundCent: number; zuschlaegeCent: number; vorMindestCent: number; endpreisCent: number; mindestGegriffen: boolean;
    minuten: number; umfangText: string;       // "9 × Fenster normal, 6 m² Glasgeländer"
    fehler: string[];                          // z. B. "Zuschlag gibt es nicht mehr", "Teilmenge größer als Gesamtmenge"
  };
  export function rechnen(regeln: Regeln, eingabe: Eingabe): Ergebnis;
  export function anfahrt(regel: { inklusiveKm: number; pauschaleCent: number; centJeKmDarueber: number }, km: number): { betragCent: number; text: string }; // 0 bis inklusiveKm
  export function mengeText(zehntel: number, einheit: string): string; // "6,5 m²", "9 Stück"
  ```
- Regeln:
  - **Grund:**
    - Bei Einheit `typen`: Summe über die Typen mit Menge × Typpreis.
    - Sonst: Menge × Grundpreis.
    - Gerechnet wird in Zehnteln (`Math.round(zehntel × preis / 10)`).
  - **Zuschläge:**
    - `prozent`: Basispunkte auf den Grundbetrag der betroffenen Menge, anteilig aus dem Grundpreis bzw. bei `typen` aus dem Durchschnittspreis der Typen nach Menge gewichtet.
    - `cent_je_einheit`: Wert × betroffene Menge.
    - `cent_fest`: Wert einmal.
  - **Mindestpreis:** `endpreisCent = max(Grund + Zuschläge, Mindestpreis)`.
  - **Minuten:** `ruestzeit + Σ minutenJe10 × Menge / 100` (Zehntel). Bei `typen` je Typ.
  - **Umfangstext:** nur Mengen > 0, in der Reihenfolge der Typen bzw. „ca. 40 m² Glasfläche“. Bei `pauschale` ohne Menge.
  - **Inaktive Typen und unbekannte Zuschläge:** Sie werden nicht gerechnet. Stattdessen steht ein Eintrag in `fehler`.
- [ ] **Step 1: Tests**, mit genauen Zahlen. Die Fälle aus Review Focus 4, dazu:
  - 9 × normal à 8,00 € + 2 × Tür à 12,00 € = 96,00 €
  - +10 % Höhe nur auf 3 Fenster normal = +2,40 €
  - Mindestpreis 120 € greift
  - 6,5 m² à 5,00 € = 32,50 €
  - Anfahrt bei 20 km = 0, bei 27 km = Pauschale + 7 × Preis je km
  - `umfangText` für Typen und für m²
  - Teilmenge größer als Gesamtmenge ergibt einen Eintrag in `fehler`
- [ ] **Step 2–4:** FAIL, umsetzen, PASS.
- [ ] **Step 5: Commit** `feat(betrieb): Rechenkern für Festpreise mit Zuschlägen, Mindestpreis und Zeitschätzung`

---

### Task 3: Datenmodell Kalkulation, Objekt und Angebot

**Files:**
- Modify: `src/server/db/schema.ts`. Create: `drizzle/0013_*.sql` (erzeugt). Test in `src/server/db/rechte.test.ts`: Die Rolle `kunde` hat auf die neuen Tabellen keinen Zugriff.

**Interfaces:**
- Produces, alles im Schema `innen`:
  - `objekt`:
    - `id uuid`, `haben_kontakt_id uuid not null`
    - `bezeichnung text`, z. B. „Wohnhaus“, nullable
    - `strasse`, `plz`, `ort` (not null), `hinweise text` (Tor, Hund, Wasser, Parken; nullable)
    - `erstellt_am`; Index auf `haben_kontakt_id`
  - `angebot`:
    - `id uuid` (= `externalId` in Haben), `anfrage_id uuid not null` (FK `kunde.anfrage`, cascade)
    - `haben_kontakt_id uuid` (nullable bis gewählt), `objekt_id uuid` (FK, nullable bis gewählt), `haben_angebot_id uuid` (nullable, unique)
    - `status text`: Check `entwurf|festgeschrieben|ersetzt`, Default `entwurf`
    - `haben_nummer text`, `gueltig_bis date`, `km int` (nullable; Entfernung für die Anfahrt)
    - `ersetzt_durch uuid` (nullable, FK `angebot`)
    - `erstellt_am`, `geaendert_am`, `festgeschrieben_am`
    - Höchstens ein Angebot je Anfrage im Status `entwurf`: Partial Unique Index auf `(anfrage_id) where status = 'entwurf'`
  - `kalkulation`:
    - `id`, `angebot_id` (FK cascade), `leistung_id` (FK)
    - `eingabe jsonb`, `regeln jsonb` (Schnappschuss), `ergebnis jsonb`
    - `endpreis_cent int`, `ueberschrieben_cent int null`, `ueberschrieben_am timestamptz null`
    - Unique `(angebot_id, leistung_id)`
  - `angebot_zeile`, für Zusatzzeilen und optionale Positionen:
    - `id`, `angebot_id` (FK cascade), `art text` mit Check `zusatz|optional`
    - `bezeichnung text not null`, `detail text`, `menge_zehntel int not null default 10`, `einheit text not null default 'Psch.'`
    - `preis_cent int not null` (Einzelpreis brutto), `steuersatz int` mit Check `1900|700|0`
    - `arbeitskosten bool not null`, `reihenfolge int`
- [ ] **Step 1: Tests.**
  - Zweiter Entwurf zur selben Anfrage → Unique-Fehler.
  - Cascade: Anfrage löschen löscht Angebot, Kalkulation und Zeilen.
  - Rolle `kunde` bekommt bei `select` auf jede neue Tabelle `permission denied`.
- [ ] **Step 2–4:** FAIL, umsetzen und `MIGRATE`, PASS.
- [ ] **Step 5: Commit** `feat(betrieb): Tabellen für Objekt, Angebot, Kalkulation und Zusatzzeilen`

---

### Task 4: Kalkulation speichern (Server)

**Files:**
- Create: `src/server/angebote/{kalkulation,regeln}.ts` und Tests, `src/server/functions/angebote.ts`

**Interfaces:**
- Produces:
  - `regelnLaden(leistungId): Promise<Regeln>` aus den Einstellungen, für die Kalkulation und den Schnappschuss.
  - `angebotEntwurfHolen(anfrageId): Promise<{ angebotId }>`: legt den Entwurf an, falls keiner da ist.
  - `kalkulationSpeichern(angebotId, leistungId, { eingabe, ueberschriebenCent?: number | null }): Promise<KalkulationStand>`:
    - Server rechnet mit `rechnen(regelnLaden(), eingabe)` und speichert `regeln` als Schnappschuss, `ergebnis` und `endpreis_cent`.
    - `ueberschriebenCent` setzt `ueberschrieben_cent` und `ueberschrieben_am`.
    - Nur im Status `entwurf`, sonst `EingabeFehler`.
  - `kalkulationEntfernen(angebotId, leistungId)`.
  - `zeileSpeichern(angebotId, zeile)`, `zeileLoeschen(id)`.
  - `angebotKmSetzen(angebotId, km | null)`.
  - `angebotStand(anfrageId)`: liefert Kalkulationen, Zeilen, Anfahrt, Summe brutto, Minuten gesamt und Kunde/Objekt. Dazu `regelnGeaendert: boolean` je Kalkulation, als Vergleich des Schnappschusses mit den aktuellen Regeln.
- Server Functions dazu mit Zod: IDs als UUID, Mengen 0–99990 Zehntel, Preise 0–10 000 000 Cent.

- [ ] **Step 1: Tests.**
  - Review Focus 1: ein falsches Ergebnis aus dem Browser wird ignoriert, ein Überschreiben protokolliert.
  - Review Focus 3: Regeln nach dem Speichern ändern → gespeicherter Endpreis bleibt, `regelnGeaendert = true`.
  - Status `festgeschrieben` → Speichern wird abgelehnt.
  - Summe = Σ Endpreise (überschrieben, falls gesetzt) + Zusatzzeilen + Anfahrt. Optionale Zeilen zählen nicht.
- [ ] **Step 2–4:** FAIL, umsetzen, PASS.
- [ ] **Step 5: Commit** `feat(betrieb): Kalkulation serverseitig rechnen und mit Regel-Schnappschuss speichern`

---

### Task 5: Rechner-Seite

**Files:**
- Create: Route `src/routes/_innen/anfragen/$id.angebot.tsx`, Komponenten `src/components/angebot/{Rechner,LeistungRechner,ZuschlagWahl,Zusatzzeilen,Summe,FotoSpalte}.tsx`
- Modify: Anfrage-Seite mit Knopf „Angebot kalkulieren“ bzw. „Angebot weiter bearbeiten“

**Verhalten:**
- **Vorbelegung:** Leistungen und Mengen kommen aus der Anfrage und den Angaben des Kunden (Fenstertypen, m², Module, Meter). Leistungen lassen sich hinzufügen und entfernen.
- **Live-Rechnung:** Der Browser rechnet live mit `rechnen()`. Gespeichert wird 600 ms nach der letzten Änderung über `kalkulationSpeichern`, mit dem Hinweis „gespeichert“ wie auf der Foto-Seite. Der angezeigte Endpreis ist der des Servers nach dem Speichern.
- **Zuschläge:** Je Gruppe (Höhe, Verschmutzung, Erschwernis, Erstreinigung) als Auswahl. Je Zuschlag lässt sich optional eine Teilmenge eintragen („nur für … m² / Stück“).
- **Zwischenschritte:** Sie stehen als kleine Liste unter jeder Leistung (`ergebnis.schritte`), dazu „Mindestpreis angewendet“, wenn zutreffend.
- **Endpreis überschreiben:** Das Feld ist mit dem Rechenergebnis vorbelegt. Ändert der Inhaber es, erscheint „von Hand: 180,00 € statt 176,40 €“ und der Knopf „Rechenergebnis übernehmen“.
- **Zusatzzeilen und optionale Positionen:** Eingegeben werden Bezeichnung, Preis, Steuersatz und Arbeitskosten ja/nein.
- **Anfahrt:** Feld „Entfernung ab Hausham in km“, ausgefüllt von Hand. Darunter der Betrag oder „inklusive“.
- **Summe:** Gesamt inkl. USt, darin USt, die Zeitschätzung („ca. 3 Std. 20 Min.“) und optionale Positionen getrennt.
- **Hinweis bei geänderten Preisen:** Bei `regelnGeaendert` erscheint ein Hinweisbanner mit dem Knopf „Mit aktuellen Preisen neu rechnen“.

**Layout:**
- **Desktop:** zwei Spalten wie in Spec 6.2.1, „Fotos und Rechner nebeneinander“.
  - Links (feste Breite ca. 40 %, beim Scrollen fest): die Fotos nach Schritt aus der Anfrage, klein, mit der Bildansicht aus Phase 3. Darunter die Angaben des Kunden.
  - Rechts: je Leistung eine Karte, darunter Zusatzzeilen, Anfahrt und Summe.
  - Seitenkopf mit „Weiter zu Kunde und Objekt“.
- **Handy:** zwei Reiter oben, „Rechner“ (Standard) und „Fotos“. Die Summe klebt unten als Leiste mit Betrag und Knopf „Weiter“.

- [ ] **Step 1: Tests** (reine Logik und Server): Vorbelegung aus den Angaben → Eingabe je Leistung, eine Funktion `vorbelegung(anfrage, angaben, regeln)`.
- [ ] **Step 2–4:** FAIL, umsetzen, PASS.
- [ ] **Step 5: Im Browser** bei 1280 und 390 px prüfen:
  1. Testanfrage mit Angaben anlegen (Hilfsskript wie in Phase 3, `scripts/foto-testlink.ts` erweitern).
  2. Rechnen, überschreiben, Zuschlag auf Teilmenge setzen.
  3. Neu laden: Die Werte stehen noch da.
  4. Testdaten löschen.
- [ ] **Step 6: Commit** `feat(betrieb): Rechner neben den Fotos, mobil mit Reitern`

---

### Task 6: Kunde und Objekt

**Files:**
- Modify: `src/server/haben/client.ts` und Test, mit neuem Namensraum `kontakte`
- Create: `src/server/angebote/kunde.ts` und Test, Komponenten `src/components/angebot/{KundeWahl,ObjektWahl}.tsx`, Schritt auf `$id.angebot.tsx` (Abschnitt oder zweite Seite `$id.angebot.kunde.tsx`; Entscheidung des Bauenden, beide Layouts wie unten)

**Interfaces:**
- Produces, Haben-Client:
  - `kontakte.suchen(q: string): Promise<HabenKontakt[]>`, über `GET /kontakte?q=&limit=10`
  - `kontakte.lesen(id)`
  - `kontakte.anlegen(daten: { name; strasse; plz; ort; email?; telefon? }): Promise<HabenKontakt>` mit `isCustomer: true`. Den Typ `HabenKontakt` als Pick aus den erzeugten Typen.
- Produces:
  - `kundeVorschlaege(anfrageId)`: sucht zuerst nach der E-Mail der Anfrage, dann nach dem Namen. Doppelte Treffer werden entfernt.
  - `kundeWaehlen(angebotId, habenKontaktId)`
  - `kundeAnlegen(angebotId, daten)`: legt den Kontakt in Haben an, **speichert die ID sofort** am Angebot und gibt sie zurück. Hat das Angebot schon eine `haben_kontakt_id` aus einem früheren Versuch, wird kein zweiter Kontakt angelegt (Review Focus 2).
  - `objekteZuKunde(habenKontaktId)`, `objektAnlegen(angebotId, daten)`, `objektWaehlen(angebotId, objektId)`
- Die Rechnungsanschrift (Straße, PLZ und Ort sind Pflicht) ist mit den Daten der Anfrage vorbelegt. Das Objekt ist standardmäßig dieselbe Adresse, über „Einsatzort weicht ab“ lässt sich eine andere eintragen. Die Hinweise kommen vorbelegt aus der Angabe `hinweise` der Foto-Seite.

**Layout:**
- **Desktop:** zwei Karten nebeneinander.
  - „Kunde in Haben“: Trefferliste mit Name, Ort und Kundennummer, jeweils mit „Diesen wählen“, dazu „Neu anlegen“ mit Formular. Ist ein Kunde gewählt, zeigt die Karte Name, Kundennummer und „In Haben ansehen“.
  - „Einsatzort“: vorhandene Objekte des Kunden zur Auswahl oder ein neues anlegen.
- **Handy:** die beiden Karten untereinander, die Knöpfe über die ganze Breite.

- [ ] **Step 1: Tests.**
  - Client mit Test-`fetch`: richtige Pfade, Parameter und Felder.
  - `kundeAnlegen`, wenn der Kontakt angelegt wird und der folgende Schritt scheitert: Ein zweiter Klick legt keinen neuen Kontakt an.
  - Eine Suche ohne Treffer liefert eine leere Liste.
  - Haben ist nicht erreichbar → deutsche Meldung.
- [ ] **Step 2–4:** FAIL, umsetzen, PASS.
- [ ] **Step 5: Browser** bei 1280 und 390 px: einen Kontakt gegen die echte Dev-Instanz von Haben anlegen und wählen, ein Objekt anlegen. **Danach den Testkontakt in Haben archivieren**, mit `PATCH /kontakte/{id}`, falls `archived` möglich ist, sonst im Report nennen.
- [ ] **Step 6: Commit** `feat(betrieb): Kunde in Haben wählen oder anlegen, Einsatzort festlegen`

---

### Task 7: Angebotsentwurf in Haben

**Files:**
- Modify: `src/server/haben/client.ts` und Test, mit neuem Namensraum `angebote`
- Create: `src/server/angebote/{zeilen,entwurf}.ts` und Tests, Komponente `src/components/angebot/HabenAngebot.tsx`

**Interfaces:**
- Produces, Haben-Client:
  - `angebote.anlegen(body)`. Erkennung des Duplikats: Antwortet Haben auf eine schon vorhandene `externalSource`/`externalId` mit einem Konflikt, sucht der Client das Angebot über `GET /angebote` (Filter nach der externen Referenz, falls vorhanden, sonst Liste durchsuchen) und gibt es zurück. **Im Report festhalten, was Haben dabei wirklich tut.**
  - `angebote.aendern(id, body)`, `angebote.lesen(id)`, `angebote.loeschen(id)`
  - `angebote.festschreiben(id)`: Fork-Endpunkt, 422 mit `issues`
  - `angebote.pdf(id): Promise<Uint8Array>`
- Produces:
  - `angebotZeilen(stand, artikelJeLeistung): QuoteLineInput[]`, eine reine Funktion. Je Kalkulation entsteht eine Zeile:
    - `description` = Artikelbezeichnung (Fallback: Name der Leistung)
    - `detail` = `umfangText` und Artikeldetail
    - `quantity: 1000`, `unit: "Psch."`, `unitPrice` = Endpreis (brutto)
    - `taxRate` und `arbeitskosten` aus dem Artikel
  - Dazu kommt die Anfahrt, sofern > 0, als Zeile „Anfahrt“ (19 %, Arbeitskosten ja, weil Fahrtkosten nach § 35a zählen). Danach die Zusatzzeilen, dann die optionalen Positionen (`kind: "optional"`).
  - Ohne verknüpften Artikel: `EingabeFehler`: „Für Fensterreinigung ist kein Haben-Artikel gewählt. Bitte in den Einstellungen verknüpfen.“
  - `entwurfInHaben(angebotId)`:
    - Gibt es noch keine `haben_angebot_id`: `anlegen` mit `contactId`, `priceMode: "brutto"`, `deliveryAddress` = Objektadresse, falls sie von der Rechnungsanschrift abweicht, `externalSource: "betrieb"`, `externalId: angebotId`. Die ID wird **sofort gespeichert**.
    - Sonst `aendern`. Liefert danach `angebote.lesen()`.
  - `habenAngebotAnzeigen(angebotId)`: Positionen, Texte, Summe netto/USt/brutto, gültig bis und Link „In Haben ansehen“, genau wie Haben sie liefert.

**Layout** („Angebot in Haben“, nach Kunde und Objekt):
- **Desktop:**
  - Links die Positionen als Tabelle wie in Haben (Pos., Bezeichnung mit Detail darunter, Betrag), optionale Positionen abgesetzt, darunter die Summen und der Satz zu § 35a, falls Haben ihn liefert.
  - Rechts eine Karte mit Angebotsnummer bzw. „Entwurf“, gültig bis (änderbar, Vorgabe aus Haben), „In Haben ansehen“, „Entwurf aktualisieren“ (nach Änderungen im Rechner) und „Festschreiben“ (Task 8).
- **Handy:** die Positionen als Liste, darunter die Summen, die Knöpfe unten über die ganze Breite.

- [ ] **Step 1: Tests.**
  - `angebotZeilen` mit genauen Zeilen für das Beispiel aus Task 2: Fenster, Anfahrt, eine Material-Zusatzzeile mit Arbeitskosten nein und eine optionale Position.
  - Review Focus 2: zweimal `entwurfInHaben` → genau ein `POST`, danach `PATCH`.
  - Duplikat-Antwort von Haben → das vorhandene Angebot wird genutzt.
  - Ohne Artikel → Meldung.
  - Haben liefert 422 → Hinweisliste.
- [ ] **Step 2–4:** FAIL, umsetzen, PASS.
- [ ] **Step 5: Browser:** Entwurf gegen die Dev-Instanz von Haben anlegen und in Haben ansehen, ob Zeilen, Brutto-Preise und der § 35a-Satz stimmen. Bei 1280 und 390 px prüfen. **Danach den Entwurf löschen** (`DELETE /angebote/{id}`) und die Testdaten in Betrieb entfernen.
- [ ] **Step 6: Commit** `feat(betrieb): Angebotsentwurf in Haben anlegen und anzeigen`

---

### Task 8: Festschreiben, PDF, Ersetzen und Eingang

**Files:**
- Create: `src/server/angebote/festschreiben.ts` und Test, Server-Route `src/routes/dateien/angebote/$id.pdf.ts` (nur mit Sitzung, `Cache-Control: private, no-store`)
- Modify: `src/server/anfragen/eingang.ts` und Test, Anfrage-Seite mit einer Karte „Angebot“, `HabenAngebot.tsx`

**Interfaces:**
- Produces:
  - `festschreiben(angebotId)`: Entwurf aktualisieren (`entwurfInHaben`), dann `angebote.festschreiben`. Danach setzt es `status = festgeschrieben`, `haben_nummer`, `festgeschrieben_am` und `gueltig_bis` aus der Antwort.
    - Bei 422 erscheint die Hinweisliste, der Status bleibt `entwurf`.
    - Bei einem Netzfehler bleibt der Status `entwurf`. Ein erneuter Klick ist sicher, weil der Fork-Endpunkt wiederholbar ist.
  - `angebotPdf(angebotId)`: das PDF aus Haben, nur bei `festgeschrieben`.
  - `neuesAngebotDaraus(angebotId)`: neuer Entwurf mit kopierter Kalkulation und Zeilen. Das alte Angebot wird `ersetzt`, `ersetzt_durch` = das neue (Review Focus 5). In Haben ändert sich nichts.
  - Eingang: neue Gruppen nach `fotos_da`:
    - `angebot_entwurf` („Angebot in Arbeit“)
    - `angebot_fertig` („Angebot festgeschrieben, noch nicht versendet“, der Versand kommt in Phase 5)
- **UI:**
  - „Festschreiben“ mit `ConfirmDialog`: „Danach kann das Angebot nicht mehr geändert werden. Es bekommt eine Nummer in Haben.“
  - Danach „PDF ansehen“ (neuer Tab über die Route) und „Neues Angebot daraus“ (`ConfirmDialog`).
  - Auf der Anfrage-Seite eine Karte „Angebot“ mit Status, Nummer, Summe und Link zur Angebots-Seite.

- [ ] **Step 1: Tests.**
  - `festschreiben` mit Test-Haben: Status, Nummer und Datum werden gesetzt.
  - Bei 422 bleibt der Status `entwurf`.
  - Danach liefert `kalkulationSpeichern` einen Fehler.
  - `neuesAngebotDaraus` kopiert alles, und das alte Angebot ist `ersetzt`.
  - Die PDF-Route liefert ohne Sitzung 401.
  - Die Eingangsgruppen stimmen.
- [ ] **Step 2–4:** FAIL, umsetzen, PASS.
- [ ] **Step 5: Browser.** Den ganzen Weg bei 1280 und 390 px gegen die Dev-Instanz von Haben, **aber ohne festzuschreiben**: Festschreiben vergibt in Haben eine echte Angebotsnummer, die sich nicht zurücknehmen lässt (GoBD). Das Festschreiben selbst prüft der Controller nur mit Test-Haben, oder der Inhaber gibt einen Probelauf ausdrücklich frei. Danach die Testdaten löschen.
- [ ] **Step 6: Commit** `feat(betrieb): Angebot festschreiben, PDF ansehen, ersetzen; Eingang zeigt Angebotsstand`

---

### Task 9: Abschluss

**Files:**
- Modify:
  - `apps/betrieb/README.md`: Rechner, Bruttopreise, Ablauf Kunde → Objekt → Entwurf → Festschreiben, Testdaten in Haben aufräumen
  - `tectovia/FORK-AENDERUNGEN.md`, falls nötig
  - Spec nur prüfen: Abschnitte 4, 5, 6.2, 10 und 12 wurden am 09.12.2026 schon an die Entscheidungen angepasst; Abweichungen aus der Umsetzung nachtragen
- [ ] **Step 1:** Doku anpassen.
- [ ] **Step 2:** `TEST apps/betrieb`, `B bun run lint`, `B bun run typecheck`, `B bun run test` (nur die bekannten Umgebungsfehler erlaubt).
- [ ] **Step 3: Commit** `docs(betrieb): Kalkulation und Angebot in README und Spec`
