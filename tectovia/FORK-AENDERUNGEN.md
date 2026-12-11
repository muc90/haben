# Änderungen am Haben-Code

Alles, was der Fork an Dateien von Haben ändert. Neue Dateien mit dem Präfix `tectovia-` stehen hier nur, wenn sie
eingebunden werden müssen. Bei Konflikten nach einem Update aus dem Original-Projekt sind nur diese Stellen unsere.

| Datei | Änderung | Grund | Seit |
| --- | --- | --- | --- |
| `apps/web/src/server/modules/mcp/tokens.ts` | Rechte `angebote:festschreiben` und `angebote:antwort` in `TOKEN_SCOPES`, `TOKEN_SCOPE_LABELS` und `IMPLIED` (je zwei Zeilen) | Betrieb schreibt Angebote fest und hält die Online-Annahme fest | 2026-12-08 |
| `apps/web/src/server/modules/api/routes.ts` | Import und `...TECTOVIA_QUOTE_ROUTES` nach `...QUOTE_INVOICE_ROUTES` (zwei Zeilen) | Bindet `tectovia-angebote.ts` ein | 2026-12-08 |
| `apps/web/src/server/modules/api/api.test.ts` | Der OpenAPI-Test filtert die Tectovia-Pfade aus der Liste aller Pfade (ein Ausdruck vor `.sort()`) | Unsere Pfade prüft `tectovia-angebote.test.ts`; so entstehen keine Konflikte, wenn das Original-Projekt neue Pfade in die Liste einträgt | 2026-12-08 |
| `apps/web/src/server/modules/api/api.test.ts` (Rechner-Umbau) | `"/angebote/{id}/vorschau"` in denselben Filter der Tectovia-Pfade | Neuer Fork-Pfad `GET /angebote/{id}/vorschau` | 2026-12-09 |
| `apps/web/src/server/modules/api/api.test.ts` (Leistungen selbst anlegen) | `"/angebote/{id}/gliederung"` in denselben Filter der Tectovia-Pfade | Neuer Fork-Pfad `POST /angebote/{id}/gliederung` | 2026-12-10 |
| `compose.override.yml` (neue Datei im Hauptordner) | Dienste `betrieb-innen` und `betrieb-kunde`, Volume `node_modules_betrieb` (auch für `app`), `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=app` am Dienst `app` | Dev-Umgebung von Betrieb; Docker Compose liest die Datei von selbst | 2026-12-08 |
| `compose.override.yml` (Phase 3) | Dienst `mailpit` (Oberfläche `127.0.0.1:8025`), Volume `betrieb_dateien` unter `/daten` für beide Teile, SMTP- und Mail-Umgebung am Innenteil, am Kundenteil die leere `tectovia/leere.env` über `apps/betrieb/.env` | Mails und Fotos in der Entwicklung; der Kundenteil darf die Geheimnisse des Innenteils nie laden | 2026-12-08 |
| `bun.lock` | Eintrag für den neuen Workspace `apps/betrieb` | Neuer Workspace; Konflikte löst `bun install` | 2026-12-08 |
| `bun.lock` (Phase 3) | Abhängigkeiten `sharp` (Fotos verkleinern), `nodemailer` und `@speicherstadt/mail` (E-Mail) für `apps/betrieb` | Foto-Upload und Benachrichtigungen; Konflikte löst `bun install` | 2026-12-08 |
| `bun.lock` (Phase 6) | Abhängigkeiten `@myriaddreamin/typst-ts-node-compiler` (dieselbe Version wie `packages/dokumente`, nur der Eintrag für `apps/betrieb` kommt dazu) und `signature_pad` (neu im Lockfile) in `apps/betrieb/package.json` | Anlage und Nachweis der Annahme als PDF, Unterschrift auf der Annahmeseite; Konflikte löst `bun install` | 2026-12-11 |

## Eigene Dateien (ohne Konfliktgefahr)

- `apps/web/src/server/modules/api/tectovia-angebote.ts`: `POST /angebote/{id}/festschreiben`, `POST /angebote/{id}/antwort`,
  `GET /angebote/{id}/vorschau` (PDF eines Entwurfs der Quelle „betrieb“ über Habens eigenes `quoteDraftPdf`, „ENTWURF“ statt
  Nummer, nichts gespeichert; Recht `angebote:entwuerfe`, seit 2026-12-09), `POST /angebote/{id}/gliederung` (`{ gegliedert }` setzt
  `groupedNumbering` eines Entwurfs der Quelle „betrieb“ über `quoteDraftInputOf` und `updateQuoteDraft`, sonst 409; Recht
  `angebote:entwuerfe`; Grund: Betrieb schickt Unterleistungen als Gruppe mit Überschrift und Zwischensumme, die öffentliche API setzt
  die Gliederung nicht; seit 2026-12-10). POST statt PUT wie in der Spec: Habens Router nimmt Körper nur bei POST und PATCH an, PUT
  hätte `router.ts` und `routes.ts` geändert.
- `apps/web/src/server/modules/api/tectovia-angebote.test.ts`: Tests der Endpunkte und ihrer OpenAPI-Beschreibung (auch `GET /angebote/{id}/vorschau`
  und `POST /angebote/{id}/gliederung`)
- `apps/web/src/server/modules/api/tectovia-vertrag.test.ts`: Vertragstests für alles, was Betrieb von der API braucht (auch die Vorschau,
  die Gliederung und das Anlegen von Artikeln mit `artikel:schreiben`)
- `apps/web/src/server/modules/mcp/tectovia-rechte.test.ts`: Tests der zwei Rechte
- `apps/betrieb/`: die App Betrieb (Workspace `@tectovia/betrieb`); README mit Start, Rollen, Migrationen, Token-Rechten und Einbindung in Haben
- `apps/betrieb/haben-api/`: aus der laufenden Haben-Instanz erzeugte Typen (`haben:typen`), nach einem Update neu erzeugen
- `tectovia/leere.env`: leere Datei, die in Compose über die `.env` des Kundenteils gelegt wird
- `tectovia/`: Dokumente des Forks
