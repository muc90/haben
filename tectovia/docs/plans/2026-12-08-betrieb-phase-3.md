# Betrieb Phase 3: Anfrage und Fotos – Bauplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Anfragen kommen in Betrieb an, entweder vom Inhaber angelegt oder über einen Formular-Endpunkt für die Website. Der Kunde lädt über einen persönlichen Foto-Link geführt Fotos hoch und gibt Mengen an. Der Inhaber sieht alles sortiert im Eingang und wird per E-Mail benachrichtigt. Dazu kommen die Fenstertypen (Preis je Stück bzw. m²) in den Einstellungen.

**Architecture:** Kundendaten, die aus dem Internet kommen, liegen im Schema `kunde`. Die Rolle `betrieb_kunde` bekommt dort je Tabelle nur die Rechte, die der Ablauf braucht. Auf `kunde.anfrage` hat sie nur INSERT und kann keine fremden Anfragen lesen. Was die Foto-Seite anzeigen muss, steht im Link selbst (`kunde.link.inhalt`). Der Kundenteil spricht nur über `/api/kunde/…` (Server-Routen, keine Server Functions), seine Seiten laden ihre Daten von dort. Der Innenteil verschickt alle E-Mails, auch die Benachrichtigungen, über einen Hintergrundlauf. Der Kundenteil hat keinen SMTP-Zugang. Fotos speichert der Kundenteil verkleinert und ohne Metadaten in einem Dateiordner, den beide Teile sehen.

**Tech Stack:** wie Phase 2. Neu: `sharp` (Bilder verkleinern, Metadaten entfernen), `nodemailer` und `@speicherstadt/mail` (gleiche Versionen wie `apps/web`), Mailpit als Dev-Postfach in `compose.override.yml`.

**Spec:** `/home/niels/Projects/haben/tectovia/docs/specs/2026-12-08-betrieb-v1-design.md`. Davon gelten: 1 (Fenstertypen), 5 (Anfrage, Interessent, Foto-Link, Preisregeln), 6.1, 7 (Eingang, Anfrage, Fotos), 8 (Foto-Link-Mail), 9 (Rechtstexte als Entwurf), 10 (Kundenseiten, persönliche Links, Fotos, Website-Formular), 10c, 10d. Gesamtplan: `tectovia/docs/plans/2026-12-08-betrieb-v1.md`. **Entwurf der Foto-Seite:** `tectovia/docs/entwuerfe/phase-3-fotoseite.html`, vom Inhaber freigegeben. Task 7 baut danach.

---

## Global Constraints

- Repo `/home/niels/Projects/haben`, Branch `tectovia/phase-3` von `main`. Alle Befehle laufen im Docker-Container. Abkürzungen:
  - `B` = `docker compose run --rm -u bun -e TEST_DATABASE_URL=postgres://haben:haben@db:5432/haben_test app`
  - `TEST` = `B bun --bun vitest run`
  - `MIGRATE` = `docker compose run --rm -u bun -e BETRIEB_MIGRATION_DATABASE_URL=postgres://haben:haben@db:5432/betrieb app bun run --cwd apps/betrieb db:migrate`
- **Haben-Dateien bleiben unverändert.** Geändert werden nur `apps/betrieb/**`, `compose.override.yml`, `bun.lock` und `tectovia/**`.
- **Niemals `docker compose down -v`.** In der Dev-Datenbank `betrieb` steht das echte Konto des Inhabers. Tests nutzen `betriebTestDb()`. In den Dev-Datenbanken legt kein Task Konten oder Testanfragen an, die dort liegen bleiben.
- Prüfungen müssen grün bleiben: `B bun run lint`, `B bun run typecheck` und `TEST apps/betrieb`. Quelldateien haben **höchstens 400 Zeilen**, Funktionen ab etwa 80 Zeilen werden geteilt. Biome-Format: zwei Leerzeichen, Zeilenbreite 160, doppelte Anführungszeichen.
- Geld in ganzen Cent, Prozente in Basispunkten. Mengen der Kunden in `numeric(8,1)`, im Code als `number`.
- **Innenteil wie Haben** (Regel des Inhabers, verbindlich): Haben-Bausteine übernehmen statt neu erfinden. Dazu gehören Tabellen, Seitenkopf, Statusmeldungen auf der Seite, `ConfirmDialog`, Navigation und Symbole. **Keine Toasts.** Jede neue Seite wird für **Desktop und Handy getrennt** geplant, gebaut und in beiden Breiten (1280 px und 390 px) im Browser geprüft. Die Layouts stehen im jeweiligen Task.
- **Kundenteil:** Erscheinungsbild der Website (`src/styles/kunde.css`), mobil zuerst. Kunden werden mit „Sie“ angesprochen, der Inhaber spricht als „ich“. Rechtstexte bleiben Platzhalter mit dem sichtbaren Hinweis „Entwurf“.
- **Persönliche Links (Spec 10):**
  - Token aus 32 zufälligen Bytes, base64url (43 Zeichen); gespeichert wird nur der SHA-256-Wert.
  - Ein Link je Zweck und Anfrage. „Neu erstellen“ ersetzt den Hash, der alte Link ist danach ungültig.
  - Gültigkeit für Fotos: 30 Tage.
  - Ist der Link erledigt, zeigt er nur noch das Ergebnis.
  - Der Inhaber kann ihn sperren.
  - Fehlversuche werden je IP begrenzt.
- **Rechte von `betrieb_kunde`:** Jede neue Tabelle in `kunde` bekommt ihre Rechte ausdrücklich und so knapp wie möglich, mit einem Test in `rechte.test.ts`.
- **Der Kundenteil liefert nur `/gesund`, `/k/…`, `/api/kunde/…` und `/assets/…` aus** (`teil.ts`, unverändert). Er nutzt keine Server Functions (`/_serverFn` ist dort gesperrt und bleibt es).
- Neue Umgebungsvariablen, wörtlich:
  - **Beide Teile:** `BETRIEB_DATEIEN` (Ordner für Fotos, Pflicht).
  - **Nur innen:**
    - `BETRIEB_KUNDE_URL` (öffentliche Adresse des Kundenteils, Pflicht, http(s))
    - `BETRIEB_SMTP_HOST`, `BETRIEB_SMTP_PORT`, `BETRIEB_SMTP_SICHERHEIT` (`tls` | `starttls` | `keine`; `keine` nur bei den Hosts `mailpit` oder `localhost`), `BETRIEB_SMTP_BENUTZER`, `BETRIEB_SMTP_PASSWORT` (alle optional. Ohne Host verschickt Betrieb nichts und meldet das auf der Seite)
    - `BETRIEB_MAIL_ABSENDER` (z. B. `Tectovia <info@tectovia.de>`), `BETRIEB_MAIL_INHABER` (Empfänger der Benachrichtigungen; ohne Angabe die E-Mail des Kontos)
  - **Nur kunde:** `BETRIEB_FORMULAR_HERKUNFT` (erlaubte Origin des Website-Formulars, optional; ohne Angabe ist der Formular-Endpunkt aus), `BETRIEB_TURNSTILE_SECRET` (Pflicht, sobald `BETRIEB_FORMULAR_HERKUNFT` gesetzt ist). Ein SMTP-Wert im Kundenteil bricht den Start ab, genau wie `HABEN_API_TOKEN`.
