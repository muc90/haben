# Plantafel – Bauplan (Phase 5)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Der Inhaber plant seine Wochen auf einer Plantafel nach Blöcken mit berechneten Uhrzeiten, Fahrzeiten, freier Zeit, Wetter und „in der Nähe“; dazu Besichtigungen, Blockiert, Mittagspause, Abwesenheit, Feiertage und Regentage. Eine reine Funktion liefert die für Kunden freien Blöcke (Nutzung in Phase 6).

**Architecture:** Ein reiner Planungskern (`src/lib/plan/`) berechnet aus den Einträgen eines Tages die Uhrzeiten, Fahrten, freie Zeit und Blockstatus; Browser (Vorschau beim Ziehen) und Server nutzen ihn. Daten in neuen Tabellen (`schema-plan.ts`). Orte und Fahrzeiten über openrouteservice mit Zwischenspeicher und Ausweichrechnung, Wetter über Bright Sky im Hintergrund. Oberfläche nach dem abgenommenen Entwurf, Details im Base-UI-Drawer.

**Tech Stack:** wie bisher; neu: `@base-ui/react` (Drawer). Ziehen mit HTML5 wie im Rechner.

**Spec:** `/home/niels/Projects/haben/tectovia/docs/specs/2026-12-09-plantafel-design.md` (verbindlich, inkl. Abschnitt 11). Vorlage für Aussehen und Bedienung: `/home/niels/Projects/haben/tectovia/docs/entwuerfe/phase-5-plantafel.html` (vom Inhaber abgenommen; Maße, Farben `--t-*`, Texte, Zustände daraus übernehmen). Übergeordnet: `tectovia/docs/specs/2026-12-08-betrieb-v1-design.md`.

## Global Constraints

- Repo `/home/niels/Projects/haben`, Branch `tectovia/phase-5`. Abkürzungen:
  - `B` = `docker compose run --rm -u bun -e TEST_DATABASE_URL=postgres://haben:haben@db:5432/haben_test app`
  - `TEST` = `B bun --bun vitest run`
  - `MIGRATE` = `docker compose run --rm -u bun -e BETRIEB_MIGRATION_DATABASE_URL=postgres://haben:haben@db:5432/betrieb app bun run --cwd apps/betrieb db:migrate`
