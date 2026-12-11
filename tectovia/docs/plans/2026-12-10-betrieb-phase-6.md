# Angebotsversand, Annahme und Terminwahl – Bauplan (Phase 6)

**Abweichungen vom Plan:** `2026-12-10-betrieb-phase-6-offen.md` (gebaut ist, was dort steht, wo es diesem Plan widerspricht).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Der Inhaber verschickt ein festgeschriebenes Angebot mit Terminvorschlägen; der Kunde nimmt es online an (oder sagt am Telefon zu), wählt einen Termin, und daraus entsteht ein Auftrag auf der Plantafel. Dazu „Termin passt nicht“, Widerruf per Link und Storno.

**Architecture:** Der Kundenteil kennt weder das Schema `innen` noch Haben oder SMTP. Darum schreibt der Innenteil beim Versand einen **Schnappschuss** des Angebots (Zeilen, Summe, Rechtstexte, PDF als Datei) ins Schema `kunde`; der Kundenteil zeigt ihn und schreibt Annahme, Buchung und Meldungen als neue Zeilen dorthin. Ein **Lauf im Innenteil** (jede Minute, immer an) verarbeitet sie: Auftrag, Eintrag auf der Plantafel, Antwort an Haben, Nachweis-PDF, Mails. Ein Link je Angebot (`/k/a/<token>`) zeigt je nach Stand die Annahmeseite oder die Seite „Ihr Auftrag“. Regeln (Fristen, wählbare Termine, Stände) liegen in einem reinen Kern, den beide Teile nutzen.

**Tech Stack:** wie bisher. Neu in `apps/betrieb`: `@myriaddreamin/typst-ts-node-compiler` (dieselbe Version wie `packages/dokumente`, steht schon in `bun.lock`) für das Nachweis-PDF. Grund für „Neue Abhängigkeiten“: Ein PDF von Hand zu schreiben ist kein vertretbarer eigener Code; Phase 7 braucht denselben Weg für den Reinigungsbericht. Dazu `signature_pad` (szimek, MIT, ohne eigene Abhängigkeiten, Stand 10.12.2026: 5.1.9) für das Unterschriftsfeld. Grund: Die Unterschrift ist der Nachweis der Annahme und steht im Nachweis-PDF; geglättete Linie, hochauflösende Bildschirme, Drehen des Geräts und „leer oder nicht“ sind dort gelöst. Entscheidung des Inhabers vom 10.12.2026.

**Spec:** `tectovia/docs/specs/2026-12-08-betrieb-v1-design.md`, Abschnitte 6.2 (Schritte 6 und 7), 6.3 (mit den Entscheidungen vom 10.12.2026), 8, 9. Für die Plantafel: `tectovia/docs/specs/2026-12-09-plantafel-design.md`.

## Global Constraints

- Worktree `/home/niels/Projects/haben-phase-6`, neuer Branch `tectovia/phase-6` (aus `tectovia/phase-6-klaerung`, nachdem `tectovia/angebotsblatt` hineingemergt ist). Im Hauptordner `/home/niels/Projects/haben` arbeitet ein anderer Agent: dort nichts ändern, nichts stagen, kein `git stash`.
- Nicht anfassen: `src/components/rechner/**`, `src/components/angebot-blatt/**`, `src/lib/rechner/**`, `src/styles/angebot-blatt.css`.
- Geändert werden nur `apps/betrieb/**` und `tectovia/**`. Haben bleibt unverändert (der Endpunkt `POST /angebote/{id}/antwort` existiert seit Phase 1).
- **Nach dem Plan „Anfrage als Vorgang“** (`2026-12-10-anfrage-ansicht.md`): Die Karten dieses Plans liegen in dessen Reitern (Versand und Annahme unter „Angebot“, Auftrag und Vorschläge unter „Termine“, PDFs unter „Dokumente“, Meldungen der Kunden unter „Nachrichten“ und in „Als Nächstes“); „Angebot geöffnet am …“ kommt aus `link.zuletzt_benutzt_am` des Angebots-Links.
- **Abhängig von Plan 2 des Angebotsblatts** (Leistungen in den Einstellungen, Unterleistungen 4.1/4.2, gegliederte Nummern): Dieser Plan startet auf dem Stand nach Plan 2. Die `nr` einer Zeile im Schnappschuss ist immer die Positionsnummer aus Haben (`choices`), die angezeigte Nummer („4.1“) kommt als eigener Text aus Haben.
- **Migration zuletzt erzeugen:** Vor `db:generate` prüfen, ob das Journal (`drizzle/meta/_journal.json`) auf dem Zielbranch neuer ist als beim Anlegen des Branches; wenn ja, erst rebasen, dann erzeugen. Eine bestehende Migration nie ändern, `drizzle/meta/` nie von Hand schreiben.
- **Niemals `docker compose down -v`.** Die Dev-DB `betrieb` hat echte Daten des Inhabers. Tests laufen gegen den gemeinsamen Test-Postgres mit eigenem Datenbanknamen (`checks`-Skill).
- Geld in ganzen Cent, Datum als `date` (`YYYY-MM-DD`, Europe/Berlin), Block `vormittag|nachmittag`.
- Neue Tabellen in `src/server/db/schema-versand.ts` (aus `schema.ts` re-exportiert, in `drizzle.config.ts` eingetragen): `schema.ts` bleibt unter 400 Zeilen, darum eine eigene Datei.
- Rolle `betrieb_kunde`: nur die in Task 1 genannten Rechte, je Tabelle ein Test in `rechte.test.ts`. Der Kundenteil liest nie `innen`.
- Server Functions im Innenteil nur mit `inhaberMiddleware` + `fehlerMiddleware`, Zod an der Grenze, deutsche Meldungen (`EingabeFehler`). Kundenteil: Antworten wie `src/server/kunde/foto-antwort.ts` (Ergebnis-Typ, Begrenzung je IP, `kundenFehlerAntwort`).
- Jede Kundenseite steht im vorhandenen Rahmen `src/components/KundeRahmen.tsx` (ein Kopf, ein Fuß mit Impressum und Datenschutz für alle Seiten); der Fuß sitzt immer am unteren Rand, auch bei kurzem Inhalt (Rahmen als Spalte mit `min-height:100dvh`, Inhalt füllt). Kein eigener Fuß je Seite.
- Kundenseiten im Stil der Foto-Seite (Spec 10d), „Sie“; Innenteil wie Haben (`DESIGN.md`), „du“, keine Toasts. Prüfen bei 390, 1280 und 1568 px, hell und dunkel.
- Rechtstexte sind bis zur Prüfung durch den Anwalt Platzhalter und auf jeder Kundenseite als „Entwurf“ gekennzeichnet (Spec 9).
- Mailtexte stehen wie in Phase 3 fest in `src/server/mail/texte.ts`; änderbare Vorlagen sind nicht Teil dieses Plans.
- Dateien ≤ 400 Zeilen, Funktionen ≤ ~80 Zeilen, keine Klassen. Vor jedem Commit: betroffene Tests, `bun run lint`, `bun run typecheck`.
- Commits enden mit `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`. Nichts pushen.

## Nicht in diesem Plan

- Kundenliste und Kundenseite, „Neues Angebot“ für Stammkunden, Dauerauftrag, Erinnerung (Phase 7).
- „Rechnungsentwurf über das Geleistete“ und der Hinweis auf eine vorhandene Rechnung beim Storno (Phase 7, vorher gibt es keine Rechnungen aus Betrieb).
- Löschen alter Anfragen (Spec 6.9) und der Einstieg über die Website (Spec 6.1): je ein eigener kleiner Plan.
- Mehrere Objekte je Angebot.
- Die Aufmaß-Seite fürs Handy (eigener Schritt nach diesem Plan, Angebotsblatt-Spec).
- Umbau von `auftrag`: Für Phase 6 reicht das heutige Modell (ein Auftrag je Angebot, jedes Angebot an einer Anfrage). Wie Dauerauftrag und Erinnerung gespeichert werden (Stand je Einsatz, Auftrag ohne Angebot in Haben), legt der Plan für Phase 7 fest.

