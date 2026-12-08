# Betrieb Phase 2: Grundgerüst – Bauplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `apps/betrieb` als lauffähige App im Haben-Fork. Sie hat zwei getrennte Teile (Innenteil, Kundenteil), eine eigene Datenbank mit getrennten Rechten, eine Passkey-Anmeldung für den Inhaber, eine typisierte Verbindung zur Haben-REST-API und die Einstellungen für Leistungen, Preisregeln, Zeitschätzung und Anfahrt.

**Architecture:** Eine TanStack-Start-App, ein Build, zwei Betriebsarten über `BETRIEB_TEIL=innen|kunde`. Der Kundenteil beantwortet nur `/k/…`, `/api/kunde/…` und `/gesund`; er bekommt kein Haben-Token und meldet sich mit einer Datenbankrolle an, die nur das Schema `kunde` sieht. Der Innenteil sieht beide Schemata und spricht über `src/server/haben/` mit Haben.

**Tech Stack:** wie `apps/web`: Bun 1.4.5, TypeScript 7, TanStack Start und Router, React 19 über `@tanstack/redact`, Vite 8, Drizzle ORM und drizzle-kit, `postgres`, Zod 4, better-auth mit `@better-auth/passkey` und `@speicherstadt/auth-baseline`, Vitest 5. Neu kommt nur `openapi-typescript` (Dev) für die Typen der Haben-API hinzu.

**Spec:** `/home/niels/Projects/haben/tectovia/docs/specs/2026-12-08-betrieb-v1-design.md`. Davon gelten hier die Abschnitte 3, 5 (Leistung, Preisregeln, Interessent), 10 (Technik), 10b und 10d (Gestaltung). Der Gesamtplan steht in `tectovia/docs/plans/2026-12-08-betrieb-v1.md`.

---

## Global Constraints

- Repo `/home/niels/Projects/haben`, Branch `tectovia/phase-2` von `main`. Alle Befehle laufen im Docker-Container. Abkürzungen:
  - `B` = `docker compose run --rm -u bun -e TEST_DATABASE_URL=postgres://haben:haben@db:5432/haben_test app`
  - `TEST` = `B bun --bun vitest run`
- **Haben-Dateien bleiben unverändert.** Ausnahmen sind nur die neue Datei `compose.override.yml` (Docker liest sie von selbst) und `bun.lock` (neuer Workspace). Beide werden in `tectovia/FORK-AENDERUNGEN.md` eingetragen.
- Haben-Prüfungen müssen grün bleiben: `B bun run lint`, `B bun run typecheck`, `B bun run test` (nur die vorbekannten Umgebungsfehler aus Phase 1). Quelldateien dürfen **höchstens 400 Zeilen** haben (`checks file-size`). Funktionen ab etwa 80 Zeilen werden geteilt.
- Biome-Format: zwei Leerzeichen, Zeilenbreite 160, doppelte Anführungszeichen. Kommentare, Meldungen und Oberfläche auf Deutsch.
- Ports in der Entwicklung: Innenteil `127.0.0.1:3100`, Kundenteil `127.0.0.1:3101`, Haben `3000`.
- Umgebungsvariablen, wörtlich:
  `BETRIEB_TEIL` (`innen` | `kunde`), `BETRIEB_DATABASE_URL`, `BETRIEB_MIGRATION_DATABASE_URL` (nur für Migrationen), `BETRIEB_AUTH_URL`, `BETRIEB_AUTH_SECRET` (≥ 32 Zeichen; nur innen), `HABEN_API_URL`, `HABEN_API_TOKEN` (nur innen), `BETRIEB_SETUP_CODE` (optional, nur innen).
- **Im Kundenteil sind `HABEN_API_TOKEN` und `BETRIEB_AUTH_SECRET` verboten.** Sind sie gesetzt, startet der Kundenteil nicht.
- Datenbank: eigene Datenbank `betrieb` mit den Schemata `innen` und `kunde`. Rollen: `betrieb_innen` (Lesen und Schreiben in beiden Schemata) und `betrieb_kunde` (nur `kunde`). Eigentümer und Migrationen über `BETRIEB_MIGRATION_DATABASE_URL`. Rollen legt der Betreiber an, nicht die App (wie bei Haben).
- Geldbeträge in ganzen Cent (`integer`), Prozente in Basispunkten (`integer`, 1 % = 100), wie in Haben.
- Gestaltung (Spec 10d): Der Innenteil folgt `DESIGN.md` von Haben (CSS-Variablen, keine Komponentenbibliothek, Farbe nur mit Bedeutung, hell und dunkel), Farbthema „Ozean“. Der Kundenteil übernimmt die Farben `ink #13222e`, `lake #1f4e6b`, `water #3d7393`, `mist #dce8ef`, `snow #f7f6f2`, `foehn #d9a05b` aus `tectovia-website/src/styles/global.css`.
- Nichts pushen ohne Freigabe des Inhabers.

