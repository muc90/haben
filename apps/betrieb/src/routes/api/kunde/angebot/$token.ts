import { createFileRoute } from "@tanstack/react-router";
import { angebotStandAntwort } from "../../../../server/kunde/angebot-antwort.ts";
import { angebotAbh } from "../../../../server/kunde/angebot-umgebung.ts";

/** Schnittstelle der Annahmeseite, Beschreibung in server/kunde/angebot-antwort.ts. GET: Stand der Seite als JSON. */
export const Route = createFileRoute("/api/kunde/angebot/$token")({
  server: {
    handlers: {
      GET: ({ request, params }) => angebotStandAntwort(params.token, angebotAbh(request)),
    },
  },
});