## Review Focus

1. **Zwei Kunden, ein Termin:** Zwei Annahmen im selben Augenblick auf denselben Block → genau eine gelingt, die andere bekommt 409 mit den noch freien Terminen und ist **nicht** angenommen. Test in Task 4.
2. **Fristgrenze:** Annahme am 31.01., 28.02. und am Tag der Zeitumstellung → `fruehesterTermin` rechnet in Kalendertagen (Berlin), nie in Millisekunden. Test in Task 2.
3. **Doppelt verarbeitet:** Der Lauf stürzt nach „Auftrag angelegt“ und vor „Mail verschickt“ ab oder läuft zweimal gleichzeitig → ein Auftrag, ein Planeintrag, eine Bestätigungsmail. Test in Task 5.
4. **Haben nicht erreichbar:** Antwort an Haben scheitert → Annahme bleibt gültig, Kunde bekommt seine Bestätigung, der Lauf wiederholt den Aufruf; der Inhaber sieht „Haben noch nicht informiert“. Test in Task 5.
5. **Alter Link:** Nach „Neues Angebot daraus“, nach Ablauf der Gültigkeit oder nach Storno zeigt der Link eine klare Auskunft und nimmt nichts mehr an, auch nicht über die API direkt. Test in Task 4 und 8.

---

### Task 0: Entwurf zum Anschauen (erledigt, vom Inhaber am 10.12.2026 angesehen)

Stand: `tectovia/docs/entwuerfe/phase-6-annahme.html` ist die Vorlage für Aussehen, Texte und Verhalten der Kundenseiten und der Innenseiten „Versenden“, „Verschickt“, „Auftrag“. Drei unabhängige Design-Kritiken (rechte Spalte, Handy, Innenseiten) sind eingearbeitet. Verbindlich daraus, auch wo die Tasks unten knapper sind:

- **Annahmeseite:** Desktop zweispaltig (links das Angebot als Blatt mit ankreuzbaren optionalen Positionen und mitrechnendem Festpreis, Umschalter zur Aufstellung der Mengen, Link „Original als PDF“; rechts ein „Auftragsschein“: Termin, Haken „Sofort beginnen“ mit vollem Wortlaut, Unterschrift, Name, Zusammenfassung mit Preis direkt über dem Knopf). Handy einspaltig, Termine als volle Zeilen.
- **Gesperrte Termine** bleiben erreichbar (`aria-disabled`), tragen „nur mit ‚Sofort beginnen‘“; Antippen zeigt eine bleibende Erklärung und merkt den Termin, der nach dem Haken gewählt wird. Nimmt der Kunde den Haken weg, sagt die Seite, welcher Termin entfällt.
- **Knopf** bleibt aktiv; fehlt etwas (Termin, Unterschrift, Name), springt die Seite dorthin und nennt es. Während des Sendens ist er gesperrt.
- **Rechtstexte** öffnen als Lesefenster mit „Schließen“ immer sichtbar (am Handy als Blatt von unten); die Links stehen als eigene Zeile mit 44 px Höhe unter der Bestätigung, nicht direkt am Knopf.
- **Unterschriftsfeld:** am Desktop von Anfang an groß; am Handy wächst es beim ersten Antippen und lässt geschlossen die Seite scrollen. Striche überstehen eine Größenänderung.
- **Tippziele** mindestens 44 px, Hinweise am Handy mindestens 15 px, kein seitliches Überlaufen bei 360 px.
- **„Versenden“:** links breit die Terminwahl als Wochenausschnitt (zwei Wochen, je Tag vormittags und nachmittags; frei, vorgeschlagen mit Nummer, belegt mit Ort des anderen Einsatzes, „passt zum Wunsch“ getönt), rechts fest „Das geht raus“ (An, Betreff, Mailtext nur zum Lesen, Anhänge) mit „Kunde hat zugesagt …“ und „Angebot senden“ als letztem Knopf. Bei Privatkunden steht unter der Auswahl, wie viele Vorschläge in der Widerrufsfrist liegen. Ein vierter Vorschlag wird mit Hinweis abgelehnt, nicht stumm gesperrt.
- **„Auftrag“ mit Widerruf:** Status „Widerrufen, noch nicht storniert“, genau eine Aktion; das Storno-Fenster ist eine Rückfrage mit Kunde, Nummer, Betrag, Termin und einem Folgentext je Grund.

Noch nicht gezeichnet und beim Bau wie im Text der Tasks zu lösen: kein freier Termin, Kunde ohne E-Mail-Adresse, Versand gescheitert, Haben nicht erreichbar.

Die alten Schritte dieses Tasks, nur noch zur Nachvollziehbarkeit (erledigt mit dem Entwurf; die Kästchen bleiben leer):

**Files:**
- Create: `tectovia/docs/entwuerfe/phase-6-annahme.html`

Ein klickbarer Entwurf wie `phase-3-fotoseite.html` (eine Datei, ohne Server) mit Umschalter für die Zustände:

- [ ] **Step 1:** Kundenseiten bauen: Annahmeseite Privatkunde (Zeilen, optionale Positionen zum Ankreuzen mit laufender Summe, PDF-Link, AGB und Widerrufsbelehrung aufklappbar mit Marke „Entwurf“, ein Haken „Sofort beginnen“ mit dem vollen Wortlaut des Verlangens (ohne Haken gilt „nach Ablauf der 14 Tage“), Termine, Unterschriftsfeld, voller Name (vorbelegt), Knopf „Zahlungspflichtig beauftragen“ mit Preis darüber), Annahmeseite Firmenkunde (ohne Widerruf, Knopf „Verbindlich annehmen“), „Termin gerade vergeben“, „Alle Termine vergeben“, „Ihr Auftrag“ nach der Annahme (Termin, „Termin passt nicht“, „Vertrag widerrufen“, „Bitte schon vor Ablauf der 14 Tage beginnen“), „Neue Termine wählen“, „Angebot abgelaufen“, „Link ungültig“.
- [ ] **Step 2:** Innenseiten bauen: Karte „Versenden“ auf der Seite „Angebot in Haben“ (Kundenart, drei Terminvorschläge aus freien Blöcken, Wunschzeitraum daneben mit „berücksichtigt“ / „nicht möglich“, „Termine erst nach der Annahme“, Vorschau der Mail, „Angebot senden“), Dialog „Kunde hat zugesagt“, Karte „Auftrag“ mit „Stornieren“ und „Neue Terminvorschläge schicken“.
- [ ] **Step 3:** Bei 390 und 1280 px, hell und dunkel durchklicken; Bildschirmfotos dem Inhaber zeigen.
- [ ] **Step 4:** **Halt.** Erst nach der Abnahme durch den Inhaber weiter mit den Tasks 3, 4, 6, 7 und 8 (Oberfläche). Tasks 1, 2 und 5 hängen nicht davon ab.
- [ ] **Step 5:** Commit `docs(betrieb): Entwurf Annahme und Versand`.

---

### Task 1: Datenmodell, Rechte, Rechtstexte, Kundenart

**Files:**
- Create: `src/server/db/schema-versand.ts`, `drizzle/0029_*.sql` (erzeugt) und `drizzle/0030_rechte_versand.sql` (von Hand, `--custom`), `src/server/einstellungen/rechtstexte.ts` + Test, `src/components/einstellungen/RechtstexteKarte.tsx`
- Modify: `src/server/db/schema.ts` (Re-Export, `angebot.kundenart`, Check `mail_versand_art`), `src/server/db/schema-plan.ts` (`auftrag`), `drizzle.config.ts`, `src/server/db/rechte.test.ts`, `src/server/links.ts`, `src/server/functions/einstellungen.ts`, Einstellungsbereiche wie bei „Planung“