- Geändert werden nur `apps/betrieb/**` und `tectovia/**`. Haben bleibt unverändert.
- Fremde, nicht eingecheckte Dateien (`tectovia/docs/specs/2026-12-08-betrieb-v1-design.md`, `tectovia/docs/plans/2026-12-09-einstieg-website.md`) nie bearbeiten oder stagen; kein `git stash`.
- **Niemals `docker compose down -v`.** Die Dev-DB `betrieb` hat echte Daten des Inhabers; Testdaten danach löschen, geänderte Einstellungen zurücksetzen.
- `schema.ts` ist voll (400 Zeilen): neue Tabellen in `src/server/db/schema-plan.ts`, aus `schema.ts` re-exportiert und in `drizzle.config.ts` eingetragen.
- Zeiten: Datum (`date`) + Block (`vormittag|nachmittag`) + Minuten ab Mitternacht, Zeitzone Europe/Berlin; Dauern in ganzen Minuten; Anzeige auf 5 Min. gerundet. Entfernungen in Metern, Fahrzeiten in Sekunden gespeichert, in Minuten angezeigt.
- Jede Änderung an Planeinträgen läuft in einer Transaktion und sperrt die betroffenen Tage (`tagSperren(tx, datum)` auf `tagstatus`, FOR UPDATE, Zeile wird bei Bedarf angelegt); bei Verschieben zwischen Tagen beide Tage in Datumsreihenfolge.
- Server Functions nur mit `inhaberMiddleware` + `fehlerMiddleware`, Zod an der Grenze, deutsche Meldungen (`EingabeFehler`).
- Externe Dienste nur auf dem Server; Schlüssel aus der Umgebung (`ORS_API_KEY`, optional). Ausfall eines Dienstes bricht keine Seite.
- Innenteil wie Haben (DESIGN.md), keine Toasts, „du“; Desktop 1280 **und** 1568, Handy 390, hell **und** dunkel prüfen. Dateien ≤ 400 Zeilen, Funktionen ≤ ~80 Zeilen.
- Prüfungen vor jedem Commit: `TEST apps/betrieb --maxWorkers=2`, `docker compose run --rm -u bun app bun run lint` (Exit 0), `B bun run typecheck`. Startet der Dev-Server neue Dateien nicht: `docker compose restart betrieb-innen`.
- Commits enden mit `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Nichts pushen.

## Review Focus

1. **Datum und Zeitumstellung:** Tage über die Umstellung (29.03./25.10.), Wochenanfang Montag, „heute“ in Europe/Berlin auch nach 23 Uhr UTC → richtiges Datum und richtige Uhrzeiten. Test in Task 2.
2. **Feiertage Bayern:** Ostern-abhängige Tage für mehrere Jahre (2026, 2027, 2030) und Mariä Himmelfahrt/Allerheiligen/Heilige Drei Könige korrekt. Test in Task 2.
3. **Gleichzeitige Änderungen:** Zwei Tabs verschieben gleichzeitig in denselben Block → keine verlorene Reihenfolge, keine doppelte Reihenfolgennummer. Test in Task 5.
4. **Dienst weg:** Ohne `ORS_API_KEY` oder bei Fehler → Fahrzeiten aus Luftlinie, sichtbar „geschätzt“; Bright Sky weg → kein Wetter, Tafel lädt. Test in Task 3 und 4.
5. **Grenzfälle der Zeitrechnung:** Einsatz über den ganzen Tag um die Mittagspause herum, geteilter Einsatz, Überbuchung, Mittagspause im Block, Modus Ankunft/Abfahrt, Nachmittag nicht vor Nachmittagsstart. Test in Task 2.

---

### Task 1: Datenmodell und Einstellungen „Planung“

**Files:**
- Create: `src/server/db/schema-plan.ts`, `src/server/einstellungen/planung.ts` + Test, `src/components/einstellungen/PlanungKarte.tsx`
- Modify: `schema.ts` (Re-Export), `drizzle.config.ts`, `drizzle/0020_*.sql` (erzeugt), `src/server/db/rechte.test.ts`, `src/server/functions/einstellungen.ts`, Einstellungsbereiche/Navigation wie bei „Höhe“

**Interfaces:**
- Produces (Schema `innen`):
  - `planung` (eine Zeile, id=1): `vormittag_ab int` (480), `nachmittag_ab int` (780), `block_minuten int` (240), `abbau_minuten int` (20), `puffer_minuten int` (30), `zeit_gilt_fuer text check (ankunft|abfahrt)` ('ankunft'), `mittag_an bool` (true), `mittag_ab int` (720), `mittag_minuten int` (60), `besichtigung_minuten int` (30); Checks 0…1440 bzw. sinnvolle Grenzen.
  - `auftrag`: `id uuid`, `angebot_id uuid not null unique` (FK `angebot`), `anfrage_id` (FK), `objekt_id` (FK), `dauer_minuten int not null` (aus Kalkulation, ohne Abbau), `sofort_beginnen bool null`, `fruehestens date null`, `status text check (offen|eingeplant|erledigt|storniert)` ('offen'), `erstellt_am`.
  - `planeintrag`: `id`, `art text check (einsatz|besichtigung|blockiert|mittagspause)`, `datum date not null`, `block text check (vormittag|nachmittag) null`, `reihenfolge int`, `start_minuten int null` (nur blockiert/mittagspause; null = ganzer Tag bei blockiert), `dauer_minuten int not null`, `dauer_von_hand bool default false`, `ganzer_tag bool default false` (Einsatz über beide Blöcke), `auftrag_id` (FK, nur einsatz), `anfrage_id` (FK, nur besichtigung), `teil text null` (z. B. „1/2“ bei geteiltem Einsatz), `titel text null` (blockiert), `erstellt_am`, `geaendert_am`; Checks je Art; Index `(datum)`.
  - `abwesenheit`: `id`, `art check (urlaub|krank|sonstiges)`, `von date`, `bis date` (≥ von), `notiz`.
  - `tagstatus`: `datum date pk`, `faellt_aus bool default false`, `vormittag text check (auto|voll|offen)` ('auto'), `nachmittag` ebenso, `mittag_geloescht bool default false`.
  - `ort` (Zwischenspeicher): `schluessel text pk` (normalisierte Adresse), `lat`, `lon` (`double precision`), `genauigkeit check (adresse|ort)`, `quelle check (ors|schaetzung)`, `geprueft_am`.
  - `fahrt`: `von text`, `nach text` (Ort-Schlüssel), `meter int`, `sekunden int`, `quelle`, `geprueft_am`; pk `(von, nach)`.
  - `wetter`: `datum date pk`, `symbol text`, `regen_prozent int`, `wind_kmh int`, `abgerufen_am`.
- `planungLaden(db)`, `planungSpeichern(db, eingabe)`.
- Rolle `kunde`: kein Zugriff auf alle neuen Tabellen.
- Einstellungen-Karte „Planung“ mit allen Feldern (Zeiten als Uhrzeit-Felder), Desktop Raster, Handy untereinander.

- [ ] **Step 1: Tests** – Vorgaben; Grenzen (vormittag_ab ≥ 0, block 30…720, mittag in 0…1440); Checks je Art (`einsatz` ohne `auftrag_id` → Fehler; `blockiert` ohne `titel` → Fehler); `kunde` permission denied auf jede neue Tabelle.
- [ ] **Step 2–4:** FAIL, umsetzen, `MIGRATE`, PASS.
- [ ] **Step 5: Browser** 1280/1568/390: Einstellung ändern und zurücksetzen.
- [ ] **Step 6: Commit** `feat(betrieb): Datenmodell und Einstellungen der Plantafel`

---

### Task 2: Planungskern

**Files:** Create `src/lib/plan/{typen,datum,feiertage,tagesablauf,frei,naehe}.ts` mit Tests. Rein, keine Server-Importe.

**Interfaces:**
```ts
type Block = "vormittag" | "nachmittag";
type Planung = { vormittagAb: number; nachmittagAb: number; blockMinuten: number; abbauMinuten: number; pufferMinuten: number;
  zeitGiltFuer: "ankunft" | "abfahrt"; mittag: { an: boolean; ab: number; minuten: number } };
