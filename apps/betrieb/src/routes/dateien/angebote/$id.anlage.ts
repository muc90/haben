import { createFileRoute } from "@tanstack/react-router";
import { angebotAnlageAntwort } from "../../../server/angebote/pdf-antwort.ts";
import { sitzung } from "../../../server/auth.ts";
import { db } from "../../../server/db/index.ts";

/** GET: die Anlage (Mengen und Maße ohne Preise) eines Angebots, auch vor dem Festschreiben. Nur mit Sitzung des Inhabers (sonst 401), nie zwischengespeichert. */
export const Route = createFileRoute("/dateien/angebote/$id/anlage")({
  server: {
    handlers: {
      GET: ({ request, params }) => angebotAnlageAntwort(request, params.id, { db, sitzung }),
    },
  },
});
