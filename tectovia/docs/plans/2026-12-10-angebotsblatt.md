# Angebotsblatt (Plan 1 von 3) – Bauplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Die Kalkulationsseite wird zum Angebotsblatt. In der Mitte steht das Angebot wie das PDF, jede Leistung ist eine Position
(„Fensterreinigung, 16 Stück“), und ein Klick öffnet ihren Rechner in der Position. Links sind die Fotos, dazwischen der
Zuschlag-Streifen, rechts die Bausteine.

**Architecture:**
- Ein Bereich gehört künftig zu genau einer Leistung (`angebot_bereich.leistung_id`).
- Leistungen (`kalkulation`) und freie Zeilen (`angebot_zeile`) teilen sich eine Reihenfolge, die Anfahrt steht immer zuletzt.
- Reine Funktionen in `src/lib/` rechnen Titel-Menge, Maße und Vorgabetexte. Der Server speichert und liefert den Stand.
- Die Oberfläche setzt die vorhandenen Rechner-Teile (`BereichKarte`, `PositionZeile`, `Zuschlagleiste`, `Bausteine`,
  `FotoSpalte`) in ein neues Blatt-Gerüst unter `src/components/angebot-blatt/`.

**Tech Stack:** wie bisher (TanStack Start/Router, React 19, Drizzle, Zod 4, Vitest). Keine neuen Pakete.

**Spec:**
- `tectovia/docs/specs/2026-12-10-angebotsblatt-design.md`. Entscheidungen, Datenmodell und Haben-Zeilen stehen dort, die
  Abweichungen vom Entwurf in §5.
- Entwurf, verbindlich für Aussehen, Texte und Verhalten (vom Inhaber am 10.12.2026 abgenommen):
  `tectovia/docs/entwuerfe/phase-6-kalkulation-als-angebot.html`. Im Browser öffnen und durchklicken, bevor eine
  Oberflächen-Aufgabe beginnt.
- Weiter gültig: `tectovia/docs/specs/2026-12-09-rechner-umbau-design.md`. Ausnahme ist §11.1: Ein Bereich gehört jetzt zu einer
  Leistung.

## Global Constraints

- Repo `/home/niels/Projects/haben`, Branch `tectovia/angebotsblatt` von `main`. Abkürzungen:
  - `B` = `docker compose run --rm -u bun -e TEST_DATABASE_URL=postgres://haben:haben@db:5432/haben_test app`
  - `TEST` = `B bun --bun vitest run`
  - `MIGRATE` = `docker compose run --rm -u bun -e BETRIEB_MIGRATION_DATABASE_URL=postgres://haben:haben@db:5432/betrieb app bun run --cwd apps/betrieb db:migrate`
- **Was geändert werden darf:**
  - Geändert werden nur `apps/betrieb/**` und `tectovia/**`. Haben (`apps/web`, `packages/*`) bleibt in diesem Plan unverändert.
  - Fremde, nicht eingecheckte Dateien nie bearbeiten oder stagen. Kein `git stash`.
- **Dev-Datenbank:**
  - **Niemals `docker compose down -v`.** Die Dev-DB `betrieb` hat echte Daten des Inhabers.
  - **Vor der ersten Migration** sichern: `docker compose exec db pg_dump -U haben betrieb > /tmp/betrieb-vor-angebotsblatt.sql`.
  - Testdaten danach löschen. Verschieben, Entfernen und Rückgängig nie an echten Angeboten ausprobieren, nur an selbst
    angelegten.
- **Geld und Mengen:**
  - Geld in Cent, Prozente in Basispunkten, Mengen in Zehnteln, alle Preise brutto.
  - Der Server rechnet selbst. Summe der Haben-Zeilen = Summe in Betrieb, auf den Cent.
- **Wortlaut wie im Entwurf:**
  - Titel: „<Name>, <Menge> <Einheit>“.
  - Zuschlag-Streifen: „Zuschläge“ / „nur intern“.
  - Seitenleiste: „Bausteine“, „Baustein suchen …“, „Antippen fügt hinzu zu: <Bereich>“, Gruppe „Sonstiges“ mit „Freie Position“
    („Text und Preis frei“) und „Aufmaß übernehmen“ („folgt: Aufmaß-Seite“, gesperrt).
  - Rechner: „+ Bereich“, „Fertig“, „Notiz für die Anlage“.
  - Bei der Anfahrt (nur Bearbeiten): „steht immer zuletzt“.
  - Rückgängig-Hinweis: „Position entfernt“ mit Knopf „Rückgängig“.
  - 10-%-Satz im Schlusstext: „Grundlage des Festpreises sind die angegebenen Mengen und Maße. Weicht das tatsächliche Aufmaß
    um mehr als 10 % ab, passen wir den Preis entsprechend an.“
- **Oberfläche:**
  - Innenteil wie Haben, Anrede „du“.
  - Ruhige Flächen: keine Kästen in Kästen, feine Linien, lange Namen brechen um statt abgeschnitten zu werden, fett nur für
    Gliederung (siehe Memory „Plantafel-Design-Vorlieben“).
  - Bewegung nur Pfeil 150 ms und `scale(0.97)` beim Drücken einer Kachel, beides mit `prefers-reduced-motion` aus.
  - Prüfen am Desktop bei 1280 **und** 1568, hell **und** dunkel. Am Handy bei 390 nur „benutzbar“: Blatt einspaltig,
    Bausteine als vorhandenes `BausteinBlatt`.
  - Dateien ≤ 400 Zeilen, Funktionen ≤ ~80 Zeilen.
