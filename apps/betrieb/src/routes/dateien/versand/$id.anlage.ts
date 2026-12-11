import { createFileRoute } from "@tanstack/react-router";
import { sitzung } from "../../../server/auth.ts";
import { db } from "../../../server/db/index.ts";
import { versandDateiAntwort } from "../../../server/versand/datei-antwort.ts";

/** GET: die Anlage, wie sie mit dem Versand an den Kunden ging. Nur mit Sitzung des Inhabers (sonst 401), nie zwischengespeichert. */
export const Route = createFileRoute("/dateien/versand/$id/anlage")({
  server: {
    handlers: {
      GET: ({ request, params }) => versandDateiAntwort(request, params.id, "anlage", { db, sitzung }),
    },
  },
});
