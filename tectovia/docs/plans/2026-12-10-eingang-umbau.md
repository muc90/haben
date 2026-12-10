# Eingang-Umbau – Bauplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Der Eingang von Betrieb wird nach dem abgenommenen Entwurf umgebaut. Er hat drei Gruppen nach „Wer ist dran?“, einen Status wie in Haben, den nächsten Schritt in jeder Zeile, Filter mit Zähler, „Zusammenführen“ doppelter Anfragen, eine Spalte „Eingang“ und eine eigene Ansicht am Handy. Dazu kommen die Schnellsuche wie in Haben und das Tectovia-Zeichen in der Navigation.

**Architecture:**
- Eine reine Funktion (`src/lib/eingang-stand.ts`) leitet aus den Fakten einer Anfrage den Stand ab: Gruppe, Status, Auskunft und nächsten Schritt. Der Server sammelt diese Fakten (`eingang.ts`), die Liste zeigt nur an.
- Das Zusammenführen ist eine Transaktion auf dem Server. Sie verschiebt Fotos, Link, Angaben und Mails zur Ziel-Anfrage, ergänzt Kanäle und Notiz und löscht danach die Quelle.
- Die Schnellsuche ist ein Dialog im Innenrahmen, nachgebaut nach Hebens `CommandPalette`. Ihre Treffer liefert eine Server Function.

**Tech Stack:** wie bisher (TanStack Start/Router, React 19, Drizzle, Zod 4, Vitest). Keine neuen Pakete.

**Spec:**
- Entwurf (verbindlich für Aussehen, Texte und Verhalten, vom Inhaber am 10.12.2026 abgenommen): `/home/niels/Projects/haben/tectovia/docs/entwuerfe/phase-6-eingang.html`.
- Entscheidung „Anfrage oder Projekt?“: `tectovia/docs/specs/2026-12-08-betrieb-v1-design.md` §4.
- Hebens Regeln: `/home/niels/Projects/haben/DESIGN.md`, Abschnitte Status, Filter über Listen, Reihenfolge der Knöpfe, Befehlspalette, Hinweis mit Aktion und Leerzustand.

## Global Constraints

- Repo `/home/niels/Projects/haben`, Branch `tectovia/eingang` von `main`. Abkürzungen:
  - `B` = `docker compose run --rm -u bun -e TEST_DATABASE_URL=postgres://haben:haben@db:5432/haben_test app`
  - `TEST` = `B bun --bun vitest run`
  - `MIGRATE` = `docker compose run --rm -u bun -e BETRIEB_MIGRATION_DATABASE_URL=postgres://haben:haben@db:5432/betrieb app bun run --cwd apps/betrieb db:migrate`
- **Was geändert werden darf:**
  - Geändert werden nur `apps/betrieb/**` und `tectovia/**`. Haben (`apps/web`) bleibt unverändert, Code daraus wird nur gelesen und portiert.
  - Fremde, nicht eingecheckte Dateien nie bearbeiten oder stagen. Kein `git stash`.
- **Dev-Datenbank:**
  - **Niemals `docker compose down -v`.** Die Dev-DB `betrieb` hat echte Daten des Inhabers.
  - Testdaten danach löschen. Zusammenführen nie an echten Anfragen ausprobieren, nur an selbst angelegten.
- **Phasen-Grenze:** Gebaut werden nur Stände mit vorhandenen Daten. „Angebot verschickt / läuft ab / abgelaufen“, „Termin passt nicht“, „Neue Vorschläge“ und „Mangel gemeldet“ kommen mit Phase 6 und 7. `eingang-stand.ts` bekommt dafür keinen Code, nur einen Kommentar, wo sie einzuordnen sind (Regeln im Entwurf, Notizen).
- **Abweichungen vom Entwurf, weil Haben keine Toasts kennt:**
  - Ergebnisse und Fehler stehen als `MeldungBanner` über der Liste.
  - „Absagen“ (statt „Archivieren“) fragt wie bisher mit `ConfirmDialog` nach und sperrt den Foto-Link, genau wie `StatusAktionen`.
  - Zusammenführen bestätigt man im Dialog. Ein Rückgängig gibt es nicht, weil die Quelle gelöscht wird.
  - Der Umschalter „Feine Gruppen“ und die Entwurfsleiste sind nur Entwurf und werden nicht gebaut.
