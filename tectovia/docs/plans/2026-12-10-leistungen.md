# Leistungen selbst anlegen (Plan 2 von 3) – Bauplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Der Inhaber legt Leistungen, ihre Arten (mit Einheit, Preis und Material) und Unterleistungen selbst in den
Einstellungen an. Betrieb legt dazu die Haben-Artikel an, trennt Arbeit und Material für § 35a und gibt Unterleistungen in Haben
als nummerierte Gruppe aus.

**Architecture:**
- Jede Leistung rechnet künftig über Arten (`leistung_typ`). Die Einheiten-Sonderfälle („menge“) verschwinden per Migration.
- `leistung` bekommt `haupt_leistung_id`, `start_art`, `gruppen_name`.
- `leistung_typ` bekommt mehr Einheiten und `material_cent`.
- Die Schlüssel der fünf festen Leistungen bleiben, weil Anfrageformular und Foto-Seite sie nutzen.
- `LeistungSchluessel` wird zu `string`, die Kundenseite behält eine eigene feste Liste.
- Ein Fork-Endpunkt in Haben setzt die gegliederte Nummerierung.

**Tech Stack:** wie bisher (TanStack Start/Router, React 19, Drizzle, Zod 4, Vitest). Keine neuen Pakete.

**Spec:** `tectovia/docs/specs/2026-12-10-angebotsblatt-design.md` §7 (Entscheidungen zu Plan 2), dazu §3–§5 für das
Angebotsblatt. Katalog mit Preisen: `tectovia/docs/katalog-2026-12.md`.

## Global Constraints

- Repo `/home/niels/Projects/haben`, Branch `tectovia/leistungen` von `main`. Abkürzungen:
  - `B` = `docker compose run --rm -u bun -e TEST_DATABASE_URL=postgres://haben:haben@db:5432/haben_test app`
  - `TEST` = `B bun --bun vitest run`
  - `MIGRATE` = `docker compose run --rm -u bun -e BETRIEB_MIGRATION_DATABASE_URL=postgres://haben:haben@db:5432/betrieb app bun run --cwd apps/betrieb db:migrate`
- **Was geändert werden darf:**
  - Geändert werden `apps/betrieb/**` und `tectovia/**`.
  - In Haben nur `apps/web/src/server/modules/api/tectovia-angebote.ts` (+ Test) und die schon eingetragenen Fork-Stellen; jede
    Haben-Änderung in `tectovia/FORK-AENDERUNGEN.md`.
  - Fremde, nicht eingecheckte Dateien nie stagen. Kein `git stash`.
  - Der Worktree `/home/niels/Projects/haben-phase-6` gehört einem anderen Agenten: nie anfassen.
- **Nicht anfassen:**
  - Anlage, Versand und Annahme (Phase 6).
  - Den Satz „Die genaue Aufstellung … in der Anlage“.
  - `lib/angebot-texte.ts` bleibt, wie es ist.
- **Dev-DB:** Niemals `docker compose down -v`. Vor der Migration
  `docker compose exec db pg_dump -U haben betrieb > /tmp/betrieb-vor-leistungen.sql`. Echte Angebote dürfen sich durch die
  Migration im Preis nicht ändern.
- **Geld:** Geld in Cent brutto, Prozente in Basispunkten, Mengen in Zehnteln. Summe der Haben-Zeilen = Festpreis = Summe in
  Betrieb, auf den Cent.
- **Wortlaut:**
  - „+ Leistung“, „+ Art“, „Material je Einheit“, „Hauptleistung“, „Name in der Gruppe“ (Vorgabe „Reinigung“).
  - Materialzeile: „Material: <Art-Namen, mit Komma>“.
  - Haben-Artikelnummern „L-<KÜRZEL>“ und „L-MAT“.
- **Oberfläche:** wie Haben und das Angebotsblatt. Ruhig, keine Kästen in Kästen, lange Namen umbrechen. Desktop 1280/1568 hell
  und dunkel. Der Inhaber will keine Fachfragen; Entscheidungen im Code begründen.
