import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Nitro lädt in diesem Aufbau nur die Plugins, die vite.config.ts nennt. Fehlt eines, läuft es nie, weder im Dev-Server
// noch im Betrieb (so lief der Hintergrundlauf mit Anfragen und Wetter nie).
describe("Nitro-Plugins", () => {
  it("jede Datei in src/server/plugins steht in vite.config.ts", () => {
    const konfiguration = readFileSync(new URL("../../../vite.config.ts", import.meta.url), "utf8");
    const plugins = readdirSync(new URL(".", import.meta.url)).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
    expect(plugins).toContain("hintergrund.ts");
    for (const f of plugins) expect(konfiguration, f).toContain(`"./src/server/plugins/${f}"`);
  });
});
