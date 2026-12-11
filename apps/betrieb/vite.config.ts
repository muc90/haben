import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig, type Plugin } from "vite";
import { redact } from "@tanstack/redact/vite";
import { startPruefung } from "./src/server/env.ts";

const NATIVE = ["@myriaddreamin/typst-ts-node-compiler"];

/** Native Typst-Bindung (PDF der Anlage) nicht vorbündeln, sondern zur Laufzeit laden; wie in apps/web/vite.config.ts */
function keepNativeExternal(): Plugin {
  return {
    name: "betrieb:keep-native-external",
    configEnvironment(_name, config) {
      config.optimizeDeps = { ...config.optimizeDeps, exclude: [...(config.optimizeDeps?.exclude ?? []), ...NATIVE] };
      config.resolve = { ...config.resolve, external: NATIVE };
    },
  };
}

export default defineConfig(({ command }) => {
  // Der Dev-Server lädt Nitro-Plugins erst bei der ersten Anfrage, deshalb prüft schon die Konfiguration die Umgebung.
  // Beim Bauen gibt es keine Umgebung; im Betrieb prüft das Nitro-Plugin umgebung.ts.
  if (command === "serve") startPruefung();
  return {
    // Port je Teil über BETRIEB_PORT (Innenteil 3100, Kundenteil 3101)
    server: { port: Number(process.env.BETRIEB_PORT ?? 3100) },
    plugins: [
      keepNativeExternal(),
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