- Server Functions nur mit `inhaberMiddleware` + `fehlerMiddleware`, Zod, deutsche Meldungen.
- **Vor jedem Commit:** `TEST apps/betrieb --maxWorkers=2`, Lint (`docker compose run --rm -u bun app bun run lint`),
  `B bun run typecheck`. Bei Haben-Änderung zusätzlich `TEST apps/web/src/server/modules/api/tectovia-angebote.test.ts`.
- Commits enden mit `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Nichts pushen.

## Review Focus

1. **Migration der Einheiten:** Ein bestehendes Angebot mit Solar 24 Module (art „menge“) rechnet nach der Migration denselben
   Festpreis. Die Position zeigt auf die neue Art „Solarmodul“. Test in Task 1.
2. **Material größer als der Preis oder Material bei Pauschale:** Material wird auf den Preis gedeckelt, der Arbeitsanteil wird
   nie negativ. Bei Mindestpreis bleibt Material gleich, die Differenz geht in die Arbeit. Test in Task 3.
3. **Leistung löschen, die in einem Angebot steckt:** wird abgelehnt mit „Diese Leistung steckt in einem Angebot. Du kannst sie
   ausblenden.“. Ausblenden versteckt sie in den Bausteinen, bestehende Angebote bleiben unverändert. Test in Task 2.
4. **Unterleistung ohne Hauptleistung im Angebot:** Steht nur „Fugen füllen“ im Angebot, ist es eine normale Position ohne Gruppe
   und ohne Gliederung in Haben. Test in Task 4.
5. **Haben nicht erreichbar beim Anlegen einer Leistung:** Die Leistung wird trotzdem angelegt, ohne Artikel. Es erscheint der
   Hinweis „Haben-Artikel konnte nicht angelegt werden – später unter Haben-Artikel wählen oder neu anlegen.“ Der Knopf „Artikel
   in Haben anlegen“ holt es nach. Test in Task 5.

---

### Task 1: Datenmodell – Arten für jede Leistung, Material, Hauptleistung

**Files:**
- Modify: `apps/betrieb/src/server/db/schema.ts` (`leistung`: + `hauptLeistungId uuid null references leistung(id)`,
  `startArt text not null default 'geschoss'`, `gruppenName text not null default 'Reinigung'`; `leistung_typ`:
  `einheit` erweitert auf `stueck|m2|meter|pauschale`, + `materialCent int not null default 0` mit Check
  `material_cent >= 0`)
- Create: `apps/betrieb/drizzle/0025_leistungen_selbst.sql` (Nummer = nächste freie; erzeugen mit `db:generate`, Datenteil von
  Hand)
- Modify: `apps/betrieb/src/lib/katalog.ts` (`LeistungSchluessel = string`; neu `KUNDEN_LEISTUNGEN` = die fünf festen Schlüssel
  samt `kurz`, für Formular, Foto-Seite und Eingang; `leistungenKurz` liest weiter daraus mit Rückfall auf den Namen)
- Modify: `apps/betrieb/src/lib/kalkulation.ts` (`Regeln.leistung.eingabeEinheit` entfällt im Rechnen, `Regeln.typen[].einheit`
  erweitert, + `materialCent`)
- Test: `apps/betrieb/src/server/angebote/leistungen-migration.test.ts`

**Interfaces:**
- Produces:
  - Jede Leistung hat mindestens eine Art.
  - Positionen zeigen nie mehr auf „menge“.
  - `TypEinheit = "stueck" | "m2" | "meter" | "pauschale"`.
  - `startArt: BereichArt`.
  - `KUNDEN_LEISTUNGEN`.

- [ ] **Step 1:** Dev-DB sichern (Befehl aus den Global Constraints).
- [ ] **Step 2: Failing test** (`betriebTestDb` mit `migrieren({ bis })` wie in `angebotsblatt-migration.test.ts`). Vor 0025
  wird ein Angebot angelegt:
  - Solar 24 (art „menge“), Stein 50, Dachrinne 32, Wintergarten 10.
  - Preise: Solar 500, Stein 700, Dachrinne 500 (`grundpreis_cent`).

  Erwartet nach 0025:
  - je Leistung genau eine Art: Solar „Solarmodul“/stueck/500, Stein „Fläche“/m2/700, Dachrinne „Dachrinne“/meter/500,
    Wintergarten „Glasfläche“/m2/Preis.
  - Positionen zeigen auf diese Arten.
  - `eingabe_einheit` = „typen“ für alle.
  - `start_art`: solar/dachrinne „dach“, stein „aussen“, wintergarten „wintergarten“, fenster „geschoss“.
  - Festpreise gleich (`neuRechnen`).
- [ ] **Step 3:** FAIL prüfen.
- [ ] **Step 4: Schema, Migration, Typen umsetzen.**
  - `rechnen.ts` `artDaten`, `umfang.ts` (`artText`, `mengeTitel`), `bausteine.ts` und `vorbelegung.ts` `mengenFuer` rechnen
    nur noch über Arten.
  - `MENGE_NAME` und `FLAECHE_NAME` entfallen.
  - `mengenFuer` ordnet Kunden-Angaben der ersten Art zu (`<schluessel>.<typ>` für Fenster wie bisher, sonst die erste Art).
  - `startBereich` liest `startArt` aus den Regeln statt aus einer festen Tabelle.
  - `eingabe.ts` `bausteinEingabe.leistung` wird `z.string().min(1)`.
  - Kundenseite (`server/kunde/anfrage-eingang.ts`, `server/anfragen/anfragen.ts`, `AnfrageFormular.tsx`, `foto-schritte.ts`,
    `links.ts`) nutzt `KUNDEN_LEISTUNGEN`.
- [ ] **Step 5:** PASS, dann `MIGRATE`. Prüfen: `select count(*) from innen.angebot_position where art='menge'` = 0; die Seite
  „test“ zeigt denselben Preis wie vorher.
- [ ] **Step 6: Commit** `feat(betrieb): Arten für jede Leistung, Material und Hauptleistung im Datenmodell`

### Task 2: Einstellungen – Leistungen und Arten anlegen, ändern, ordnen, ausblenden, löschen

**Files:**
- Modify: `apps/betrieb/src/server/einstellungen/leistungen.ts`, `schema.ts` (Zod), `server/functions/einstellungen.ts`
- Modify: `apps/betrieb/src/components/einstellungen/*` (`LeistungenTabelle`, `LeistungKopf`, `TypenKarte` für alle Leistungen,
  Formularfelder)
- Modify: `apps/betrieb/src/routes/_innen/einstellungen/leistungen.$schluessel.tsx`
- Test: `apps/betrieb/src/server/einstellungen/leistungen.test.ts`

**Interfaces:**
- Produces, jeweils mit `…Fn`:
  - `leistungAnlegen(db, { name, startArt, hauptLeistungId?: string | null }): Promise<{ schluessel: string; id: string }>`.
    Der Schlüssel ist der Name in Kleinbuchstaben, Umlaute umgeschrieben, Nicht-Buchstaben zu „-“, eindeutig gemacht mit „-2“.
    Der Leistung wird eine Art mit dem Leistungsnamen, Einheit „stueck“ und Preis 0 angelegt.
  - `leistungAendern(db, schluessel, { name?, startArt?, hauptLeistungId?, gruppenName?, …bestehende Felder })`. Eine
    Hauptleistung darf selbst keine Hauptleistung haben (nur eine Ebene) und nicht sie selbst sein.
  - `leistungVerschieben(db, schluessel, richtung: -1 | 1)`
  - `leistungLoeschen(db, schluessel)` lehnt ab, wenn Kalkulation, Bereich oder Position sie nutzt. Meldung wie Review Focus 3.
  - `typAnlegen(db, leistungSchluessel, { name, einheit, preisCent, materialCent, minutenJe10Einheiten })` mit Schlüssel aus
    dem Namen.
  - `typAendern(db, id, { name?, einheit?, preisCent?, materialCent?, minutenJe10Einheiten?, aktiv? })`. Ein Wechsel der
    Einheit ist nur erlaubt, solange keine Position die Art nutzt.
  - `typVerschieben(db, id, richtung)`
  - `typLoeschen(db, id)`: nur ohne Positionen und nicht die letzte Art.
  - Zod: `materialCent <= preisCent` mit Meldung „Material darf nicht mehr kosten als der Preis.“

- [ ] **Step 1: Failing tests:**
  - „Fugen füllen“ anlegen ergibt den Schlüssel `fugen-fuellen` mit einer Art.
  - Doppelter Name ergibt `-2`.
  - Hauptleistung auf sich selbst wird abgelehnt.
  - Zwei Ebenen werden abgelehnt.
  - Löschen in einem Angebot wird mit der Meldung aus Review Focus 3 abgelehnt.
  - Ausblenden blendet die Leistung aus den Bausteinen aus (`bausteine()` ohne sie).
  - Art anlegen, umbenennen, Einheitswechsel bei genutzter Art wird abgelehnt.
  - Letzte Art löschen wird abgelehnt.
  - Material größer als Preis wird abgelehnt.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3: Server und Oberfläche umsetzen – neue Seite „Stammdaten“ wie bei Plancraft (Wunsch des Inhabers 10.12.2026).**
  - **Navigation:** Eigener Punkt „Stammdaten“ in der linken Navigation von Betrieb, zwischen Plantafel und Einstellungen.
    Route `/stammdaten`. Einstellungen › Leistungen verweist mit einem Satz und Link dorthin; die alte Detailroute
    `einstellungen/leistungen.$schluessel` leitet auf `/stammdaten?leistung=<schluessel>` um.
  - **Aufbau am Desktop, drei Teile:**
    - Links die Liste der Leistungen (wie die Ordner bei Plancraft): Name, Anzahl Arten, Unterleistungen eingerückt unter ihrer
      Hauptleistung, ausgeblendete grau. Oben „Alle Leistungen“, unten „+ Leistung“.
    - Mitte die Arten der gewählten Leistung als Tabelle: Name, Einheit, Preis, Material, Arbeit (= Preis − Material), Minuten
      je 10. Darüber die Suche „Suche in <Leistung> …“ und Reiter „Arten“ und „Zuschläge“ (Zuschläge wie die bisherige
      Zuschlags-Karte). „+ Art“ über der Tabelle.
  - **Drawer von rechts:**
    - Klick auf eine Art öffnet einen Drawer von rechts, etwa 560 px breit, mit Schatten. Der Hintergrund bleibt sichtbar und
      wird leicht abgedunkelt.
    - Bewegung: `translateX(100%)` → 0, 240 ms `cubic-bezier(0.32, 0.72, 0, 1)`. Schließen schneller, 180 ms. Esc, Klick auf
      den Hintergrund und × schließen. Der Fokus bleibt im Drawer und geht beim Schließen zurück. Bei `prefers-reduced-motion`
      gibt es keine Bewegung.
    - Inhalt „Art bearbeiten“: Name, Einheit, Preis je Einheit, Material je Einheit, darunter „Arbeit je Einheit“ (berechnet,
      nur lesen), Minuten je 10 Einheiten, aktiv.
    - Unten links „Löschen“ (rot, deaktiviert mit Grund), rechts „Abbrechen“ und „Speichern“.
    - Derselbe Drawer bearbeitet über „Leistung bearbeiten“ (⋮ an der Leistung) die Leistung selbst: Name, Startbereich,
      Hauptleistung, Name in der Gruppe, Mindestpreis, Rüstzeit, Erinnerung, Haben-Artikel (Auswahl + „Artikel in Haben
      anlegen“), aktiv, unten „Leistung löschen“.
    - „+ Leistung“ und „+ Art“ öffnen den Drawer leer.
  - **Handy (< 900 px):** Liste der Leistungen oben als Auswahl, darunter die Arten. Der Drawer füllt die volle Breite.
  - Die Adresse merkt sich Leistung, Reiter und offene Art (`?leistung=…&reiter=…&art=…`), damit Zurück im Browser funktioniert.
- [ ] **Step 4:** PASS, Typecheck, Lint. Im Browser prüft der Controller.
- [ ] **Step 5: Commit** `feat(betrieb): Leistungen und Arten in den Einstellungen anlegen, ordnen und löschen`

### Task 3: Rechnen und Haben-Zeilen – Arbeit und Material

**Files:**
- Modify: `apps/betrieb/src/lib/rechner/rechnen.ts` (+ Materialsumme je Leistung), `lib/rechner/typen.ts`
  (`LeistungErgebnis.materialCent`)
- Modify: `apps/betrieb/src/lib/angebot-zeilen.ts`, `lib/rechner/vorschau.ts`, `components/angebot-blatt/PositionenTabelle.tsx`
- Modify: `apps/betrieb/src/server/haben/client.ts` (`HabenZeile` + `heading?`, `subtotalAfter?`)
- Test: `lib/rechner/rechnen.test.ts`, `lib/angebot-zeilen.test.ts`, `lib/rechner/vorschau.test.ts`

**Interfaces:**
- Produces:
  - `materialVon(regeln: Regeln, positionen: Pick<Position,"art"|"mengeZehntel">[]): number`. Das ist die Summe
    `menge × materialCent` je Art, kaufmännisch gerundet, gedeckelt auf den Festpreis.
  - `angebotZeilen` gibt bei `materialCent > 0` zwei Zeilen aus:
    - Arbeit: `unitPrice = wirksam − material`, `arbeitskosten` aus dem Artikel.
    - Material: `description = "Material: " + Art-Namen mit Material (Komma)`, `unitPrice = material`, `arbeitskosten: false`,
      Steuersatz wie die Leistung.

- [ ] **Step 1: Failing tests:**
  - Polymersand 50 m² zu 1400 mit Material 500: Festpreis 70000, Arbeit 45000, Material 25000; die Summe der Zeilen ist gleich.
  - Mindestpreis 4900 bei 2 m² (Preis 2800, Material 1000): Arbeit 3900, Material 1000.
  - Material größer als Preis wird gedeckelt.
  - Ohne Material eine Zeile wie bisher.
  - § 35a-Satz im Blatt nennt nur die Arbeit.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Umsetzen. Im Blatt erscheint die Materialzeile als eigene Zeile unter der Leistung, mit „Material: …“ und
  eigenem Betrag; sie kommt aus `vorschau`.
- [ ] **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat(betrieb): Material je Art, Arbeit und Material getrennt für § 35a`

### Task 4: Unterleistungen im Blatt und als Gruppe in Haben (mit Fork-Endpunkt)

**Files:**
- Modify (Haben-Fork): `apps/web/src/server/modules/api/tectovia-angebote.ts` (+ Route), `tectovia-angebote.test.ts`,
  `tectovia-vertrag.test.ts`, `tectovia/FORK-AENDERUNGEN.md`
- Modify: `apps/betrieb/haben-api/*` (mit `haben:typen` neu erzeugen), `apps/betrieb/src/server/haben/client.ts`
  (+ `angebote.gliederung(id, gegliedert)`)
- Modify: `apps/betrieb/src/lib/angebot-zeilen.ts` (Gruppen), `server/angebote/entwurf.ts` (Gliederung setzen),
  `server/angebote/stand.ts`/`lib/rechner/vorschau.ts` (Gruppen-Nummern im Blatt), `components/angebot-blatt/PositionenTabelle.tsx`
- Test: `lib/angebot-zeilen.test.ts`, `server/angebote/entwurf.test.ts`, `apps/web/.../tectovia-angebote.test.ts`

**Interfaces:**
- Haben:
  - `PUT /angebote/{id}/gliederung`, Body `{ gegliedert: boolean }`, Recht `angebote:entwuerfe`.
  - Nur Entwürfe mit `externalSource === "betrieb"`; sonst 409 mit deutscher Meldung, wie die anderen Tectovia-Routen.
  - Antwort wie `GET /angebote/{id}`.
  - Umsetzung: `getQuote` → `quoteDraftInputOf` → `updateQuoteDraft(actor, id, { ...input, groupedNumbering })`.
- Betrieb:
  - `angebotZeilen` setzt bei einer Gruppe (Hauptleistung mit mindestens einer Unterleistung im Angebot):
    - `heading` = Hauptleistungsname auf der ersten Zeile der Gruppe,
    - Hauptleistung als erste Zeile mit `description` = `gruppenName` + Menge,
    - Unterleistungen (samt Materialzeilen) danach,
    - `subtotalAfter: true` auf der letzten Zeile der Gruppe.
  - Die Reihenfolge in Betrieb: Unterleistungen werden direkt unter ihre Hauptleistung gerückt (beim Hinzufügen und beim
    Verschieben der Hauptleistung mit).
  - `entwurfInHaben` ruft danach `gliederung(id, hatGruppe)`.

- [ ] **Step 1: Failing tests:**
  - Haben: PUT setzt `grouped_numbering` true/false. Ein fremder Entwurf ergibt 409. Ohne Recht 403. Ein Eintrag in der
    OpenAPI-Liste.
  - Betrieb: Stein + Fugen + Imprägnierung ergibt Zeilen [heading „Steinreinigung“ an „Reinigung, 95 m²“, „Fugen füllen …“,
    „Imprägnierung …“ mit `subtotalAfter`], danach die Anfahrt ohne heading.
  - Nur Fugen ohne Stein: keine Gruppe, `gliederung(false)` (Review Focus 4).
  - Blatt-Nummern 2., 2.1, 2.2, 2.3, 3.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Umsetzen, `haben:typen` neu erzeugen, `FORK-AENDERUNGEN.md` ergänzen (Datei, Änderung, Grund, Seit 2026-12-10).
- [ ] **Step 4:** PASS (Betrieb und Haben-Test).
- [ ] **Step 5: Commit** `feat: Unterleistungen als nummerierte Gruppe in Haben (Fork-Endpunkt Gliederung)`

### Task 5: Haben-Artikel automatisch anlegen

**Files:**
- Modify: `apps/betrieb/src/server/haben/client.ts` (`artikel.anlegen(eingabe)`), `apps/web/.../tectovia-vertrag.test.ts`
  (`BETRIEB_RECHTE` + `artikel:schreiben`), `apps/betrieb/README.md` (Token-Rechte)
- Modify: `apps/betrieb/src/server/einstellungen/leistungen.ts` (`leistungAnlegen` legt Artikel an), Einstellungs-Oberfläche
  (Knopf „Artikel in Haben anlegen“)
- Test: `apps/betrieb/src/server/einstellungen/leistungen.test.ts` (Haben gemockt mit `setHabenClientForTests`)

**Interfaces:**
- Produces:
  - `habenArtikelAnlegen(db, schluessel): Promise<{ id: string } | { fehler: string }>` legt
    `{ number: "L-" + KÜRZEL, description: name, detail: "", unit: "Psch.", unitPrice: 0, taxRate: 1900, priceIncludesTax: true,
    arbeitskosten: true }` an und verknüpft ihn. KÜRZEL sind die ersten zwei Buchstaben jedes Wortes in Großbuchstaben, max. 6,
    eindeutig gemacht mit Ziffer.
  - `materialArtikel(db)` sucht in Haben „L-MAT“ oder legt ihn an (`arbeitskosten: false`). Seine ID merkt sich die
    Einstellung `materialArtikelId` (neue Spalte in `planung` oder eigene Zeile; die einfachste vorhandene Einstellungstabelle
    nutzen).

- [ ] **Step 1: Failing tests:**
  - Anlegen mit erreichbarem Haben verknüpft den Artikel.
  - Haben-Fehler: Leistung angelegt, ohne Artikel, Hinweis wie Review Focus 5.
  - „Artikel in Haben anlegen“ holt es nach.
  - Material-Artikel wird nur einmal angelegt.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Umsetzen. Fehlt der Haben-Token das Recht, erscheint der Hinweis „Dem Haben-Token fehlt das Recht
  artikel:schreiben“.
- [ ] **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat(betrieb): Haben-Artikel für neue Leistungen und Material automatisch anlegen`

### Task 6: Bausteine und Rechner für beliebige Leistungen

**Files:**
- Modify: `apps/betrieb/src/components/rechner/Bausteine.tsx`, `lib/rechner/bausteine.ts`,
  `components/angebot-blatt/use-bausteine.ts`, `lib/rechner/ansicht.ts` (`VORSCHLAEGE`: Vorschläge je `startArt` statt je
  Schlüssel), `components/rechner/PositionZeile.tsx` (Einheit Meter/Pauschale)
- Test: `lib/rechner/bausteine.test.ts`, `lib/rechner/ansicht.test.ts`

**Interfaces:**
- Consumes: Arten aus Task 1, Hauptleistung aus Task 1.
- Produces:
  - Bausteine gruppieren Unterleistungen unter ihre Hauptleistung (Zwischentitel wie im Entwurf).
  - Eine Kachel je aktive Art mit Preis und Einheit („€ / Stück“, „€ / m²“, „€ / m“, „€ pauschal“).
  - `bereichVorschlaege(startArt, vorhanden)`: geschoss → Geschossnamen + Keller/Garage/Wintergarten; dach → Süddach, Norddach,
    Ostdach, Westdach, Garage, Carport; aussen → Hof, Einfahrt, Terrasse, Weg ums Haus, Treppe, Garagenzufahrt;
    wintergarten → Wintergarten, Terrassendach, Vordach.

- [ ] **Step 1: Failing tests:**
  - Fugen füllen unter Steinreinigung gruppiert.
  - Ausgeblendete Art ohne Kachel.
  - Vorschläge je `startArt`.
  - Kachel „Fallrohr spülen“ (Stück) in Dachrinne.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Umsetzen. Antippen einer Unterleistungs-Kachel legt die Leistung direkt unter ihrer Hauptleistung an.
- [ ] **Step 4:** PASS. Der Controller prüft im Browser.
- [ ] **Step 5: Commit** `feat(betrieb): Bausteine für selbst angelegte Leistungen und Unterleistungen`

### Task 7: Katalog-Nachtrag und Abschluss

**Files:**
- Create: `tectovia/docs/plans/2026-12-10-leistungen-offen.md`
- Modify: `tectovia/docs/katalog-2026-12.md`, `apps/betrieb/README.md`

- [ ] **Step 1: Daten über die neuen Einstellungs-Funktionen anlegen** (Controller, angemeldet im Browser oder per Server
  Function):
  - Unter Steinreinigung: „Fugen füllen“ mit den Arten Fugensand 600 (Material 150), Polymersand 1400 (Material 500),
    Fugenmörtel Harz 2400 (Material 1000), alle m²; Mindestpreis 4900.
  - Unter Steinreinigung: „Imprägnierung“ mit der Art Imprägnierung 800 (Material 200), m²; Mindestpreis 4900.
  - Bei Dachrinnenreinigung die zweite Art „Fallrohr spülen“, Stück 1500, Material 0.
  - Haben-Artikel anlegen lassen. Material-Anteile laut Katalog-Dokument begründen (Materialpreise aus dem Netz, im Dokument
    vermerken).
- [ ] **Step 2: Gesamtprüfung** mit einer eigenen Testanfrage (danach löschen):
  - Stein + Fugen + Imprägnierung im Blatt als 2. / 2.1–2.3.
  - Materialzeilen; § 35a-Satz nur mit Arbeit.
  - Echtes PDF aus Haben zeigt die Gruppe, falls ein Test-Kontakt in Haben nötig ist: anlegen und danach löschen.
  - Anfahrt danach wieder oben.
- [ ] **Step 3:** Offen-Datei und README, Katalog-Dokument nachtragen.
- [ ] **Step 4: Commit** `docs(betrieb): Leistungen selbst anlegen – Katalog, offene Punkte, README`
