# Änderungen am Haben-Code

Alles, was der Fork an Dateien von Haben ändert. Neue Dateien mit dem Präfix `tectovia-` stehen hier nur, wenn sie
eingebunden werden müssen. Bei Konflikten nach einem Update aus dem Original-Projekt sind nur diese Stellen unsere.

| Datei | Änderung | Grund | Seit |
| --- | --- | --- | --- |
| `apps/web/src/server/modules/mcp/tokens.ts` | Rechte `angebote:festschreiben` und `angebote:antwort` in `TOKEN_SCOPES`, `TOKEN_SCOPE_LABELS` und `IMPLIED` (je zwei Zeilen) | Betrieb schreibt Angebote fest und hält die Online-Annahme fest | 2026-12-08 |
