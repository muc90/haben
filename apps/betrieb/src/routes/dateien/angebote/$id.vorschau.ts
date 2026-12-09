import { createFileRoute } from "@tanstack/react-router";
import { angebotVorschauAntwort } from "../../../server/angebote/pdf-antwort.ts";
import { sitzung } from "../../../server/auth.ts";
import { db } from "../../../server/db/index.ts";

/** GET: das PDF des Entwurfs aus Haben („ENTWURF“ statt Nummer). Nur mit Sitzung des Inhabers (sonst 401), nie zwischengespeichert. */
export const Route = createFileRoute("/dateien/angebote/$id/vorschau")({
  server: {
    handlers: {
      GET: ({ request, params }) => angebotVorschauAntwort(request, params.id, { db, sitzung }),
    },
  },
});