- Die Website bleibt unverändert (Spec 10c). Der Formular-Endpunkt wird getestet, aber noch nicht genutzt.
- Nichts pushen ohne Freigabe des Inhabers.

## Review Focus

1. **Fremde Anfrage über einen gültigen Link:** Mit dem Token von Anfrage A darf niemand Fotos, Angaben oder Bilder von Anfrage B lesen, ändern oder löschen, auch nicht durch eine fremde Foto-ID in der URL. Antwort `404`. Test in Task 6.
2. **Link abgelaufen, gesperrt oder erledigt:** Kein Hochladen, Ändern oder Löschen mehr. Ein erledigter Link zeigt nur das Ergebnis, ein abgelaufener oder gesperrter die Seite „Link ungültig“, ohne Hinweis, ob es den Link gab. Test in Task 3 und 6.
3. **Datei, die kein Foto ist:** Gemeint sind HTML oder SVG mit `.jpg`-Endung, eine leere Datei, über 20 MB oder ab dem 81. Foto einer Anfrage. Das wird abgelehnt, es bleibt weder Datei noch Zeile zurück. Ein angenommenes Foto enthält danach **keine** GPS- oder EXIF-Daten mehr. Test in Task 6.
4. **Formular-Missbrauch:** Fehlendes oder falsches Turnstile, ausgefülltes Honigtopf-Feld, fremde Origin, ein sechster Versuch in einer Stunde von derselben IP. Das wird abgelehnt, und es entsteht keine Zeile in `kunde.anfrage`. Test in Task 5.
5. **SMTP fällt aus:** Die Anfrage bleibt gespeichert, der Foto-Link lässt sich trotzdem kopieren. Die Seite zeigt „E-Mail nicht gesendet“ mit dem Grund. Der Hintergrundlauf versucht es beim nächsten Durchgang wieder und schickt keine Mail doppelt. Test in Task 4 und 10.

---

### Task 1: Fenstertypen in den Einstellungen

**Files:**
- Create: `apps/betrieb/src/lib/katalog.ts` und `katalog.test.ts`
- Modify: `src/server/db/schema.ts` (Tabelle `innen.leistung_typ`; Check `leistung_einheit` um `'typen'` erweitert)
- Create: `drizzle/0006_*.sql` (erzeugt) und **von Hand** `drizzle/0007_fenstertypen_startdaten.sql`
- Modify: `src/server/einstellungen/{schema,leistungen}.ts`, `src/server/functions/einstellungen.ts`, `src/server/einstellungen/einstellungen.test.ts`
- Create: `src/components/einstellungen/TypenKarte.tsx`. Modify: `PreisKarte.tsx`, `leistung-formular.tsx`

**Interfaces:**
- Produces: `katalog.ts` (ohne Server-Importe, damit auch der Kundenteil es nutzen kann):
  - `LEISTUNGEN: readonly { schluessel: LeistungSchluessel; name: string }[]` mit `fenster`, `wintergarten`, `solar`, `stein` und `dachrinne` (Namen wie in 0005)
  - `FENSTERTYPEN: readonly { schluessel: string; name: string; einheit: "stueck" | "m2"; hinweis?: string }[]`, in dieser Reihenfolge:
    - Stück: `klein` „Fenster klein“ (Hinweis „z. B. Bad oder Keller“), `normal` „Fenster normal“ (Hinweis „etwa 0,80 × 1,20 m“), `gross` „Fenster groß oder bodentief“, `tuer` „Balkon- oder Terrassentür“, `schiebetuer` „Hebeschiebetür“, `dach` „Dachfenster“
    - m²: `gelaender` „Glasgeländer“, `vordach` „Vordach“, `sonstiges` „Schaufenster oder Sonstiges“
- Produces: Tabelle `innen.leistung_typ`:
  - `id uuid`
  - `leistung_id` (FK auf `leistung`, cascade)
  - `schluessel text`, unique zusammen mit `leistung_id`
  - `name text`
  - `einheit text`, Check auf `'stueck'` oder `'m2'`
  - `preis_cent int ≥ 0`
  - `minuten_je_10_einheiten int ≥ 0`
  - `aktiv bool`
  - `reihenfolge int`
- Produces: `LeistungMitArtikel` bekommt `typen: LeistungTyp[]`. Neu ist `typSpeichern(id: string, eingabe: { preisCent: number; minutenJe10Einheiten: number; aktiv: boolean }): Promise<void>` mit Server Function `typSpeichernFn`.

- [ ] **Step 1: Tests schreiben.**
  - `katalog.test.ts`: 9 Typen, Schlüssel eindeutig, genau drei mit `m2`.
  - In `einstellungen.test.ts`:
    - Nach den Migrationen hat `fenster` die Einheit `typen` und genau die Typen aus `FENSTERTYPEN`, in derselben Reihenfolge, mit Preis 0.
    - `typSpeichern` mit `preisCent: -1` wirft eine deutsche Meldung.
    - `typSpeichern` speichert die gültigen Werte.
    - `leistungenLaden()` liefert `typen` nur für `fenster`, für alle anderen Leistungen `[]`.