- Server Functions nur mit `inhaberMiddleware` + `fehlerMiddleware`, Zod an der Grenze, deutsche Meldungen. Jede Änderung nur
  im Entwurf (`imEntwurf` bzw. `entwurfSperren`).
- **Prüfungen vor jedem Commit:**
  - `TEST apps/betrieb --maxWorkers=2`
  - `docker compose run --rm -u bun app bun run lint` (Exit 0)
  - `B bun run typecheck`
  - Startet der Dev-Server neue Dateien nicht: `docker compose restart betrieb-innen`.
- Commits enden mit `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Nichts pushen.

## Review Focus

1. **Alte Angebote mit geteilten Bereichen:** Ein Bereich „Dach“ mit Solar- und Dachrinnen-Positionen wird zu zwei Bereichen
   „Dach“, einem je Leistung. Name, Art, Ebene und Zuschläge bleiben gleich, Summen vorher = nachher. Leere Bereiche hängen an
   der ersten Leistung des Angebots, ohne Leistung werden sie gelöscht. Test in Task 1.
2. **Unsinn im Mengenfeld:** „“, „abc“, „10 x“, „-5“, „10 × 5 × “ werden abgelehnt (Feld rot, alter Wert bleibt). „12,5“ ergibt
   125 Zehntel ohne Maß, „10x5“ ergibt 500 Zehntel mit dem Maß „10 × 5 m“. Test in Task 2.
3. **Anfahrt hinter optionalen Zeilen:** Reihenfolge Leistung, Zusatz, Optional, Anfahrt. Die Summe zählt optionale Zeilen nicht
   mit. Test in Task 3.
4. **Rückgängig nach Weiterarbeiten:** Wird eine Leistung entfernt und danach eine andere geändert, stellt „Rückgängig“ die
   entfernte trotzdem mit allen Bereichen, Positionen, Maßen, Zuschlägen, Festpreis von Hand und Text wieder her, an ihrer alten
   Stelle. Ist das Angebot inzwischen festgeschrieben, gibt es eine deutsche Meldung statt einer stillen Änderung. Test in Task 4.
5. **Baustein in den falschen Bereich:** Eine Solar-Kachel, die auf einen Bereich der Fensterreinigung gezogen wird, legt nichts
   dorthin, sondern in den ersten Bereich der Solarreinigung (oder legt die Leistung an). Der Server lehnt `bausteinEinfuegen` in
   einen Bereich einer anderen Leistung mit „Dieser Baustein gehört zu Solarreinigung.“ ab. Test in Task 5.

---

### Task 1: Datenmodell und Migration

**Files:**
- Modify: `apps/betrieb/src/server/db/schema-rechner.ts` (`angebotBereich` + `leistungId`, `notiz`; `angebotPosition` + `mass`)
- Modify: `apps/betrieb/src/server/db/schema.ts` (`kalkulation` + `reihenfolge`, `text`; `angebot` + `einleitung`, `schluss`)
- Create: `apps/betrieb/drizzle/0023_angebotsblatt.sql` (mit `bun run --cwd apps/betrieb db:generate` erzeugen, dann die
  Datenumwandlung von Hand ergänzen)
- Modify: `apps/betrieb/src/lib/rechner/typen.ts` (`Bereich.leistung: LeistungSchluessel`, `Position.mass: string | null`)
- Modify: `apps/betrieb/src/server/angebote/uebernahme.ts` (`vorbelegungAnlegen`: Bereiche je Leistung)
- Modify: `apps/betrieb/src/server/angebote/stand.ts` (neue Felder durchreichen)
- Test: `apps/betrieb/src/server/angebote/angebotsblatt-migration.test.ts`, `uebernahme.test.ts`

**Interfaces:**
- Produces:
  - Spalten `angebot_bereich.leistung_id uuid not null references leistung(id)`, `angebot_bereich.notiz text`, `angebot_position.mass text`,
    `kalkulation.reihenfolge integer not null default 0`, `kalkulation.text text`, `angebot.einleitung text`,
    `angebot.schluss text`.
  - `Bereich` hat `leistung`, `Position` hat `mass`.

- [ ] **Step 1: Dev-DB sichern** (Befehl aus den Global Constraints). Erwartet: Datei > 0 Byte.
- [ ] **Step 2: Failing test** `angebotsblatt-migration.test.ts` schreiben. Er führt in einer Test-DB die Migrationen bis 0022
  aus, legt ein Angebot an mit:
  - Bereich „Dach“ (`dach`): Solar 24 Module, Dachrinne 32 m,
  - Bereich „EG“ (`geschoss`, `eg`): Fenster,
  - einem leeren Bereich „Hof“ (`aussen`),
  - Kalkulationen Fenster (Leistung-Reihenfolge 1) und Solar (2), dazu einer Zusatzzeile.

  Danach führt der Test 0023 aus und erwartet:
  - zwei Bereiche „Dach“ mit `leistung_id` Solar bzw. Dachrinne, jeder mit seiner Position und denselben `zuschlaege`,
  - „EG“ bei Fenster,
  - „Hof“ bei Fenster, der ersten Leistung nach `leistung.reihenfolge`,
  - `kalkulation.reihenfolge` Fenster 0, Solar 1, die Zusatzzeile mit `reihenfolge` 2.

  Hilfe: `betriebTestDb()` aus `server/db/test-db.ts` kann bis zu einer Migration ausführen; wenn nicht, ergänzt der Test
  `migrieren(url, { bis: "0022_anfrage_kanaele" })`.
- [ ] **Step 3: Test laufen lassen**, erwartet FAIL (Spalte fehlt).
- [ ] **Step 4: Schema ändern, `db:generate` ausführen, SQL ergänzen.** Reihenfolge im SQL:
  1. Spalten nullable anlegen.
  2. Je Bereich und je verschiedener `leistung_id` seiner Positionen ab der zweiten eine Kopie des Bereichs (gleiche
     `art/name/ebene/zuschlaege/reihenfolge`) anlegen und die Positionen dieser Leistung dorthin umhängen; die erste Leistung
     bekommt der Bereich selbst.
  3. Leere Bereiche bekommen die Leistung der ersten Kalkulation des Angebots nach `leistung.reihenfolge`, ohne Kalkulation
     werden sie gelöscht.
  4. `leistung_id` auf NOT NULL setzen.
  5. `kalkulation.reihenfolge` = `row_number() - 1` nach `leistung.reihenfolge`; `angebot_zeile.reihenfolge` um die Zahl der
     Kalkulationen des Angebots erhöhen (erst Zusatz, dann Optional, je in alter Reihenfolge).
  6. Bereiche je Angebot und Leistung neu durchnummerieren, damit `reihenfolge` innerhalb einer Leistung lückenlos ist.
- [ ] **Step 5: `vorbelegungAnlegen` umstellen**: `vorbelegungBereiche` liefert Bereiche je Leistung (Fenster: Geschosse aus
  den Angaben; Solar und Dachrinne: „Dach“; Stein: „Außenbereich“; Wintergarten: „Wintergarten“). `uebernahme.test.ts` an das
  neue Ergebnis anpassen: jeder Bereich hat genau eine Leistung.
- [ ] **Step 6: Tests laufen lassen**, erwartet PASS. Dann `MIGRATE`. Danach prüfen:
  `select count(*) from innen.angebot_bereich where leistung_id is null` = 0, und die Summen der Entwürfe sind unverändert
  (Seite öffnen).
- [ ] **Step 7: Commit** `feat(betrieb): Bereiche je Leistung, Reihenfolge und Texte am Angebot`

### Task 2: Reine Funktionen (Menge, Titel, Texte, Vorschläge)

**Files:**
- Create: `apps/betrieb/src/lib/rechner/menge.ts` + `menge.test.ts`
- Modify: `apps/betrieb/src/lib/rechner/umfang.ts` + `umfang.test.ts`
- Create: `apps/betrieb/src/lib/angebot-texte.ts` + `angebot-texte.test.ts`
- Modify: `apps/betrieb/src/lib/rechner/ansicht.ts` + `ansicht.test.ts`

**Interfaces:**
- Produces:
  - `mengeLesen(eingabe: string, einheit: "stueck" | "m2" | "modul" | "meter" | "pauschale"): { zehntel: number; mass: string | null } | null`
  - `mengeTitel(regeln: Regeln, positionen: Pick<Position, "art" | "mengeZehntel">[]): string | null`. Liefert z. B.
    „16 Stück“; null bei Pauschale oder Menge 0.
  - `titelText(name: string, regeln: Regeln, positionen): string`. Liefert „Fensterreinigung, 16 Stück“, ohne Menge nur den Namen.
  - `VORGABE_EINLEITUNG: string`, `VORGABE_SCHLUSS: string`, `angebotTexte(a: { einleitung: string | null; schluss: string | null }): { einleitung: string; schluss: string }`
  - `bereichVorschlaege(leistung: LeistungSchluessel, vorhanden: string[]): string[]`
  - `EBENEN_WAHL: { schluessel: string; kurz: string; art: BereichArt; ebene: Ebene | null }[]` (UG, EG, 1. OG, 2. OG, 3. OG,
    DG, Dach, Boden, Wintergarten)

- [ ] **Step 1: Failing tests:**

```ts
expect(mengeLesen("12,5", "m2")).toEqual({ zehntel: 125, mass: null });
expect(mengeLesen("10x5", "m2")).toEqual({ zehntel: 500, mass: "10 × 5 m" });
expect(mengeLesen("10 × 5 + 3*2", "m2")).toEqual({ zehntel: 560, mass: "10 × 5 + 3 × 2 m" });
expect(mengeLesen("3 x 4", "stueck")).toEqual({ zehntel: 120, mass: "3 × 4" });
for (const unsinn of ["", "abc", "10 x", "-5", "10 × 5 ×", "1e3"]) expect(mengeLesen(unsinn, "m2")).toBeNull();
// mengeTitel mit Fenster-Regeln: 11 Fenster + 3 Türen + 2 Dachfenster (stueck) + 6 m² Glasgeländer
expect(mengeTitel(fensterRegeln, fensterPositionen)).toBe("16 Stück");
expect(mengeTitel(steinRegeln, [{ art: "menge", mengeZehntel: 950 }])).toBe("95 m²");
expect(mengeTitel(rinneRegeln, [{ art: "menge", mengeZehntel: 125 }])).toBe("12,5 m");
expect(mengeTitel(solarRegeln, [{ art: "menge", mengeZehntel: 240 }])).toBe("24 Stück");
expect(titelText("Steinreinigung", pauschalRegeln, [])).toBe("Steinreinigung");
expect(angebotTexte({ einleitung: null, schluss: null }).schluss).toContain("um mehr als 10 % ab");
expect(bereichVorschlaege("stein", ["Hof"])).toEqual(["Einfahrt", "Terrasse", "Weg ums Haus", "Treppe", "Garagenzufahrt"]);
```

- [ ] **Step 2: Tests laufen lassen**, erwartet FAIL.
- [ ] **Step 3: Implementieren.**
  - `mengeLesen` erlaubt nur Zahlen mit Komma oder Punkt, `x`, `×` und `*` als Malzeichen und `+`. Das Ergebnis wird auf
    Zehntel gerundet. `mass` setzt nur, wer ein Malzeichen oder `+` tippt; bei `m2` hängt hinten „ m“ an.
  - Die Vorschläge aus dem Entwurf (`VORSCHLAEGE`) gelten je Leistung: Fenster mit den Geschossnamen aus `EBENEN` plus
    „Keller“, „Garage“, „Wintergarten“.
  - `VORGABE_EINLEITUNG` = „vielen Dank für Ihre Anfrage. Gern bieten wir Ihnen folgende Leistungen zum Festpreis an:“
  - `VORGABE_SCHLUSS` = 10-%-Satz (Global Constraints), Leerzeile, „Den Termin stimmen wir nach Wetterlage mit Ihnen ab.“
- [ ] **Step 4: Tests laufen lassen**, erwartet PASS.
- [ ] **Step 5: Commit** `feat(betrieb): Menge mit Maßen, Titel mit Gesamtmenge, Vorgabetexte`

### Task 3: Zeilen und Texte an Haben

**Files:**
- Modify: `apps/betrieb/src/lib/angebot-zeilen.ts` + `angebot-zeilen.test.ts`
- Modify: `apps/betrieb/src/server/haben/client.ts` (`HabenAngebotNeu`/`HabenAngebotAenderung` + `intro`, `note`)
- Modify: `apps/betrieb/src/server/angebote/entwurf.ts` (`felderFuerHaben`) + `entwurf.test.ts`
- Modify: `apps/betrieb/src/lib/rechner/vorschau.ts` + `vorschau.test.ts`

**Interfaces:**
- Consumes: `titelText` (Task 2), `angebotTexte` (Task 2), `kalkulation.reihenfolge/text`, `angebot.einleitung/schluss` (Task 1).
- Produces: `ZeilenStand` bekommt `eintraege: ({ art: "leistung"; kalkulationId: string } | { art: "zeile"; zeileId: string })[]`
  in Angebotsreihenfolge, und je Kalkulation `titel: string` und `text: string | null`. `angebotZeilen` gibt die Zeilen in genau
  dieser Reihenfolge aus, die Anfahrt danach.

- [ ] **Step 1: Failing tests** in `angebot-zeilen.test.ts`: Die alten Fälle „Anfahrt vor den optionalen“ und „Umfang nach
  Geschossen im Detail“ werden ersetzt durch:
  - „Reihenfolge wie `eintraege`, Anfahrt immer zuletzt, auch hinter optionalen“: Einträge Optional, Fenster, Zusatz ergeben
    Haben-Zeilen in dieser Reihenfolge plus Anfahrt.
  - „Titel mit Menge, Detail = eigener Text, sonst Artikeldetail, kein Umfangtext“: `description` „Fensterreinigung, 16 Stück“;
    `detail` „Innen und außen“ bei `text` „Innen und außen“, bei `text` null das Artikeldetail.
  - „Summe der Zeilen ohne optionale = Summe in Betrieb auf den Cent“ (bleibt).

  In `entwurf.test.ts` kommt dazu: „intro und note gehen mit, ohne eigene Texte die Vorgaben“.
- [ ] **Step 2: Tests laufen lassen**, erwartet FAIL.
- [ ] **Step 3: Implementieren.** Ohne verknüpften Artikel bleibt die bisherige Meldung. `felderFuerHaben` setzt
  `intro`/`note` aus `angebotTexte`. Danach in der Haben-Vorschau (`/angebote/{id}/vorschau`) einmal ansehen, wie Haben
  `intro` setzt, und prüfen, ob es eine Anrede davor stellt. Gibt Haben keine aus, beginnt `VORGABE_EINLEITUNG` mit
  „Guten Tag,“ und einer Leerzeile. Das Ergebnis in `2026-12-10-angebotsblatt-offen.md` festhalten.
- [ ] **Step 4: Tests laufen lassen**, erwartet PASS.
- [ ] **Step 5: Commit** `feat(betrieb): Angebotszeilen mit Gesamtmenge im Titel, Anfahrt zuletzt, Texte an Haben`

### Task 4: Server – Reihenfolge, Texte, Leistung hinzufügen, entfernen und wiederherstellen

**Files:**
- Create: `apps/betrieb/src/server/angebote/eintraege.ts` + `eintraege.test.ts`
- Modify: `apps/betrieb/src/server/angebote/stand.ts` (`eintraege`, `einleitung`, `schluss`, je Kalkulation `titel`, `text`)
- Modify: `apps/betrieb/src/server/angebote/eingabe.ts` (Zod)
- Modify: `apps/betrieb/src/server/functions/angebote.ts`

**Interfaces:**
- Produces (Server, jeweils mit gleichnamiger `…Fn`):
  - `eintragVerschieben(db, angebotId: string, eintrag: Eintrag, vor: Eintrag | null): Promise<void>`. `vor` null bedeutet
    ans Ende, vor die Anfahrt. Dabei gilt `type Eintrag = { art: "leistung"; id: string } | { art: "zeile"; id: string }`.
  - `positionsTextSetzen(db, kalkulationId: string, text: string | null): Promise<void>`. Leerer Text wird null, also die
    Vorgabe.
  - `angebotTexteSetzen(db, angebotId: string, texte: { einleitung?: string | null; schluss?: string | null }): Promise<void>`
  - `leistungHinzufuegen(db, angebotId: string, leistungId: string): Promise<{ kalkulationId: string; bereichId: string }>`.
    Legt die Kalkulation am Ende an und dazu den Startbereich der Leistung wie in `vorbelegungBereiche`.
  - `leistungEntfernen(db, kalkulationId: string): Promise<Schnappschuss>`. Löscht die Kalkulation, ihre Bereiche und
    Positionen. Dabei gilt `type Schnappschuss = { kalkulation: …$inferSelect; bereiche: …[]; positionen: …[] }`.
  - `leistungWiederherstellen(db, angebotId: string, s: Schnappschuss): Promise<void>`. Fügt mit den alten IDs an der alten
    Stelle wieder ein, rechnet neu und lehnt außerhalb des Entwurfs ab.
  - `zeileWiederherstellen(db, angebotId: string, zeile: …$inferSelect): Promise<void>`.

- [ ] **Step 1: Failing tests** (`rechnerTestumgebung`):
  - „verschieben: Zusatzzeile vor Fenster, danach Reihenfolge Zusatz, Fenster, Solar“.
  - „verschieben nach `vor: null` landet hinten, die Anfahrt bleibt in `angebotZeilen` zuletzt“.
  - „Text setzen und leeren: leer ergibt null“.
  - „Leistung hinzufügen: Stein bekommt Bereich ‚Außenbereich‘ (`aussen`) mit `leistung_id` Stein und steht am Ende“.
  - „Entfernen, dann Fenster ändern, dann Wiederherstellen: alles wieder da, gleiche IDs, gleiche Stelle, gleiche Summe wie
    vorher“.
  - „Wiederherstellen nach Festschreiben: Fehler ‚Das Angebot ist festgeschrieben …‘“. Die vorhandene Meldung von
    `entwurfSperren` wiederverwenden.
- [ ] **Step 2: Tests laufen lassen**, erwartet FAIL.
- [ ] **Step 3: Implementieren.**
  - Die Reihenfolge immer lückenlos neu nummerieren (Leistungen und Zeilen gemeinsam, 0..n-1).
  - Server Functions mit Zod (`uuid`, Text ≤ 2000 Zeichen). Der Schnappschuss wird gegen IDs und Angebot geprüft: Alle
    Bereiche gehören zum `angebotId`, alle Positionen zu diesen Bereichen.
- [ ] **Step 4: Tests laufen lassen**, erwartet PASS.
- [ ] **Step 5: Commit** `feat(betrieb): Positionen im Angebot ordnen, Texte, Leistung hinzufügen und rückgängig entfernen`

### Task 5: Server – Bereiche frei, Ebene, Kopieren, Maße

**Files:**
- Modify: `apps/betrieb/src/server/angebote/bereiche.ts` + `bereiche.test.ts`
- Modify: `apps/betrieb/src/server/angebote/positionen.ts` + `positionen.test.ts`
- Modify: `apps/betrieb/src/server/angebote/eingabe.ts`, `apps/betrieb/src/server/functions/angebote.ts`

**Interfaces:**
- Consumes: `mengeLesen` (Task 2), `EBENEN_WAHL` (Task 2).
- Produces:
  - `bereichAnlegen(db, angebotId, daten: { leistungId: string; name: string; art: BereichArt; ebene: Ebene | null }, stelle?)`.
    Die Art kommt aus dem Namen: ein Geschossname aus `EBENEN` ergibt `geschoss` mit dieser Ebene, sonst gilt der Startbereich
    der Leistung.
  - `bereichAendern(db, bereichId, daten: { name?: string; art?: BereichArt; ebene?: Ebene | null; notiz?: string | null })`.
    Art und Ebene kommen aus dem Menü „Ebene (Höhe)“; nur `geschoss` hat eine Ebene. Eine leere Notiz wird null.
  - `bereichKopieren(db, bereichId)`:
    - Ein Geschoss mit Standardnamen (Name = Ebenenname) wird das nächste freie Geschoss **derselben Leistung** und wird nach
      Ebene einsortiert.
    - Jeder andere Bereich wird „<Name> (Kopie)“ direkt dahinter.
    - Gesperrt ist das Kopieren nur bei leerem Bereich.
  - `positionAendern(db, positionId, { mengeZehntel?; mass?: string | null; … })`. Eine Menge ohne `mass` löscht das Maß.
  - `bausteinEinfuegen` lehnt einen Bereich einer anderen Leistung ab: „Dieser Baustein gehört zu <Leistungsname>.“

- [ ] **Step 1: Failing tests:**
  - „Bereich ‚Hof‘ für Stein: `aussen`, Leistung Stein“.
  - „Bereich ‚1. Obergeschoss‘ für Fenster: `geschoss`/`og1`“.
  - „Ebene Dach setzen: `art` = `dach`, `ebene` null, Name bleibt, Höhe 30 % greift“.
  - „Kopieren EG bei vorhandenem 1. und 2. OG → 3. OG nach dem 2. OG“.
  - „Kopieren ‚Terrasse‘ → ‚Terrasse (Kopie)‘ direkt dahinter mit Positionen, Maßen, Zuschlägen“.
  - „Kopieren leer → Fehler“.
  - „Notiz setzen und leeren: leer ergibt null; Kopieren übernimmt die Notiz“.
  - „Menge mit Maß speichern und mit +1 ohne Maß: Maß null“.
  - „Solar-Baustein in Fenster-Bereich → Fehler ‚Dieser Baustein gehört zu Solarreinigung.‘“ (Review Focus 5).
- [ ] **Step 2: Tests laufen lassen**, erwartet FAIL.
- [ ] **Step 3: Implementieren.**
- [ ] **Step 4: Tests laufen lassen**, erwartet PASS.
- [ ] **Step 5: Commit** `feat(betrieb): Bereiche frei benennen, Ebene wählen, jeden Bereich kopieren, Maße an Positionen`

### Task 6: Oberfläche – Seitengerüst und Blatt

**Files:**
- Create: `apps/betrieb/src/components/angebot-blatt/AngebotSeite.tsx` (Raster: Fotos | Blatt | Zuschlag-Streifen | Bausteine)
- Create: `apps/betrieb/src/components/angebot-blatt/Blatt.tsx` (Kopf, Einleitung, Positionstabelle, Summen, § 35a, Schluss)
- Create: `apps/betrieb/src/components/angebot-blatt/PositionenTabelle.tsx` (Zeilen, noch ohne Rechner)
- Create: `apps/betrieb/src/styles/angebot-blatt.css`
- Modify: `apps/betrieb/src/routes/_innen/anfragen/$id_.angebot.tsx` (rendert `AngebotSeite` statt `Rechner`)
- Modify: `apps/betrieb/src/components/rechner/FotoSpalte.tsx` (Überlagern unter 1550 px)
- Delete (am Ende von Task 9, wenn nichts mehr darauf zeigt): `Rechner.tsx`, `Vorschau.tsx`, `Fusszeile.tsx`

**Interfaces:**
- Consumes: Stand mit `eintraege`, `titel`, `text`, `einleitung`, `schluss` (Task 4), `positionsTextSetzenFn`,
  `angebotTexteSetzenFn`, `gueltigBisSetzenFn`, `useRechnerStand` (unverändert als Zustand und Speicher-Ablauf).
- Produces: `AngebotSeite({ anfrage, stand, regeln })`. Dazu `PositionenTabelle({ r, offenId, onOeffnen, kinder })`: `offenId`
  ist die Kalkulations-ID der offenen Position, und `kinder` rendert den Rechner (kommt in Task 7).

- [ ] **Step 1: Bauen nach dem Entwurf.**
  - **Blatt:** immer weiß, auch im dunklen Modus, mit eigenen hellen Variablen (`.blatt`).
  - **Kopf:**
    - Empfänger: Kunde/Objekt aus dem Stand. Ohne Kunde der Text „Kunde noch nicht gewählt“ und ein Link
      „Kunde wählen“ zu `$id_.angebot_.kunde`.
    - Datum = heute.
    - Gültig bis: änderbar, `gueltigBisSetzenFn`.
    - Leistungsort = Objekt bzw. „wie Anschrift“.
  - **Einleitung und Schluss:** Textfelder, die mitwachsen (`field-sizing: content`). Gespeichert wird beim Verlassen des
    Felds.
  - **Positionstabelle:** Spalten Pos., Beschreibung, Menge, Einh., Preis, Gesamt.
    - Leistungszeile: Titel, darunter das Textfeld (Platzhalter „Text zur Position (z. B. Umfang, Hinweise)“). Titel, Text
      und Preis kommen aus `vorschau(stand, artikel)` (`lib/rechner/vorschau.ts`, Artikel über `vorschauArtikelFn`), damit das
      Blatt genau die Zeilen zeigt, die an Haben gehen. Ohne Artikel gilt der Leistungsname.
    - Freie Zeile: Bezeichnung, Text, Preis, Haken „optional“, die optionale Summe in Klammern.
    - Anfahrt: immer zuletzt, „<km> km“, mit dem Hinweis „steht immer zuletzt“.
    - Eine geschlossene Leistungszeile zeigt `cursor: pointer`, eine zarte Tönung beim Darüberfahren und den Tooltip
      „Klicken zum Bearbeiten“.
  - **Summen:** Summe netto, zzgl. 19 % USt, Gesamtbetrag. Darunter der § 35a-Satz im Wortlaut von Haben (wie im Entwurf).
  - **Fotos links:** wie `FotoSpalte`, ab 1550 px offen, darunter zu. Geöffnet unter 1550 px liegen sie über dem Blattrand
    (Breite 340 px, Schatten), ohne die Seite zu verbreitern.
  - **Kopf der Seite:** „‹ Anfrage“, Titel, Status. Rechts die Knöpfe „Echtes PDF aus Haben“ (öffnet
    `$id_.angebot_.haben`) und „Weiter zum Versand“. Letzterer heißt bis Phase 6 „Weiter zu Kunde und Angebot“ und führt wie
    die alte `Fusszeile` weiter.
  - **„Wie PDF“:** Umschalter oben rechts. Er blendet alles aus, was nur zum Bearbeiten da ist (Streifen, Griffe, ×, Felder
    werden zu Text).
- [ ] **Step 2: Typecheck und Tests** grün.
- [ ] **Step 3: Im Browser prüfen** (Dev-Login `http://localhost:3100`) bei 1280 und 1568, hell und dunkel, an einem selbst
  angelegten Testangebot: Blatt, Texte speichern, Fotos auf/zu und Überlagern bei 1280.
