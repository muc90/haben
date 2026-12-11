import { createFileRoute } from "@tanstack/react-router";
import { sitzung } from "../../../server/auth.ts";
import { db } from "../../../server/db/index.ts";
import { versandDateiAntwort } from "../../../server/versand/datei-antwort.ts";

/** GET: das Angebot, wie es mit dem Versand an den Kunden ging. Nur mit Sitzung des Inhabers (sonst 401), nie zwischengespeichert. */
export const Route = createFileRoute("/dateien/versand/$id/pdf")({
  server: {
    handlers: {
      GET: ({ request, params }) => versandDateiAntwort(request, params.id, "angebot", { db, sitzung }),
    },
  },
});
