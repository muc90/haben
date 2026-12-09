# Rechner nach Geschossen, Anfrage-Seite und Angebotsvorschau – Bauplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Der Rechner arbeitet nach Bereichen (Geschosse mit Ebene, Dach, Außenflächen, Wintergarten, Keller) mit Positionen, Bausteinen und Zuschlägen je Position; die Anfrage-Seite wird ruhig; der Inhaber sieht beim Rechnen eine nachgebaute Angebotsvorschau und vor dem Festschreiben das echte PDF aus Haben.

**Architecture:** Ein neuer reiner Rechenkern (`src/lib/rechner/`) rechnet aus Bereichen und Positionen je Leistung einen Festpreis; Browser (live) und Server (verbindlich) nutzen ihn. Bereiche und Positionen liegen in zwei neuen Tabellen; die Kalkulation je Leistung bleibt als Ergebnis mit Regel-Schnappschuss, Festpreis und Handpreis. Angebotszeilen an Haben bleiben eine Zeile je Leistung. Eine Fork-Erweiterung `GET /api/v1/angebote/{id}/vorschau` liefert das PDF eines Entwurfs.

**Tech Stack:** wie Phase 4; Ziehen mit nativem HTML-Drag-and-Drop (keine neue Abhängigkeit), daneben immer Klick/Antippen und Tastatur.

**Spec:** `/home/niels/Projects/haben/tectovia/docs/specs/2026-12-09-rechner-umbau-design.md` (verbindlich, inkl. Abschnitt 11 „Klärungen“). Vorlage für Aussehen und Verhalten: `/home/niels/Projects/haben/tectovia/docs/entwuerfe/phase-4-rechner.html` (vom Inhaber abgenommen; Maße, Spaltenbreiten, Texte, Zustände daraus übernehmen). Übergeordnet: `tectovia/docs/specs/2026-12-08-betrieb-v1-design.md`, Phase-4-Plan `tectovia/docs/plans/2026-12-09-betrieb-phase-4.md` und `-offen.md`.

## Global Constraints

- Repo `/home/niels/Projects/haben`, Branch `tectovia/phase-4b`. Abkürzungen:
  - `B` = `docker compose run --rm -u bun -e TEST_DATABASE_URL=postgres://haben:haben@db:5432/haben_test app`
  - `TEST` = `B bun --bun vitest run`
  - `MIGRATE` = `docker compose run --rm -u bun -e BETRIEB_MIGRATION_DATABASE_URL=postgres://haben:haben@db:5432/betrieb app bun run --cwd apps/betrieb db:migrate`
