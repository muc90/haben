# Anfrage als Vorgang – Bauplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Die Seite einer Anfrage wird zur übersichtlichen Seite des ganzen Vorgangs: ein Hauptknopf für den nächsten Schritt, der Weg von der Anfrage bis zur Zahlung, Reiter für Fotos, Angebot, Nachrichten und Verlauf, dazu Telefonnotizen, Wiedervorlage und Hinweise zum Objekt.

**Architecture:** Die Route `/anfragen/$id` bleibt, der Reiter steht in der Adresse (`?reiter=…`, Muster wie `?bereich=` der Einstellungen). Was die Seite zeigt, leiten reine Funktionen aus den Fakten ab, die `anfrageDetail` liefert: der Weg, die Nachrichtenliste, der Verlauf. Status und Hauptknopf kommen aus der vorhandenen Funktion `eingangStand` (`src/lib/eingang-stand.ts`), damit Eingang und Seite nie auseinanderlaufen. Neu in der Datenbank sind nur eine Spalte für die Wiedervorlage und eine Tabelle für Notizen zu Gesprächen.

**Tech Stack:** wie bisher, keine neue Abhängigkeit.

**Spec:** Entwurf `tectovia/docs/entwuerfe/anfrage-ansicht.html` (vom Inhaber am 10.12.2026 angesehen; Aufbau, Texte und Zustände daraus) und die Entscheidungen des Inhabers vom 10.12.2026 (unten). Übergeordnet: `tectovia/docs/specs/2026-12-08-betrieb-v1-design.md`, Abschnitt 7 „Bildschirme“.

## Entscheidungen des Inhabers (10.12.2026)

- Diese Ansicht kommt **vor** Phase 6, nur mit dem, was es heute gibt: Kopf, Weg, die Reiter Übersicht, Fotos, Angebot, Nachrichten, Verlauf. Phase 6 füllt Termine und Dokumente und ergänzt Nachrichten und Verlauf; der Reiter Nachkalkulation kommt mit Phase 7 und erscheint vorher nicht.
- Telefonnotizen als einfache Notiz mit Datum. Antworten der Kunden per E-Mail liest Betrieb nicht mit.
- Wiedervorlage: ein Datum je Vorgang, am Tag erscheint der Vorgang im Eingang unter „Zu tun“.
- „Angebot geöffnet am …“ kommt mit Phase 6 (`link.zuletzt_benutzt_am` des Angebots-Links), nicht in diesem Plan.
- Hinweise zum Objekt (Zugang, Hund, Wasser, Parken) kommen mit dieser Ansicht.
- Übersicht am Desktop dreispaltig: links Kontakt, Objekt, „Früher beim Kunden“, Notiz; Mitte Inhalt; rechts „Als Nächstes“ als schmale Karte. Drei Spalten ab 1100 px Breite des Inhalts, Breite bis 1680 px.

## Global Constraints

- Worktree `/home/niels/Projects/haben-phase-6`, eigener Branch `tectovia/anfrage-ansicht` aus dem Stand nach Plan 2 des Angebotsblatts. Im Hauptordner arbeitet ein anderer Agent: dort nichts ändern, nichts stagen, kein `git stash`.
- Geändert werden nur `apps/betrieb/**` und `tectovia/**`. Nicht anfassen: `src/components/rechner/**`, `src/components/angebot-blatt/**`, `src/lib/rechner/**`.
- **Vor der ersten Änderung an der Oberfläche:** Bildschirmfotos „vorher“ der heutigen Anfrage-Seite (Skill `pr-screenshots`), Desktop und 390 px, hell und dunkel.
- **Migration zuletzt erzeugen** (Journal auf dem Zielbranch prüfen, sonst erst rebasen); bestehende Migrationen nie ändern, `drizzle/meta/` nie von Hand schreiben. Niemals `docker compose down -v`.
- `kunde.anfrage`: Die Rolle `betrieb_kunde` hat dort nur ein INSERT auf Spalten (Migration 0019). Neue Spalten bekommt sie nicht; Test in `rechte.test.ts`.
- Innenteil wie Haben (`DESIGN.md`): Status als Punkt und Wort, Karten mit 20 px Innenabstand, Hauptaktion als letzter Knopf, keine Toasts, „du“. Prüfen bei 390, 1180 und 1568 px, hell und dunkel. Tippziele am Handy mindestens 44 px.
- Kein Bauteil der Seite über 400 Zeilen, keine Funktion über ~80 Zeilen, keine Klassen. Die Reiter liegen in eigenen Dateien.
- `apps/betrieb` hat keine Playwright-Tests: geprüft wird mit Vitest (reine Funktionen, Postgres-Tests neben dem Modul, Komponenten mit `renderToStaticMarkup` wie `src/components/rahmen.test.ts`) und einmal von Hand im Browser.
- Vor jedem Commit: betroffene Tests, `bun run lint`, `bun run typecheck`. Commits enden mit `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`. Nichts pushen.