- [ ] **Step 4: Commit** `feat(betrieb): Angebotsblatt mit Kopf, Texten, Positionen und Fotos`

### Task 7: Oberfläche – Rechner in der Position

**Files:**
- Create: `apps/betrieb/src/components/angebot-blatt/PositionRechner.tsx`
- Modify: `apps/betrieb/src/components/rechner/BereichKarte.tsx`, `PositionZeile.tsx`, `MengeStepper.tsx`, `ArtWahl.tsx`
- Modify: `apps/betrieb/src/lib/rechner/ansicht.ts` (`zuschlagSpalten` je Leistung, Kürzel)
- Modify: `apps/betrieb/src/styles/rechner.css`, `angebot-blatt.css`

**Interfaces:**
- Consumes: `bereichAnlegenFn`/`bereichAendernFn`/`bereichKopierenFn` (Task 5), `mengeLesen`, `bereichVorschlaege`,
  `EBENEN_WAHL` (Task 2).
- Produces: `PositionRechner({ r, a, kalkulation, regeln, ziel, onZiel, onFertig })`. Zeigt nur Bereiche mit
  `leistung` = Leistung der Kalkulation.

- [ ] **Step 1: Bauen nach dem Entwurf.**
  - **Offene Position:** ganz getönt `#f3f7fd`, links ein Balken von 3 px in `--accent`. Darin stehen Titel, Text und
    Rechner. Es ist immer nur eine Position offen.
  - **Spaltenköpfe** (Art, Menge, Zuschlagsspalten, Preis, Betrag) **einmal oben**, nicht je Bereich.
  - **Zuschlagsspalten** mit Kürzeln HÖ, VS, EW, ER und `title` mit dem vollen Namen. Spalten 44 px, Art mindestens 140 px.
  - **Bereichskopf:** grauer Hintergrund (`#eef1f4`, in der offenen Position `#e6ebf2`), runde Ecken, ohne Rahmen um den
    Bereich und zwischen den Bereichen ohne Linie.
    - Klick auf den Namen öffnet das Umbenennen.
    - Daneben „n Positionen“, „Ziel“, das Feld „Notiz für die Anlage“ und die Summe.
    - Ganz rechts das Menü ⋮ (senkrecht) mit Umbenennen, Ebene (Höhe) als Auswahl aus `EBENEN_WAHL`, Nach oben, Nach unten,
      Kopieren und Bereich entfernen (rot, gesperrt mit „Erst die Positionen entfernen“).
    - Die Notiz speichert `bereichAendernFn` mit `notiz` (Task 5) beim Verlassen des Felds.
  - **Zeilen:**
    - Art in normaler Schrift, umbrechend, nie abgeschnitten; das Maß klein und grau darunter.
    - Betrag in normaler Schrift. Zeilen ohne Kasten, getrennt durch eine feine Linie, die letzte ohne Linie.
    - Der Griff erscheint erst beim Darüberfahren.
  - **Mengenfeld** (`MengeStepper`): nimmt Text an. Beim Verlassen oder mit Enter wertet `mengeLesen` ihn aus. Bei Unsinn
    wird das Feld rot mit „Zahl oder Maße wie 10 × 5 eingeben“ und behält den alten Wert. − und + löschen das Maß.
  - **Fuß des Rechners:** links „+ Bereich“: ein Feld für den Namen und Vorschlags-Chips aus `bereichVorschlaege`; Enter oder
    ein Klick auf einen Chip legt den Bereich an. Rechts „Summe … · Festpreis …“ und der Knopf „Fertig“.
  - **Weg fällt:** „+ Position“ im Bereich (Positionen kommen über die Bausteine). Ein leerer Bereich zeigt „Leer. Kachel
    rechts antippen oder hierher ziehen.“
  - **Bleibt** aus der App: Einzelpreis von Hand, Teilen, Rechenweg, Höhe von Hand, Zuschlagszellen.