- Geändert werden `apps/betrieb/**`, `tectovia/**` und **nur in Task 8** die Fork-Erweiterung in `apps/web/src/server/modules/api/` (eingetragen in `tectovia/FORK-AENDERUNGEN.md`). Sonst bleiben Haben-Dateien unverändert.
- Im Arbeitsbaum liegen fremde, nicht eingecheckte Änderungen (`tectovia/docs/specs/2026-12-08-betrieb-v1-design.md`, `tectovia/docs/plans/2026-12-09-einstieg-website.md`): nie bearbeiten, nie stagen. Nur eigene Dateien stagen.
- **Niemals `docker compose down -v`.** Dev-DB `betrieb` und Haben enthalten echte Daten des Inhabers; was ein Test im Browser ändert, wird zurückgesetzt. Nicht festschreiben. Keine neuen Haben-Kontakte (Testkontakt `05dfa234-dc94-4b7b-bb5c-26746d94fd97` nutzen).
- Geld in ganzen Cent, Prozente in Basispunkten, Mengen in Zehnteln; jeder Zwischenschritt kaufmännisch auf Cent gerundet; Preise brutto.
- Der Server rechnet immer selbst; vom Browser kommen nur Eingaben (Bereiche, Positionen, Zuschläge, Handpreise). Jede Änderung am Angebot läuft unter `entwurfSperren` und setzt `angebot.geaendert_am`.
- Innenteil wie Haben (DESIGN.md), keine Toasts, „du“. Jede Oberfläche wird für Desktop (1280 **und** 1568 px) und Handy (390 px, iframe-Methode) geprüft; Vorlage ist der Entwurf.
- Prüfungen vor jedem Commit: `TEST apps/betrieb` (`--maxWorkers=2`), `B bun run lint` (Exit 0), `B bun run typecheck`. Dateien ≤ 400 Zeilen (`schema.ts` ist voll: neue Tabellen in `src/server/db/schema-rechner.ts`, aus `schema.ts` re-exportiert, und in `drizzle.config.ts` eingetragen), Funktionen ≤ ~80 Zeilen.
- Commits enden mit `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Nichts pushen.

## Review Focus

1. **Zuschlag, den eine Leistung nicht kennt:** Verschmutzung auf ein Geschoss mit Fenstern und Solarmodulen, wenn nur Fenster den Zuschlag haben → Fenster bekommen ihn, Solar zeigt leere Zelle, kein Fehler. Test in Task 2 und Task 4.
2. **Höhe nie doppelt:** Höhe von Hand in einem Geschoss mit Ebenenhöhe zählt 0 €; wird die Ebenenhöhe an der Position abgeschaltet, gilt die Höhe von Hand. Ebene wechseln oder Position verschieben ändert die Höhe sofort. Test in Task 2.
3. **Gelöschte Einstellungen:** Ein Zuschlag oder Typ wird in den Einstellungen gelöscht, während ein Entwurf ihn nutzt → Entwurf bleibt bedienbar, Hinweis, nächste Speicherung bereinigt (wie Phase 4). Test in Task 4.
4. **Doppelklick und gleichzeitige Änderungen:** Zwei schnelle „+1“ auf denselben Baustein oder Ziehen während einer laufenden Speicherung → genau Menge +2, keine doppelte Position. Test in Task 4.
5. **Summe Betrieb = Haben:** Festpreise, Zusatzzeilen und Anfahrt in Vorschau, Summe und Haben-Zeilen stimmen auf den Cent überein; Anfahrt ist die letzte Zeile vor optionalen Positionen. Test in Task 5 und Task 7.

---

### Task 1: Einstellungen für Höhe und Favoriten

**Files:**
- Create: `src/server/db/schema-rechner.ts` (Tabellen dieses Plans), `src/server/einstellungen/hoehen.ts` + Test, `src/components/einstellungen/HoehenKarte.tsx`
- Modify: `src/server/db/schema.ts` (Re-Export), `drizzle.config.ts`, `drizzle/0017_*.sql` (erzeugt), `src/server/db/rechte.test.ts`, `src/server/functions/einstellungen.ts`, Einstellungsseite (Bereich „Leistungen“ oder neuer Bereich „Höhe“ in `bereiche.tsx`), `src/components/einstellungen/zuschlag-format.ts`/`zuschlaege.tsx`

**Interfaces:**
- Produces:
  - Tabelle `innen.hoehe(schluessel text pk, prozent int not null check 0..50000)`, Schlüssel `ug|eg|og1|og2|og3|dg|dach|hand`. Migration füllt die Vorgaben: ug 0, eg 0, og1 2000, og2 2500, og3 3000, dg 2500, dach 3000, hand 2000.
  - Tabelle `innen.baustein_favorit(schluessel text pk, reihenfolge int)`, Schlüssel `"<leistung>:<art>"`, z. B. `fenster:normal`; Migration füllt `fenster:normal`, `fenster:tuer`, `fenster:dach`.
  - `type Ebene = "ug" | "eg" | "og1" | "og2" | "og3" | "dg"` und `EBENEN: readonly { schluessel: Ebene; name: string; kurz: string }[]` in `src/lib/katalog.ts` (Namen „UG/Keller“, „Erdgeschoss“/„EG“, „1. Obergeschoss“/„1. OG“, „2. Obergeschoss“/„2. OG“, „3. Obergeschoss“/„3. OG“, „Dachgeschoss“/„DG“).
  - `hoehenLaden(db): Promise<Record<Ebene | "dach" | "hand", number>>`, `hoeheSpeichern(db, schluessel, prozent)`, `favoritenLaden(db): Promise<string[]>`, `favoritSetzen(db, schluessel, an: boolean)`.
- Die Zuschlag-Gruppe „hoehe“ wird für neue Zuschläge nicht mehr angeboten; vorhandene Zuschläge dieser Gruppe bleiben in der DB und stehen in den Einstellungen mit dem Hinweis „Wird nicht mehr verwendet: Die Höhe kommt jetzt aus den Ebenen.“ (nichts löschen, die Dev-DB hat echte Einträge).
- Layout: Karte „Höhe je Ebene“ wie die Anfahrt-Karte: Desktop Raster mit Prozentfeldern, Handy untereinander.

- [ ] **Step 1: Tests** – `hoehenLaden` liefert die Vorgaben; `hoeheSpeichern("og1", 50001)` → deutsche Meldung; Favorit an/aus; Rolle `kunde` hat auf beide Tabellen `permission denied`; das Zuschlagsformular bietet „Höhe“ nicht mehr an, ein vorhandener Höhe-Zuschlag zeigt den Hinweis.
- [ ] **Step 2–4:** FAIL, umsetzen, `MIGRATE`, PASS.
- [ ] **Step 5: Browser** 1280/1568/390: Prozentsatz ändern und zurücksetzen.
- [ ] **Step 6: Commit** `feat(betrieb): Höhe je Ebene und Favoriten der Bausteine in den Einstellungen`

---

### Task 2: Rechenkern nach Bereichen und Positionen

**Files:**
- Create: `src/lib/rechner/typen.ts`, `src/lib/rechner/rechnen.ts`, `src/lib/rechner/umfang.ts`, `src/lib/rechner/bausteine.ts`, je mit Test. Rein, keine Server-Importe. `src/lib/kalkulation.ts` bleibt für `anfahrt`, `malZehntel`, `mengeText`, `HOECHSTPREIS_CENT` (Import, nicht kopieren).

**Interfaces:**
- Produces:
  ```ts
  type BereichArt = "geschoss" | "dach" | "aussen" | "wintergarten";   // Keller = geschoss mit Ebene "ug"
  type ZuschlagRef = { gruppe: "verschmutzung" | "erschwernis" | "erstreinigung"; name: string };
  type Bereich = { id: string; art: BereichArt; name: string; ebene: Ebene | null; zuschlaege: ZuschlagRef[]; reihenfolge: number };
  type Position = { id: string; bereichId: string; leistung: LeistungSchluessel; art: string /* Typschlüssel oder "menge" */;
    mengeZehntel: number; handPreisCent: number | null; zuschlaege: ZuschlagRef[]; hoeheHand: boolean;
    aus: ("hoehe" | ZuschlagRef["gruppe"])[]; reihenfolge: number };
  type Hoehen = Record<Ebene | "dach" | "hand", number>;
  type PositionErgebnis = { positionId: string; grundCent: number; betragCent: number; schritte: { text: string; betragCent: number }[];
    zellen: Record<"hoehe" | ZuschlagRef["gruppe"], { zustand: "bereich" | "eigen" | "aus" | "leer" | "nicht_moeglich"; prozent?: number; betragCent: number }> };
  type LeistungErgebnis = { leistung: LeistungSchluessel; summeCent: number; endpreisCent: number; mindestGegriffen: boolean;
    minuten: number; umfangText: string; positionen: PositionErgebnis[]; fehler: string[] };
  function hoeheVon(bereich: Bereich, hoehen: Hoehen): number;                 // dach → hoehen.dach; aussen/wintergarten → 0
  function rechnenLeistung(regeln: Regeln, bereiche: Bereich[], positionen: Position[], hoehen: Hoehen): LeistungErgebnis;
  function umfangText(bereiche: Bereich[], positionen: Position[], regeln: Regeln): string;
  function bausteine(regeln: RechnerLeistung[], favoriten: string[]): { gruppe: string; kacheln: { schluessel: string; leistung: LeistungSchluessel; art: string; name: string; preisCent: number; einheit: string; favorit: boolean }[] }[];
  ```
- Regeln (Spec 6.1 und 11):
  - Grund = `malZehntel(menge, handPreisCent ?? Listenpreis)`; Listenpreis = Typpreis bzw. `grundpreisCent`.
  - Höhe: Bereichshöhe `hoeheVon` als Prozent auf den Grund, außer `aus` enthält `"hoehe"`; `hoeheHand` gilt mit `hoehen.hand` nur, wenn die Bereichshöhe 0 ist oder abgeschaltet – sonst Schritt „Höhe von Hand – schon über <Bereich> enthalten“ mit 0 €.
  - Zuschläge: wirksam = Bereichszuschläge (außer `aus`) + eigene; je Gruppe höchstens einer (eigener ersetzt den des Bereichs). Wert aus `regeln.zuschlaege` per `gruppe`+`name`; fehlt er bei dieser Leistung → Zelle `nicht_moeglich`, kein Betrag, kein Fehler. Prozent auf den Grund (addiert, nicht aufeinander), `cent_je_einheit` × Menge, `cent_fest` einmal.
  - Festpreis = max(Σ Beträge, Mindestpreis); Minuten = Rüstzeit + Σ Minuten je Art × Menge; `pauschale` = eine Position `art: "menge"`, Menge 10.
  - Umfangstext: nach Bereichsreihenfolge, nur Mengen > 0, gleiche Art je Bereich zusammengefasst; mehrere Bereiche mit Präfix (Ebene-Kurzform, wenn der Name der Standardname der Ebene ist, sonst Name), getrennt mit „ · “, z. B. `EG: 6 × Fenster normal, 1 × Balkon- oder Terrassentür · 1. OG: 4 × Fenster normal`; nur ein Bereich ohne Präfix.
  - Fehler (Eintrag in `fehler`, Position nicht gerechnet): inaktiver/unbekannter Typ, negative/nicht ganze Menge, Betrag über `HOECHSTPREIS_CENT`.

- [ ] **Step 1: Tests** mit genauen Zahlen (Beispielpreise aus Spec 6.1-Entwurf: normal 8,00 €, Tür 12,00 €, Mindestpreis 120 €, og1 20 %):
  - EG 9 × normal + 2 × Tür = 96,00 €, Mindestpreis greift → 120,00 €.
  - 4 × normal im 1. OG = 32,00 € + Höhe 6,40 € = 38,40 €; mit `aus: ["hoehe"]` 32,00 €.
  - `hoeheHand` im EG: +20 % = 6,40 € auf 32,00 €; im 1. OG: Schritt 0 € (Review Focus 2).
  - Verschmutzung 15 % am Bereich, an einer Position aus; eigener Zuschlag ersetzt den des Bereichs derselben Gruppe.
  - Solar ohne Verschmutzung in den Regeln: Zelle `nicht_moeglich`, Betrag unverändert (Review Focus 1).
  - Handpreis 10,00 € × 2 + 15 % = 23,00 €.
  - Umfangstext ein Bereich / zwei Bereiche / umbenannter Bereich („Anbau: …“).
  - `bausteine`: Favoriten zuerst, Gruppen „Fenster und Türen“, „Glasflächen“, „Dach“, „Außenflächen“, „Wintergarten“; inaktive Typen fehlen.
- [ ] **Step 2–4:** FAIL, umsetzen, PASS.
- [ ] **Step 5: Commit** `feat(betrieb): Rechenkern nach Bereichen und Positionen`

---

### Task 3: Datenmodell Bereiche und Positionen

**Files:**
- Modify: `src/server/db/schema-rechner.ts`, `drizzle/0018_*.sql` (erzeugt), `src/server/db/rechte.test.ts`

**Interfaces:**
- Produces:
  - `innen.angebot_bereich(id uuid pk, angebot_id fk cascade, art text check (geschoss|dach|aussen|wintergarten), name text not null, ebene text null check (ug|eg|og1|og2|og3|dg), zuschlaege jsonb not null default '[]', reihenfolge int not null)`; Index auf `angebot_id`.
  - `innen.angebot_position(id uuid pk, bereich_id fk cascade, leistung_id fk, art text not null, menge_zehntel int not null check ≥ 0, hand_preis_cent int null check ≥ 0, zuschlaege jsonb not null default '[]', aus jsonb not null default '[]', hoehe_hand bool not null default false, reihenfolge int not null)`; Index auf `bereich_id`.
  - `kalkulation.eingabe` wird nullable (neue Kalkulationen schreiben `null`); `kalkulation.regeln` enthält ab jetzt zusätzlich `hoehen`.
- [ ] **Step 1: Tests** – Cascade Angebot → Bereiche → Positionen; Checks (Art, Ebene, Menge < 0); Rolle `kunde` `permission denied` auf beide Tabellen.
- [ ] **Step 2–4:** FAIL, umsetzen, `MIGRATE`, PASS.
- [ ] **Step 5: Commit** `feat(betrieb): Tabellen für Bereiche und Positionen`

---

### Task 4: Server – Bereiche, Positionen, Neuberechnung, Übernahme alter Entwürfe

**Files:**
- Create: `src/server/angebote/bereiche.ts` + Test, `src/server/angebote/uebernahme.ts` + Test
- Modify: `src/server/angebote/{kalkulation,regeln,stand,eingabe}.ts` + Tests, `src/server/functions/angebote.ts`

**Interfaces:**
- Consumes: Task 2 (`rechnenLeistung`, Typen), Task 3 (Tabellen), `entwurfSperren`, `regelnLaden`.
- Produces (alle unter `entwurfSperren`, setzen `geaendert_am`, rechnen danach jede betroffene Leistung neu und speichern `kalkulation` mit Schnappschuss `{ ...regeln, hoehen }`, `ergebnis`, `endpreis_cent`; Handfestpreis bleibt, `ueberschriebenVeraltet` wie Phase 4):
  - `bereichAnlegen(db, angebotId, { art, name, ebene }): Promise<{ id }>`, `bereichAendern(db, bereichId, { name?, ebene? })`, `bereichVerschieben(db, bereichId, richtung: -1 | 1)`, `bereichKopieren(db, bereichId): Promise<{ id }>` (Name/Ebene = nächstes Obergeschoss), `bereichEntfernen(db, bereichId)` (nur leer), `bereichZuschlag(db, bereichId, ref, an: boolean)`.
  - `bausteinEinfuegen(db, angebotId, bereichId, { leistung, art }): Promise<{ positionId }>` – gleiche Leistung+Art im Bereich → Menge +10, sonst neue Position Menge 10; atomar (Review Focus 4).
  - `positionAendern(db, positionId, { mengeZehntel?, art?, handPreisCent?: number | null, hoeheHand? })`, `positionVerschieben(db, positionId, { bereichId, vorPositionId?: string | null, mengeZehntel?: number })` (mit Menge = „Teil verschieben“; setzt `aus` auf `[]`), `positionKopieren(db, positionId): Promise<{ id }>`, `positionEntfernen(db, positionId)`, `positionZuschlag(db, positionId, ref, an: boolean)`, `positionAus(db, positionId, gruppe: "hoehe" | ZuschlagRef["gruppe"], aus: boolean)`.
  - `angebotStand` liefert zusätzlich `bereiche`, `positionen`, je Kalkulation `positionen: PositionErgebnis[]` und `umfangText`, dazu `regelnGeaendert` mit Vergleich inkl. `hoehen`; `favoriten`, `bausteine`.
  - `alteEntwurfUebernehmen(db, angebotId)`: Entwurf mit Kalkulationen im alten Format (`eingabe` nicht null) und ohne Bereiche → ein Bereich „Erdgeschoss“ (Ebene `eg`), je Menge eine Position, Zuschläge auf ganze Mengen als Positionszuschläge, Zuschläge mit Teilmenge entfallen mit Hinweis „Zuschläge auf Teilmengen wurden nicht übernommen.“; läuft einmal beim Öffnen (`angebotEntwurfHolen`). Festgeschriebene Angebote bleiben unverändert.
  - Vorbelegung neu: `vorbelegungBereiche(anfrage, angaben, leistungen)` legt bei einem neuen Entwurf „Erdgeschoss“ an und alle Angaben des Kunden als Positionen darin (ersetzt `vorbelegung` aus Phase 4); dazu Bereich „Dach“ für Solar/Rinne, „Außenflächen“ für Stein, „Wintergarten“ für Wintergarten, wenn angefragt.
  - Server Functions mit `inhaberMiddleware`, `fehlerMiddleware`, Zod (`ref.name` max 120, Menge 0–99990 ganzzahlig, Handpreis 0–10 000 000).
  - Entfallen: `kalkulationSpeichern` mit `Eingabe` (Teilmengen) und die zugehörigen Server Functions; `zuschlagBereinigen` wird auf Positionen umgestellt (gelöschter Zuschlag/Typ: beim Speichern entfernen, Hinweis an der Position – Review Focus 3).
- [ ] **Step 1: Tests** – je Funktion ein Test mit DB; zwei gleichzeitige `bausteinEinfuegen` → Menge 20, eine Position; `positionVerschieben` mit Teilmenge; `bereichKopieren`; Zuschlag am Bereich wirkt auf Fenster, nicht auf Solar ohne Regel; gelöschter Zuschlag wird beim nächsten Speichern entfernt; Übernahme alter Entwurf; festgeschrieben → alle Mutationen abgelehnt; Summe `angebotStand` = Σ Festpreise + Zusatz + Anfahrt.
- [ ] **Step 2–4:** FAIL, umsetzen, PASS.
- [ ] **Step 5: Commit** `feat(betrieb): Bereiche und Positionen speichern und serverseitig rechnen`

---

### Task 5: Angebotszeilen und Reihenfolge

**Files:** Modify `src/server/angebote/zeilen.ts` + Test, `src/lib/angebot-summe.ts` falls nötig.

- Detail je Leistung = `umfangText` aus Task 2 (statt Phase-4-Umfang), danach Artikeldetail.
- Reihenfolge der Haben-Zeilen: Leistungen, Zusatzzeilen, **Anfahrt**, optionale Positionen (Spec 6.1: Anfahrt letzte Zeile vor der Summe).
- [ ] **Step 1: Test** – genaue Zeilenfolge und Detailtext für ein Angebot mit EG/1. OG, Zusatzzeile Material, Anfahrt, optionaler Position (Review Focus 5).
- [ ] **Step 2–4:** FAIL, umsetzen, PASS.
- [ ] **Step 5: Commit** `feat(betrieb): Umfang nach Geschossen im Angebot, Anfahrt als letzte Zeile`

---

### Task 6: Rechner Desktop – Gerüst, Bereiche, Positionen, Bausteine

**Files:**
- Create: `src/components/rechner/` (`Rechner.tsx`, `BereichKarte.tsx`, `PositionZeile.tsx`, `MengeStepper.tsx`, `ArtWahl.tsx`, `Bausteine.tsx`, `FotoSpalte.tsx`, `use-rechner-stand.ts`), `src/styles/rechner.css`
- Modify: Route `src/routes/_innen/anfragen/$id_.angebot.tsx`; alte Komponenten in `src/components/angebot/` (Rechner, LeistungRechner, ZuschlagWahl, MengeFeld, use-rechner, use-ketten, Summe) entfernen, wenn nicht mehr genutzt.

**Verhalten und Layout** (Spec 6.3, Werte aus dem Entwurf):
- Drei Spalten: Fotos `clamp(330px, calc(22vw + 30px), 370px)`, bis 1366 px 240 px, einklappbar zu einem Streifen; Mitte Rest; Bausteine fest 294 px. Seite scrollt nicht; jede Spalte `overflow:auto; overscroll-behavior:contain` bis zum Fensterrand; Kopf steht. Bildlaufleisten wie Haben (`scrollbar-width: thin; scrollbar-color` mit `--ink` 55 %).
- Bereich: Rahmen `--line-strong`, Kopf auf `--accent-soft` mit Name (Klick = Ziel, nur Marke „Ziel“, kein Ring), Anzahl, Höhe als Marke „Höhe 1. OG +20 %“, Summe, ⋯ (Umbenennen, Ebene (Höhe) als Radio-Liste mit Prozent, Nach oben/unten, Geschoss kopieren, Bereich entfernen nur leer). „+ Geschoss“ (nächste Ebene, Name = Ebenenname) und „+ Bereich“ (Dach, Außenflächen, Wintergarten, Keller). Kein „+ Position“ am Desktop.
- Position einzeilig: Griff · Name (Klick → kurze Liste der Arten derselben Leistung mit Preis) · `MengeStepper` (ein Feld − | Zahl+Einheit | +; Pfeiltasten ±1, Umschalt ±10; − gesperrt bei 0) · Zuschlagsspalten (Task 7; hier Platzhalter-Spalte Höhe) · Einzelpreis (Klick → Feld „von Hand“) · Betrag (Klick → Rechenweg) · ⋯ (Verschieben nach …, Teil verschieben … ab Menge > 1, Position kopieren, Einzelpreis von Hand, Listenpreis nutzen, Position entfernen). Name mit „…“ und `title`; bei 1280 px mit vier Zuschlagsspalten einzeilig.
- Bausteine: Kacheln 2 Spalten, 65 px hoch, gleich groß, Gruppen aus `bausteine()`, Stern → `favoritSetzen`. Klick/Enter fügt im Ziel ein; Ziehen (HTML5 DnD) auf Bereich fügt dort ein; Ziehen einer Position am Griff auf einen anderen Bereich verschiebt sie; jeweils `aria-live`-Ansage.
- Hinweis „Vom Kunden: alles steht im Erdgeschoss …“ mit „Passt so“ (nur bei unverändertem Vorbelegungsstand).
- Speichern: jede Aktion ruft sofort die Server Function aus Task 4 und zeigt danach den Stand des Servers; Mengenfelder mit 600 ms Ruhe; „gespeichert“ wie Phase 4; Fehler als Seitenstatus.
- Nur lesen, wenn das Angebot nicht `entwurf` ist (kein Ziehen, keine Felder).
- [ ] **Step 1: Tests** (rein): Spaltenberechnung „welche Zuschlagsspalten sind in Verwendung“, Ziel-Logik, Sortierung beim Verschieben; Komponenten-Render mit Testdaten: Kopf zeigt „Ziel“ ohne Ring-Klasse.
- [ ] **Step 2–4:** FAIL, umsetzen, PASS.
- [ ] **Step 5: Browser** 1280/1568 mit Testanfrage (`scripts/foto-testlink.ts`): Baustein klicken/ziehen, Position verschieben und teilen, Ebene ändern, Geschoss kopieren; Mausrad über jeder Spalte – nur diese scrollt, `window.scrollY` bleibt 0. Testdaten löschen.
- [ ] **Step 6: Commit** `feat(betrieb): Rechner nach Bereichen mit Bausteinen am Desktop`

---

### Task 7: Zuschläge, Vorschau beim Rechnen und Handy

**Files:**
- Create: `src/components/rechner/{Zuschlagleiste,ZuschlagZelle,Vorschau,Fusszeile,BausteinBlatt}.tsx`, `src/lib/rechner/vorschau.ts` + Test
- Modify: Komponenten aus Task 6, `rechner.css`, `src/components/angebot/Zusatzzeilen.tsx` (Reihenfolge), Anfahrt-Eingabe

**Verhalten:**
- Zuschlagleiste oben im Rechner, bleibt stehen: gleich große Marken „Höhe von Hand +20 %“ (nur sichtbar, wenn ein Bereich ohne Höhe existiert), dann alle Zuschläge der Einstellungen nach Gruppe+Name (ohne Gruppe „hoehe“). Ziehen auf Position/Bereichskopf; oder Klick → scharf (Leiste „Tippe auf Positionen oder ein Geschoss … · Fertig“, Esc beendet), dann Ziele klicken. Ablegen auf eine Position, deren Leistung den Zuschlag nicht hat → Ansage „… gibt es bei Solarreinigung nicht“, nichts passiert.
- Zuschlagsspalten je Gruppe in Verwendung (Kurzköpfe „Höhe“, „Schm.“, „Ersch.“, „Erst“, voller Name in `title`/`aria-label`), 10 px Abstand nach der Menge; alle Bereiche gleiche Spalten. Zelle aus `PositionErgebnis.zellen`: `bereich` „15 %“ (Klick → `positionAus`), `aus` gestrichelt „aus“, `eigen` hervorgehoben (Klick entfernt), `leer` „–“ bzw. „+“ im scharfen Zustand, `nicht_moeglich` leer. 13 px, 26 px hoch.
- Fußleiste unten in der mittleren Spalte: Gesamt, Zeit, „Weiter zu Kunde und Angebot“.
- Festpreis je Leistung von Hand: In der Vorschau ist der Festpreis jeder Leistung anklickbar („von Hand“, wie Phase 4); bei `ueberschriebenVeraltet` steht der Hinweis „Von Hand gesetzt, als die Rechnung … ergab; jetzt …“ mit „Rechenergebnis übernehmen“.
- Vorschau am Ende der mittleren Spalte (Spec 6.5): `vorschau(stand, artikelJeLeistung)` liefert die Zeilen wie `angebotZeilen` (gleiche Funktion nutzen, nicht nachbauen) plus Summen aus `summeRechnen`; dargestellt als Blatt mit „Vorschau – das verbindliche Angebot erstellt Haben“; darüber die Eingaben Anfahrt (km) und „Weitere Zeile“; Reihenfolge wie Task 5.
- Handy (< 900 px): Reiter „Rechner“/„Fotos“, normaler Bildlauf; Zuschlagleiste wischbar, nur Antippen; Zeile zweizeilig, Zuschläge als Schalter unter dem Namen; „+ Position“ je Bereich und „+ Hinzufügen“ öffnen `BausteinBlatt` (Blatt von unten wie DESIGN.md „Blätter am Handy“, Ziel wählbar); feste Leiste unten mit `safe-area-inset-bottom`, verdeckt keine Eingabe.
- [ ] **Step 1: Tests** – `vorschau` = `angebotZeilen` + Summen auf den Cent (Review Focus 5); Zellenzustände aus Ergebnis; Ablehnen bei `nicht_moeglich`.
- [ ] **Step 2–4:** FAIL, umsetzen, PASS.
- [ ] **Step 5: Browser** 1280/1568/390: Zuschlag ziehen und scharf anhängen, an einer Position aus, Höhe von Hand im EG, Vorschau = Summe; Handy-Blatt und Leiste. Testdaten löschen.
- [ ] **Step 6: Commit** `feat(betrieb): Zuschläge je Position, Angebotsvorschau und Rechner am Handy`

---

### Task 8: Fork – PDF-Vorschau eines Entwurfs

**Files:**
- Modify: `apps/web/src/server/modules/api/tectovia-angebote.ts` (+ Route in `TECTOVIA_QUOTE_ROUTES`), `apps/web/src/server/modules/api/tectovia-vertrag.test.ts`/`tectovia-angebote.test.ts`, OpenAPI über `openapi.ts`, `tectovia/FORK-AENDERUNGEN.md`
- Betrieb: `src/server/haben/client.ts` (`angebote.vorschau(id): Promise<Uint8Array>`) + Test, `haben-api/` neu erzeugen (`HABEN_API_URL=http://app:3000 bun run haben:typen`), Route `src/routes/dateien/angebote/$id.vorschau.ts`, `src/components/angebot/HabenAngebot.tsx`