## Nicht in diesem Plan

- Reiter Termine und Dokumente, Meldungen der Kunden, „geöffnet am“ (Phase 6); Reiter Nachkalkulation, Einsatzfotos, Rechnung und Zahlstand (Phase 7).
- „Früher beim Kunden“ über die Anfragen desselben Haben-Kontakts hinaus (Kundenseite, Phase 7).
- Nachträge, Mängelmeldungen, Aufmaß.

## Review Focus

1. **Seite und Eingang widersprechen sich:** Status und Hauptknopf der Seite kommen aus `eingangStand`; für jede Zeile der Tabelle in dessen Tests zeigt die Seite denselben Status und denselben Schritt. Test in Task 2.
2. **Alte Lesezeichen:** `/anfragen/<id>?reiter=quatsch` und `?reiter=nachkalkulation` (noch nicht vorhanden) zeigen die Übersicht, kein Fehler. Test in Task 3.
3. **Wiedervorlage am Tageswechsel:** Fällig ist sie am Tag selbst nach Europe/Berlin, auch um 23:30 Uhr UTC des Vortags; eine vergangene bleibt fällig, bis sie erledigt oder verschoben ist. Test in Task 5.
4. **Lange und leere Inhalte:** Anfrage ohne Telefon, ohne E-Mail, ohne Nachricht, mit 80 Fotos, mit 60 Nachrichten, Name mit 80 Zeichen: nichts läuft seitlich über, leere Abschnitte sagen, was fehlt. Test in Task 3 und 4.
5. **Abgesagt und zusammengeführt:** Eine abgesagte Anfrage zeigt keinen Hauptknopf für ein neues Angebot; Notizen und Wiedervorlage der Quelle gehen beim Zusammenführen auf das Ziel über. Test in Task 4 und 5.

---

### Task 1: Datenmodell: Wiedervorlage und Notizen

**Files:**
- Create: `src/server/db/schema-vorgang.ts`, `drizzle/00NN_*.sql` (erzeugt), `src/server/anfragen/notizen.ts` + Test, `src/server/anfragen/wiedervorlage.ts` + Test
- Modify: `src/server/db/schema.ts` (Spalte, Re-Export), `drizzle.config.ts`, `src/server/db/rechte.test.ts`, `src/server/anfragen/zusammenfuehren.ts` + Test, `src/server/functions/anfragen.ts`

**Interfaces (Produces):**
- `kunde.anfrage.wiedervorlage_am date null` (nur der Innenteil schreibt).
- `innen.gespraechsnotiz`: `id uuid pk`, `anfrage_id uuid not null` (FK `kunde.anfrage`, cascade), `art text check (telefon|persoenlich|sonstiges)`, `text text not null check (char_length between 1 and 2000)`, `erstellt_am timestamptz not null default now()`; Index auf `anfrage_id`.
- `notizAnlegen(db, e: { anfrageId: string; art: "telefon" | "persoenlich" | "sonstiges"; text: string }): Promise<{ id: string }>`, `notizLoeschen(db, id: string): Promise<void>`, `notizenVon(db, anfrageId): Promise<{ id: string; art: string; text: string; erstelltAm: Date }[]>` (neueste zuerst).
- `wiedervorlageSetzen(db, anfrageId: string, am: string | null): Promise<void>`: `am` ist `YYYY-MM-DD`, heute oder später (Europe/Berlin); `null` löscht sie.
- Server Functions `notizAnlegenFn`, `notizLoeschenFn`, `wiedervorlageSetzenFn`.