**Interfaces (Produces):**
- Schema `kunde`:
  - `versand`: `id uuid pk`, `angebot_id uuid not null unique` (FK `innen.angebot`, cascade), `link_id uuid not null` (FK `kunde.link`, cascade), `kundenart text check (privat|firma)`, `inhalt jsonb not null` (Typ `VersandInhalt`, Task 2), `pdf_datei text not null` (relativ zu `BETRIEB_DATEIEN`), `pdf_sha256 text not null`, `anlage_datei text null` (Task 2b), `gueltig_bis date not null`, `termine_spaeter bool not null default false`, `wunsch text null check (beruecksichtigt|nicht_moeglich)`, `verschickt_am timestamptz not null default now()`, `beendet text null check (storniert|ersetzt)`.
  - `terminvorschlag`: `id uuid pk`, `versand_id` (FK cascade), `datum date`, `block text check`, unique `(versand_id, datum, block)`.
  - `buchung`: pk `(datum, block)`, `versand_id uuid not null unique` (FK cascade), `erstellt_am`. Diese Tabelle ist die technische Sperre „eine Buchung pro Termin“.
  - `annahme`: `id uuid pk`, `versand_id uuid not null unique` (FK cascade), `weg text check (online|telefon|email|persoenlich)`, `name text not null`, `unterschrift text null` (PNG als Data-URL, Check `char_length <= 300000`), `ip text null`, `sofort_beginnen bool null` (null bei Firmenkunde), `optionen jsonb not null default '[]'` (Haben-Positionsnummern), `datum date null`, `block text null`, `angenommen_am timestamptz not null default now()`, `verarbeitet_am timestamptz null`, `haben_gemeldet_am timestamptz null`, `bestaetigt_am timestamptz null`.
  - `meldung`: `id uuid pk`, `versand_id` (FK cascade), `art text check (termin_passt_nicht|neue_termine|widerruf|sofort_beginnen)`, `name text null`, `text text null check (char_length <= 2000)`, `ip text null`, `erstellt_am`, `bearbeitet_am timestamptz null`, `quittiert_am timestamptz null` (Eingangsbestätigung verschickt).
- Rechte `betrieb_kunde` (Migration 0030): `SELECT` auf `versand`, `terminvorschlag`, `buchung`, `annahme`, `meldung`; `INSERT` auf `buchung`; `INSERT` auf `annahme` nur für die Spalten `id, versand_id, weg, name, unterschrift, ip, sofort_beginnen, optionen, datum, block`; `INSERT` auf `meldung` nur für `id, versand_id, art, name, text, ip`. Kein `UPDATE`, kein `DELETE`.
- Schema `innen`:
  - `angebot.kundenart text not null default 'privat' check (privat|firma)`.
  - `auftrag` neu: `storniert_am timestamptz null`, `storno_grund text null check (widerruf|absage_kunde|absage_inhaber)`, `nachweis_datei text null`.
  - `mail_versand_art` erweitert um `angebot`, `annahme_bestaetigung`, `zusage_bestaetigung`, `termin_neu`, `termin_vorschlaege`, `widerruf_eingang`, `storno`, `kunde_meldung`.
  - `rechtstext` (eine Zeile, id=1): `agb text`, `widerruf text`, `datenschutz text`, `geprueft bool not null default false`. Startwerte: je ein Satz „Platzhalter, noch nicht vom Anwalt geprüft“.
- `LinkZweck = "fotos" | "angebot"`; `LinkInhalt` wird zur Union, für `angebot`: `{ versandId: string }`. Gültigkeit des Angebots-Links: bis `gueltig_bis` des Angebots plus 400 Tage (die Seite „Ihr Auftrag“ muss nach der Annahme erreichbar bleiben; ob angenommen werden darf, entscheidet `gueltig_bis` des Versands, nicht der Link).
- `rechtstexteLaden(db): Promise<Rechtstexte>`, `rechtstexteSpeichern(db, eingabe): Promise<void>` mit `type Rechtstexte = { agb: string; widerruf: string; datenschutz: string; geprueft: boolean }`.

- [x] **Step 1:** Tests in `rechte.test.ts` schreiben: `betrieb_kunde` darf `annahme` mit den genannten Spalten einfügen, aber nicht mit `verarbeitet_am`; darf `versand` nicht ändern; darf `terminvorschlag` nicht löschen; hat keinen Zugriff auf `innen.rechtstext`; zweite `buchung` für denselben `(datum, block)` scheitert mit 23505; zweite `annahme` für denselben Versand scheitert mit 23505.
- [x] **Step 2:** Tests laufen lassen, erwartet: rot (Tabellen fehlen).
- [x] **Step 3:** Schema schreiben, `db:generate`, Rechte-Migration mit `bunx drizzle-kit generate --custom --name=rechte_versand` (`0030_rechte_versand.sql`).
- [x] **Step 4:** Tests grün; Migration in der Dev-DB einspielen (`MIGRATE` wie im Plantafel-Plan).
- [x] **Step 5:** Test für `rechtstexteSpeichern` (speichert, `geprueft` bleibt ohne Angabe false, Text über 50 000 Zeichen wird abgelehnt), dann Funktion, Server Functions `rechtstexteFn` / `rechtstexteSpeichernFn` und die Karte „Rechtstexte“ unter Einstellungen (drei Textfelder, Haken „Vom Anwalt geprüft“).
- [x] **Step 6:** Commit `feat(betrieb): Datenmodell für Versand und Annahme, Rechtstexte`.

---

### Task 2: Reiner Kern der Regeln

**Files:**
- Create: `src/lib/annahme.ts`, `src/lib/annahme.test.ts`

**Interfaces (Produces):**
```ts
export type Kundenart = "privat" | "firma";
export type Termin = { datum: string; block: "vormittag" | "nachmittag" };
export type VersandZeile = { nr: number; text: string; detail: string | null; bruttoCent: number; optional: boolean; arbeitskosten: boolean };
export type VersandInhalt = {
  nummer: string; name: string; anrede: string; einsatzort: string;
  zeilen: VersandZeile[]; summeCent: number; dauerMinuten: number;
  rechtstexte: { agb: string; widerruf: string; datenschutz: string; geprueft: boolean };
};
export const WIDERRUF_TAGE = 14;
/** Erster Tag, an dem ohne „Sofort beginnen“ gearbeitet werden darf: `ab` + 15 Kalendertage */
export function fruehesterTermin(ab: string): string;
export function summeMitOptionen(inhalt: VersandInhalt, optionen: number[]): number;
export function knopfText(art: Kundenart): "Zahlungspflichtig beauftragen" | "Verbindlich annehmen";
export type VersandStand = "offen" | "abgelaufen" | "angenommen" | "storniert" | "ersetzt";
export function versandStand(v: { gueltigBis: string; beendet: "storniert" | "ersetzt" | null; angenommen: boolean }, heute: string): VersandStand;
/** Termine, die der Kunde jetzt wählen darf: nicht gebucht, nicht vorbei, bei Privatkunden ohne „sofort“ erst ab fruehesterTermin(heute) */
export function waehlbareTermine(vorschlaege: Termin[], gebucht: Termin[], k: { art: Kundenart; sofort: boolean | null; heute: string }): Termin[];
export type AnnahmeEingabe = { name: string; unterschrift: string | null; sofortBeginnen: boolean | null; optionen: number[]; termin: Termin | null };
/** Prüft eine Annahme gegen den Versand; `null` = in Ordnung, sonst die deutsche Meldung für den Kunden */
export function annahmeFehler(e: AnnahmeEingabe, v: { inhalt: VersandInhalt; art: Kundenart; termineSpaeter: boolean; waehlbar: Termin[] }): string | null;
```

