import { createFileRoute } from "@tanstack/react-router";
import { angebotDateiAntwort } from "../../../../server/kunde/angebot-antwort.ts";
import { angebotAbh } from "../../../../server/kunde/angebot-umgebung.ts";

/** GET: der Nachweis der Annahme als PDF, sobald der Lauf ihn abgelegt hat (inline); vorher 404 */
export const Route = createFileRoute("/api/kunde/angebot/$token/nachweis")({
  server: {
    handlers: {
      GET: ({ request, params }) => angebotDateiAntwort(params.token, "nachweis", angebotAbh(request)),
    },
  },
});