- [x] **Step 1:** Tests schreiben: `betrieb_kunde` kann `anfrage` weiterhin mit den Spalten des Formulars einfügen, aber nicht mit `wiedervorlage_am` (42501) und hat keinen Zugriff auf `innen.gespraechsnotiz`; `notizAnlegen` lehnt leeren Text und Text mit 2001 Zeichen ab („Die Notiz ist leer.“ / „Die Notiz ist zu lang.“) und unbekannte Anfrage („Diese Anfrage gibt es nicht.“); `notizenVon` liefert neueste zuerst; `wiedervorlageSetzen` lehnt gestern ab („Die Wiedervorlage liegt in der Vergangenheit.“), nimmt heute an, `null` löscht; Zusammenführen hängt die Notizen der Quelle ans Ziel und übernimmt die frühere der beiden Wiedervorlagen.
- [x] **Step 2:** Tests laufen lassen, erwartet: rot (Tabelle und Funktionen fehlen).
- [x] **Step 3:** Schema, Migration (`db:generate`), Funktionen, Server Functions.
- [x] **Step 4:** Tests grün; Migration in der Dev-DB einspielen.
- [x] **Step 5:** Commit `feat(betrieb): Gesprächsnotizen und Wiedervorlage an der Anfrage`.

---

### Task 2: Reine Funktionen: Weg, Nachrichten, Verlauf

**Files:**
- Create: `src/lib/vorgang-weg.ts` + Test, `src/lib/vorgang-nachrichten.ts` + Test, `src/lib/vorgang-verlauf.ts` + Test
- Modify: `src/server/anfragen/detail.ts` + Test (liefert die Fakten)

**Interfaces:**
- Consumes: `eingangStand`, `EingangFakten` (`src/lib/eingang-stand.ts`); `notizenVon` (Task 1).
- Produces:
```ts
export type WegSchritt = { schluessel: "anfrage" | "fotos" | "angebot" | "annahme" | "termin" | "einsatz" | "rechnung" | "bezahlt"; titel: string; stand: "fertig" | "jetzt" | "offen"; detail: string };
/** Immer acht Schritte in dieser Reihenfolge; genau einer ist „jetzt“, außer alles ist fertig oder die Anfrage ist abgesagt (dann keiner) */
export function vorgangWeg(f: VorgangFakten, heute: string): WegSchritt[];

export type Nachricht = { id: string; richtung: "an_kunde" | "vom_kunden" | "notiz"; kanal: string; text: string; neben: string | null; am: Date; fehler: string | null };
/** Mails aus mail_versand, Eingänge des Kunden (Anfrage, Fotos abgeschickt) und Gesprächsnotizen, neueste zuerst */
export function nachrichtenListe(f: VorgangFakten): Nachricht[];

export type VerlaufEintrag = { am: Date; text: string; vomKunden: boolean };
export function vorgangVerlauf(f: VorgangFakten): VerlaufEintrag[];
```
- `AnfrageDetail` bekommt: `eingang: EingangFakten` (dieselben Fakten wie im Eingang, über eine gemeinsame Funktion aus `eingang.ts`), `mails: MailZeile[]` für **alle** Arten (bisher nur `foto_link`), `notizen`, `wiedervorlageAm: string | null`, `objekt: { id: string; bezeichnung: string | null; strasse: string; plz: string; ort: string; hinweise: string | null } | null`, `frueher: { anfrageId: string; am: Date; leistungen: string[]; status: string }[]` (andere Anfragen mit demselben `haben_kontakt_id`, höchstens 5), `angebote: { id: string; status: string; nummer: string | null; summeCent: number; erstelltAm: Date }[]` (alle Fassungen, neueste zuerst). `VorgangFakten` ist `AnfrageDetail`.

Texte des Wegs (Detailzeile): Anfrage „02.12.“; Fotos „Link verschickt“ / „12 Fotos, 03.12.“ / „Besichtigung am …“; Angebot „kalkulieren“ / „in Arbeit“ / „321,00 €, 10.12.“; die Schritte ab Annahme bleiben in diesem Plan „offen“ mit leerem Detail, außer es gibt schon einen Auftrag (dann Annahme „fertig“, Termin nach dem Stand des Auftrags).