- [ ] **Step 2:** `TEST apps/betrieb/src/lib/katalog.test.ts apps/betrieb/src/server/einstellungen`. Erwartet: FAIL.
- [ ] **Step 3: Umsetzen.**
  - Schema ändern, dann `B bun run --cwd apps/betrieb db:generate`. Die Startdaten in 0007 von Hand: `update leistung set eingabe_einheit='typen' where schluessel='fenster'` und ein Insert der neun Typen.
  - Die Detailseite einer Leistung mit Typen zeigt statt „Grundpreis aus Haben“ die Karte **„Preise je Typ“**:
    - Desktop: Tabelle mit den Spalten Typ, Einheit, Preis (€, Eingabe mit Suffix „€ je Stück“ bzw. „€ je m²“), Minuten je 10, aktiv. Gespeichert wird je Zeile beim Verlassen des Feldes, Rückmeldung als Seitenstatus wie bei den Zuschlägen.
    - Handy: eine Karte je Typ mit denselben Feldern untereinander.
    - Die Felder „Minuten je 10 Einheiten“ der Leistung selbst entfallen bei `typen`. Die Rüstzeit bleibt.
    - Der Haben-Artikel bleibt wählbar, mit dem Hinweis „Für Text und Steuersatz im Angebot; die Preise kommen aus den Typen.“
  - Typen lassen sich nur bearbeiten, nicht anlegen oder löschen. Die Liste ist fest, weil der Kundenteil sie aus `katalog.ts` kennt.
- [ ] **Step 4:** `MIGRATE`, dann dieselben Tests. Erwartet: PASS.
- [ ] **Step 5:** Im Browser unter `/einstellungen/leistungen/fenster` in 1280 px und 390 px prüfen, einen Preis speichern, neu laden: Der Wert steht noch da. Danach den Testwert wieder auf 0 setzen.
- [ ] **Step 6:** lint und typecheck. **Commit** `feat(betrieb): Fenstertypen mit Preis je Stück oder m²`

---

### Task 2: Datenmodell Anfrage, Foto, Angabe und Rechte

**Files:**
- Modify: `src/server/db/schema.ts`
- Create: `drizzle/0008_*.sql` (erzeugt), `drizzle/0009_rechte_anfrage.sql` (von Hand)
- Modify: `src/server/db/rechte.test.ts`

**Interfaces:**
- Produces, im Schema `kunde`:
  - `anfrage`:
    - `id uuid` (vergibt die App, kein Default, damit der Kundenteil kein RETURNING braucht)
    - `kanal` (Check: `website|telefon|whatsapp|email|manuell`), `status` (Check: `offen|besichtigung|abgesagt|erledigt`, Default `offen`)
    - Kontakt: `name`, `email` (nullable), `telefon` (nullable), `strasse`, `plz`, `ort` (`strasse` und `plz` nullable)
    - `leistungen text[]` (nicht leer), `wunschzeitraum`, `nachricht`, `notiz` (interne Notiz des Inhabers; alle drei nullable)
    - Zeitstempel: `gelesen_am`, `benachrichtigt_am`, `fotos_gemeldet_am`, `erstellt_am`
  - `link` bekommt dazu:
    - `anfrage_id uuid` (FK, cascade, nullable für spätere Zwecke) mit Unique `(anfrage_id, zweck)`
    - `inhalt jsonb not null default '{}'`
    - `erledigt_am`, `gesperrt_am`, `zuletzt_benutzt_am`
  - `angabe`: `anfrage_id` (FK cascade), `schluessel text` (z. B. `fenster.normal`, `solar.module`, `hinweise`), `menge numeric(8,1)` (nullable, ≥ 0), `text` (nullable, ≤ 2000 Zeichen), unique `(anfrage_id, schluessel)`
  - `foto`:
    - `id uuid`, `anfrage_id` (FK cascade), `schritt text`
    - `datei text` (relativer Pfad), `breite int`, `hoehe int`, `bytes int`
    - `quelle` (Check: `kunde|inhaber`), `erstellt_am`
- Rechte für `betrieb_kunde` (0009):
  - `INSERT` auf `kunde.anfrage`
  - `SELECT, INSERT` auf `kunde.link`, dazu `UPDATE (erledigt_am, zuletzt_benutzt_am)`
  - `SELECT, INSERT, UPDATE` auf `kunde.angabe`
  - `SELECT, INSERT, DELETE` auf `kunde.foto`

- [ ] **Step 1: Tests schreiben** in `rechte.test.ts`, Rolle `kunde`:
  - `select from kunde.anfrage` → `permission denied`
  - `insert into kunde.anfrage` mit eigener ID → klappt
  - `update kunde.link set token_hash=…` → `permission denied`
  - `update kunde.link set erledigt_am=now()` → klappt
  - `update kunde.anfrage` → `permission denied`
  - `delete from kunde.angabe` → `permission denied`
  - `select from innen.leistung_typ` → `permission denied`
  - Rolle `innen`: alles auf allen vier Tabellen.
- [ ] **Step 2:** `TEST apps/betrieb/src/server/db/rechte.test.ts`. Erwartet: FAIL.
- [ ] **Step 3: Umsetzen** (Schema, `db:generate`, 0009 von Hand mit Kommentar wie in 0002).
- [ ] **Step 4:** `MIGRATE`. Danach den Test von Step 2 laufen lassen. Erwartet: PASS.
- [ ] **Step 5: Commit** `feat(betrieb): Anfrage, Fotos und Angaben mit knappen Rechten für den Kundenteil`

---

### Task 3: Persönliche Links und Begrenzung

**Files:**
- Create: `src/server/links.ts`, `links.test.ts`, `src/server/begrenzung.ts`, `begrenzung.test.ts`
- Modify: `src/server/env.ts` und `env.test.ts` (`BETRIEB_KUNDE_URL`, `BETRIEB_DATEIEN`, Verbot der SMTP-Werte im Kundenteil), `compose.override.yml` (Werte für beide Dienste, Volume `betrieb_dateien` unter `/daten` in beiden Diensten)

**Interfaces:**
- Produces:
  - `linkErzeugen(db, { anfrageId, zweck: "fotos", inhalt: LinkInhalt, gueltigTage?: number }): Promise<{ token: string; gueltigBis: Date }>`. Gibt es den Link für Anfrage und Zweck schon, wird nur der Hash ersetzt (neu erstellen), ebenso `gueltig_bis`, und `gesperrt_am` wird geleert.
  - `linkLesen(db, token: string, zweck): Promise<GueltigerLink | null>`. Liefert `null` bei unbekanntem, abgelaufenem oder gesperrtem Link oder falschem Zweck. Sonst `{ id, anfrageId, inhalt, gueltigBis, erledigtAm }`.
  - `linkSperren(db, anfrageId, zweck)`
  - `linkAdresse(token): string`, im Innenteil `${BETRIEB_KUNDE_URL}/k/f/${token}`
  - `type LinkInhalt = { anrede: string; leistungen: LeistungSchluessel[]; fenstertypen?: string[] }`. `fenstertypen` enthält die aktiven Typen zum Zeitpunkt der Erstellung, der Kundenteil kann `innen` nicht lesen. Fehlt es, gelten alle Typen.
  - `GUELTIGKEIT_FOTOS_TAGE = 30`
  - `begrenzer({ fenster: number /* ms */, max: number })` gibt `{ erlaubt(schluessel: string): boolean }` zurück, ein festes Zeitfenster im Speicher je Prozess.
