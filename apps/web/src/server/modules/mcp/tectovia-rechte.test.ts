import type postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setupTestDb, testDatabaseUrl } from "../../test-db.ts";

/*
 * Tectovia-Fork: zwei zusätzliche Rechte, mit denen Betrieb über die REST-API Angebotsentwürfe festschreibt und die
 * Antwort des Kunden festhält (tectovia/docs/specs/2026-12-08-betrieb-v1-design.md, Abschnitt 10a). tokens.ts liest
 * die Umgebung des Servers, deshalb wie die übrigen Tests hier erst nach setupTestDb() importiert.
 */
describe.skipIf(!testDatabaseUrl)("Tectovia: Rechte für Angebote", () => {
  let tokens: typeof import("./tokens.ts");
  let sql: postgres.Sql;
  type Scope = import("./tokens.ts").TokenScope;
  const fest = "angebote:festschreiben" as Scope;
  const antwort = "angebote:antwort" as Scope;

  beforeAll(async () => {
    sql = await setupTestDb();
    tokens = await import("./tokens.ts");
  }, 30_000);

  afterAll(async () => {
    await sql?.end();
  });

  it("kennt beide Rechte mit Beschriftung", () => {
    expect(tokens.TOKEN_SCOPES).toContain(fest);
    expect(tokens.TOKEN_SCOPES).toContain(antwort);
    expect(tokens.TOKEN_SCOPE_LABELS[fest]).toBe("API: Angebotsentwürfe aus der API festschreiben");
    expect(tokens.TOKEN_SCOPE_LABELS[antwort]).toBe("API: Antwort des Kunden auf ein Angebot festhalten");
  });

  it("beide schließen Lesen ein, aber nicht Entwürfe", () => {
    expect(tokens.hasScope([fest], "angebote:lesen")).toBe(true);
    expect(tokens.hasScope([antwort], "angebote:lesen")).toBe(true);
    expect(tokens.hasScope([fest], "angebote:entwuerfe")).toBe(false);
  });
});