type Ort = { schluessel: string; lat: number; lon: number } | null;
type Eintrag = { id: string; art: "einsatz" | "besichtigung" | "blockiert" | "mittagspause"; block: Block | null;
  reihenfolge: number; startMinuten: number | null; dauerMinuten: number; ganzerTag: boolean; ort: Ort; titel?: string };
type Fahrt = { meter: number; sekunden: number; geschaetzt: boolean };
type Segment = { art: Eintrag["art"] | "fahrt" | "frei"; eintragId?: string; start: number; ende: number; block: Block | null;
  ueberBlockende?: number; fahrt?: Fahrt & { vonId: string | "start"; nachId: string } };
type TagStatus = { faelltAus: boolean; vormittag: "auto" | "voll" | "offen"; nachmittag: "auto" | "voll" | "offen"; mittagGeloescht: boolean };
type TagErgebnis = { datum: string; gesperrt: null | "feiertag" | "abwesenheit" | "ausfall" | "sonntag";
  segmente: Segment[]; frei: Record<Block, number>; status: Record<Block, "frei" | "voll" | "ueberbucht">; feiertagName?: string };
function tagesablauf(datum: string, eintraege: Eintrag[], planung: Planung, startort: Ort, status: TagStatus,
  fahrtZwischen: (von: Ort, nach: Ort) => Fahrt, gesperrt: TagErgebnis["gesperrt"]): TagErgebnis;
function feiertageBayern(jahr: number): { datum: string; name: string }[];
function wocheVon(datum: string): string[];   // Mo..So, Europe/Berlin
function heute(jetzt: Date): string;          // Europe/Berlin
function freieBloecke(tage: TagErgebnis[], dauerMinuten: number, ort: Ort, fahrtZwischen: …):
  { datum: string; block: Block }[];          // Regeln Spec §5 „Für Kunden“ (Samstag nur „offen“, Sonntag nie)