- `db` ist ein Parameter, damit Tests mit `betriebTestDb()` laufen. Der Kundenteil nutzt nur `linkLesen`.

- [ ] **Step 1: Tests schreiben.**
  - Token mit 43 Zeichen. In der Datenbank steht nicht das Token, sondern sein SHA-256-Wert.
  - `linkLesen` mit dem richtigen Token liefert den Link. Mit einem um ein Zeichen veränderten Token liefert es `null`.
  - Ein abgelaufener oder gesperrter Link liefert `null`, ebenso ein falscher Zweck.
  - Erneutes `linkErzeugen` macht den alten Token ungültig und den neuen gültig. Es bleibt eine Zeile.
  - Begrenzer: `max` Anfragen erlaubt, die nächste nicht, nach Ablauf des Fensters wieder erlaubt (mit Fake-Timer).
  - Env:
    - Kundenteil mit `BETRIEB_SMTP_HOST` → wirft „Der Kundenteil darf keinen SMTP-Zugang haben“
    - Innenteil ohne `BETRIEB_KUNDE_URL` → wirft
    - `BETRIEB_SMTP_SICHERHEIT=keine` mit Host `smtp.example.org` → wirft
- [ ] **Step 2:** FAIL, **Step 3:** umsetzen, **Step 4:** PASS (`TEST apps/betrieb/src/server/links.test.ts apps/betrieb/src/server/begrenzung.test.ts apps/betrieb/src/server/env.test.ts`).
- [ ] **Step 5:** `docker compose up -d betrieb-innen betrieb-kunde` (neu erstellen, damit die Umgebung greift). `curl localhost:3100/gesund` und `curl localhost:3101/gesund` → `ok`.
- [ ] **Step 6: Commit** `feat(betrieb): persönliche Links und Begrenzung je IP`

---

### Task 4: E-Mail-Versand

**Files:**
- Create: `src/server/mail/{versand,texte}.ts` mit Tests
- Modify: `schema.ts` (Tabelle `innen.mail_versand`), `drizzle/0010_*.sql`, `package.json` (`nodemailer`, `@speicherstadt/mail`, `@types/nodemailer` wie in `apps/web`), `compose.override.yml` (Dienst `mailpit`, Image `axllent/mailpit`, Ports `127.0.0.1:8025` für die Oberfläche und `1025` nur im Compose-Netz; `betrieb-innen` mit `BETRIEB_SMTP_HOST=mailpit`, `BETRIEB_SMTP_PORT=1025`, `BETRIEB_SMTP_SICHERHEIT=keine`), `apps/betrieb/README.md`

**Interfaces:**
- Produces:
  - `mailSenden(db, { anfrageId?: string; art: MailArt; an: string; betreff: string; text: string }, transport?: MailTransport): Promise<{ ok: true } | { ok: false; grund: string }>`. Protokolliert jeden Versuch in `innen.mail_versand`: `id`, `anfrage_id` (nullable), `art`, `an`, `ok`, `fehler`, `erstellt_am`.
  - `MailArt = "foto_link" | "neue_anfrage" | "fotos_da"`
  - `mailEingerichtet(): boolean`
  - `texte.ts` mit reinen Funktionen für die drei Texte, Sie-Form, Inhaber in Ich-Form. Fürs Erste ist der Inhalt nur Text, keine HTML-Mail, und die Vorlagen sind noch nicht änderbar (das kommt in Phase 5, wenn mehr Mails dazukommen):
    - `fotoLinkText({ anrede, adresse, gueltigBis })`
    - `neueAnfrageText({ name, ort, leistungen, adresseInnen })`
    - `fotosDaText({ name, anzahl, adresseInnen })`

- [ ] **Step 1: Tests.**
  - Texte: Die Foto-Link-Mail enthält die Adresse und das Datum im Format „7. Januar 2027“ und kein „du“ oder „dein“.
  - `mailSenden` mit einem Test-Transport, der wirft, liefert `ok: false` mit Grund und schreibt eine Protokollzeile mit `ok=false`.
  - Ohne Host liefert es `ok: false`, Grund „Kein E-Mail-Zugang eingerichtet“.
- [ ] **Step 2–4:** FAIL, umsetzen, PASS.
- [ ] **Step 5:** `docker compose up -d mailpit betrieb-innen`. Über ein kurzes Bun-Skript im Container (`bun -e`) eine Testmail an `test@example.org` schicken. Die Mail muss unter http://localhost:8025 erscheinen. Danach die Protokollzeile in der Dev-Datenbank löschen.
- [ ] **Step 6: Commit** `feat(betrieb): E-Mail-Versand mit Protokoll und Mailpit für die Entwicklung`

---

### Task 5: Formular-Endpunkt für die Website (Kundenteil)

**Files:**
- Create: `src/routes/api/kunde/anfrage.ts` (Server-Route: `POST`, `OPTIONS`), `src/server/kunde/anfrage-eingang.ts` mit Test, `src/server/kunde/turnstile.ts`
- Modify: `env.ts` (`BETRIEB_FORMULAR_HERKUNFT`, `BETRIEB_TURNSTILE_SECRET`)