- **Wortlaut wie im Entwurf:**
  - Gruppen „Zu tun“, „Wartet“, „Angenommen, noch einzuplanen“; Untertitel „Kunde wartet auf Antwort“ und „Als Nächstes“.
  - Leertexte „Nichts zu tun.“, „Nichts offen beim Kunden.“, „Alle angenommenen Aufträge sind eingeplant.“
  - Platzhalter der Liste „Suchen: Name, Ort, Telefon, E-Mail“, der Schnellsuche „Suchen: Anfragen, Seiten, Aktionen“ (am Handy „Suchen“).
  - Leerer Eingang: „Noch keine Anfragen“ / „Sie kommen über das Formular auf der Website, per WhatsApp, E-Mail oder Telefon. Du kannst auch selbst eine anlegen.“
- **Status wie Haben:**
  - Die Klassen `.status`, `.status-{ok|info|warn}`, `.status-notice`, `.status-urgent` und `.status-draft` stehen schon in `src/styles/innen.css`. Sie werden benutzt, nicht neu erfunden.
  - Ruhig ist der Normalfall. `notice` gilt nur für Warnungen („Link abgelaufen“), `urgent` nur bei einer Frist von höchstens 7 Tagen.
- **Oberfläche:**
  - Innenteil wie Haben, Anrede „du“.
  - Prüfen am Desktop bei 1280 **und** 1568, am Handy bei 390, jeweils hell **und** dunkel.
  - Dateien ≤ 400 Zeilen, Funktionen ≤ ~80 Zeilen.
- Server Functions nur mit `inhaberMiddleware` + `fehlerMiddleware`, Zod an der Grenze, deutsche Meldungen.
- **Prüfungen vor jedem Commit:**
  - `TEST apps/betrieb --maxWorkers=2`
  - `docker compose run --rm -u bun app bun run lint` (Exit 0)
  - `B bun run typecheck`
  - Startet der Dev-Server neue Dateien nicht: `docker compose restart betrieb-innen`.