function luftlinieMeter(a: Ort, b: Ort): number;
function inDerNaehe(tag: TagErgebnis, ort: Ort, eintraege: Eintrag[], grenzeMinuten = 10): Block[]; // Luftlinie, 50 km/h × 1,3
function passtIn(tag: TagErgebnis, block: Block, dauerMinuten: number): boolean;
```
- Regeln aus Spec §5 und §11 (Ankunft/Abfahrt, Nachmittag nicht vor `nachmittagAb`, Abbau an jedem Einsatz/Besichtigung nicht an Blockiert/Mittagspause, Fahrt nur zwischen Einträgen mit Ort, Rückfahrt nicht, Mittagspause/Blockiert mit fester Startzeit liegen fest und die Reihenfolge-Einträge fließen darum herum, Einsatz `ganzerTag` beginnt im Vormittag und wird um die Mittagspause herum fortgesetzt, freie Zeit ≥ 15 Min. als Segment `frei`, Puffer je Block abgezogen, Blockstatus aus `TagStatus`).
- [ ] **Step 1: Tests** mit genauen Zahlen aus dem Entwurf: Mo 14.12. (Hofer 8:00–9:35, Rieder 9:50–10:20, 70 Min. frei; Bichler 13:00–15:50, 40 Min. frei) im Modus Ankunft, dieselben im Modus Abfahrt (8:05… / 65 Min., 13:19… / 21 Min.); Mittagspause auf 11:00 → Vormittag 40 Min. frei; Einsatz 6 Std. `ganzerTag` um die Pause; Überbuchung; Feiertage 2026/2027/2030; Zeitumstellung (Review Focus 1, 2, 5); `freieBloecke` mit Sa/So, voll/offen, Feiertag.
- [ ] **Step 2–4:** FAIL, umsetzen, PASS.
- [ ] **Step 5: Commit** `feat(betrieb): Planungskern für Tagesablauf, freie Blöcke und Feiertage`

---

### Task 3: Orte und Fahrzeiten

**Files:** Create `src/server/plan/{orte,ors}.ts` + Tests; Modify `src/server/env.ts` (`ORS_API_KEY` optional, nur innen), README-Abschnitt Umgebung.

**Interfaces:**
- `ortSchluessel({ strasse, plz, ort }): string` (normalisiert).
- `ortHolen(db, adresse): Promise<Ort>` – Zwischenspeicher, sonst ORS-Geokodierung (Adresse, sonst Ort), sonst `null`.
- `fahrtHolen(db, von: Ort, nach: Ort): Promise<Fahrt>` – Zwischenspeicher (30 Tage), sonst ORS Directions (driving-car), sonst Luftlinie × 1,3 bei 50 km/h mit `geschaetzt: true`.
- `fahrtenFuerTage(db, tage)`: holt alle benötigten Paare vorab (nur aufeinanderfolgende Orte und Start), parallel begrenzt (z. B. 4), Zeitlimit 8 s je Aufruf.
- Rechner: `kmVorschlag(db, angebotId)` → Fahrstrecke Startort → Objekt in km (gerundet), angezeigt unter dem km-Feld als „Vorschlag: 12 km · übernehmen“.
- [ ] **Step 1: Tests** mit Test-`fetch`: Geokodierung Adresse/Ort, Zwischenspeicher-Treffer ohne Aufruf, Fehler → Schätzung (Review Focus 4), kein Schlüssel → keine Aufrufe, Schlüssel nie in Meldungen.
- [ ] **Step 2–4:** FAIL, umsetzen, PASS.
- [ ] **Step 5: Commit** `feat(betrieb): Orte und Fahrzeiten über openrouteservice mit Schätzung`

---

### Task 4: Wetter

**Files:** Create `src/server/plan/wetter.ts` + Test; Modify `src/server/plugins/hintergrund.ts` (stündlich, nur innen).

- `wetterAbrufen(db, startort: Ort)`: Bright Sky `GET https://api.brightsky.dev/weather?lat=&lon=&date=&last_date=` (10 Tage), je Tag Symbol (häufigstes `icon` 8–17 Uhr), max. Regenwahrscheinlichkeit, max. Wind; speichert in `wetter`. Fehler → Protokoll, nichts löschen.
- `wetterFuer(db, tage): Record<datum, …>`.
- [ ] **Step 1: Tests** mit Test-`fetch` (Antwortbeispiel aus der Doku nachbauen): Tageswerte, Fehler lässt alte Werte stehen, kein Ort → kein Aufruf.
- [ ] **Step 2–4:** FAIL, umsetzen, PASS.
- [ ] **Step 5: Commit** `feat(betrieb): Wetterhinweise aus Bright Sky`