**Interfaces:**
- Produces: `anfrageAusFormular(db, roh: unknown, { ip, herkunft, turnstile: (token: string, ip: string) => Promise<boolean> }): Promise<{ ok: true; fotoAdresse: string } | { ok: false; status: 400 | 403 | 429; meldung: string }>`
  - Das Zod-Schema `formularEingabe` nimmt:
    - `name` (1–100 Zeichen), `email` (Pflicht, gültig), `telefon` (optional, ≤ 40), `ort` (1–100), `plz` (optional, 5 Ziffern)
    - `leistungen` (1–5 Schlüssel aus `LEISTUNGEN`), `wunschzeitraum` (optional, ≤ 200), `nachricht` (optional, ≤ 2000)
    - `turnstile` (Pflicht), `website` (Honigtopf, muss leer sein)
  - Bei Erfolg: Insert in `kunde.anfrage` mit `kanal=website` und `linkErzeugen` (Zweck `fotos`, `anrede` = „Guten Tag {name}“, weil das Formular keine Anrede abfragt; ohne `fenstertypen`, also alle). `fotoAdresse` ist relativ, `/k/f/<token>`. Die Website stellt die eigene Adresse des Kundenteils davor.
  - Die Route antwortet nur, wenn `Origin` gleich `BETRIEB_FORMULAR_HERKUNFT` ist, und setzt dann die CORS-Kopfzeilen für genau diese Origin. Ohne `BETRIEB_FORMULAR_HERKUNFT` antwortet sie `404`. Begrenzung: 5 Anfragen je IP und Stunde. Die Antworten sind JSON, Fehlermeldungen auf Deutsch.
  - Die Turnstile-Prüfung ist ein `POST https://challenges.cloudflare.com/turnstile/v0/siteverify`. Im Test wird sie ersetzt.

- [ ] **Step 1: Tests** für alle Fälle aus Review Focus 4. Zusätzlich:
  - Gültige Eingabe → `ok`. Genau eine Anfrage und ein Link entstehen, und `linkLesen` mit dem Token aus `fotoAdresse` liefert `inhalt.leistungen` gleich der Eingabe.
  - Unbekannter Leistungsschlüssel → `400`.
- [ ] **Step 2–4:** FAIL, umsetzen, PASS.
- [ ] **Step 5:** `curl -i -X POST localhost:3101/api/kunde/anfrage` ohne `BETRIEB_FORMULAR_HERKUNFT` → `404`.
- [ ] **Step 6: Commit** `feat(betrieb): Formular-Endpunkt für Website-Anfragen mit Turnstile und Begrenzung`

---

### Task 6: Foto-Schnittstelle und Bildverarbeitung (Kundenteil)

**Files:**
- Create:
  - `src/lib/foto-schritte.ts` und Test
  - `src/server/fotos/{bild,ablage}.ts` und Tests
  - `src/server/kunde/fotoseite.ts` und Test
- Create, Routen unter `src/routes/api/kunde/fotos/`:
  - `$token.ts` (GET Stand)
  - `$token.angaben.ts` (POST)
  - `$token.foto.ts` (POST, eine Datei je Aufruf)
  - `$token.foto.$id.ts` (DELETE)
  - `$token.bild.$id.ts` (GET JPEG)
  - `$token.abschicken.ts` (POST)
- Modify: `package.json` (`sharp`)

**Interfaces:**
- Produces: `schritteFuer(leistungen: LeistungSchluessel[], fenstertypen?: string[]): FotoSchritt[]` mit `FotoSchritt = { schluessel: string; titel: string; text: string; angaben: { schluessel: string; name: string; hinweis?: string; einheit: "stueck" | "m2" | "meter" | "text" }[]; pflicht: boolean }`. Die Reihenfolge ist fest, die Texte stehen im Entwurf der Foto-Seite:
  1. `hausseiten`: immer, Pflicht, mindestens ein Foto
  2. `fenster`: Angaben aus `FENSTERTYPEN` als `fenster.<typ>`, bei `fenstertypen` nur diese
  3. `wintergarten`: `wintergarten.flaeche` m²
  4. `solar`: `solar.module` Stück
  5. `stein`: `stein.flaeche` m²
  6. `dachrinne`: `dachrinne.laenge` Meter
  7. `schwer_erreichbar`: immer, freiwillig
  8. `hinweise`: immer, freiwillig, nur Text, keine Fotos
- Produces: `bildVerarbeiten(eingabe: Uint8Array): Promise<{ jpeg: Uint8Array; breite: number; hoehe: number } | { fehler: string }>` (sharp):
  - Der Inhalt bestimmt das Format, nicht der Name oder der Typ. Erlaubt sind JPEG, PNG, WebP und HEIC, wenn sharp es lesen kann.
  - `rotate()` nach EXIF, dann auf höchstens 2560 px an der langen Seite verkleinern, JPEG mit Qualität 82, ohne Metadaten.
- Produces: `ablage`: Dateien unter `${BETRIEB_DATEIEN}/fotos/<anfrageId>/<fotoId>.jpg`. Pfade werden nie aus Eingaben gebaut, nur aus UUIDs.
- Produces: `fotoseite.ts`, die Logik hinter den Routen. Alle Abfragen laufen über `anfrage_id` des Links und nie über IDs aus der URL allein:
  - `stand(token)` → `{ anrede, leistungen, schritte, angaben, fotos: { id, schritt }[], gueltigBis, erledigtAm }`
  - `angabenSpeichern(token, eintraege)`: nur Schlüssel aus `schritteFuer`, Menge 0 bis 9999
  - `fotoHochladen(token, schritt, bytes)`: höchstens 20 MB roh, höchstens 80 Fotos je Anfrage; Datei schreiben, dann Zeile, bei Fehler die Datei wieder löschen
  - `fotoLoeschen(token, id)`
  - `abschicken(token)`: setzt `erledigt_am`; ohne Foto bei `hausseiten` → Meldung „Bitte laden Sie mindestens ein Foto Ihres Hauses hoch.“
  - Jeder erfolgreiche Aufruf setzt `zuletzt_benutzt_am`.
- Routen: ungültiger Token → `404` und ein Fehlversuch für die IP (30 je 10 Minuten, danach `429`). Der Upload hat eine eigene Größengrenze von 21 MB für den Body (`readBodyLimited`).

- [ ] **Step 1: Tests:**
  - `schritteFuer(["solar"])` ergibt hausseiten, solar, schwer_erreichbar und hinweise.
  - `schritteFuer(["fenster"])` enthält neun Fenster-Angaben.
  - `bildVerarbeiten` mit einem Test-JPEG mit GPS-EXIF (im Test mit sharp erzeugt, `withMetadata`) ergibt keine EXIF-Daten mehr (`sharp(out).metadata()` hat kein `exif`).
  - `bildVerarbeiten` lehnt ab: HTML mit `.jpg`-Inhalt, SVG und leere Bytes.
  - Ein Bild mit 6000 px wird auf 2560 px verkleinert.
  - `fotoseite` deckt Review Focus 1, 2 und 3 ab: Token A und Foto-ID von B; abgelaufen; erledigt; 81. Foto; 20 MB + 1 Byte.
  - Zusätzlich: `abschicken` ohne Hausfoto wird abgelehnt. Nach `abschicken` wird `fotoHochladen` abgelehnt.
