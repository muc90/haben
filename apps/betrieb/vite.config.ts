import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";
import { redact } from "@tanstack/redact/vite";
import { startPruefung } from "./src/server/env.ts";

export default defineConfig(({ command }) => {
  // Der Dev-Server lädt Nitro-Plugins erst bei der ersten Anfrage, deshalb prüft schon die Konfiguration die Umgebung.
  // Beim Bauen gibt es keine Umgebung; im Betrieb prüft das Nitro-Plugin umgebung.ts.
  if (command === "serve") startPruefung();
  return {
    // Port je Teil über BETRIEB_PORT (Innenteil 3100, Kundenteil 3101)
    server: { port: Number(process.env.BETRIEB_PORT ?? 3100) },
    plugins: [
      tanstackStart(),
      // Der Server läuft unter Bun über node:http, wie bei Haben (apps/web/vite.config.ts)
      // Jedes Plugin muss hier stehen: Nitro sucht in diesem Aufbau nicht selbst in src/server/plugins (Test src/server/plugins/plugins.test.ts)
      nitro({
        preset: "node-server",
        plugins: ["./src/server/plugins/umgebung.ts", "./src/server/plugins/einrichtungscode.ts", "./src/server/plugins/hintergrund.ts"],
      }),
      viteReact(),
      // TanStack Redact statt React, wie in Haben
      redact(),
    ],
  };
});
