import { describe, expect, it } from "vitest";
import { teilMiddleware } from "./server/teil.ts";
import { startInstance } from "./start.ts";

describe("Einbindung der Schutzschichten in start.ts", () => {
  it("der Teil-Wächter läuft zuerst, danach folgt die CSRF-Prüfung", async () => {
    const { requestMiddleware } = await startInstance.getOptions();
    expect(requestMiddleware).toHaveLength(2);
    expect(requestMiddleware?.[0]).toBe(teilMiddleware);
  });
});