- [x] **Step 1:** Tests schreiben, unter anderem:
  - `fruehesterTermin("2027-01-31") === "2027-02-15"`, `fruehesterTermin("2027-02-14") === "2027-03-01"`, `fruehesterTermin("2027-03-20") === "2027-04-04"` (über die Zeitumstellung am 28.03.2027).
  - `waehlbareTermine`: Privatkunde ohne „sofort“ am 10.01. sieht den 20.01. nicht, den 25.01. schon; mit „sofort“ beide; Firmenkunde beide; ein gebuchter Termin fehlt immer; gestern fehlt immer.
  - `annahmeFehler`: leerer Name → „Bitte geben Sie Ihren vollen Namen an.“; Privatkunde ohne Haken „Sofort beginnen“ ist gültig (`sofortBeginnen` false) und darf nur Termine ab `fruehesterTermin` wählen; fehlende Unterschrift bei `weg` online → „Bitte unterschreiben Sie im Feld.“; Option mit einer `nr`, die keine optionale Zeile ist → „Diese Auswahl gibt es im Angebot nicht.“; Termin, der nicht wählbar ist → „Dieser Termin ist nicht mehr frei.“; kein Termin, obwohl Vorschläge wählbar sind und `termineSpaeter` false → „Bitte wählen Sie einen Termin.“; kein Termin bei `termineSpaeter` → `null`.
  - `summeMitOptionen`: Summe 30 000 plus gewählte optionale Zeile 4 500 = 34 500; nicht gewählte zählt nicht.
  - `versandStand`: `gueltigBis` gestern und nicht angenommen → `abgelaufen`; gestern und angenommen → `angenommen`; `beendet` geht vor allem.
- [x] **Step 2:** rot. **Step 3:** umsetzen (Datumsrechnung über `Date.UTC` mit Kalendertagen, wie `src/lib/plan/datum.ts`). **Step 4:** grün.
- [x] **Step 5:** Commit `feat(betrieb): Regeln für Annahme, Fristen und Terminwahl`.

---

### Task 2b: Anlage als PDF

Die Aufstellung je Leistung und Bereich ohne Preise, mit Maßen und Notizen (Spec `2026-12-10-angebotsblatt-design.md`, Zeilen „Anlage“, „Maße“ und `angebot_bereich.notiz`). Die Haben-API kennt keine Anhänge an Angebote, darum baut Betrieb das PDF selbst.

**Files:**
- Create: `src/server/pdf/typst.ts` + Test, `src/server/versand/anlage.ts` + Test, `src/server/versand/anlage.typ`, `src/routes/dateien/angebote/$id.anlage.ts`
- Modify: `package.json` (Typst-Compiler, dieselbe Version wie `packages/dokumente/package.json`), `src/lib/angebot-texte.ts` + Test (Schlusstext)

**Interfaces (Produces):**
- `pdfBauen(vorlage: string, daten: Record<string, unknown>): Promise<Uint8Array>`: setzt eine Typst-Vorlage mit den Schriften aus `src/styles/fonts`; Task 5 nutzt es für den Nachweis.
- `type AnlageDaten = { nummer: string | null; name: string; einsatzort: string; leistungen: { titel: string; gesamt: string; bereiche: { name: string; ebene: string | null; notiz: string | null; positionen: { text: string; menge: string; mass: string | null }[] }[] }[] }`
- `anlageDaten(db, angebotId): Promise<AnlageDaten>` (nur Positionen mit Menge; Mengen und Maße fertig formatiert, keine Preise) und `anlagePdf(db, angebotId): Promise<Uint8Array>`.
- Route `/dateien/angebote/<id>/anlage` im Innenteil (wie `$id.pdf.ts`), damit der Inhaber die Anlage vor dem Versand ansieht.
- Schlusstext: Der Satz „Die genaue Aufstellung der Mengen und Maße finden Sie in der Anlage.“ steht in der Vorgabe (`VORGABE_SCHLUSS`).

- [x] **Step 1:** Tests: `anlageDaten` für ein Angebot mit zwei Leistungen, zwei Bereichen und einer Position mit Maß „10 × 5 + 3 × 2“ liefert Menge „56 m²“ und das Maß als Text; eine Position mit Menge 0 fehlt; in der ganzen Struktur kommt kein Betrag vor (kein „€“, kein Feld mit `cent`); die Notiz des Bereichs steht dabei. `pdfBauen` liefert Bytes mit `%PDF` am Anfang. Route: ohne Anmeldung 401, unbekanntes Angebot 404.
- [x] **Step 2:** rot. **Step 3:** umsetzen. **Step 4:** grün; das PDF einmal ansehen (A4, Kopf mit Angebotsnummer oder „Entwurf“, je Leistung eine Tabelle).
- [x] **Step 5:** Commit `feat(betrieb): Anlage mit Mengen und Maßen als PDF`.

---

### Task 3: Versand im Innenteil

**Files:**
- Create: `src/server/versand/schnappschuss.ts` + Test, `src/server/versand/vorschlaege.ts` + Test, `src/server/versand/versenden.ts` + Test, `src/server/functions/versand.ts`, `src/components/angebot/VersendenKarte.tsx`, `src/components/angebot/TerminWahl.tsx` (Wochenausschnitt) + Test, `src/lib/termin-auswahl.ts` + Test (höchstens drei, Reihenfolge, Zahl in der Frist)
- Modify: `src/server/mail/versand.ts` (Anhänge), `src/server/mail/texte.ts`, `src/routes/_innen/anfragen/$id_.angebot_.haben.tsx`, `src/server/angebote/festschreiben.ts` (`neuesAngebotDaraus` setzt `versand.beendet = 'ersetzt'`)

**Interfaces:**
- Consumes: `freieBloecke` (`src/lib/plan/frei.ts`), `angebotPdf(db, angebotId)`, `anlagePdf(db, angebotId)` (Task 2b), `linkErzeugen`, `VersandInhalt` (Task 2), `rechtstexteLaden` (Task 1).
- Produces:
  - `mailSenden` nimmt zusätzlich `anhaenge?: { name: string; inhalt: Uint8Array; typ: "application/pdf" }[]`; `MailArt` um die Arten aus Task 1 erweitert.
  - `schnappschuss(db, angebotId): Promise<VersandInhalt>`: Zeilen aus dem Angebot in Haben (`habenClient().angebote.lesen`), `nr` ist die Positionsnummer in Haben, `optional` aus `kind === "optional"`; `summeCent` ist `angebot.haben_brutto_cent`.
  - `freieTermine(db, angebotId, von: string, bis: string): Promise<Termin[]>`: freie Blöcke für die Dauer des Angebots plus Abbau am Einsatzort, höchstens 60 Tage voraus.
  - `terminAusschnitt(db, angebotId, montag: string): Promise<{ tage: { datum: string; gesperrt: string | null; bloecke: Record<"vormittag" | "nachmittag", { frei: boolean; ort: string | null; wunsch: boolean; inFrist: boolean }> }[] }>`: zwei Wochen ab `montag` (Mo bis Fr, Sa und So nur bei Block „offen“) für den Wochenausschnitt: `frei` wie `freieTermine`, `ort` ist der Ort eines Einsatzes im selben Block oder Tag („in der Nähe“), `wunsch` nach dem erkannten Wunschzeitraum der Anfrage (`src/lib/plan/wunsch.ts`), `inFrist` für Tage vor `fruehesterTermin(heute)`.
  - `angebotVersenden(db, e: { angebotId: string; kundenart: Kundenart; termine: Termin[]; termineSpaeter: boolean; wunsch: "beruecksichtigt" | "nicht_moeglich" | null }, transport?): Promise<{ ok: true } | { ok: false; grund: string }>`.
  - `vorschlaegeAbgleichen(db): Promise<number>`: löscht Vorschläge offener Versände, deren Block nicht mehr frei ist; gibt die Zahl zurück.
  - Server Functions `versandSeiteFn`, `freieTermineFn`, `angebotVersendenFn`.