- [x] **Step 1:** Tests schreiben:
  - `vorgangWeg`: neue Anfrage ohne Fotos → Anfrage fertig, Fotos jetzt („Link verschickt“), Rest offen; Fotos da, kein Angebot → Angebot jetzt („kalkulieren“); Entwurf → Angebot jetzt („in Arbeit“); festgeschrieben → Angebot fertig, Annahme jetzt; Besichtigung statt Fotos → Fotos fertig („Besichtigung am 14.12.“); abgesagt → kein „jetzt“; immer genau acht Einträge in fester Reihenfolge.
  - **Gleichlauf mit dem Eingang:** für jede Faktenlage aus `eingang-stand.test.ts` ist der Schritt „jetzt“ derjenige, zu dem `eingangStand(...).schritt` führt (Tabelle im Test: Ziel `foto-link` → fotos, `angebot` → angebot, `besichtigung` → fotos, `plantafel` → termin).
  - `nachrichtenListe`: sortiert neueste zuerst; gescheiterte Mail trägt `fehler`; Gesprächsnotiz hat `richtung: "notiz"` und den Kanal „Telefon“; Anfrage über die Website erscheint als „vom_kunden“.
  - `vorgangVerlauf`: enthält Anfrage, Foto-Link, Fotos, Angebot angelegt, festgeschrieben, Besichtigung eingeplant, Notiz; `vomKunden` nur bei Anfrage und Fotos; 60 Nachrichten ergeben 60 Einträge in richtiger Reihenfolge.
  - `anfrageDetail`: liefert alle Mailarten, die Notizen, das Objekt des jüngsten Angebots, frühere Anfragen desselben Kontakts ohne die eigene.
- [x] **Step 2:** rot. **Step 3:** umsetzen. **Step 4:** grün.
- [x] **Step 5:** Commit `feat(betrieb): Weg, Nachrichten und Verlauf eines Vorgangs aus den Fakten`.

---

### Task 3: Seitengerüst: Kopf, Weg, Reiter

**Files:**
- Create: `src/components/vorgang/VorgangKopf.tsx`, `VorgangWeg.tsx`, `Reiter.tsx`, `reiter.ts` + Test, `MehrMenue.tsx`, `src/components/vorgang/vorgang-kopf.test.ts`, `src/styles/vorgang.css`
- Modify: `src/routes/_innen/anfragen/$id.tsx`, `src/components/anfragen/StatusAktionen.tsx` (geht im Menü auf), `src/styles/anfrage-detail.css` (was der neue Aufbau ersetzt, entfernen)

**Interfaces (Produces):**
- `export const REITER = ["uebersicht", "fotos", "angebot", "nachrichten", "verlauf"] as const; export type ReiterId = (typeof REITER)[number]; export function reiterAus(wert: unknown): ReiterId` (unbekannt → `"uebersicht"`). Phase 6 und 7 hängen `termine`, `dokumente`, `nachkalkulation` an.
- Route: `validateSearch` liefert `{ reiter?: ReiterId }`; die Reiter sind Links (`role="tab"`, Pfeiltasten wechseln, `aria-selected`), der Inhalt ein `role="tabpanel"`.
- `VorgangKopf`: Zurück-Link, Name, Status (Punkt und Wort aus `eingangStand`), Unterzeile (Ort, Leistungen, Kanal, Eingang), rechts „Mehr …“ und **höchstens ein** Hauptknopf (der Schritt aus dem Stand der Arbeit in `eingang-stand.ts`; bei „abgesagt“ keiner). Am Handy steht der Hauptknopf in der vorhandenen `ActionBar`.
- `MehrMenue` (Base UI Menu wie in `StatusAktionen`): „Telefonnotiz hinzufügen“, „Wiedervorlage setzen …“, „Besichtigung nötig“ / „Wieder öffnen“, „Mit anderer Anfrage zusammenführen …“, abgesetzt „Anfrage absagen …“ mit Rückfrage.
- `VorgangWeg`: `<ol>` mit acht Einträgen aus `vorgangWeg`, der aktuelle mit `aria-current="step"`; am Handy waagrecht rollbar, der aktuelle Schritt im Bild.

- [x] **Step 1:** Bildschirmfotos „vorher“ (siehe Global Constraints).
- [x] **Step 2:** Tests schreiben: `reiterAus("quatsch")`, `reiterAus(undefined)` und `reiterAus("nachkalkulation")` ergeben `"uebersicht"`; der Kopf rendert für „Fotos da“ genau einen Knopf mit `btn-primary` und dem Text aus `eingangStand`; für „abgesagt“ keinen; der Weg rendert acht `<li>` und genau ein `aria-current="step"`; ein Name mit 80 Zeichen steht in einem Element mit `overflow-wrap`.
- [x] **Step 3:** rot. **Step 4:** umsetzen; die Seite zeigt vorerst unter jedem Reiter den bisherigen Inhalt weiter, damit nichts fehlt. **Step 5:** grün.
- [x] **Step 6:** Im Browser prüfen (390, 1180, 1568 px, hell und dunkel): ein Hauptknopf, Menü per Tastatur bedienbar, Reiter in der Adresse, Zurück-Taste wechselt den Reiter.
- [x] **Step 7:** Commit `feat(betrieb): Anfrage-Seite mit Kopf, Weg des Vorgangs und Reitern`.