- Commits enden mit `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Nichts pushen.

## Review Focus

1. **Telefonnummern verschieden geschrieben:** „+49 160 4471208“, „0160/4471208“ und „0160 4471208“ gelten als gleich, kurze oder leere Nummern nie. Test in Task 2.
2. **Zusammenführen mit Konflikten:**
   - Beide Anfragen haben einen Foto-Link oder dieselbe Angabe → nichts geht verloren außer dem doppelten Link der Quelle. Die Fotos der Quelle stehen danach bei der Ziel-Anfrage.
   - Hat die Quelle ein Angebot, einen Auftrag oder eine Besichtigung, lehnt der Server ab.
   - Test in Task 3.
3. **Notiz läuft über:** Der angehängte Text lässt die Notiz nie über 2000 Zeichen wachsen. Gekürzt wird mit „…“. Test in Task 3.
4. **Suche:** Ohne Treffer in „Offen“, aber mit Treffern im Archiv, erscheint der Hinweis. Eine Suche nach einer Nummer mit Leerzeichen findet die Anfrage. Ein leerer Eingang zeigt keine Filterleiste. Test in Task 4.
5. **Tasten:** `/` in einem Eingabefeld öffnet die Schnellsuche nicht. Strg+K öffnet sie nicht, wenn ein anderer Dialog offen ist. Esc schließt sie. Test in Task 6.

---

### Task 1: Stand einer Anfrage (reine Funktion)

**Files:**
- Create: `apps/betrieb/src/lib/eingang-stand.ts`, `apps/betrieb/src/lib/eingang-stand.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type LinkStand = "kein" | "offen" | "erledigt" | "abgelaufen" | "gesperrt";
  export type EingangFakten = {
    status: "offen" | "besichtigung" | "abgesagt" | "erledigt";
    gelesen: boolean;
    erstelltAm: Date;
    link: { stand: LinkStand; gueltigBis: Date | null } ;
    fotos: { alle: number; inhaber: number; zuletzt: Date | null };
    angebot: null | { status: "entwurf" | "festgeschrieben"; geaendertAm: Date; festgeschriebenAm: Date | null; bruttoCent: number | null };
    auftrag: null | { status: "offen" | "eingeplant" | "erledigt" | "storniert"; dauerMinuten: number; sofortBeginnen: boolean | null; fruehestens: string | null; erstelltAm: Date };
    besichtigung: null | { datum: string; block: "vormittag" | "nachmittag" };
    telefon: string | null;
    doppeltVon: null | { id: string; erstelltAm: Date };
  };
  export type EingangGruppe = "zutun" | "wartet" | "angenommen" | "archiv" | "aus";
  export type StatusAnzeige = { wort: string; ton: "neutral" | "ok" | "info" | "warn"; stufe?: "notice" | "urgent"; entwurf?: boolean };
  export type NaechsterSchritt =
    | { art: "anrufen"; text: "Anrufen"; telefon: string }
    | { art: "zusammenfuehren"; text: "Zusammenführen …"; zielId: string }
    | { art: "seite"; text: string; ziel: "anfrage" | "foto-link" | "angebot" | "besichtigung" | "plantafel" };
  export type EingangStand = { gruppe: EingangGruppe; kundeWartet: boolean; status: StatusAnzeige; detail: string; schritt: NaechsterSchritt | null; zuletzt: Date; beginn: Date | null };
  export function eingangStand(f: EingangFakten, jetzt: Date): EingangStand;
  ```

- [ ] **Step 1: Tests schreiben.** Je Regel ein Test. Die erste passende Regel gewinnt, in dieser Reihenfolge:

  | # | Bedingung | Gruppe | Status (wort, ton, stufe) | Auskunft (detail) | nächster Schritt |
  |---|---|---|---|---|---|
  | 1 | status abgesagt / erledigt | archiv | „Abgesagt“ neutral / „Erledigt“ ok | `am TT.MM.` (zuletzt) | – |
  | 2 | auftrag eingeplant/erledigt/storniert | aus | – | – | – |
  | 3 | auftrag offen | angenommen | „Angenommen“ ok | `am TT.MM. · 3 Std. · ab sofort` bzw. `· ab TT.MM.` (Dauer wie `mengeText`/Plantafel: „2 Std. 30“) | seite „Einplanen“ → plantafel |
  | 4 | angebot festgeschrieben | zutun | „Festgeschrieben“ ok | `am TT.MM. · 490 €` (bruttoCent, ganze Euro ohne Nachkomma wenn rund) | seite „Angebot öffnen“ → angebot |
  | 5 | angebot entwurf | zutun | „Angebot in Arbeit“ neutral, entwurf | `zuletzt TT.MM.` | seite „Weiterrechnen“ → angebot |
  | 6 | !gelesen und doppeltVon | zutun, kundeWartet | „Neu“ info | `gehört wohl zu Anfrage vom TT.MM.` | zusammenfuehren |
  | 7 | !gelesen | zutun, kundeWartet | „Neu“ info | `n Fotos` oder leer | anrufen (mit Telefon), sonst null |
  | 8 | status besichtigung mit Termin | wartet | „Besichtigung“ neutral | `Mo 14.12., Vormittag` | – |
  | 9 | status besichtigung ohne Termin | zutun | „Besichtigung nötig“ neutral | `noch nicht eingeplant` | seite „Einplanen“ → besichtigung |
  | 10 | link erledigt oder fotos.inhaber > 0 | zutun | „Fotos da“ neutral | `n Fotos` | seite „Kalkulieren“ → angebot |
  | 11 | link offen | wartet | „Foto-Link offen“ neutral | `n Fotos · gilt bis TT.MM.` | – |
  | 12 | link abgelaufen | zutun | „Link abgelaufen“ warn notice | `seit TT.MM. · n Fotos` | seite „Link neu schicken“ → foto-link |
  | 13 | sonst (kein Link, gesperrt) | zutun | „Ohne Fotos“ neutral | `Foto-Link oder Besichtigung` (gesperrt: `Link gesperrt`) | seite „Foto-Link schicken“ → foto-link |

  - `zuletzt` = spätestes von erstelltAm, fotos.zuletzt, angebot.geaendertAm/festgeschriebenAm, auftrag.erstelltAm.
  - `beginn` nur bei Regel 3: sofortBeginnen → `jetzt`, sonst `fruehestens` 00:00 Europe/Berlin, sonst `auftrag.erstelltAm`.
  - Ein Test prüft „1 Foto“ gegenüber „2 Fotos“. Ein Test prüft, dass ein leerer Detailtext `""` ist und nie „undefined“.
- [ ] **Step 2:** `TEST apps/betrieb/src/lib/eingang-stand.test.ts` → FAIL.
- [ ] **Step 3:** Implementieren. Datumsformat über die vorhandenen Helfer in `src/lib/datum.ts` und `src/lib/geld.ts` (bei Bedarf dort ergänzen, mit Test). Am Ende ein Kommentarblock: Phase 6/7 ergänzen die Regeln „Termin passt nicht“ (zutun, kundeWartet, warn notice), „Angebot verschickt“ (wartet), „Läuft bald ab“ (≤ 7 Tage → zutun, warn urgent, „Nachfassen“), „Angebot abgelaufen“ (zutun, warn notice) und „Mangel gemeldet“ (zutun, kundeWartet, warn urgent).
- [ ] **Step 4:** Test → PASS, lint, typecheck.
- [ ] **Step 5:** Commit `feat(betrieb): Stand einer Anfrage für den Eingang`.

### Task 2: Eingang laden mit Fakten, Doppelten und Spalte Eingang

**Files:**
- Modify: `apps/betrieb/src/server/anfragen/eingang.ts` (neu schreiben), `apps/betrieb/src/server/functions/anfragen.ts`
- Create: `apps/betrieb/src/lib/telefon.ts` + Test, `apps/betrieb/src/server/anfragen/eingang.test.ts`
- Modify: `startStand` wird ersetzt durch `kundeWartetZahl`. `src/routes/_innen/index.tsx` bleibt lauffähig und zeigt die neue Zahl.

**Interfaces:**
- Consumes: `eingangStand`, `EingangFakten` (Task 1)
- Produces:
  ```ts
  // lib/telefon.ts
  export function telefonSchluessel(nummer: string | null): string | null; // nur Ziffern, +49/0049 → 0; < 6 Ziffern → null
  // server/anfragen/eingang.ts
  export type EingangZeile = { id: string; name: string; ort: string; leistungen: string[]; kanaele: string[]; eingangAm: Date; telefon: string | null; email: string | null; gelesen: boolean; stand: EingangStand };
  export type EingangDaten = { offen: EingangZeile[]; archiv: EingangZeile[] };
  export async function eingangLaden(db: Db, jetzt?: Date): Promise<EingangDaten>;
  export async function kundeWartetZahl(db: Db): Promise<number>;
  // server/functions/anfragen.ts
  export const eingangLadenFn; // GET, ohne Eingabe → EingangDaten
  export const kundeWartetZahlFn; // GET → number
  ```

- [ ] **Step 1:** Tests für `telefonSchluessel`: die drei Schreibweisen aus Review Focus 1 sind gleich, `null`/`""`/`"123"` → null.
- [ ] **Step 2:** DB-Tests in `eingang.test.ts`, mit `betriebTestDb` wie in `anfragen.test.ts`:
  - Eine Anfrage je Regel landet in der richtigen Gruppe.
  - Ein Auftrag mit Status „eingeplant“ fehlt in `offen`.
  - Bei zwei offenen Anfragen mit gleicher Nummer in anderer Schreibweise bekommt nur die neuere ungelesene `doppeltVon` = die ältere.
  - Hat die neuere ein Angebot, gibt es keinen Vorschlag.
  - Archivierte stehen in `archiv`.
  - `kanaele` = `[kanal, ...weitere_kanaele]`.
- [ ] **Step 3:** FAIL prüfen, dann implementieren:
  - Je Tabelle eine Abfrage für alle IDs, wie bisher: Link „fotos“, Fotos gruppiert (Anzahl je Quelle, `max(erstellt_am)`), jüngstes Angebot ohne „ersetzt“, Auftrag, Planeintrag „besichtigung“ mit dem frühesten Datum ab heute.
  - Die Spalte `weitere_kanaele` kommt aus Task 3. Bis dahin `kanaele = [kanal]`; Task 3 ergänzt die Spalte.
  - Sortierung: in „zutun“ erst kundeWartet, dann die übrigen, jeweils `zuletzt` aufsteigend. „wartet“ nach `zuletzt` aufsteigend, „angenommen“ nach `beginn` aufsteigend, „archiv“ nach `zuletzt` absteigend.
  - `kundeWartetZahl` = Anzahl offener Zeilen mit `stand.kundeWartet`. Sie rechnet wie `eingangLaden`, nur ohne die Zeilen zurückzugeben.
- [ ] **Step 4:** PASS, lint, typecheck. Commit `feat(betrieb): Eingang lädt Stand, Doppelte und Eingangsdatum`.

### Task 3: Zusammenführen auf dem Server

**Files:**
- Create: `apps/betrieb/drizzle/0022_anfrage_kanaele.sql` (mit drizzle-kit erzeugt), `apps/betrieb/src/server/anfragen/zusammenfuehren.ts`, `…/zusammenfuehren.test.ts`
- Modify: `apps/betrieb/src/server/db/schema.ts` (`weitereKanaele: text("weitere_kanaele").array().notNull().default(sql\`'{}'\`)` an `anfrage`), `eingang.ts` (kanaele), `functions/anfragen.ts`