Regeln für `angebotVersenden`: nur bei Status `festgeschrieben` und nur mit E-Mail-Adresse des Kontakts in Haben, sonst `EingabeFehler` („Das Angebot ist noch nicht festgeschrieben.“ / „Der Kunde hat keine E-Mail-Adresse. Trage die Zusage von Hand ein.“); 0 bis 3 Termine, bei `termineSpaeter` genau 0, sonst mindestens 1; jeder Termin muss in `freieTermine` liegen. Reihenfolge: PDF holen, nach `BETRIEB_DATEIEN/angebote/<versandId>.pdf` schreiben, SHA-256 bilden, Anlage bauen und als `<versandId>-anlage.pdf` daneben legen (`anlage_datei`), dann in einer Transaktion `link`, `versand`, `terminvorschlag` schreiben und `angebot.kundenart` setzen, dann die Mail (`art: "angebot"`, Angebot und Anlage als Anhänge, Link `BETRIEB_KUNDE_URL/k/a/<token>`). Scheitert die Mail, bleibt der Versand bestehen und die Seite zeigt den Fehler mit „Erneut senden“; ein erneutes Senden erneuert den Link und ersetzt die Vorschläge.

- [x] **Step 1:** Tests für `schnappschuss` (zwei Zeilen und eine optionale, `summeCent` aus Haben, Rechtstexte samt `geprueft`), `freieTermine` (voller Block und Feiertag fehlen), `angebotVersenden` (Entwurf abgelehnt; ohne E-Mail abgelehnt; Erfolg schreibt `versand`, drei Vorschläge und eine Mail mit zwei Anhängen (Angebot, Anlage); SHA-256 der Datei gleich `pdf_sha256`; Mailfehler lässt den Versand stehen und meldet `ok: false`; zweites Senden macht den ersten Link ungültig), `vorschlaegeAbgleichen` (nach einem Planeintrag im Block ist der Vorschlag weg) und `neuesAngebotDaraus` (Versand des alten Angebots ist `ersetzt`).
- [x] **Step 2:** rot. **Step 3:** umsetzen. **Step 4:** grün.
- [x] **Step 5:** Oberfläche nach dem abgenommenen Entwurf: Karte „Versenden“ auf der Seite „Angebot in Haben“, sichtbar nur bei festgeschriebenem Angebot; nach dem Versand zeigt sie Datum, Vorschläge und Stand. Im Browser prüfen, Mail in Mailpit ansehen.
- [x] **Step 6:** `vorschlaegeAbgleichen` nach jeder ändernden Server Function in `src/server/functions/plan.ts` aufrufen (ein gemeinsamer Helfer, kein Aufruf je Function von Hand).
- [x] **Step 7:** Commit `feat(betrieb): Angebot mit Terminvorschlägen und Link versenden`.

---

### Task 4: Annahmeseite im Kundenteil

**Files:**
- Create: `src/server/kunde/angebot.ts` + Test, `src/server/kunde/angebot-antwort.ts` + Test, `src/routes/k/a/$token.tsx`, `src/routes/api/kunde/angebot/$token.ts`, `$token.annehmen.ts`, `$token.pdf.ts`, `src/components/annahme/AnnahmeSeite.tsx`, `Positionen.tsx`, `Rechtstexte.tsx`, `Widerrufswahl.tsx`, `Termine.tsx`, `Unterschrift.tsx`, `src/lib/unterschrift.ts` + Test, `src/styles/annahme.css`
- Modify: `package.json` (`signature_pad`)

**Interfaces:**
- Consumes: `linkLesen(db, token, "angebot")`, Kern aus Task 2, `begrenzer`, `clientIpVon`, `kundenFehlerAntwort`.
- Produces:
  - `type AngebotStandKunde = { stand: VersandStand; art: Kundenart; inhalt: VersandInhalt; gueltigBis: string; termineSpaeter: boolean; termine: Termin[]; annahme: null | { name: string; angenommenAm: string; sofortBeginnen: boolean | null; termin: Termin | null; optionen: number[] } }`
  - `angebotStand(db, token, heute): Promise<Ergebnis<AngebotStandKunde>>`
  - `annehmen(db, token, e: AnnahmeEingabe, ip: string | null, heute: string): Promise<Ergebnis<{ angenommenAm: Date }> | { ok: false; status: 409; meldung: string; termine: Termin[] }>`
  - `GET /api/kunde/angebot/<token>` (Stand), `POST …/annehmen` (JSON bis 400 KB), `GET …/pdf` und `GET …/anlage` (die gespeicherten Dateien, `Content-Disposition: inline`).
  - `unterschriftGueltig(dataUrl: string): boolean`: beginnt mit `data:image/png;base64,`, gültiges Base64, zwischen 500 und 300 000 Zeichen. Ob wirklich gezeichnet wurde, prüft nur die Seite (Knopf erst nach dem ersten Strich aktiv).

Regeln für `annehmen`: eine Transaktion; Versand mit `FOR SHARE` lesen ist dem Kundenteil nicht erlaubt (kein `UPDATE`-Recht), darum sichern die beiden Unique-Bedingungen: erst `buchung` einfügen (bei Termin), dann `annahme`. Verstößt `buchung` gegen den Schlüssel `(datum, block)` → 409 „Dieser Termin wurde gerade vergeben.“ mit den noch wählbaren Terminen, nichts gespeichert. Verstößt `annahme` gegen `versand_id` → 409 „Dieses Angebot wurde bereits angenommen.“ Stand `abgelaufen`, `storniert` oder `ersetzt` → 409 mit der passenden Auskunft. Je IP höchstens 20 Aufrufe in 10 Minuten.

- [x] **Step 1:** Tests für `angebotStand` (unbekannter Token → 404 `LINK_UNGUELTIG`; abgelaufen; ersetzt; gebuchter Termin fehlt in `termine`; Rechtstexte kommen aus dem Schnappschuss, nicht aus den heutigen Einstellungen) und `annehmen` (Erfolg schreibt `annahme` und `buchung` mit IP; **zwei gleichzeitige Annahmen zweier Versände auf denselben Block: genau eine `ok`, die andere 409 und ohne `annahme`-Zeile**; zweite Annahme desselben Versands → 409; abgelaufener Versand → 409 und keine Zeile; Privatkunde ohne „Sofort beginnen“ mit Termin in der Frist → 400; Termin außerhalb der Vorschläge → 400; Aufruf mit der Rolle `betrieb_kunde`, nicht als Eigentümer).
- [x] **Step 2:** rot. **Step 3:** umsetzen. **Step 4:** grün.
- [x] **Step 5:** Seite nach dem abgenommenen Entwurf bauen. Unterschrift mit `signature_pad` auf einem `<canvas>` (Finger und Maus; PNG über `toDataURL()`, „leer“ über `isEmpty()`, nach einer Größenänderung neu zeichnen aus `toData()`). Eigener Code darum: Das Feld wächst beim ersten Antippen (erst danach wird gezeichnet), „Neu unterschreiben“ steht im Feld, sobald etwas gezeichnet ist; per Tastatur erreichbar mit dem Hinweis, dass Unterschreiben eine Zeigereingabe braucht. Der Name ist mit dem Namen aus dem Schnappschuss vorbelegt. Die Summe folgt den angekreuzten Optionen. Der Knopf heißt nach `knopfText`, der Preis steht direkt darüber. Jede Rechtstext-Fläche trägt „Entwurf, noch nicht rechtlich geprüft“, solange `geprueft` false ist.
- [x] **Step 6:** `apps/betrieb` hat keine Playwright-Tests. Darum: Komponententests mit `renderToStaticMarkup` wie `src/components/rahmen.test.ts` (Privatkunde zeigt Haken und „Zahlungspflichtig beauftragen“, Firmenkunde keines von beiden und „Verbindlich annehmen“; gesperrter Termin trägt `aria-disabled` und den Grund; Rechtstexte tragen „Entwurf“, solange `geprueft` false ist) und der Weg einmal von Hand am Handy-Format (390 px): Option ankreuzen, „Sofort beginnen“, Termin, unterschreiben, annehmen, Seite zeigt „Ihr Auftrag“.
- [x] **Step 7:** Proxy-Liste in der README („Kundenteil öffentlich betreiben“) bleibt gleich (`/k`, `/api/kunde`); prüfen, dass `/k/a/…` und `/api/kunde/angebot/…` im Kundenteil erreichbar und im Innenteil 404 sind (Test wie bei den Foto-Routen).
- [x] **Step 8:** Commit `feat(betrieb): Annahmeseite mit Unterschrift, Widerrufswahl und Terminwahl`.