**Interfaces:**
- `GET /api/v1/angebote/{id}/vorschau` → `200 application/pdf` für Entwürfe mit `externalSource = "betrieb"`, Recht `angebote:entwuerfe`; erzeugt das PDF mit derselben Funktion, die `finalizeQuote` für das gespeicherte PDF nutzt (in `rechnungen/quotes.ts` suchen und wiederverwenden, nicht nachbauen), ohne Nummer zu vergeben, ohne zu speichern, mit sichtbarem „Entwurf“ statt Nummer. Festgeschrieben → 409, fremde Quelle → 403, unbekannt → 404.
- Betrieb: Seite „Angebot in Haben“ bettet das PDF ein (`<iframe>`/`<object>` mit Link „In neuem Tab öffnen“), nur wenn `seite.geaendert` falsch ist; sonst „Erst Entwurf aktualisieren“. Route nur mit Sitzung, `Cache-Control: private, no-store`.
- [ ] **Step 1: Tests** – Vertragstests 200/403/404/409 und Recht; Betrieb-Client mit Test-`fetch`; Route 401 ohne Sitzung.
- [ ] **Step 2–4:** FAIL, umsetzen, PASS; `docker compose up -d app` nach Änderungen in apps/web.
- [ ] **Step 5: Browser** – Entwurf in Dev-Haben anlegen, Vorschau ansehen (1280/390), Entwurf löschen.
- [ ] **Step 6: Commit** `feat(tectovia): PDF-Vorschau eines Angebotsentwurfs aus Haben`