**Interfaces:**
- Produces:
  ```ts
  export async function anfrageZusammenfuehren(db: Db, quelleId: string, zielId: string, jetzt?: Date): Promise<{ zielId: string }>;
  export const anfrageZusammenfuehrenFn; // POST { quelleId: guid, zielId: guid }
  export async function zusammenfuehrenKandidaten(db: Db, quelleId: string, suche: string): Promise<{ id: string; name: string; ort: string; kanaele: string[]; eingangAm: Date; statusWort: string; grund: "telefon" | "email" | null }[]>; // max 6, Grund zuerst, dann neueste
  export const zusammenfuehrenKandidatenFn; // GET { quelleId, suche }
  ```
- Fehlertexte (`EingabeFehler`), wörtlich:
  - „Eine Anfrage lässt sich nicht mit sich selbst zusammenführen.“
  - „Diese Anfrage gibt es nicht mehr.“
  - „Archivierte Anfragen lassen sich nicht zusammenführen.“
  - „Diese Anfrage hat schon ein Angebot, einen Auftrag oder eine Besichtigung und lässt sich deshalb nicht mehr hinzufügen.“

- [ ] **Step 1:** DB-Tests: Bewegen, Konflikte (Review Focus 2), Notiz-Kürzung auf genau 2000 Zeichen (Review Focus 3), alle vier Ablehnungen, Kandidaten mit Grund „telefon“ zuerst.
- [ ] **Step 2:** FAIL prüfen.
- [ ] **Step 3: Implementieren.** Eine Transaktion; beide Zeilen werden mit `FOR UPDATE` in ID-Reihenfolge gesperrt. Dann:
  - Fotos und Mail-Protokoll der Quelle bekommen die `anfrage_id` des Ziels.
  - Angaben der Quelle wandern nur, wenn das Ziel diesen `schluessel` nicht hat.
  - Der Foto-Link der Quelle wandert nur, wenn das Ziel keinen hat.
  - Ziel: `weitere_kanaele` um Kanal und weitere Kanäle der Quelle ergänzen (ohne Doppelte, ohne den eigenen Kanal), `gelesen_am = null`.
  - Ziel: leere Felder `email`, `telefon`, `strasse`, `plz`, `wunschzeitraum` aus der Quelle füllen.
  - Ziel: an die Notiz eine Zeile anhängen: `Zusammengeführt am TT.MM.JJJJ: Anfrage vom TT.MM. (WhatsApp): <nachricht oder „ohne Nachricht“>`, auf 2000 Zeichen gekürzt.
  - Zuletzt die Quelle löschen.
  - Die Migration erzeugen und mit `MIGRATE` einspielen. Prüfen, dass `betrieb_kunde` weiter einfügen kann; die Spalte hat einen Default und braucht kein Recht.