---

### Task 5: Verarbeitung im Innenteil (Lauf)

**Files:**
- Create: `src/server/versand/verarbeiten.ts` + Test, `src/server/versand/nachweis.ts` + Test, `src/server/versand/nachweis.typ`, `src/server/versand/lauf.ts` + Test
- Modify: `src/server/plan/auftraege.ts` (`auftragAnlegen`), `src/server/haben/client.ts` (`angebote.antwort`), `src/server/hintergrund-laeufe.ts`, `src/server/plugins/hintergrund.ts`, `src/server/mail/texte.ts`

**Interfaces:**
- Consumes: Tabellen aus Task 1, `fruehesterTermin`, Planfunktionen aus `src/server/plan/` (Einsatz in einen Block eintragen wie beim Ziehen aus „Noch einzuplanen“), `mailSenden` mit Anhängen.
- Produces:
  - `habenClient().angebote.antwort(id: string, d: { decision: "angenommen" | "abgelehnt" | null; choices?: number[] }): Promise<HabenAngebot>`
  - `auftragAnlegen(db, angebotId, o?: { sofortBeginnen: boolean | null; fruehestens: string | null }): Promise<string>` (bisheriger Aufruf ohne `o` bleibt gültig).
  - `annahmeVerarbeiten(db, annahmeId, transport?): Promise<void>`: unter `FOR UPDATE` auf der Annahme, Schritte je für sich wiederholbar und an ihrer Marke erkennbar: (1) Auftrag anlegen, bei Termin Einsatz eintragen, `buchung` löschen, `verarbeitet_am` setzen; (2) Antwort an Haben mit `optionen`, dann `haben_gemeldet_am`; (3) Nachweis-PDF schreiben (`auftrag.nachweis_datei`), Bestätigungsmail mit Angebots-PDF und Nachweis, dann `bestaetigt_am`; (4) Mail an den Inhaber „Angebot angenommen“.
  - `nachweisEingaben(d: NachweisDaten): Record<string, string>` und `nachweisPdf(d: NachweisDaten): Promise<Uint8Array>` mit `NachweisDaten = { nummer; name; angenommenAm; weg; ip; sofortBeginnen; optionen: VersandZeile[]; summeCent; termin; pdfSha256; unterschrift: string | null }`.
  - `versandLauf(db, jetzt, transport?): Promise<{ annahmen: number; meldungen: number; vorschlaege: number }>` und `versandLaufGeschuetzt(db)`; `laeufe(e)` liefert zusätzlich `versand: true` im Innenteil, **unabhängig** von `BETRIEB_ANFRAGEN_LAUF`.

Der Termin bei Privatkunden ohne „sofort“: `fruehestens = fruehesterTermin(Tag der Annahme)`. Scheitert Schritt 2 (Haben), laufen 3 und 4 trotzdem; Schritt 2 wird in jedem Lauf wiederholt, bis er gelingt.

- [x] **Step 1:** Tests: Annahme mit Termin → ein Auftrag, ein Einsatz am Tag und Block, `buchung` gelöscht, `auftrag.status` `eingeplant`; ohne Termin → Auftrag `offen`; `sofort_beginnen` false → `fruehestens` 15 Tage nach der Annahme; **zweimal und zweimal gleichzeitig aufgerufen → ein Auftrag, ein Einsatz, eine Bestätigungsmail**; **Haben wirft → `haben_gemeldet_am` bleibt null, Bestätigungsmail geht trotzdem, nächster Lauf meldet nach**; Haben bekommt `choices` gleich den gewählten Positionsnummern; Mailfehler → `bestaetigt_am` bleibt null, nächster Lauf sendet einmal; `nachweisEingaben(d)` (die Texte, die an die Typst-Vorlage gehen) enthält Namen, Angebotsnummer, Weg, Zeitpunkt in deutscher Schreibweise und den SHA-256; `nachweisPdf` liefert Bytes, die mit `%PDF` beginnen und größer als 5 KB sind; `laeufe({teil:"innen", anfragenLauf:false}).versand === true`, im Kundenteil false.
- [x] **Step 2:** rot. **Step 3:** umsetzen; das PDF über `pdfBauen` aus Task 2b. **Step 4:** grün.
- [x] **Step 5:** Plugin: `versandLaufGeschuetzt` jede Minute; `plugins.test.ts` anpassen.
- [x] **Step 6:** Von Hand: im Browser annehmen, in Mailpit die Bestätigung mit zwei Anhängen ansehen, Auftrag auf der Plantafel, Angebot in Haben „angenommen“. Testdaten danach löschen, auch in Haben.
- [x] **Step 7:** Commit `feat(betrieb): Annahme wird Auftrag, Nachweis und Bestätigung`.

---

### Task 6: Zusage ohne Annahmeseite

**Files:**
- Create: `src/server/versand/zusage.ts` + Test, `src/components/angebot/ZusageDialog.tsx`
- Modify: `src/server/functions/versand.ts`, `src/components/angebot/VersendenKarte.tsx`, `src/server/mail/texte.ts`, `src/server/versand/verarbeiten.ts`

**Interfaces:**
- Consumes: `schnappschuss`, `annahmeVerarbeiten`, `freieTermine`, `fruehesterTermin`.
- Produces: `zusageEintragen(db, e: { angebotId: string; weg: "telefon" | "email" | "persoenlich"; kundenart: Kundenart; optionen: number[]; termin: Termin | null; trotzAbgelaufen?: boolean }, transport?): Promise<{ auftragId: string; bestaetigung: "verschickt" | "offen" }>`; Server Function `zusageEintragenFn`, `bestaetigungZugestelltFn` (setzt `annahme.bestaetigt_am`, wenn der Inhaber sie auf Papier übergeben hat).

