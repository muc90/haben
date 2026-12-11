import { createFileRoute } from "@tanstack/react-router";
import { pdfAntwort } from "../../../server/angebote/pdf-antwort.ts";
import { sitzung } from "../../../server/auth.ts";
import { db } from "../../../server/db/index.ts";
import { nachweisFuerAnnahme } from "../../../server/versand/bestaetigung-hand.ts";

/**
 * GET: der Nachweis einer Annahme zum Drucken („Bestätigung drucken“), wie er auch mit der Bestätigung hinausgeht. Fehlt er noch, wird
 * er jetzt gebaut und abgelegt. Nur mit Sitzung des Inhabers (sonst 401), nie zwischengespeichert.
 */
export const Route = createFileRoute("/dateien/annahme/$id/nachweis")({
  server: {
    handlers: {
      GET: ({ request, params }) =>
        pdfAntwort(request, params.id, { db, sitzung }, async () => {
          const n = await nachweisFuerAnnahme(db, params.id);
          return { name: n.nummer, bytes: n.bytes, praefix: "Nachweis" };
        }),
    },
  },
});