---

### Task 5: Server – Plan lesen und ändern

**Files:** Create `src/server/plan/{stand,eintraege,auftraege,sperre}.ts` + Tests, `src/server/functions/plan.ts`, `scripts/plan-testdaten.ts` (anlegen/loeschen).

**Interfaces:**
- `planStand(db, von: string, bis: string)`: Tage mit `TagErgebnis` (über Task 2, Fahrten über Task 3), Wetter, Abwesenheiten, Feiertage, Einträge mit Anzeige-Daten (Kunde, Ort, Leistungen kurz, Dauer-Aufteilung Aufbau/Putzen/Abbau aus der Kalkulation), `nochEinzuplanen` (Aufträge `offen` + Einsätze aus ausgefallenen Tagen) mit Wunschzeitraum aus der Anfrage, Besichtigungs-Kandidaten (Anfragen im Status „Besichtigung nötig“ ohne Termin), Planung.
- Mutationen (alle unter `tagSperren`, Review Focus 3): `einplanen(auftragId, datum, block, nachEintragId?)`, `verschieben(eintragId, datum, block, nachEintragId?)`, `reihenfolge(eintragId, richtung)`, `zurueck(eintragId)`, `teilen(eintragId, ersterTeilMinuten)`, `ganzerTag(eintragId, an)`, `dauerSetzen(eintragId, minuten|null)`, `besichtigungEintragen(anfrageId, datum, block)`, `blockiertEintragen(datum, startMinuten|null, dauer, titel)`, `mittagspause(datum, {startMinuten?, dauer?} | "loeschen" | "einfuegen")`, `durchTerminErsetzen(mittagEintragId, auftragId)`, `abwesenheitEintragen(von, bis, art)`, `abwesenheitLoeschen(id)`, `tagFaelltAus(datum, an)` (verschiebt Einsätze zurück, Hinweis-Flag für Phase 6), `blockStatus(datum, block, "auto"|"voll"|"offen")`, `eintragLoeschen(id)` (nicht für Einsätze).
- Mittagspause ab Werk: entsteht beim Lesen virtuell aus den Einstellungen, außer `mittag_geloescht` oder Sonntag/gesperrt; wird beim ersten Ändern als Eintrag gespeichert.
- Testdaten-Skript: legt aus festgeschriebenen bzw. Entwurfs-Test-Angeboten (`foto-testlink.ts`-Muster) Aufträge an und löscht sie wieder (Spec §11.3).
- [ ] **Step 1: Tests** je Mutation; gleichzeitig zweimal `verschieben` in denselben Block → Reihenfolge 1,2 ohne Lücke/Doppel; `tagFaelltAus`; gesperrte Tage lehnen ab; Mittagspause virtuell → gespeichert; Teilen; Kunde-Rolle kein Zugriff.
- [ ] **Step 2–4:** FAIL, umsetzen, PASS.
- [ ] **Step 5: Commit** `feat(betrieb): Plan lesen und ändern mit Tagsperre`

---

### Task 6: Plantafel Desktop – Woche

**Files:** Create Route `src/routes/_innen/plan.tsx` (Navigation „Plantafel“), `src/components/plan/{Plantafel,Zeitachse,TagSpalte,Eintrag,FreiKasten,FahrtKasten,NochEinzuplanen,Details,Menue,use-plan.ts}`, `src/styles/plan.css`; Modify `package.json` (`@base-ui/react`), Navigation.