- [ ] **Step 2: Typecheck und Tests** grün.
- [ ] **Step 3: Im Browser prüfen** bei 1280 und 1568, hell und dunkel:
  - Bereich anlegen („Hof“ über einen Chip, „Weg ums Haus“ getippt),
  - umbenennen,
  - Ebene Dach (Höhe 30 % erscheint),
  - Terrasse kopieren,
  - Maß „10 x 5 + 3x2“ ergibt 56 m², „abc“ wird abgelehnt.
- [ ] **Step 4: Commit** `feat(betrieb): Rechner in der Position mit freien Bereichen, Maßen und Bereichsmenü`

### Task 8: Oberfläche – Verschieben, Entfernen mit Rückgängig, freie Position

**Files:**
- Modify: `apps/betrieb/src/components/angebot-blatt/PositionenTabelle.tsx`
- Create: `apps/betrieb/src/components/angebot-blatt/use-eintraege.ts` (Verschieben, Entfernen, Rückgängig)

**Interfaces:**
- Consumes: `eintragVerschiebenFn`, `leistungEntfernenFn`, `leistungWiederherstellenFn`, `zeileLoeschenFn`,
  `zeileWiederherstellenFn`, `zeileSpeichernFn` (Task 4).

- [ ] **Step 1: Bauen nach dem Entwurf.**
  - **Griff ⠿** links neben der Nummer, nur beim Darüberfahren oder mit Fokus sichtbar.
    - Ziehen zeigt eine blaue Einfügelinie über der Zielzeile.
    - Mit der Tastatur: Griff fokussieren, dann Pfeil hoch oder runter.
    - Die Anfahrt hat keinen Griff und ist kein Ziel; „ans Ende“ heißt vor die Anfahrt.
  - **Rotes ×** rechts neben der Zeile im Blattrand (24 px, `#c62828`), nur beim Darüberfahren oder mit Fokus sichtbar. Es
    entfernt sofort.
  - **Hinweis nach dem Entfernen:** `MeldungBanner` mit Aktion „Position entfernt“ und dem Knopf „Rückgängig“. Er bleibt, bis
    eine nächste Entfernung ihn ersetzt oder der Inhaber ihn schließt. Der Schnappschuss liegt nur im Browser-Zustand.
  - **Neue freie Position:** über die Kachel (Task 9) oder durch Ziehen der Kachel auf eine Stelle in der Tabelle; sie wird
    dort eingefügt (`zeileSpeichernFn`, dann `eintragVerschiebenFn`).
  - **„Wie PDF“** blendet Griff und × aus.