---

### Task 4: Reiter Übersicht, Fotos, Angebot

**Files:**
- Create: `src/components/vorgang/Uebersicht.tsx`, `NaechstesKarte.tsx`, `KundeUndObjekt.tsx`, `ObjektHinweise.tsx`, `AngebotReiter.tsx`, `src/components/vorgang/uebersicht.test.ts`, `src/server/angebote/objekt-hinweise.ts` + Test
- Modify: `src/routes/_innen/anfragen/$id.tsx`, `src/components/anfragen/Kontakt.tsx`, `Notiz.tsx`, `FotoGalerie.tsx`, `FotoLinkKarte.tsx`, `AngebotKarte.tsx` (werden in den Reitern verwendet, nicht dupliziert), `src/server/functions/angebote.ts`, `src/styles/vorgang.css`

**Interfaces (Produces):**
- `objektHinweiseSetzen(db, objektId: string, hinweise: string): Promise<void>` (höchstens 1000 Zeichen, leer → `null`); Server Function `objektHinweiseSetzenFn`.
- Übersicht, Raster wie im Entwurf: links `KundeUndObjekt` (Kontakt mit dem vorhandenen Hinweis auf den Haben-Kunden; Objekt mit Einsatzort und Hinweisen; „Früher beim Kunden“; Notiz), Mitte „Was der Kunde will“ (Nachricht im Wortlaut, Leistungen, Wunschzeitraum, Angaben), Fotos in Kurzform (höchstens 5, Link „Alle n ansehen“), Angebot in Kurzform; rechts `NaechstesKarte` („Als Nächstes: …“ mit dem Text zum Stand und höchstens einer Nebenaktion; kein zweiter Hauptknopf). Unter 1100 px Inhaltsbreite: „Als Nächstes“ oben, darunter zwei Spalten; am Handy eine Spalte in der Reihenfolge Als Nächstes, Inhalt, Kunde und Objekt.
- Objekt: Gibt es noch kein Objekt (vor „Kunde und Objekt“), zeigt die Karte den Ort der Anfrage und die Hinweise des Kunden aus den Fotos (`hinweise` im Detail) mit dem Satz „Das Objekt legst du beim Angebot fest.“; mit Objekt ein Feld „Hinweise (Zugang, Hund, Wasser, Parken)“, das beim Verlassen speichert.
- Reiter Fotos: die vorhandene `FotoGalerie` und `FotoLinkKarte`; ohne Fotos der Satz zum Foto-Link und die Aktionen mit „Foto-Link noch einmal senden“ als letztem Knopf.
- Reiter Angebot: aktuelles Angebot mit Positionen (aus `angebotStand`), Status, Links „In Haben ansehen“ und zum Rechner; darunter „Frühere Fassungen“ aus `angebote`; ohne Angebot der leere Zustand mit „Angebot kalkulieren“ (bei „abgesagt“ ohne Knopf).

- [x] **Step 1:** Tests schreiben: Übersicht ohne Telefon, E-Mail und Nachricht rendert ohne leere Zeilen („keine Telefonnummer“ steht da, kein leeres `<dd>`); 80 Fotos → fünf Vorschauen und „Alle 80 ansehen“; abgesagt → kein Knopf „Angebot kalkulieren“ im Reiter Angebot; ohne Objekt der Satz „Das Objekt legst du beim Angebot fest.“; `objektHinweiseSetzen` lehnt 1001 Zeichen ab und speichert leer als `null`; die Übersicht enthält genau ein Element mit `btn-primary` (den Kopf-Knopf rendert der Test mit).
- [x] **Step 2:** rot. **Step 3:** umsetzen. **Step 4:** grün.
- [x] **Step 5:** Im Browser gegen den Entwurf prüfen (390, 1180, 1568 px, hell und dunkel), mit den Ständen „neu“, „Fotos da“, „Entwurf“, „festgeschrieben“, „abgesagt“; lange Namen und 80 Fotos mit Testdaten (`scripts/foto-testlink.ts rechner`), danach löschen.
- [x] **Step 6:** Commit `feat(betrieb): Übersicht, Fotos und Angebot als Reiter der Anfrage`.

---

### Task 5: Reiter Nachrichten und Verlauf, Wiedervorlage im Eingang