---

### Task 9: Anfrage-Seite und Kunde

**Files:**
- Modify: Spalte `haben_kontakt_id uuid null` an `kunde.anfrage` (Definition in `schema.ts` bleibt dort; falls die 400 Zeilen überschritten werden, `anfrage` mit nach `schema-rechner.ts` umziehen) per Migration `0019_*.sql` (Rechte der Rolle `kunde` auf `anfrage` prüfen: darf die Spalte nicht setzen); `src/routes/_innen/anfragen/$id.tsx`, `src/components/anfragen/*`, `src/styles/anfrage-detail.css`, `src/server/anfragen/{detail,anfragen}.ts` + Tests, `src/routes/_innen/anfragen/neu.tsx`/`AnfrageFormular.tsx`, `src/server/angebote/kunde.ts`, `src/routes/_innen/anfragen/$id_.angebot_.kunde.tsx`, `KundeWahl.tsx`, `ObjektWahl.tsx`

**Interfaces:**
- `kundeTreffer(db, anfrageId): Promise<{ bester: HabenKontakt | null; weitere: number }>` (E-Mail vor Name, über `kundeSuchen`); `kundeVormerken(db, anfrageId, habenKontaktId | null)`; `angebotEntwurfHolen` übernimmt den vorgemerkten Kunden in einen neuen Entwurf.
- `anfrageEingabe` bekommt `habenKontaktId?` (manuell angelegt, Kunde gewählt → Felder aus Haben vorbelegt).
- Anfrage-Seite (Spec 7, Entwurf „Anfrage“): Kopf mit einem Hauptknopf; links Angaben (Raster) und Fotos nach Schritten; rechts eine Seitenspalte mit Trennlinien: Kontakt + „Passt zu Kunde … (K-…) in Haben · übernehmen“ / „weitere Treffer“, Wunsch und Nachricht, Foto-Link als eine Zeile, Notiz, Angebot. Handy: eine Spalte, Hauptknopf fest unten. Formular-Anfragen legen nichts in Haben an.
- Kunde-Schritt (Spec 8): eine Zeile „<Name> (K-…) aus Haben · ändern“, darunter „Einsatzort: wie Rechnungsadresse · ändern“; „ändern“ klappt Suche/Formular bzw. Einsatzorte auf.
- [ ] **Step 1: Tests** – Treffer E-Mail vor Name, mehrere Treffer; Vormerken und Übernahme in den Entwurf; Rolle `kunde` kann `haben_kontakt_id` nicht setzen; manuelle Anfrage mit Kunde.
- [ ] **Step 2–4:** FAIL, umsetzen, `MIGRATE`, PASS.
- [ ] **Step 5: Browser** 1280/1568/390 mit dem Testkontakt; Testdaten löschen.
- [ ] **Step 6: Commit** `feat(betrieb): ruhige Anfrage-Seite, Kunde vormerken, Einsatzort als eine Zeile`

---

### Task 10: Abschluss

- [ ] **Step 1:** `apps/betrieb/README.md` (Rechner nach Bereichen, Höhe je Ebene, Favoriten, Vorschau, PDF-Vorschau), `tectovia/FORK-AENDERUNGEN.md`, Datei `tectovia/docs/plans/2026-12-09-rechner-umbau-offen.md` mit Abweichungen und offenen Punkten (Spec v1 nicht anfassen, sie hat fremde Änderungen).
- [ ] **Step 2:** `TEST apps/betrieb --maxWorkers=2`, `B bun run lint`, `B bun run typecheck`, `B bun run test` (bekannte Zeitüberschreitungen in apps/web einzeln nachprüfen).
- [ ] **Step 3: Commit** `docs(betrieb): Rechner nach Bereichen in README und offene Punkte`
