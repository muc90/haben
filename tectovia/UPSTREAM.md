# Aktualisieren aus dem Original-Projekt

`TEST` steht für
`docker compose run --rm -u bun -e TEST_DATABASE_URL=postgres://haben:haben@db:5432/haben_test app bun --bun vitest run`.

1. `git fetch upstream && git switch main && git merge upstream/main`
2. Konflikte: Nur die Stellen aus `FORK-AENDERUNGEN.md` sind unsere; sonst gilt der Stand des Original-Projekts.
3. `docker compose up -d --build && docker compose run --rm -u bun app bun install --frozen-lockfile`
4. `TEST apps/web/src/server/modules/api/ apps/web/src/server/modules/mcp/`: alles grün, besonders `tectovia-*.test.ts`
   (die Vertragstests zeigen, ob sich ein Verhalten geändert hat, auf das Betrieb angewiesen ist).
5. Haben-Typen neu erzeugen und vergleichen: `docker compose run --rm -u bun -e HABEN_API_URL=http://app:3000 app bun run --cwd apps/betrieb haben:typen`,
   dann `git diff apps/betrieb/haben-api/api.d.ts`. Geänderte oder entfernte Pfade und Felder, die Betrieb nutzt, zuerst in
   `apps/betrieb/src/server/haben/` anpassen.
6. `bun run lint` und `bun run typecheck` im Container: ohne Fehler.
7. Erst dann: Image bauen und nach einem Backup einspielen.
