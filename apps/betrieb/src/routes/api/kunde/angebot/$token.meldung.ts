import { createFileRoute } from "@tanstack/react-router";
import { meldungAntwort } from "../../../../server/kunde/angebot-antwort.ts";
import { angebotAbh } from "../../../../server/kunde/angebot-umgebung.ts";

/** POST mit JSON { art, name?, text?, bestaetigt? } (höchstens 8 KB): Meldung des Kunden auf „Ihr Auftrag“; 200 { id } */
export const Route = createFileRoute("/api/kunde/angebot/$token/meldung")({
  server: {
    handlers: {
      POST: ({ request, params }) => meldungAntwort(request, params.token, angebotAbh(request)),
    },
  },
});
