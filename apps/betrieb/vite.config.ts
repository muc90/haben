import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";
import { redact } from "@tanstack/redact/vite";

export default defineConfig({
  // Port je Teil über BETRIEB_PORT (Innenteil 3100, Kundenteil 3101)
  server: { port: Number(process.env.BETRIEB_PORT ?? 3100) },
  plugins: [
    tanstackStart(),
    // Der Server läuft unter Bun über node:http, wie bei Haben (apps/web/vite.config.ts)
    nitro({ preset: "node-server" }),
    viteReact(),
    // TanStack Redact statt React, wie in Haben
    redact(),
  ],
});