- [ ] **Step 2–4:** FAIL, umsetzen, PASS (`TEST apps/betrieb/src/lib apps/betrieb/src/server/fotos apps/betrieb/src/server/kunde`).
- [ ] **Step 5:** `B bun run lint` und typecheck. **Commit** `feat(betrieb): Foto-Schnittstelle des Kundenteils mit Bildverarbeitung ohne Metadaten`

---

### Task 7: Foto-Seite für Kunden

**Files:**
- Create: `src/routes/k/f/$token.tsx`, Komponenten unter `src/components/fotoseite/` (Schritt, Fotoraster, Zähler, Fortschritt, Danke), `src/lib/bild-verkleinern.ts` (Browser) mit Test der reinen Rechenfunktion
- Modify: `src/styles/kunde.css`

**Layout (aus dem freigegebenen Entwurf `phase-3-fotoseite.html`, verbindlich):**
- **Handy (390 px):**
  - Oben Überschrift, Begrüßung und Gültigkeit.
  - Darunter der Fortschritt als Leiste mit „2 von 5 Schritten erledigt“.
  - Die Schritte als Karten untereinander.
  - Zähler mit −/+ (Trefferfläche ≥ 44 px), m²-Felder mit `inputmode="decimal"`.
  - Fotoraster mit „+ Foto hinzufügen“. Unten der Abschluss mit „Fotos abschicken“ über die ganze Breite.
- **Desktop (1280 px):** Zwei Spalten. Links (17rem, beim Scrollen fest) der Fortschritt als Liste der Schritte mit Haken, rechts die Schritte. Inhalt höchstens 68rem breit.
- Nach dem Abschicken (und bei jedem Aufruf eines erledigten Links) erscheint die Danke-Ansicht mit Leistungen, Zahl der Fotos und Datum.

**Verhalten:**
- Der Loader holt den Stand von `GET /api/kunde/fotos/$token`, auf dem Server über die eigene Adresse, im Browser relativ. Bei `404` erscheint `UngueltigerLink`.
- **Fotos:** `<input type="file" accept="image/jpeg,image/png,image/webp,image/heic" multiple>`, bewusst ohne `capture`, damit auch Fotos aus der Galerie gehen.
  - Vor dem Hochladen verkleinert der Browser auf 2560 px (`createImageBitmap` und Canvas, JPEG 0,85). Kann er das nicht, geht die Datei unverändert hoch.
  - Hochgeladen wird einzeln, nacheinander, jedes Bild mit eigenem Zustand: lädt, fertig, Fehler mit „Erneut versuchen“.
  - „×“ entfernt ein Foto erst nach einer Rückfrage (`ConfirmDialog` des Kundenteils im Website-Stil).
- **Angaben** werden nach 600 ms Ruhe gespeichert, mit dem leisen Hinweis „gespeichert“ am Schritt.
- Ein Schritt gilt als erledigt, wenn er ein Foto hat (bei `hinweise`: Text) oder bei Fenstern mindestens eine Angabe größer 0. Freiwillige Schritte zählen im Fortschritt nur, wenn erledigt.
- Fehler stehen auf der Seite am Schritt bzw. am Knopf, keine Toasts, keine `alert()`.
- Datenschutzhinweis unter dem Knopf mit Link auf `https://www.tectovia.de/datenschutz/`. Der Text trägt den Hinweis „Entwurf“, bis der Anwalt ihn geprüft hat (Spec 9).

- [ ] **Step 1: Test** für `bild-verkleinern.ts`: `zielgroesse(6000, 4000, 2560)` → `{ 2560, 1707 }`; Bilder unter der Grenze bleiben gleich.
- [ ] **Step 2–4:** FAIL, umsetzen, PASS.
- [ ] **Step 5: Im Browser prüfen**, in 390 px und 1280 px, Kundenteil `localhost:3101`:
  1. Mit einem Skript im Container eine Testanfrage samt Link in der Dev-Datenbank anlegen.
  2. Die Seite öffnen, zwei Fotos hochladen, eines löschen, Fenster zählen, abschicken.
  3. Die Danke-Ansicht prüfen und neu laden. Danach einen veränderten Token aufrufen: „Link ungültig“.
  4. **Danach die Testanfrage samt Dateien wieder löschen.**
- [ ] **Step 6: Commit** `feat(betrieb): Foto-Seite für Kunden, mobil und Desktop`

---

### Task 8: Eingang und Anfrage anlegen (Innenteil)

**Files:**
- Create:
  - `src/server/anfragen/{anfragen,eingang}.ts` mit Test
  - `src/server/functions/anfragen.ts`
  - Routen `src/routes/_innen/eingang.tsx` und `src/routes/_innen/anfragen/neu.tsx`
  - Komponenten unter `src/components/anfragen/`
- Modify: `NavLeiste.tsx` (Eintrag „Eingang“ direkt unter Start, Symbol wie Haben „inbox“ bzw. das nächstliegende vorhandene; die Zahl der ungelesenen Anfragen als Zähler wie in Haben, falls Haben einen hat, sonst ohne), `src/routes/_innen/index.tsx` (Start zeigt „Eingang: N neue Anfragen“ mit Link statt des Einrichtungstextes, sobald eine Leistung einen Artikel hat)

**Interfaces:**
- Produces:
  - `anfrageAnlegen(eingabe: AnfrageEingabe): Promise<{ id: string }>`. Die Felder sind wie im Formular, dazu `kanal` aus `telefon|whatsapp|email|manuell`. E-Mail ist hier optional, aber Telefon oder E-Mail muss angegeben sein.
  - `eingangLaden(): Promise<{ gruppen: { schluessel: EingangGruppe; titel: string; anfragen: AnfrageZeile[] }[] }>`
  - Die Gruppen in dieser Reihenfolge:
    - `neu`: `gelesen_am` null
    - `wartet_auf_fotos`: offen, Link vorhanden und nicht erledigt
    - `fotos_da`: offen, Link erledigt oder Fotos vom Inhaber da; Titel „Bereit zur Kalkulation“
    - `ohne_fotos`: offen, kein Link
    - `besichtigung`
    - Archiv (abgesagt oder erledigt) nur über den Filter „Archiv anzeigen“
  - `AnfrageZeile = { id, name, ort, leistungen, kanal, erstelltAm, fotos: number, linkStand: "kein" | "offen" | "erledigt" | "abgelaufen" | "gesperrt" }`

