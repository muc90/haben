# Änderungen am Haben-Code

Alles, was der Fork an Dateien von Haben ändert. Neue Dateien mit dem Präfix `tectovia-` stehen hier nur, wenn sie
eingebunden werden müssen. Bei Konflikten nach einem Update aus dem Original-Projekt sind nur diese Stellen unsere.

| Datei | Änderung | Grund | Seit |
| --- | --- | --- | --- |
| `apps/web/src/server/modules/mcp/tokens.ts` | Rechte `angebote:festschreiben` und `angebote:antwort` in `TOKEN_SCOPES`, `TOKEN_SCOPE_LABELS` und `IMPLIED` (je zwei Zeilen) | Betrieb schreibt Angebote fest und hält die Online-Annahme fest | 2026-12-08 |
| `apps/web/src/server/modules/api/routes.ts` | Import und `...TECTOVIA_QUOTE_ROUTES` nach `...QUOTE_INVOICE_ROUTES` (zwei Zeilen) | Bindet `tectovia-angebote.ts` ein | 2026-12-08 |
| `apps/web/src/server/modules/api/api.test.ts` | Der OpenAPI-Test filtert die Tectovia-Pfade aus der Liste aller Pfade (ein Ausdruck vor `.sort()`) | Unsere Pfade prüft `tectovia-angebote.test.ts`; so entstehen keine Konflikte, wenn das Original-Projekt neue Pfade in die Liste einträgt | 2026-12-08 |

## Eigene Dateien (ohne Konfliktgefahr)

- `apps/web/src/server/modules/api/tectovia-angebote.ts`: `POST /angebote/{id}/festschreiben`, `POST /angebote/{id}/antwort`
- `apps/web/src/server/modules/api/tectovia-angebote.test.ts`: Tests beider Endpunkte und ihrer OpenAPI-Beschreibung
- `apps/web/src/server/modules/api/tectovia-vertrag.test.ts`: Vertragstests für alles, was Betrieb von der API braucht
- `apps/web/src/server/modules/mcp/tectovia-rechte.test.ts`: Tests der zwei Rechte
- `tectovia/`: Dokumente des Forks