- [ ] **Step 2: Typecheck und Tests** grün.
- [ ] **Step 3: Im Browser prüfen:**
  - Fensterreinigung hinter Solar ziehen.
  - Zusatzzeile mit der Tastatur nach oben schieben.
  - Solar entfernen, dann eine Menge im Fenster ändern, dann „Rückgängig“: Solar ist an alter Stelle mit allem zurück.
  - Die Anfahrt bleibt immer zuletzt.
- [ ] **Step 4: Commit** `feat(betrieb): Positionen verschieben und mit Rückgängig entfernen`

### Task 9: Oberfläche – Zuschlag-Streifen und Bausteine

**Files:**
- Modify: `apps/betrieb/src/components/rechner/Zuschlagleiste.tsx` (Streifen: senkrechte, gleich große Kacheln)
- Modify: `apps/betrieb/src/components/rechner/Bausteine.tsx` (Suche, Gruppen aufklappbar, ✓, Sonstiges)
- Modify: `apps/betrieb/src/lib/rechner/bausteine.ts` + `bausteine.test.ts` (Filter für die Suche)
- Delete: `Rechner.tsx`, `Vorschau.tsx`, `Fusszeile.tsx` und ihre CSS-Reste, wenn nichts mehr darauf zeigt.

**Interfaces:**
- Consumes: `leistungHinzufuegenFn` (Task 4), `bausteinEinfuegenFn`.
- Produces: `bausteineFiltern(gruppen: BausteinGruppe[], suche: string): BausteinGruppe[]`. Sie vergleicht Name der Art
  oder der Leistung, ohne Groß/Klein und ohne Umlaut-Unterschied, „fugen“ findet also „Fugen“.