## Review Focus

1. **Kundenteil mit falscher Konfiguration:** Ist im Kundenteil versehentlich `HABEN_API_TOKEN` gesetzt, muss er beim Start mit klarer Meldung abbrechen, statt still zu laufen. Test in Task 1.
2. **Pfad-Umgehung im Kundenteil:** `/k/../einstellungen`, `/K/…`, `/%6b/…`, `/api/kunde/../innen` und Ähnliches dürfen im Kundenteil nie eine Innenseite liefern. Test in Task 3.
3. **Rolle `betrieb_kunde` liest Innen-Tabellen:** Eine Abfrage auf `innen.*` mit dieser Rolle muss mit `permission denied` scheitern, auch auf künftige Tabellen (Default Privileges). Test in Task 2.
4. **Zweites Konto:** Nach dem ersten Konto (Inhaber) darf niemand ein weiteres anlegen, auch nicht mit dem Einrichtungscode. Test in Task 4.
5. **Haben nicht erreichbar oder Token falsch:** Die Einstellungen zeigen eine verständliche Meldung („Haben nicht erreichbar“ / „Token ungültig“), die Seite stürzt nicht ab, und gespeicherte Preisregeln bleiben bedienbar. Test in Task 5 und 6.

---

### Task 1: Workspace `apps/betrieb`, Konfiguration und Entwicklungsumgebung

**Files:**
- Create: `apps/betrieb/package.json` (Name `@tectovia/betrieb`, Skripte `dev:innen`, `dev:kunde`, `build`, `start`, `typecheck`, `db:generate`, `db:migrate`, `haben:typen`), `apps/betrieb/tsconfig.json` (wie `apps/web/tsconfig.json`), `apps/betrieb/vite.config.ts` (wie `apps/web`, mit `redact()`; Port aus `BETRIEB_PORT`)
- Create: `apps/betrieb/src/server/env.ts`, `apps/betrieb/src/server/env.test.ts`
- Create: `apps/betrieb/src/router.tsx`, `apps/betrieb/src/routes/__root.tsx`, `apps/betrieb/src/routes/gesund.ts` (GET → `200 {"ok":true,"teil":…}`), `apps/betrieb/src/start.ts`
- Create: `compose.override.yml` mit den Diensten `betrieb-innen` (Port 3100) und `betrieb-kunde` (Port 3101) auf demselben Dev-Image wie `app`, einem Volume `node_modules_betrieb:/app/apps/betrieb/node_modules` und den Umgebungsvariablen. Die Dev-Datenbank ist die Datenbank `betrieb` auf dem vorhandenen Dienst `db`.
- Create: `apps/betrieb/README.md` (Start, Rollen anlegen, Einbindung als „Eigene Seite“ in Haben)
- Modify: `tectovia/FORK-AENDERUNGEN.md`

**Interfaces:**
- Produces: `env(): BetriebEnv` (einmal geparst und gecacht) mit
  `type BetriebEnv = { teil: "innen"; databaseUrl: string; authUrl: string; authSecret: string; habenApiUrl: string; habenApiToken: string; setupCode?: string } | { teil: "kunde"; databaseUrl: string; authUrl: string }`
  und `parseEnv(raw: Record<string, string | undefined>): BetriebEnv` (wirft `Error` mit deutscher Meldung)

- [ ] **Step 1: Test schreiben** `env.test.ts` mit `parseEnv`:
  - `innen` mit allen Pflichtwerten → `teil: "innen"`
  - `innen` ohne `HABEN_API_TOKEN` → wirft „HABEN_API_TOKEN fehlt“
  - `kunde` mit `HABEN_API_TOKEN` → wirft „Der Kundenteil darf kein HABEN_API_TOKEN haben“
  - `kunde` mit `BETRIEB_AUTH_SECRET` → wirft „Der Kundenteil darf kein BETRIEB_AUTH_SECRET haben“
  - `BETRIEB_TEIL` fehlt oder ist `beides` → wirft „BETRIEB_TEIL muss innen oder kunde sein“
  - `BETRIEB_AUTH_SECRET` mit 31 Zeichen → wirft
  - leere Strings gelten als nicht gesetzt (wie bei Haben)
