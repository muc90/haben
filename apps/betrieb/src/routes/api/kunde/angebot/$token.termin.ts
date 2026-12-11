import { createFileRoute } from "@tanstack/react-router";
import { terminAntwort } from "../../../../server/kunde/angebot-antwort.ts";
import { angebotAbh } from "../../../../server/kunde/angebot-umgebung.ts";

/** POST mit JSON { datum, block }: ein Termin aus neuen Vorschlägen auf „Ihr Auftrag“; 200 { ok }, 409 { meldung, termine } */
export const Route = createFileRoute("/api/kunde/angebot/$token/termin")({
  server: {
    handlers: {
      POST: ({ request, params }) => terminAntwort(request, params.token, angebotAbh(request)),
    },
  },
});