- [ ] **Step 4:** PASS, lint, typecheck. Commit `feat(betrieb): Anfragen zusammenführen`.

### Task 4: Eingangsliste am Desktop

**Files:**
- Modify: `apps/betrieb/src/routes/_innen/eingang.tsx`, `apps/betrieb/src/components/anfragen/EingangListe.tsx` (neu schreiben), `apps/betrieb/src/components/anfragen/eingang-liste.test.ts`, `apps/betrieb/src/styles/anfragen.css`
- Create:
  - `apps/betrieb/src/components/anfragen/EingangZeile.tsx`
  - `apps/betrieb/src/components/anfragen/EingangFilter.tsx`
  - `apps/betrieb/src/components/anfragen/ZusammenfuehrenDialog.tsx`
  - `apps/betrieb/src/components/StatusAnzeige.tsx` (Punkt, Wort, Auskunft mit den Klassen aus innen.css)
  - `apps/betrieb/src/lib/eingang-filter.ts` + Test

**Interfaces:**
- Consumes: `EingangDaten`, `EingangZeile` (Task 2); `anfrageZusammenfuehrenFn`, `zusammenfuehrenKandidatenFn` (Task 3); `statusSetzenFn` (vorhanden); `ZeilenMenue`, `ConfirmDialog`, `MeldungBanner`, `useAktion` (vorhanden)
- Produces:
  ```ts
  // lib/eingang-filter.ts
  export function passtZurSuche(z: EingangZeile, suche: string): boolean; // Name, Ort, E-Mail (Teiltext, ohne Groß/klein), Telefon über telefonSchluessel ab 3 Ziffern
  export function zaehlerText(treffer: number, gesamt: number, archiv: boolean, gefiltert: boolean): string; // „18 Anfragen“, „2 von 18 Anfragen“, „1 archivierte Anfrage“, „1 von 2 archivierten Anfragen“
  export function gruppieren(zeilen: EingangZeile[]): { zutun: { kundeWartet: EingangZeile[]; alsNaechstes: EingangZeile[] }; wartet: EingangZeile[]; angenommen: EingangZeile[] };
  ```
- Suche in der Adresse: `?suche=…&archiv=true` (`validateSearch`). Gefiltert wird im Browser, die Daten kommen einmal mit `eingangLadenFn`.