- [ ] **Step 2:** `TEST apps/betrieb/src/server/env.test.ts`. Erwartet: FAIL (Modul fehlt).
- [ ] **Step 3: Umsetzen.** Dazu Workspace-Dateien, Router, `__root.tsx` (leere Hülle mit `<html lang="de">`) und die Route `/gesund`. `start.ts` mit `createStart` ohne weitere Middleware (die kommt in Task 3).
- [ ] **Step 4:** `TEST apps/betrieb/src/server/env.test.ts`. Erwartet: PASS.
- [ ] **Step 5: Umgebung starten.** `docker compose run --rm -u bun app bun install`, dann `docker compose up -d betrieb-innen betrieb-kunde`. Dann `curl -s localhost:3100/gesund` → `{"ok":true,"teil":"innen"}` und `curl -s localhost:3101/gesund` → `{"ok":true,"teil":"kunde"}`. Für den Dev-Start bekommt `betrieb-innen` Platzhalter-Werte für das Haben-Token in `compose.override.yml`. Das echte Token kommt aus `apps/betrieb/.env`, die nicht ins Repo gehört (`.gitignore` prüfen).
- [ ] **Step 6:** `B bun run lint` und `B bun run typecheck`. Erwartet: ohne Fehler.
- [ ] **Step 7: Commit** `feat(betrieb): Workspace, Konfiguration und Dev-Umgebung`

---

### Task 2: Datenbank, Schemata und Rollen

**Files:**
- Create: `apps/betrieb/drizzle.config.ts` (Schema `./src/server/db/schema.ts`, Ausgabe `./drizzle`, URL aus `BETRIEB_MIGRATION_DATABASE_URL`)
- Create: `apps/betrieb/src/server/db/schema.ts` (Tabellen aus Task 4 und 6 kommen dort hinzu; hier nur `pgSchema("innen")` und `pgSchema("kunde")` und die Tabelle `kunde.link` als erste Tabelle des Kundenteils: `id uuid`, `token_hash text unique`, `zweck text`, `gueltig_bis timestamptz`, `erstellt_am timestamptz`)
- Create: `apps/betrieb/drizzle/0000_*.sql` (erzeugt) und **von Hand** `apps/betrieb/drizzle/0001_rechte.sql`: `GRANT USAGE` und Tabellenrechte; `ALTER DEFAULT PRIVILEGES IN SCHEMA innen …` nur für `betrieb_innen`, `IN SCHEMA kunde …` für beide Rollen; `REVOKE ALL ON SCHEMA innen FROM betrieb_kunde`; `REVOKE CREATE ON SCHEMA public FROM PUBLIC`
- Create: `apps/betrieb/src/server/db/index.ts` (`db`, `schema`, Verbindung aus `env().databaseUrl`), `apps/betrieb/src/server/db/migrate.ts`
- Create: `apps/betrieb/scripts/rollen-dev.ts` (legt in der Dev-Datenbank die Rollen `betrieb_innen` und `betrieb_kunde` mit Passwort `betrieb` an, falls sie fehlen, und die Datenbank `betrieb`)
- Create: `apps/betrieb/src/server/db/test-db.ts` (Test-Helfer) und `apps/betrieb/src/server/db/rechte.test.ts`

**Interfaces:**
- Produces: `betriebTestDb(): Promise<{ url(rolle: "eigentuemer" | "innen" | "kunde"): string; sql(rolle): postgres.Sql; close(): Promise<void> }>`. Der Helfer legt auf dem Server aus `TEST_DATABASE_URL` eine frische Datenbank `betrieb_t_<zufall>` an, legt die Rollen `betrieb_innen` und `betrieb_kunde` an, falls sie fehlen (sie gelten für den ganzen Postgres-Server), wendet alle Migrationen an und löscht die Datenbank in `close()`.
- Produces: `db` (Drizzle für die Rolle aus `BETRIEB_DATABASE_URL`), `schema`

- [ ] **Step 1: Test schreiben** `rechte.test.ts` (übersprungen ohne `TEST_DATABASE_URL`):
  - Rolle `kunde`: `select * from innen.<Testtabelle>` → Fehler mit `permission denied`. Die Testtabelle legt der Test als Eigentümer in `innen` an; das prüft die Default Privileges auch für künftige Tabellen.
  - Rolle `kunde`: `insert into kunde.link …` und `select` → klappt
  - Rolle `innen`: lesen und schreiben in `innen.<Testtabelle>` und `kunde.link` → klappt
  - Rolle `kunde`: `create table kunde.x(...)` → `permission denied`