**Verhalten:** exakt nach Entwurf, Ansicht „Woche“: Zeitachse 7–18 Uhr stehend, Tage als Spalten ohne Rahmen mit Kopfband (Wetter, „Heute“), Rechtecke mit 3 px Lücken/Ecken, Farben `--t-*` hell und dunkel, ein Rechteck je Einsatz, Fahrt grau mit Auto, freie Zeit gestrichelt, „passt“ grün mit Haken, Mittagspause weiß mit Tasse, Blockiert schraffiert mit Schloss; Klick wählt/abwählt (Abwählen um 250 ms verzögert, Doppelklick öffnet), Doppelklick/Alt+Enter/⋯ › Details öffnet den **Base-UI-Drawer** (`@base-ui/react/drawer`, rechts, 420 px; Handy Blatt von unten), Ziehen (Tafel, Reihenfolge, zurück), Markieren durch Ziehen über freie Bereiche, ⋯-Menüs (Eintrag, Tageskopf), „Verschieben nach …“ (14 Tage mit „passt“/„in der Nähe“), Bildlauf je Spalte, bei 1280 waagrecht. Jede Aktion ruft Task 5 und zeigt danach den Stand des Servers.
- [ ] **Step 1: Tests** (rein): Pixellage aus Minuten (Achse), Zustände der Auswahl (Klick/Doppelklick), Markier-Bereich → Datum/Block/Minuten.
- [ ] **Step 2–4:** FAIL, umsetzen, PASS.
- [ ] **Step 5: Browser** 1280/1568 hell und dunkel mit Testdaten (Skript aus Task 5): einplanen per Ziehen und Menü, Reihenfolge, Drawer, Markieren → Blockiert/Abwesenheit, Tag fällt aus, Mittagspause verschieben/löschen/einfügen, voll/offen. Testdaten löschen.
- [ ] **Step 6: Commit** `feat(betrieb): Plantafel Woche mit Zeitachse und Drawer`

---

### Task 7: 2 Wochen, Zeitleiste und Handy

**Files:** Create `src/components/plan/{ZweiWochen,Zeitleiste,TagesListe,Blatt}.tsx`; Modify `Plantafel.tsx`, `plan.css`.

- 2 Wochen: dichter, ohne Achse, Startzeiten auf den Karten, schmale Trennung Vormittag/Nachmittag, „noch … frei“ als Text.
- Zeitleiste: 6–8 Wochen, je Tag zwei Zellen mit Auslastung und Einträgen als kleine Marken, Klick → Woche.
- Handy (< 900 px): Tagesstreifen mit Wetter, Abschnitte Vormittag/Nachmittag mit ⋯, Karten „ca. von–bis“, Fahrt als Text, Mittagspause als Zeile, Tipp öffnet Blatt, „Noch einzuplanen“ als Blatt, „Eintragen“, kein Ziehen, feste Leiste mit `safe-area-inset-bottom`.
- [ ] **Step 1: Tests** (rein) für Auslastung der Zeitleiste und Tagesstreifen-Navigation.
- [ ] **Step 2–4:** FAIL, umsetzen, PASS.
- [ ] **Step 5: Browser** 1280/1568/390 hell und dunkel; Testdaten löschen.
- [ ] **Step 6: Commit** `feat(betrieb): Plantafel zwei Wochen, Zeitleiste und Tagesliste am Handy`

---

### Task 8: Anbindungen und Abschluss

**Files:** Modify Anfrage-Seite (Besichtigung „Einplanen“ → Plantafel mit Vorauswahl), Rechner (km-Vorschlag aus Task 3), `apps/betrieb/README.md`, `tectovia/docs/plans/2026-12-09-plantafel-offen.md` (neu: Abweichungen, Aufgaben für den Inhaber: `ORS_API_KEY` setzen, Zeiten der Leistungen und Planung in den Einstellungen prüfen), Plan v1 Phasentabelle (`tectovia/docs/plans/2026-12-08-betrieb-v1.md`: Phase 5 Plantafel, Phase 6 Versand/Annahme/Terminwahl).
- [ ] **Step 1:** Tests für die Anbindungen (Vorauswahl-Parameter, km-Vorschlag sichtbar nur mit Ort).
- [ ] **Step 2:** `TEST apps/betrieb --maxWorkers=2`, Lint, Typecheck, `B bun run test` (bekannte Umgebungsfehler außerhalb von Betrieb einzeln nachprüfen).
- [ ] **Step 3: Commit** `docs(betrieb): Plantafel in README, offene Punkte und Phasenplan`