- [ ] **Step 1: Tests**
  - `eingang-filter.test.ts`: Review Focus 4 und alle vier Zählertexte.
  - `eingang-liste.test.ts` mit `renderToStaticMarkup` wie bisher:
    - Spaltenköpfe Name, Ort, Leistungen, Eingang, Stand.
    - Die Untertitel „Kunde wartet auf Antwort“ und „Als Nächstes“ erscheinen nur, wenn sie Zeilen haben.
    - Eine leere Gruppe zeigt ihren Leertext.
    - Der Name ist ein Link auf `/anfragen/{id}`, ungelesen mit `(ungelesen)`.
    - Anrufen ist `<a href="tel:01604471208">`.
    - Der leere Eingang zeigt „Noch keine Anfragen“ und den Knopf „Neue Anfrage“, aber keine Filterleiste.
    - Ohne Treffer mit Archivtreffern steht „1 im Archiv anzeigen“.
- [ ] **Step 2:** FAIL prüfen.
- [ ] **Step 3: Implementieren nach dem Entwurf.**
  - **Zeile (`.cols`, 6 Spalten):** Der Name-Link spannt sich mit `::after` über die ganze Zeile, Knöpfe liegen mit `z-index` darüber.
  - **Spalte Eingang:** `eingangsDatum(eingangAm)` (heute/gestern mit Uhrzeit, bis 6 Tage „vor n Tagen“, danach `Mo 23.11.`; den Helfer in `datum.ts` mit Test entsprechend anpassen), darunter die Kanäle. Das `title`-Attribut zeigt `Eingegangen Mo, 23.11.2026, 09:40 Uhr`.
  - **Stand:** `StatusAnzeige`, `margin-left:12px`.
  - **Knöpfe:** `btn btn-sm` für den Schritt, danach `ZeilenMenue` mit dem `label` `Aktionen für {Name}`.
  - **Was die Schritte tun:**
    - „seite“ navigiert über `Link`: anfrage → `/anfragen/$id`, foto-link → `/anfragen/$id#foto-link` (der Karte `FotoLinkKarte` `id="foto-link"` geben), angebot → `/anfragen/$id/angebot`, besichtigung → `/anfragen/$id#besichtigung`, plantafel → `/plan`.
    - „zusammenfuehren“ öffnet den Dialog.
  - **Menü ⋯:**
    - „Anfrage öffnen“.
    - „Anrufen (Nummer)“, nur mit Telefon.
    - „Mit anderer Anfrage zusammenführen …“, nur offene Anfragen ohne Angebot oder Auftrag.
    - Eine Linie, dann „Absagen …“ (danger, `ConfirmDialog` mit dem Text aus `StatusAktionen`). Im Archiv steht stattdessen „Wieder öffnen“.
  - **`ZusammenfuehrenDialog`:**
    - Titel „Mit bestehender Anfrage zusammenführen“, Text wie im Entwurf.
    - Ein Suchfeld lädt die Kandidaten (verzögert um 200 ms). Die Radio-Liste zeigt den Grund „gleiche Telefonnummer“ bzw. „gleiche E-Mail“.
    - Der Hauptknopf heißt „Zusammenführen“. Danach zeigt ein Banner „Mit der Anfrage von {Name} zusammengeführt.“, die Liste lädt neu (`router.invalidate()`), und die Zielzeile leuchtet 1,6 s mit `.markiert` (`@keyframes` nur auf `background-color`).
    - Solange der Dialog offen ist oder der Knopf „Zusammenführen …“ Zeiger oder Fokus hat, trägt die Zielzeile `.ziel` (`--accent-soft`).
  - **Filterleiste** (`role="search"`, `aria-label="Anfragen filtern"`):
    - Suchfeld bis 360 px mit Leeren-Knopf; Esc im Feld leert es.
    - Chips „Offen“ / „Archiv“.
    - Der Zähler rechts als `role="status"`.
    - Fehlt ganz, wenn es weder offene noch archivierte Anfragen gibt.
  - **Ohne Treffer:** Karte „Keine offene Anfrage passt zu „…“.“ mit „n im Archiv anzeigen · Filter zurücksetzen“ (bzw. umgekehrt im Archiv). Beim Suchen fallen leere Gruppen weg.
  - **Gruppen:**
    - Karte `.gruppe` mit dem Kopf `h2` + Anzahl.
    - „Wartet“ hat den Hinweis „auf Fotos oder Besichtigung“; die übrigen Wörter des Entwurfs kommen mit Phase 6.
    - „Angenommen“ hat rechts `btn btn-sm` „Zur Plantafel“.
  - **Farben:** Namen in `--ink`, 500. Ungelesen in `--accent-ink`, 700, mit einem Punkt von 7 px davor.
  - Hover der Zeilen nur unter `@media (hover:hover) and (pointer:fine)`.
