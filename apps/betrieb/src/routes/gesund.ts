import { createFileRoute } from "@tanstack/react-router";
import { env } from "../server/env.ts";

/** Lebenszeichen für Docker und den Proxy; ohne gültige Umgebung antwortet der Server nicht mit 200 */
export const Route = createFileRoute("/gesund")({
  server: {
    handlers: {
      GET: () => Response.json({ ok: true, teil: env().teil }),
    },
  },
});