- [ ] **Step 1: Failing test** `bausteineFiltern`:
  - „harz“ liefert nur die Gruppe mit dem Treffer,
  - „“ liefert alle,
  - „xyz“ liefert eine leere Liste.
- [ ] **Step 2: Test laufen lassen**, erwartet FAIL.
- [ ] **Step 3: Funktion und Oberfläche bauen nach dem Entwurf:**
  - **Streifen** (96 px) zwischen Blatt und Bausteinen. Kacheln gleich hoch (72 px), oben das Kürzel der Gruppe, dann der
    Name, dann der Wert. Unten der Hinweis „Auf Position oder Bereich ziehen. Antippen: gilt für <Bereich>“. Ziehen und
    „scharf“ funktionieren wie bisher in `Zuschlagleiste`.
  - **Bausteine:**
    - oben die Suche, darunter „Antippen fügt hinzu zu: **<Bereich>**“,
    - je Leistung eine graue Kopfzeile mit Pfeil, Name, ✓ (wenn im Angebot) und der Zahl der Bausteine,
    - immer nur eine Gruppe offen: die zuletzt angeklickte; wechselt das Ziel zu einer anderen Leistung, deren Gruppe. Beim
      Suchen sind alle Gruppen mit Treffern offen; Esc leert die Suche, und das Feld behält beim Tippen den Fokus.
    - Kacheln alle 60 px hoch, Name 13,5 px dunkel, Preis 11,5 px grau. Beim Drücken `scale(0.97)`, Hover nur bei
      `(hover: hover) and (pointer: fine)`.
    - Favoriten bleiben als erste Gruppe, wenn welche gesetzt sind.
  - **Antippen einer Kachel:**
    - Ist das Ziel ein Bereich derselben Leistung, landet sie dort.
    - Sonst im ersten Bereich dieser Leistung.
    - Gibt es die Leistung noch nicht, legt `leistungHinzufuegenFn` sie an, die Position öffnet sich, und die Kachel landet
      im neuen Bereich.
    - Ziehen auf einen Bereich einer anderen Leistung zeigt keine Ablage.
  - **„Sonstiges“:** „Freie Position“ (antippen hängt sie ans Ende vor die Anfahrt; ziehen siehe Task 8) und „Aufmaß
    übernehmen“ gestrichelt und gesperrt.