- [ ] **Step 4:** PASS, lint, typecheck.
- [ ] **Step 5: Prüfen im Browser.**
  - Bei 1280 und 1568, hell und dunkel.
  - Testanfragen über „Neue Anfrage“ anlegen, darunter zwei mit derselben Nummer, und einmal zusammenführen.
  - Danach die Testanfragen absagen und in der DB löschen.
- [ ] **Step 6:** Commit `feat(betrieb): Eingang nach Entwurf (Gruppen, Status, Schritte, Filter, Zusammenführen)`.

### Task 5: Eingang am Handy

**Files:**
- Modify: `apps/betrieb/src/styles/anfragen.css`, `EingangListe.tsx`, `EingangZeile.tsx`
- Create: `apps/betrieb/src/components/anfragen/SprungLeiste.tsx`
- Create: `apps/betrieb/src/lib/eingang-klappen.ts` + Test. Zustand in `localStorage` unter `betrieb.eingang.zu`, Vorgabe `{ wartet: true, angenommen: true }`.

**Interfaces:**
- Produces: `export function klappZustandLesen(): Record<"wartet" | "angenommen", boolean>; export function klappZustandSchreiben(z: Record<"wartet" | "angenommen", boolean>): void;` Beide sind tolerant gegen fehlenden Speicher oder kaputtes JSON.

- [ ] **Step 1:** Test für Lesen und Schreiben, mit kaputtem JSON und ohne `localStorage`.
- [ ] **Step 2: Bis 899 px nach dem Entwurf.**
  - **Karte je Zeile**, Rasterflächen: „name eingang“ / „ort ort“ (Ort · Leistungen) / „stand stand“ / „aktionen aktionen“.
  - **Kanal** neben der Zeit.
  - **Kartenfuß:**
    - Telefon-Knopf (`btn btn-sm btn-icon`, `aria-label="{Name} anrufen"`) links mit `margin-right:auto`.
    - Rechts der nächste Schritt und ⋯, 44 px hoch, Abstand 8 px.
    - Der Ungelesen-Punkt liegt innerhalb der Karte.
  - **Sprungleiste** (`nav aria-label="Springen zu"`):
    - Eine Leiste mit drei Feldern „Zu tun n · Wartet n · Angenommen n“.
    - Bleibt mit `position:sticky` unter der Kopfleiste stehen.
    - Ein Sprung klappt die Zielgruppe auf.
    - Fehlt beim Suchen und im Archiv.
  - **Zuklappen:**
    - „Wartet“ und „Angenommen“ klappen über einen Pfeil-Knopf (`aria-expanded`, `aria-controls`) und über einen Tipp auf den Kopf.
    - Zugeklappt nennt der Kopf `n brauchen dich` (warn notice), wenn darin Zeilen mit `ton: "warn"` stehen.
    - „Zur Plantafel“ im Kopf fehlt am Handy.
  - Am Desktop ist nichts davon zu sehen.
- [ ] **Step 3:** Im Browser bei 390 hell und dunkel prüfen: nichts abgeschnitten, kein seitliches Rollen.
- [ ] **Step 4:** PASS, lint, typecheck. Commit `feat(betrieb): Eingang am Handy (Karten, Sprungleiste, Zuklappen)`.

### Task 6: Schnellsuche

**Files:**
- Create:
  - `apps/betrieb/src/components/Schnellsuche.tsx`
  - `apps/betrieb/src/lib/schnellsuche.ts` + Test (statische Seiten und Aktionen, Filter, Tasten-Bedingung)
  - `apps/betrieb/src/server/anfragen/suche.ts` + Test
  - `apps/betrieb/src/styles/schnellsuche.css` (in `styles/links.ts` eintragen)
- Modify: `apps/betrieb/src/components/InnenRahmen.tsx`, `apps/betrieb/src/components/NavLeiste.tsx` (Knopf „Suche“ unter der Marke in beiden Fassungen, am Handy Lupe neben „Menü“; den Kommentar „Ohne … Schnellsuche“ anpassen), `functions/anfragen.ts`

**Interfaces:**
- Produces:
  ```ts
  // server/anfragen/suche.ts
  export type SuchTreffer = { id: string; name: string; ort: string; leistungen: string[]; eingangAm: Date; archiviert: boolean; status: StatusAnzeige; detail: string };
  export async function anfragenSuchen(db: Db, suche: string): Promise<SuchTreffer[]>; // leer → 5 neueste offene; sonst max 8 aus offen+archiv, Stand über eingangStand
  export const anfragenSuchenFn; // GET { suche: string max 100 }
  // lib/schnellsuche.ts
  export const SEITEN: readonly { titel: string; kontext: string; to: string; icon: IconName }[]; // Eingang, Plantafel, Einstellungen (+ Kunden erst, wenn es die Seite gibt)
  export const AKTIONEN: readonly { titel: string; kontext: string; to: string }[]; // „Neue Anfrage“ → /anfragen/neu
  export function oeffnetSchnellsuche(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean }, imFeld: boolean, dialogOffen: boolean): boolean;
  ```

