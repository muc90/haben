import { createFileRoute } from "@tanstack/react-router";
import { angebotPdfAntwort } from "../../../server/angebote/pdf-antwort.ts";
import { sitzung } from "../../../server/auth.ts";
import { db } from "../../../server/db/index.ts";

/** GET: das PDF eines festgeschriebenen Angebots aus Haben. Nur mit Sitzung des Inhabers (sonst 401), nie zwischengespeichert. */
export const Route = createFileRoute("/dateien/angebote/$id/pdf")({
  server: {
    handlers: {
      GET: ({ request, params }) => angebotPdfAntwort(request, params.id, { db, sitzung }),
    },
  },
});