- [ ] **Step 4: Tests, Typecheck, Lint** grün.
- [ ] **Step 5: Im Browser prüfen** bei 1280 und 1568, hell und dunkel:
  - Steinreinigung über eine Kachel hinzufügen.
  - „harz“ suchen.
  - Gruppen öffnen und schließen.
  - Zuschlag auf eine Zeile ziehen.
- [ ] **Step 6: Commit** `feat(betrieb): Zuschlag-Streifen und Bausteine mit Suche und aufklappbaren Gruppen`

### Task 10: Abschluss

**Files:**
- Create: `tectovia/docs/plans/2026-12-10-angebotsblatt-offen.md`
- Modify: `apps/betrieb/README.md` (Abschnitt Rechner: Angebotsblatt, Bereiche je Leistung)

- [ ] **Step 1: Gesamtprüfung** im Browser an einem frisch angelegten Testangebot (Fenster, Solar, Dachrinne, Stein), bei 1280
  und 1568, hell und dunkel, dazu am Handy bei 390 nur benutzbar:
  - „Echtes PDF aus Haben“ zeigt dieselben Zeilen in derselben Reihenfolge wie das Blatt, die Anfahrt zuletzt.
  - Titel mit Menge, Einleitung und Schluss stimmen mit dem Blatt überein.
  - Die Summe stimmt auf den Cent.
- [ ] **Step 2: Offen-Datei schreiben:** Abweichungen vom Entwurf (Spec §5), das Ergebnis zur Anrede (Task 3), Restpunkte. Dazu
  der Hinweis, dass Plan 2 (Einstellungen, Unterleistungen, Fork-Endpunkt) und Plan 3 (Anlage, Versand) folgen.
- [ ] **Step 3: Testdaten löschen** und prüfen, dass echte Anfragen unverändert sind.
- [ ] **Step 4: Commit** `docs(betrieb): Angebotsblatt – offene Punkte und README`