- [ ] **Step 1: Tests**
  - Für `oeffnetSchnellsuche` alle Fälle aus Review Focus 5.
  - Für `anfragenSuchen` (DB): Treffer über Name, Ort, E-Mail und Telefon mit Leerzeichen. Archivierte haben `archiviert: true`. Eine leere Suche liefert 5 offene.
- [ ] **Step 2:** FAIL prüfen.
- [ ] **Step 3: Implementieren.**
  - **Vorbild:** Bedienung und Aussehen von `apps/web/src/components/CommandPalette.tsx` und `PaletteListbox.tsx` lesen und vereinfacht portieren. Dazu gehören:
    - `<dialog>` bis 720 px mit festem Abstand oben.
    - Ein Feld mit `role="combobox"`, `aria-activedescendant` und `aria-controls`.
    - Treffergruppen „Anfragen“ (ohne Suche „Zuletzt“) mit „Alle anzeigen“ → `/eingang?suche=…` (bzw. `&archiv=true`, wenn alle Treffer archiviert sind), „Seiten“, „Aktionen“.
    - Eine Zeile mit Symbolkachel, Titel und Kontext (`Ort · Leistungen · Eingang Mo 23.11.` mit „ · archiviert“) und rechts der Status ohne Kürzen.
    - ↑ ↓ Enter Esc, und die Maus setzt die aktive Zeile.
  - **Am Handy:** Vollbild mit „Abbrechen“ neben dem Feld, ohne Fuß und ohne seitliches Rollen.
  - **Tasten:** Strg/⌘+K und `/` (außerhalb von Feldern, wenn kein anderer Dialog offen ist), angemeldet in `InnenRahmen`.
  - Die Suche fragt erst nach 150 ms Pause und verwirft veraltete Antworten.
- [ ] **Step 4:** PASS, lint, typecheck. Im Browser Desktop und Handy prüfen. Commit `feat(betrieb): Schnellsuche wie in Haben`.

### Task 7: Tectovia-Zeichen, Zahl am Eingang, Doku

**Files:**
- Create: `apps/betrieb/src/components/TectoviaZeichen.tsx` (inline SVG, helle Fassung: Fensterkreuz `#F7F6F2`, Stern `#D9A05B`; Quelle `/home/niels/Projects/tectovia-app/public/brand/tectovia-mark-inverse.svg`, `role="img"`, `aria-label="Tectovia"`)
- Modify:
  - `NavLeiste.tsx`: Marke mit Zeichen statt Buchstabe, 30 px in der Leiste, 24 px oben am Handy, daneben weiter der Name.
  - `NavLeiste.tsx`: Zahl am Eingang aus `kundeWartetZahlFn`, als Kreis `--accent` mit 11 px weißer Schrift, `aria-hidden`; das `aria-label` des Links lautet „Eingang, n warten auf Antwort“. Den Kommentar „Haben zeigt keine Zahlen“ durch die Entscheidung vom 10.12.2026 ersetzen.
  - `src/routes/_innen.tsx`: die Zahl im `beforeLoad` mitladen, nach Aktionen über `router.invalidate()`.
  - `src/routes/_innen/index.tsx`: Text mit der neuen Zahl.
  - `apps/betrieb/README.md`: Abschnitt Eingang und Schnellsuche.
  - `tectovia/docs/specs/2026-12-08-betrieb-v1-design.md` §7, Zeile „Eingang“: Verweis auf den Entwurf und die drei Gruppen.
  - Neu: `tectovia/docs/plans/2026-12-10-eingang-umbau-offen.md` für Abweichungen und offene Punkte (Phase-6/7-Stände, Sammelaktionen, Kunden in der Schnellsuche).
- [ ] **Step 1:** Ein Test in `rahmen.test.ts` oder bei der Navigation: Die Zahl erscheint nur bei n > 0, und das `aria-label` enthält sie.
- [ ] **Step 2:** Implementieren. Im Browser die Navigation eingeklappt und ausgeklappt, am Handy, hell und dunkel ansehen.
- [ ] **Step 3:** Gesamtlauf: `TEST apps/betrieb --maxWorkers=2`, lint, typecheck und `B bun run --cwd apps/betrieb build` ohne Fehler.
- [ ] **Step 4:** Commit `feat(betrieb): Tectovia-Zeichen, Zahl am Eingang, Doku zum Eingang`.