**Files:**
- Create: `src/components/vorgang/NachrichtenReiter.tsx`, `NotizDialog.tsx`, `VerlaufReiter.tsx`, `WiedervorlageDialog.tsx`, `src/components/vorgang/nachrichten.test.ts`
- Modify: `src/lib/eingang-stand.ts` + Test, `src/server/anfragen/eingang.ts` + Test, `src/lib/eingang-filter.ts` + Test, `src/routes/_innen/anfragen/$id.tsx`, `src/components/vorgang/MehrMenue.tsx`, `NaechstesKarte.tsx`

**Interfaces:**
- Consumes: `nachrichtenListe`, `vorgangVerlauf` (Task 2), `notizAnlegenFn`, `notizLoeschenFn`, `wiedervorlageSetzenFn` (Task 1).
- Produces: `EingangFakten.wiedervorlage: string | null`. In `regel()`, nach „abgesagt“ und „erledigt“ und vor allem anderen: Ist die Wiedervorlage heute oder früher (Europe/Berlin) → Gruppe `zutun`, Status „Wiedervorlage“ (`warn`), Detail „heute fällig“ oder „fällig seit …“, Schritt „Anfrage öffnen“. Liegt sie in der Zukunft, bleibt der Stand unverändert, und das Detail endet mit „· Wiedervorlage am …“.
- Reiter Nachrichten: Liste neueste zuerst; je Eintrag Kanal als Marke („E-Mail an Kunde“, „Vom Kunden“, „Telefon“), Text, Nebenzeile, Zeit; gescheiterte Mails mit dem Grund in `danger`; Knopf „Telefonnotiz hinzufügen“ (Dialog mit Art und Text); eigene Notizen lassen sich löschen (Rückfrage).
- Reiter Verlauf: Zeitleiste, Einträge des Kunden hervorgehoben.
- „Wiedervorlage setzen …“ im Menü: Dialog mit Datum (Vorschläge „morgen“, „in 3 Tagen“, „in einer Woche“) und „Entfernen“; `NaechstesKarte` zeigt eine gesetzte Wiedervorlage mit „Erledigt“.

- [x] **Step 1:** Tests schreiben: `eingangStand` mit Wiedervorlage heute → `zutun`, „Wiedervorlage“; **um 23:30 Uhr UTC des Vortags (00:30 Uhr in Berlin) schon fällig**; gestern → weiter fällig; morgen → Stand unverändert, Detail nennt das Datum; abgesagt mit Wiedervorlage → bleibt im Archiv; der Reiter Nachrichten rendert 60 Einträge, eine gescheiterte Mail mit ihrem Grund und ohne Nachrichten den Satz „Noch keine Nachrichten.“; der Filter „Zu tun“ zählt fällige Wiedervorlagen mit.
- [x] **Step 2:** rot. **Step 3:** umsetzen. **Step 4:** grün.
- [x] **Step 5:** Im Browser: Notiz anlegen und löschen, Wiedervorlage auf heute setzen und im Eingang sehen, erledigen. Testdaten löschen.
- [x] **Step 6:** Commit `feat(betrieb): Nachrichten, Verlauf und Wiedervorlage`.

---

### Task 6: Abschluss

**Files:**
- Create: `tectovia/docs/plans/2026-12-10-anfrage-ansicht-offen.md`
- Modify: `apps/betrieb/README.md` (Abschnitt „Eingang und Schnellsuche“ um die Seite der Anfrage ergänzen), `tectovia/docs/specs/2026-12-08-betrieb-v1-design.md` (Abschnitt 7, Zeile „Anfrage“), `tectovia/docs/plans/2026-12-10-betrieb-phase-6.md` (Task 8 und 9: Karte „Auftrag“ und Versand liegen in den Reitern Angebot, Termine, Dokumente; `REITER` erweitern)

- [x] **Step 1:** Doku nachziehen: kurz, für Menschen.
- [x] **Step 2:** `…-offen.md`: Abweichungen vom Entwurf, Zurückgestelltes, Aufgaben für den Inhaber.
- [x] **Step 3:** Ganze Vitest-Suite von `apps/betrieb` einmal, `lint`, `typecheck`, `build` für beide Teile; übersprungene Tests nennen.
- [x] **Step 4:** Bildschirmfotos „nachher“ zu denen aus Task 3 (Skill `pr-screenshots`).
- [x] **Step 5:** Unabhängige Prüfungen durch getrennte Subagenten, parallel: `tdd-review`, `doku-pruefen`, und `design-pruefen` für die neue Oberfläche.
- [x] **Step 6:** Commit `docs(betrieb): Anfrage als Vorgang abgeschlossen`. Dem Inhaber melden: Ergebnis, offene Punkte, Frage nach dem Merge.