Regeln: Gibt es noch keinen Versand, legt `zusageEintragen` ihn ohne Mail an (Schnappschuss, PDF, Link). Die Annahme entsteht mit `weg`, `name` = Name des Kontakts, ohne Unterschrift und IP, `sofort_beginnen` bei Privatkunden `false`. Der Termin darf bei Privatkunden frühestens `fruehesterTermin(heute)` sein, sonst `EingabeFehler` „Vor dem … geht es nur, wenn der Kunde den früheren Beginn verlangt. Die Bestätigung enthält dafür einen Knopf.“ Ist das Angebot abgelaufen und `trotzAbgelaufen` fehlt → `EingabeFehler` „Das Angebot ist seit dem … abgelaufen.“ (die Seite bietet dann „Trotzdem zum alten Preis annehmen“ und „Neues Angebot daraus“). Die Bestätigung (`art: "zusage_bestaetigung"`) enthält Angebots-PDF, Widerrufsbelehrung aus dem Schnappschuss und bei Privatkunden den Link zur Seite „Ihr Auftrag“ mit dem Knopf „Bitte schon vor Ablauf der 14 Tage beginnen“. Ohne E-Mail-Adresse: `bestaetigung: "offen"`, die Karte zeigt „Bestätigung noch nicht zugestellt“ mit „Bestätigung drucken“ (das Nachweis-PDF) und „Übergeben“.

- [x] **Step 1:** Tests: Zusage per Telefon legt Versand, Annahme und Auftrag an und verschickt eine Bestätigung; Privatkunde mit Termin in 5 Tagen → abgelehnt mit dem Datum in der Meldung; Firmenkunde mit Termin morgen → angenommen; abgelaufen ohne `trotzAbgelaufen` → abgelehnt, mit → angenommen; ohne E-Mail → `bestaetigung: "offen"`, keine Mail; zweite Zusage für dasselbe Angebot → `EingabeFehler` „Das Angebot ist schon angenommen.“
- [x] **Step 2:** rot. **Step 3:** umsetzen. **Step 4:** grün.
- [x] **Step 5:** Dialog nach dem Entwurf (Weg, Kundenart, Optionen, Termin aus freien Blöcken oder „Termin später“), Knopf „Kunde hat zugesagt“ in der Karte „Versenden“.
- [x] **Step 6:** Commit `feat(betrieb): Zusage am Telefon, per Mail oder persönlich eintragen`.

---

### Task 7: Seite „Ihr Auftrag“: Termin passt nicht, Widerruf, früher beginnen, Termin wählen

**Files:**
- Create: `src/server/kunde/meldung.ts` + Test, `src/routes/api/kunde/angebot/$token.meldung.ts`, `$token.termin.ts`, `src/components/annahme/AuftragSeite.tsx`, `WiderrufDialog.tsx`, `TerminPasstNicht.tsx`
- Modify: `src/server/kunde/angebot.ts` (Stand um Meldungen und neue Vorschläge), `src/server/versand/lauf.ts` + Test (Meldungen verarbeiten), `src/server/mail/texte.ts`, `src/lib/annahme.ts` + Test

**Interfaces:**
- Produces:
  - `widerrufMoeglich(a: { art: Kundenart; angenommenAm: string }, heute: string): boolean` in `src/lib/annahme.ts`: Privatkunde und `heute <= angenommenAm + 14 Tage`.
  - `meldungSenden(db, token, e: { art: "termin_passt_nicht" | "neue_termine" | "widerruf" | "sofort_beginnen"; name?: string; text?: string }, ip, heute): Promise<Ergebnis<{ id: string }>>`
  - `terminWaehlen(db, token, termin: Termin, heute): Promise<Ergebnis<{ ok: true }> | { ok: false; status: 409; meldung: string; termine: Termin[] }>` (nur nach der Annahme, wenn Vorschläge offen sind und kein Einsatz eingeplant ist; fügt nur `buchung` ein).
  - Der Lauf verarbeitet je Meldung einmal: `widerruf` → sofort Eingangsbestätigung an den Kunden (`art: "widerruf_eingang"`, Text nennt Datum und Uhrzeit des Eingangs) und Mail an den Inhaber, `quittiert_am`; `sofort_beginnen` → `auftrag.sofort_beginnen = true`, `fruehestens = null`, Mail an den Inhaber; `termin_passt_nicht` und `neue_termine` → Mail an den Inhaber. Eine offene `buchung` zu einem vorhandenen Auftrag → Einsatz eintragen, `buchung` löschen, Mail „Ihr Termin“ (`art: "termin_neu"`).

Regeln für `meldungSenden`: `widerruf` nur, wenn `widerrufMoeglich`, mit vollem Namen, sonst 409 „Die Widerrufsfrist ist abgelaufen. Bitte melden Sie sich direkt bei uns.“; je Art höchstens eine unbearbeitete Meldung je Versand (zweite → 200 mit derselben Auskunft, keine zweite Zeile); `sofort_beginnen` nur bei Privatkunde und `sofort_beginnen = false`.

- [x] **Step 1:** Tests: `widerrufMoeglich` am 14. Tag true, am 15. false, Firmenkunde false; Widerruf schreibt eine Meldung, der Lauf verschickt genau eine Eingangsbestätigung und storniert **nichts**; zweiter Widerruf erzeugt keine zweite Zeile; `sofort_beginnen` setzt `fruehestens` auf null; `terminWaehlen` zweier Kunden auf denselben Block → einer 409; `terminWaehlen` vor der Annahme → 409; der Lauf macht aus der Buchung einen Einsatz und verschickt „Ihr Termin“ einmal.
- [x] **Step 2:** rot. **Step 3:** umsetzen. **Step 4:** grün.
- [x] **Step 5:** Seite nach dem Entwurf: Termin oder „Termin folgt“, die Knöpfe je nach Stand, nach einer Meldung die Auskunft „Wir melden uns bei Ihnen“ bzw. „Ihr Widerruf ist eingegangen am …“.
- [x] **Step 6:** Komponententest der Seite je Stand (Widerruf nur innerhalb der Frist sichtbar, „früher beginnen“ nur bei Privatkunde ohne „sofort“) und einmal von Hand: Widerruf mit Namen absenden, Auskunft sichtbar.
- [x] **Step 7:** Commit `feat(betrieb): Seite „Ihr Auftrag“ mit Terminwunsch, Widerruf und früherem Beginn`.

---

### Task 8: Storno, neue Vorschläge, Terminänderung durch den Inhaber

**Hinweis zur Anfrage-Seite (Stand „Anfrage als Vorgang“):** Die Karte „Auftrag“ (Storno, neue Vorschläge) und der Versand liegen in den Reitern der Seite, nicht mehr auf einer langen Seite: Angebot (Versand, Annahme), Termine, Dokumente. `REITER` in `src/components/vorgang/reiter.ts` wird dort um `termine` und `dokumente` erweitert (samt Text in `REITER_TEXT`). Neue Mailarten müssen in `MAIL_AN_KUNDE` (`src/lib/vorgang-nachrichten.ts`) eingetragen werden: Das ist eine Erlaubnisliste, ohne Eintrag erscheinen sie nicht unter Nachrichten.

**Files:**
- Create: `src/server/versand/storno.ts` + Test, `src/server/versand/neue-vorschlaege.ts` + Test, `src/components/anfragen/AuftragKarte.tsx`, `src/components/anfragen/StornoDialog.tsx`
- Modify: `src/server/functions/versand.ts`, `src/server/functions/plan.ts` (Mail nach Verschieben), `src/server/plan/tag.ts` (`tagFaelltAus`), `src/routes/_innen/anfragen/$id.tsx`, `src/server/anfragen/detail.ts`, `src/server/mail/texte.ts`