- [ ] **Step 2:** `TEST apps/betrieb/src/server/db/rechte.test.ts`. Erwartet: FAIL.
- [ ] **Step 3: Umsetzen.** Schema, `db:generate`, Rechte-Migration, `migrate.ts`, Test-Helfer.
- [ ] **Step 4:** `TEST apps/betrieb/src/server/db/`. Erwartet: PASS.
- [ ] **Step 5: Dev-Datenbank einrichten.** `B bun apps/betrieb/scripts/rollen-dev.ts && B bun run --cwd apps/betrieb db:migrate`. Erwartet: „Migrationen angewendet“. Danach `compose.override.yml` auf `BETRIEB_DATABASE_URL=postgres://betrieb_innen:betrieb@db:5432/betrieb` bzw. `betrieb_kunde` umstellen.
- [ ] **Step 6:** lint und typecheck, dann **Commit** `feat(betrieb): Datenbank mit Schemata innen und kunde und getrennten Rollen`

---

### Task 3: Trennung der Teile im Server

**Files:**
- Create: `apps/betrieb/src/server/teil.ts`, `apps/betrieb/src/server/teil.test.ts`
- Modify: `apps/betrieb/src/start.ts` (Middleware `teilMiddleware` als erste Request-Middleware, dazu Sicherheits-Header wie bei Haben: `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, `Cache-Control: private, no-store` für alles außer `/assets/`)
- Create: `apps/betrieb/src/routes/k/index.tsx` (Platzhalter „Dieser Link ist ungültig oder abgelaufen.“ im Kunden-Erscheinungsbild)

**Interfaces:**
- Produces: `pfadErlaubt(teil: "innen" | "kunde", rawPath: string): boolean`. Der Pfad wird vorher normalisiert: dekodiert, `.` und `..` aufgelöst, doppelte `/` zusammengefasst, keine Unterscheidung nach Groß- und Kleinschreibung beim Präfix. Kunde: erlaubt sind nur `/gesund`, `/k` und `/k/…`, `/api/kunde/…` und `/assets/…`. Innen: alles außer `/k` und `/k/…` und `/api/kunde/…`.
- Antwort bei nicht erlaubtem Pfad: `404`, Text „Nicht gefunden“, ohne Hinweis auf den anderen Teil.

- [ ] **Step 1: Test schreiben** `teil.test.ts`, als Tabelle von Fällen:

| teil | Pfad | erlaubt |
|---|---|---|
| kunde | `/k/abc` | ja |
| kunde | `/gesund` | ja |
| kunde | `/api/kunde/anfrage` | ja |
| kunde | `/` | nein |
| kunde | `/einstellungen` | nein |
| kunde | `/k/../einstellungen` | nein |
| kunde | `/k/%2e%2e/einstellungen` | nein |
| kunde | `/%6b/abc` | ja (ist `/k/abc`) |
| kunde | `/K/abc` | nein (nur klein) |
| kunde | `//k/abc` | ja |
| kunde | `/api/kunde/../innen` | nein |
| kunde | `/_serverFn/irgendwas` | nein |
| innen | `/einstellungen` | ja |
| innen | `/k/abc` | nein |
| innen | `/api/kunde/anfrage` | nein |

  Dazu ein Test über die Middleware selbst: Eine Anfrage `GET /einstellungen` an den Handler mit `teil: "kunde"` liefert `404`.
- [ ] **Step 2:** `TEST apps/betrieb/src/server/teil.test.ts`. Erwartet: FAIL.
- [ ] **Step 3: Umsetzen** von `pfadErlaubt`, der Middleware und der Platzhalterseite.
- [ ] **Step 4:** `TEST apps/betrieb/src/server/teil.test.ts`. Erwartet: PASS. Dazu von Hand: `curl -s -o /dev/null -w '%{http_code}' localhost:3101/einstellungen` → `404`, `localhost:3100/k/x` → `404`.
- [ ] **Step 5:** lint, typecheck, **Commit** `feat(betrieb): Innen- und Kundenteil trennen`

**Hinweis für den Bauenden:** Server Functions von TanStack Start laufen über einen eigenen Pfad (in Haben `/_serverFn/…`). Im Kundenteil sind sie nicht erlaubt. Brauchen Kundenseiten später Server-Aufrufe, laufen sie über `/api/kunde/…` (Phase 3).

---

### Task 4: Anmeldung des Inhabers (nur Innenteil)

**Files:**
- Modify: `apps/betrieb/src/server/db/schema.ts` (Tabellen für better-auth im Schema `innen`: `user`, `session`, `account`, `verification`, `passkey`, wie `apps/web/src/server/db/auth-schema.ts`, aber ohne Rollen, Einladungen und SSO), dazu `db:generate`
- Create: `apps/betrieb/src/server/auth.ts`, `apps/betrieb/src/server/setup-code.ts`, `apps/betrieb/src/server/auth.test.ts`
- Create: `apps/betrieb/src/routes/api/auth/$.ts`, `apps/betrieb/src/routes/einrichten.tsx`, `apps/betrieb/src/routes/anmelden.tsx`, `apps/betrieb/src/routes/_innen.tsx` (Layout-Route: ohne Sitzung zu `/anmelden`, vor dem ersten Konto zu `/einrichten`), `apps/betrieb/src/server/middleware.ts` (`inhaberMiddleware` für Server Functions: ohne Sitzung `401`)

**Interfaces:**
- Produces: `auth` (better-auth mit `withBaseline` aus `@speicherstadt/auth-baseline`, Plugin `passkey`, `emailAndPassword` mit mindestens 12 Zeichen); `inhaberMiddleware`; `sitzung(request: Request): Promise<{ userId: string } | null>`
- Regeln: Ein Konto entsteht nur, solange es noch keines gibt, und nur mit dem Einrichtungscode (aus `BETRIEB_SETUP_CODE` oder beim Start zufällig erzeugt und ins Log geschrieben, wie in Haben `server/setup-code.ts`). Danach lehnt `/sign-up/*` immer ab. Nach dem Einrichten wird zum Anlegen eines Passkeys geführt.

- [ ] **Step 1: Test schreiben** `auth.test.ts` (mit `betriebTestDb`, Rolle `innen`), über den Handler von better-auth mit `Request`-Objekten:
  - Anlegen ohne Code → `403`
  - Anlegen mit falschem Code → `403`
  - Anlegen mit richtigem Code → `200`, danach genau ein Konto in `innen.user`
  - zweites Anlegen mit richtigem Code → `403`, weiter genau ein Konto
  - Anmelden mit E-Mail und Passwort → Sitzungscookie gesetzt
  - eine Server Function hinter `inhaberMiddleware` ohne Cookie → `401`, mit Cookie → `200`
- [ ] **Step 2:** `TEST apps/betrieb/src/server/auth.test.ts`. Erwartet: FAIL.
- [ ] **Step 3: Umsetzen.** Als Vorlage dienen die Muster aus `apps/web/src/server/auth.ts`, `setup-code.ts` und `anmeldung.ts`, aber nur die Teile, die die Regeln oben brauchen. Seiten `einrichten` und `anmelden` schlicht nach DESIGN.md.
- [ ] **Step 4:** `TEST apps/betrieb/src/server/auth.test.ts`. Erwartet: PASS.
- [ ] **Step 5: Von Hand:** `localhost:3100` → Umleitung auf `/einrichten`, Konto mit dem Code aus dem Log (`docker compose logs betrieb-innen`) anlegen, Passkey anlegen, abmelden, mit Passkey wieder anmelden.
- [ ] **Step 6:** lint, typecheck, **Commit** `feat(betrieb): Anmeldung des Inhabers mit Einrichtungscode und Passkey`

---

### Task 5: Verbindung zu Haben

**Files:**
- Create: `apps/betrieb/scripts/haben-typen.ts` (holt `${HABEN_API_URL}/api/v1/openapi.json`, schreibt `src/server/haben/openapi.json`, erzeugt mit `openapi-typescript` `src/server/haben/api.d.ts`); Skript `haben:typen` in `package.json`
- Create: `apps/betrieb/src/server/haben/client.ts`, `apps/betrieb/src/server/haben/fehler.ts`, `apps/betrieb/src/server/haben/client.test.ts`
- Generated and committed: `openapi.json`, `api.d.ts`

**Interfaces:**
- Produces: `createHabenClient(opts: { baseUrl: string; token: string; fetch?: typeof fetch; timeoutMs?: number }): HabenClient` mit
  - `pruefen(): Promise<{ ok: true } | { ok: false; grund: "nicht_erreichbar" | "token_ungueltig" | "rechte_fehlen" | "unbekannt"; meldung: string }>` (ruft `GET /api/v1/artikel?limit=1`)
  - `artikel.liste(): Promise<HabenArtikel[]>` (alle Seiten, nur aktive)
  - `artikel.lesen(id: string): Promise<HabenArtikel | null>`
  - `type HabenArtikel = { id: string; number: string; description: string; detail: string; unit: string; unitPrice: number; taxRate: number; priceIncludesTax: boolean; arbeitskosten: boolean }` (Feldnamen aus `api.d.ts` übernehmen; weichen sie ab, gelten die aus `api.d.ts`)
- Produces: `class HabenApiError extends Error { status: number; code: string; issues: { path: string; message: string }[] }`
- Produces: `habenClient(): HabenClient` (nur im Innenteil, aus `env()`; im Kundenteil wirft der Aufruf einen Fehler)
- Standard-Zeitlimit 10 s; Header `Authorization: Bearer <token>`; keine Protokollierung des Tokens.

- [ ] **Step 1: Typen erzeugen.** Haben läuft auf `localhost:3000`. `B bun run --cwd apps/betrieb haben:typen` mit `HABEN_API_URL=http://app:3000`. Erwartet: `openapi.json` enthält `/angebote/{id}/festschreiben` (aus Phase 1).
- [ ] **Step 2: Test schreiben** `client.test.ts` mit einem `fetch`-Ersatz, der feste Antworten liefert (kein Haben nötig):
  - `pruefen()` bei `200` → `{ ok: true }`
  - bei `401` → `token_ungueltig`; bei `403` → `rechte_fehlen`
  - bei Netzwerkfehler und bei Zeitüberschreitung (fetch hängt länger als `timeoutMs: 50`) → `nicht_erreichbar`
  - `artikel.liste()` holt zwei Seiten (`total: 3`, `limit: 2`) und liefert 3 Artikel
  - `artikel.lesen()` bei `404` → `null`; bei `422` → wirft `HabenApiError` mit `issues`
  - der gesendete `Authorization`-Header enthält das Token, die Fehlermeldung von `HabenApiError` enthält es nicht
- [ ] **Step 3:** `TEST apps/betrieb/src/server/haben/`. Erwartet: FAIL.
- [ ] **Step 4: Umsetzen.**
- [ ] **Step 5:** `TEST apps/betrieb/src/server/haben/`. Erwartet: PASS.
- [ ] **Step 6:** lint, typecheck, **Commit** `feat(betrieb): typisierte Verbindung zur Haben-API`

---

### Task 6: Einstellungen – Leistungen, Preisregeln, Zeitschätzung, Anfahrt

**Datenmodell** (Schema `innen`, Beträge in Cent, Prozente in Basispunkten):

- `leistung`: `id`, `schluessel` (eindeutig: `fenster`, `wintergarten`, `solar`, `stein`, `dachrinne`), `name`, `haben_artikel_id` (uuid, nullable), `eingabe_einheit` (`m2` | `modul` | `meter` | `pauschale`), `mindestpreis_cent`, `minuten_je_10_einheiten`, `ruestzeit_minuten`, `erinnerung_monate` (nullable; Spec 6.8), `aktiv`, `reihenfolge`
- `zuschlag`: `id`, `leistung_id` (fk, cascade), `gruppe` (`hoehe` | `verschmutzung` | `erschwernis` | `erstreinigung`), `name` (z. B. „2. OG“), `art` (`prozent` | `cent_je_einheit` | `cent_fest`), `wert` (integer), `reihenfolge`
- `anfahrt` (eine Zeile): `inklusive_km` (Startwert 20), `pauschale_cent`, `cent_je_km_darueber`, `startort` (Startwert „Hausham“)
- Startdaten über die Migration: die fünf Leistungen aus der Spec mit Einheiten `m2`, `m2`, `modul`, `m2`, `meter`, ohne Preise und Zuschläge (Preise legt der Inhaber selbst fest), Anfahrt mit 20 km inklusive.

Der Grundpreis kommt aus dem verknüpften Haben-Artikel (`unitPrice`) und wird **nicht** in Betrieb gespeichert (Spec 4: ein Ort pro Information).

**Files:**
- Modify: `apps/betrieb/src/server/db/schema.ts`, Migration erzeugen
- Create: `apps/betrieb/src/server/einstellungen/schema.ts` (Zod-Eingaben), `apps/betrieb/src/server/einstellungen/leistungen.ts`, `apps/betrieb/src/server/einstellungen/anfahrt.ts`, `apps/betrieb/src/server/einstellungen/einstellungen.test.ts`
- Create: `apps/betrieb/src/server/functions/einstellungen.ts` (Server Functions mit `inhaberMiddleware`)
- Create: `apps/betrieb/src/routes/_innen/einstellungen/index.tsx` (Übersicht: Verbindung zu Haben mit Ergebnis von `pruefen()`, Liste der Leistungen, Anfahrt), `apps/betrieb/src/routes/_innen/einstellungen/leistungen.$schluessel.tsx` (Artikel aus Haben wählen, Mindestpreis, Zeitschätzung, Erinnerung, Zuschläge hinzufügen, ändern, löschen, sortieren)

**Interfaces:**
- Produces: `leistungenLaden(): Promise<LeistungMitArtikel[]>`, wobei `LeistungMitArtikel` die Leistung, ihre Zuschläge und `artikel: HabenArtikel | null | "nicht_erreichbar"` enthält
- Produces: `leistungSpeichern(schluessel: string, eingabe: LeistungEingabe): Promise<void>`, `zuschlagSpeichern(leistungSchluessel: string, eingabe: ZuschlagEingabe & { id?: string }): Promise<{ id: string }>`, `zuschlagLoeschen(id: string): Promise<void>`, `anfahrtLaden()`, `anfahrtSpeichern(eingabe)`
- Validierung (Zod, deutsche Meldungen): Beträge ganzzahlig ≥ 0; `prozent` zwischen 0 und 50 000 Basispunkten (500 %); `name` 1–60 Zeichen; `haben_artikel_id` muss es in Haben geben. Beim Speichern wird `artikel.lesen()` aufgerufen; `null` → Fehler „Artikel gibt es in Haben nicht“. Ist Haben nicht erreichbar, wird das Speichern einer Artikelverknüpfung mit „Haben ist gerade nicht erreichbar“ abgelehnt; alle anderen Felder lassen sich trotzdem speichern.

- [ ] **Step 1: Test schreiben** `einstellungen.test.ts` (mit `betriebTestDb` und einem Fake-`HabenClient`, injiziert über einen Parameter oder eine Setzfunktion für Tests in `haben/client.ts`):
  - Nach der Migration gibt es genau 5 Leistungen mit den Schlüsseln aus der Spec und `anfahrt.inklusive_km = 20`.
  - `leistungSpeichern("fenster", { habenArtikelId: <existiert>, mindestpreisCent: 8000, minutenJe10Einheiten: 30, ruestzeitMinuten: 20, erinnerungMonate: 3 })` → gespeichert, `leistungenLaden()` liefert den Artikel mit Preis aus dem Fake
  - Artikel-ID, die es nicht gibt → Fehler „Artikel gibt es in Haben nicht“, nichts gespeichert
  - Haben nicht erreichbar: `leistungenLaden()` liefert `artikel: "nicht_erreichbar"` ohne Fehler; das Speichern von `mindestpreisCent` ohne Artikeländerung klappt
  - Zuschlag `{ gruppe: "hoehe", name: "2. OG", art: "prozent", wert: 2000 }` anlegen, ändern, löschen; `wert: -1` → Validierungsfehler
  - Löschen einer Leistung ist nicht vorgesehen (nur `aktiv: false`)
- [ ] **Step 2:** `TEST apps/betrieb/src/server/einstellungen/`. Erwartet: FAIL.
- [ ] **Step 3: Umsetzen.** Logik, Server Functions und Seiten. Die Seiten zeigen Beträge in Euro (Eingabe „4,50“ wird zu 450 Cent, wie in Haben), Prozente in Prozent.
- [ ] **Step 4:** `TEST apps/betrieb/src/server/einstellungen/`. Erwartet: PASS.
- [ ] **Step 5: Von Hand:** In Haben (localhost:3000) einen Artikel „Fensterreinigung“ (Einheit m², 4,50 €) und ein API-Token mit den Rechten aus Spec 10 anlegen; das Token in `apps/betrieb/.env` eintragen; `betrieb-innen` neu starten; unter `localhost:3100/einstellungen` erscheint „Verbindung zu Haben: in Ordnung“. Der Artikel lässt sich bei „Fensterreinigung“ wählen, und der Preis 4,50 €/m² wird angezeigt. Danach Haben anhalten (`docker compose stop app`) → Meldung „Haben nicht erreichbar“, Seite bleibt bedienbar.
- [ ] **Step 6:** lint, typecheck, **Commit** `feat(betrieb): Einstellungen für Leistungen, Preisregeln, Zeitschätzung und Anfahrt`

---

### Task 7: Gestaltung der beiden Teile

**Files:**
- Create: `apps/betrieb/src/styles/innen.css` (Variablen und Grundregeln nach `DESIGN.md` von Haben: `--ink`, `--surface`, `--line`, `--accent` … mit den Werten des Themas „Ozean“ aus `apps/web/src/styles.css`, hell und dunkel über `prefers-color-scheme`; Abstände im 4px-Raster)
- Create: `apps/betrieb/src/styles/kunde.css` (Farben der Website laut Global Constraints, Schrift wie die Website, mobil zuerst)
- Create: `apps/betrieb/src/components/InnenRahmen.tsx` (Kopf mit „Betrieb“, Navigation: Start, Einstellungen, Link „Zu Haben“ aus `HABEN_API_URL`; Abmelden), `apps/betrieb/src/components/KundeRahmen.tsx` (Logo-Platz, Inhalt, Fuß mit Impressum- und Datenschutz-Link auf `www.tectovia.de`)
- Create: `apps/betrieb/src/routes/_innen/index.tsx` (Startseite: „Betrieb ist eingerichtet. Als Nächstes: Leistungen und Preise festlegen“ mit Link)
- Create: `apps/betrieb/src/components/rahmen.test.ts`

**Interfaces:**
- Consumes: Routen aus Task 3, 4 und 6
- Produces: `InnenRahmen({ children })`, `KundeRahmen({ children, titel })`

- [ ] **Step 1: Test schreiben** `rahmen.test.ts`. Beide Rahmen werden serverseitig gerendert (wie die Komponententests in `apps/web`). Geprüft wird:
  - `InnenRahmen` enthält die Navigation mit „Einstellungen“ und einen Link „Zu Haben“.
  - `KundeRahmen` enthält Links zu `https://www.tectovia.de/impressum/` und `/datenschutz/` und **keinen** Link auf einen Innenpfad.
  - `lang="de"` im Dokument.
- [ ] **Step 2:** `TEST apps/betrieb/src/components/`. Erwartet: FAIL.
- [ ] **Step 3: Umsetzen.** Die Seiten aus Task 3, 4 und 6 nutzen die Rahmen.
- [ ] **Step 4:** `TEST apps/betrieb/src/components/`. Erwartet: PASS.
- [ ] **Step 5: Sichtprüfung** im Browser: Innenteil hell und dunkel, Kundenteil auf schmalem Fenster (375 px). Screenshots unter `tectovia/docs/screenshots/phase-2/` ablegen; sie gehen an den Inhaber.
- [ ] **Step 6:** lint, typecheck, **Commit** `feat(betrieb): Gestaltung von Innen- und Kundenteil`

---

### Task 8: Abschluss von Phase 2

**Files:**
- Modify: `apps/betrieb/README.md` (vollständig: Start, Rollen, Migrationen, Haben-Typen neu erzeugen, Token-Rechte, Einbindung als „Eigene Seite“ in Haben mit `frame-ancestors` bzw. „In neuem Tab“)
- Modify: `tectovia/FORK-AENDERUNGEN.md`, `tectovia/UPSTREAM.md` (Schritt: nach einem Haben-Update `haben:typen` laufen lassen und `api.d.ts` vergleichen)
- Copy: dieser Plan nach `tectovia/docs/plans/`

- [ ] **Step 1:** `B bun run lint`, `B bun run typecheck`. Erwartet: ohne Fehler.
- [ ] **Step 2:** `TEST apps/betrieb/ apps/web/src/server/modules/api/ apps/web/src/server/modules/mcp/`. Erwartet: PASS.
- [ ] **Step 3:** Gesamter Testlauf `B bun run test`. Erwartet: keine neuen Fehlschläge gegenüber Phase 1 (die bekannten Umgebungsfehler: `scripts/release/vorschau`, `scripts/ci/doku-filter`, `scripts/pr-regeln/pruefen`, `deploy/backup/melden`, zeitabhängig `search*`, `process-client`).
- [ ] **Step 4:** Docker-Umgebung von Grund auf: `docker compose down`, `docker compose up -d`, Rollen und Migrationen, beide Teile antworten auf `/gesund`.
- [ ] **Step 5: Commit** `docs(betrieb): README, Fork-Änderungen und Plan Phase 2` und dem Inhaber melden: was er im Browser ausprobieren kann (Einrichten, Passkey, Einstellungen), Screenshots, offene Punkte.