**Layout:**
- **Eingang, Desktop:** Seitenkopf „Eingang“ mit Knopf „Neue Anfrage“ rechts. Je Gruppe eine Überschrift mit Anzahl, darunter eine Tabelle wie in Haben: Name, Ort, Leistungen (Kurznamen), Kanal, Eingang (relatives Datum), Fotos. Die ganze Zeile führt zur Anfrage. Ungelesene Anfragen fett. Leere Gruppen werden ausgeblendet. Ist alles leer, erscheint ein Leerzustand wie in Haben: „Keine offenen Anfragen.“
- **Eingang, Handy:** dieselben Gruppen als Listen mit Karten: Name fett, darunter Ort und Leistungen, rechts Fotozahl und Datum. „Neue Anfrage“ als Knopf oben über die ganze Breite.
- **Neue Anfrage:**
  - Desktop: Formular in zwei Spalten. Links Kontakt (Kanal als Segmentauswahl, Name, Telefon, E-Mail, Straße, PLZ, Ort), rechts Leistungen (Kontrollkästchen), Wunschzeitraum und Nachricht.
  - Handy: eine Spalte, Kanal zuerst, Felder mit passendem `inputmode` und `autocomplete`. Der Knopf „Anlegen“ bleibt beim Tippen unten erreichbar.
  - Danach geht es zur Anfrage-Seite.

- [ ] **Step 1: Tests:**
  - `anfrageAnlegen` ohne Telefon und E-Mail → Meldung „Bitte Telefon oder E-Mail angeben“.
  - Mit einem unbekannten Leistungsschlüssel → wirft.
  - `eingangLaden` ordnet fünf vorbereitete Anfragen den richtigen Gruppen zu. Archivierte erscheinen ohne Filter nicht.
- [ ] **Step 2–4:** FAIL, umsetzen, PASS.
- [ ] **Step 5:** Im Browser in 1280 px und 390 px prüfen: Eingang leer, eine Anfrage anlegen, die Gruppe „Neu“ prüfen. Danach die Anfrage löschen.
- [ ] **Step 6: Commit** `feat(betrieb): Eingang und Anfragen anlegen`

---

### Task 9: Anfrage-Seite mit Fotos und Foto-Link

**Files:**
- Create:
  - Route `src/routes/_innen/anfragen/$id.tsx`
  - Server-Route `src/routes/dateien/fotos/$id.ts`: GET, nur mit Sitzung des Inhabers; ohne Sitzung `401`, sonst das JPEG mit `Cache-Control: private, max-age=3600`
  - Komponenten `src/components/anfragen/{Kontakt,Angaben,FotoGalerie,FotoLinkKarte,StatusAktionen}.tsx`
  - `src/server/anfragen/foto-link.ts` mit Test
- Modify: `src/server/functions/anfragen.ts`

**Interfaces:**
- Produces:
  - `anfrageDetail(id)`: Kontakt, Leistungen, Angaben nach Schritt, Fotos nach Schritt, Link-Stand mit Gültigkeit, letzter Nutzung und Abschickdatum, die letzten Mails (aus `mail_versand`), Notiz, Status. Beim Öffnen wird `gelesen_am` gesetzt.
  - `fotoLinkSenden(id, { perMail: boolean }): Promise<{ adresse: string; mail: { ok: true } | { ok: false; grund: string } | null }>`. Erzeugt bzw. erneuert den Link (`linkErzeugen`, mit den aktiven Fenstertypen in `inhalt.fenstertypen`) und verschickt ihn bei `perMail` mit `fotoLinkText`. Ohne E-Mail der Anfrage ist `perMail` nicht möglich.
  - `fotoLinkSperren(id)`
  - `statusSetzen(id, status)`, `notizSpeichern(id, text)`
  - `inhaberFotoHochladen(id, schritt, bytes)`: dieselbe Verarbeitung wie Task 6, mit `quelle=inhaber`, für den Fall Besichtigung

**Layout:**
- **Desktop:** Seitenkopf mit Name, Ort, Kanal und Datum, rechts die Status-Aktionen („Besichtigung nötig“, „Absagen“, „Wieder öffnen“; Absagen mit `ConfirmDialog`). Darunter zwei Spalten:
  - Links (breit) „Angaben des Kunden“ als Tabelle je Leistung (Typ, Menge, Einheit), dann „Fotos“ nach Schritt als Raster. Ein Klick öffnet das Foto groß als Overlay mit Pfeiltasten und Escape, wie die Bildansicht in Haben, falls vorhanden, sonst ein schlichtes `<dialog>`.
  - Rechts (schmal) die Karten Kontakt (Telefon und E-Mail als Links), Foto-Link, Wunschzeitraum und Nachricht, interne Notiz.
- **Handy:** eine Spalte in der Reihenfolge Kopf, Kontakt (Anrufen und E-Mail als große Knöpfe), Foto-Link, Angaben, Fotos (zwei Spalten), Nachricht, Notiz, Status-Aktionen am Ende.
- **Foto-Link-Karte:**
  - Stand: kein Link, gültig bis …, zuletzt benutzt …, abgeschickt am …, gesperrt.
  - Knopf „Foto-Link senden“ bzw. „Neuen Foto-Link erstellen“. Bei einem bestehenden Link erscheint vorher ein `ConfirmDialog`: „Der bisherige Link funktioniert dann nicht mehr.“
  - Danach steht der Link einmalig in einem Feld mit „Kopieren“ und dem Hinweis, dass er nur jetzt sichtbar ist. Dazu kommt das Ergebnis der Mail als Seitenstatus („Per E-Mail an … gesendet“ oder „E-Mail nicht gesendet: <Grund>“).
  - Das Kästchen „per E-Mail senden“ ist vorausgewählt, wenn eine E-Mail vorhanden ist.
  - „Sperren“ mit `ConfirmDialog`.
  - **WhatsApp:** Auf dem Handy führt zusätzlich ein Knopf „Per WhatsApp teilen“ über `navigator.share` bzw. `https://wa.me/?text=` mit einem fertigen Satz. Die Telefonnummer wird nicht übergeben, das teilt der Inhaber selbst.
- **„Fotos selbst hochladen“** (für die Besichtigung): ein Knopf je Schritt, nur bei Status `besichtigung` oder ohne Link.