**Interfaces:**
- Produces:
  - `auftragStornieren(db, e: { auftragId: string; grund: "widerruf" | "absage_kunde" | "absage_inhaber" }, transport?): Promise<{ habenGemeldet: boolean }>`: Auftrag `storniert` mit Zeit und Grund, Einsätze des Auftrags gelöscht (Tage gesperrt wie in `src/server/plan/sperre.ts`), `versand.beendet = 'storniert'`, Vorschläge und Buchung gelöscht, offene Meldungen `bearbeitet_am`, Antwort an Haben `abgelehnt`, Mail an den Kunden (`art: "storno"`). Scheitert Haben, bleibt das Storno bestehen, `habenGemeldet: false`, und der Lauf wiederholt den Aufruf.
  - `neueVorschlaege(db, e: { auftragId: string; termine: Termin[] }, transport?): Promise<void>`: 1 bis 3 freie Termine, ersetzt die alten Vorschläge, Mail mit Link (`art: "termin_vorschlaege"`).
  - `terminGeaendertMelden(db, auftragId, transport?): Promise<void>`: Mail „Ihr neuer Termin“ an den Kunden, wenn ein Einsatz eines per Versand angenommenen Auftrags verschoben wurde.
  - Server Functions `auftragStornierenFn`, `neueVorschlaegeFn`, `meldungErledigtFn`.

Regeln: Storno nur bei Status `offen` oder `eingeplant`; ein erledigter Auftrag → `EingabeFehler` „Der Auftrag ist schon erledigt.“ Wird ein Einsatz auf der Plantafel verschoben, fragt die Tafel vor dem Speichern „Kunde über den neuen Termin informieren?“ (Standard ja; nein, wenn es schon abgesprochen ist). `tagFaelltAus`: für Aufträge mit festem Kundentermin setzt es wie bisher `ausgefallen_am`; die Anfrage-Seite und der Eingang bieten dann „Neue Terminvorschläge schicken“.

- [x] **Step 1:** Tests: Storno löscht den Einsatz, gibt den Block frei (`freieTermine` enthält ihn wieder), setzt Grund und Zeit, meldet `abgelehnt` an Haben, schickt eine Mail; **danach liefert `angebotStand` im Kundenteil `storniert`, und `annehmen`, `terminWaehlen` und `meldungSenden` antworten 409**; Storno bei Haben-Ausfall bleibt bestehen und wird im Lauf nachgemeldet; erledigter Auftrag abgelehnt; `neueVorschlaege` mit belegtem Block abgelehnt, Erfolg ersetzt die Vorschläge und verschickt eine Mail; `terminGeaendertMelden` nennt Tag und Block im Text.
- [x] **Step 2:** rot. **Step 3:** umsetzen. **Step 4:** grün.
- [x] **Step 5:** Karte „Auftrag“ auf der Anfrage-Seite nach dem Entwurf: Stand, Termin, Nachweis-PDF, Meldungen des Kunden mit „Erledigt“, „Neue Terminvorschläge schicken“, „Auftrag stornieren“ (Dialog mit Grund, bei Widerruf vorgewählt, wenn eine Widerruf-Meldung offen ist).
- [x] **Step 6:** Commit `feat(betrieb): Auftrag stornieren, neue Terminvorschläge, Mail bei Terminänderung`.

---

### Task 9: Eingang und Anfrage-Seite

**Hinweis:** Die Anfrage-Seite hat Reiter (`?reiter=`); „Angebot verschickt“, Annahme und Termine gehören in die Reiter Angebot und Termine, `MAIL_AN_KUNDE` und `REITER` sind zu erweitern (siehe Task 8).

**Files:**
- Modify: `src/lib/eingang-stand.ts` + Test, `src/server/anfragen/eingang.ts` + Test, `src/lib/eingang-filter.ts` + Test, `src/components/anfragen/AngebotKarte.tsx`

**Interfaces:**
- `EingangFakten` neu: `versand: null | { verschicktAm: Date; gueltigBis: string; termineOffen: number }` und `meldungen: ("termin_passt_nicht" | "neue_termine" | "widerruf")[]` (nur unbearbeitete); `auftrag.ausgefallenAm: string | null`.
- Neue Stände in `regel()`, an den im Kommentar von `eingang-stand.ts` vorgesehenen Stellen, in dieser Rangfolge vor allen anderen eines nicht archivierten Vorgangs:
  1. Meldung `widerruf` → Gruppe `zutun`, `kundeWartet`, Status „Widerruf“ (`warn`, `urgent`), Schritt „Auftrag öffnen“.
  2. Meldung `termin_passt_nicht` oder `neue_termine`, oder `ausgefallenAm` gesetzt → `zutun`, `kundeWartet`, Status „Termin passt nicht“ / „Neue Termine gewünscht“ / „Termin ausgefallen“ (`warn`), Schritt „Vorschläge schicken“.
  3. Festgeschrieben und verschickt, nicht angenommen, `gueltigBis` vorbei → `zutun`, Status „Abgelaufen“ (`warn`), Schritt „Nachfassen“.
  4. Verschickt, läuft in höchstens 3 Tagen ab → `wartet`, Status „Läuft ab“ (`warn`, `notice`), Detail „am …“.
  5. Verschickt → `wartet`, Status „Angebot verschickt“ (`info`), Detail „am … · gültig bis …“.
  6. Festgeschrieben, nicht verschickt → wie bisher `zutun`, Schritt „Angebot senden“.

- [x] **Step 1:** Tests je Stand (ein Fall je Zeile oben, dazu die Rangfolge: Widerruf schlägt „Termin passt nicht“; „Abgelaufen“ erst am Tag nach `gueltigBis`) und für die Fakten aus `eingang.ts` (eine Abfrage je Tabelle, keine je Anfrage).
- [x] **Step 2:** rot. **Step 3:** umsetzen. **Step 4:** grün.
- [x] **Step 5:** Filter „Wartet auf Kunden“ zählt die neuen Stände mit; `AngebotKarte` zeigt „verschickt am …“ bzw. „angenommen am … (online / Telefon / …)“.
- [x] **Step 6:** Commit `feat(betrieb): Eingang zeigt verschickte, abgelaufene und gemeldete Vorgänge`.

---

### Task 10: Abschluss

**Files:**
- Create: `tectovia/docs/plans/2026-12-10-betrieb-phase-6-offen.md`
- Modify: `apps/betrieb/README.md` (Abschnitt „Versand und Annahme“, Umgebung, Lauf, Token-Rechte unverändert), `tectovia/FORK-AENDERUNGEN.md` (`bun.lock`: Typst-Compiler und `signature_pad` für `apps/betrieb`), `tectovia/docs/specs/2026-12-08-betrieb-v1-design.md` (Stand der Umsetzung in 6.2 und 6.3), `tectovia/docs/plans/2026-12-08-betrieb-v1.md` (Phasentabelle: Phase 6 gebaut), `tectovia/docs/plans/2026-12-10-eingang-umbau-offen.md` (erledigte Punkte)

- [x] **Step 1:** README und Spec nachziehen: kurz, für Menschen, ohne Wiederholungen.
- [x] **Step 2:** `…-phase-6-offen.md`: Abweichungen vom Plan, Aufgaben für den Inhaber (Rechtstexte eintragen und nach der Prüfung „geprüft“ setzen; Kundenart je Angebot prüfen), Zurückgestelltes.
- [x] **Step 3:** Ganze Vitest-Suite von `apps/betrieb` einmal, `lint`, `typecheck`, `build` für `BETRIEB_TEIL=innen` und `kunde`; übersprungene Tests nennen.
- [x] **Step 4:** Einmal von Hand den ganzen Weg: versenden, online annehmen, Termin, „Termin passt nicht“, neue Vorschläge, Widerruf, Storno; und einmal die Zusage am Telefon. Bildschirmfotos (Skill `pr-screenshots`). Testdaten in Betrieb und Haben löschen.
- [ ] **Step 5:** Unabhängige Prüfungen durch getrennte Subagenten, parallel: `tdd-review`, `doku-pruefen`, `sicherheit-pruefen` (neue Eingänge von außen, Rechte, neue Abhängigkeit).
- [ ] **Step 6:** Commit `docs(betrieb): Phase 6 abgeschlossen`. Dem Inhaber melden: Ergebnis, offene Punkte, Frage nach dem Merge.