- [ ] **Step 1: Tests:**
  - `fotoLinkSenden` mit fehlerhaftem Mail-Transport: Die Adresse kommt trotzdem zurück, und `mail.ok` ist false.
  - Zweimal `fotoLinkSenden`: Der erste Token ist danach ungültig.
  - `fotoLinkSenden({ perMail: true })` ohne E-Mail → Meldung.
  - Die Datei-Route liefert ohne Sitzung `401`.
  - `anfrageDetail` setzt `gelesen_am` nur beim ersten Mal.
- [ ] **Step 2–4:** FAIL, umsetzen, PASS.
- [ ] **Step 5: Im Browser** in 1280 px und 390 px den ganzen Weg durchspielen:
  1. Anfrage anlegen und den Foto-Link per Mail senden. Die Mail erscheint in Mailpit.
  2. Den Link öffnen (Kundenteil), Fotos hochladen und abschicken.
  3. In der Anfrage erscheinen die Fotos nach Schritt, das Overlay geht auf und zu.
  4. Den Link sperren, danach ist er ungültig.
  5. **Testdaten wieder löschen.**
- [ ] **Step 6: Commit** `feat(betrieb): Anfrage-Seite mit Fotos, Angaben und Foto-Link`

---

### Task 10: Benachrichtigungen im Hintergrund

**Files:**
- Create: `src/server/anfragen/hintergrund.ts` mit Test, `src/server/plugins/hintergrund.ts` (Nitro-Plugin, nur im Innenteil, alle 60 s, Fehler werden geloggt und brechen den Lauf nicht ab; nicht in Tests)

**Interfaces:**
- Produces: `hintergrundLauf(db, jetzt: Date, transport?): Promise<{ gemeldet: number; fotosGemeldet: number; nachgefasst: number }>`, drei Schritte in dieser Reihenfolge:
  1. **Neue Anfrage melden:** Gilt für Anfragen mit `kanal=website` und `benachrichtigt_am` null. Es geht `neueAnfrageText` an `BETRIEB_MAIL_INHABER`, sonst an die E-Mail des Kontos. `benachrichtigt_am` wird nur bei Erfolg gesetzt.
  2. **Fotos da melden:** Gilt für Anfragen, deren Foto-Link `erledigt_am` hat und deren `fotos_gemeldet_am` null ist. Es geht `fotosDaText` an den Inhaber, danach wird `fotos_gemeldet_am` gesetzt.
  3. **Nachfassen:** Gilt für Website-Anfragen, deren Link nicht erledigt ist, ohne jedes Foto, deren letzte Nutzung (`zuletzt_benutzt_am`, sonst `erstellt_am`) mehr als 2 Stunden zurückliegt, mit E-Mail und ohne erfolgreiche `foto_link`-Mail. Dann erneuert der Lauf den Link und schickt die Foto-Link-Mail an den Kunden. Damit greift Spec 6.1.3 („Hat der Kunde noch keine Fotos geschickt …“).
- Jede Mail wird höchstens einmal erfolgreich gesendet. Nach einem Fehlschlag versucht es der nächste Lauf wieder.

- [ ] **Step 1: Tests** mit Test-Transport und festem `jetzt`:
  - Eine Website-Anfrage ergibt genau eine Mail an den Inhaber. Ein zweiter Lauf schickt nichts mehr.
  - Bei einem Transportfehler bleibt `benachrichtigt_am` null, und der nächste Lauf mit funktionierendem Transport schickt die Mail.
  - Nachfassen:
    - Eine Website-Anfrage mit Fotos wird nicht nachgefasst.
    - Eine Anfrage, deren letzte Nutzung 1 Stunde zurückliegt, wird nicht nachgefasst.
    - Bei einer Anfrage mit 3 Stunden ohne Nutzung wird nachgefasst: Der alte Token ist danach ungültig. Ein zweiter Lauf fasst nicht noch einmal nach.
  - „Fotos da“ geht genau einmal raus.
- [ ] **Step 2–4:** FAIL, umsetzen, PASS.
- [ ] **Step 5: Commit** `feat(betrieb): Benachrichtigung über neue Anfragen und Fotos, Nachfassen per Foto-Link`

---

### Task 11: Passkey nachträglich anlegen und Abschluss

**Files:**
- Create:
  - Bereich „Konto“ in den Einstellungen (`?bereich=konto`, Eintrag in `NAV_GRUPPEN`)
  - Übernahme von `PasskeysCard`/`PasskeyNameDialog` aus `apps/web/src/components/`, angepasst an Betrieb (ohne Rollen). Haben bleibt unverändert, die Dateien werden nach `apps/betrieb/src/components/konto/` kopiert und dort angepasst; die Herkunft steht im Kopfkommentar.
- Modify:
  - `apps/betrieb/README.md` (neue Umgebungsvariablen, Mailpit, Dateiordner, Formular-Endpunkt)
  - `tectovia/FORK-AENDERUNGEN.md`
  - `tectovia/docs/specs/…` (Hinweis, dass Mailvorlagen ab Phase 5 änderbar sind)
  - **Checkliste für den öffentlichen Host** in `apps/betrieb/README.md`, Abschnitt „Kundenteil öffentlich betreiben“:
    - nur `/gesund`, `/k`, `/api/kunde` und `/assets` weiterleiten
    - `noindex`, `no-referrer`, `frame-ancestors 'none'`
    - `BETRIEB_TURNSTILE_SECRET` gesetzt
    - kein SMTP und kein Token
    - Rechte je Tabelle

**Layout „Konto“:**
- **Desktop:** wie in Haben die Karte „Passkeys“ mit Liste (Name, angelegt am, Entfernen) und dem Knopf „Passkey hinzufügen“. Darüber die E-Mail des Kontos, nur lesend.
- **Handy:** eine Spalte, die Liste als Zeilen.

- [ ] **Step 1: Test** (Server): Ein Passkey kann nur angelegt werden, wenn eine Sitzung besteht. Das Entfernen des letzten Passkeys ist erlaubt, weil ein Passwort existiert, nicht aber, wenn kein Passwort da ist. Dann erscheint die Meldung wie in Haben (`NurPasskey`). Die Regel wird aus Haben übernommen.
- [ ] **Step 2–4:** FAIL, umsetzen, PASS.
- [ ] **Step 5:** Ganze Prüfung: `TEST apps/betrieb` (alle grün), `B bun run lint`, `B bun run typecheck`. Bei `B bun run test` sind nur die vorbekannten Umgebungsfehler aus Phase 1 erlaubt.
- [ ] **Step 6: Commit** `feat(betrieb): Passkeys im Konto, Doku und Checkliste für den Kundenteil`
