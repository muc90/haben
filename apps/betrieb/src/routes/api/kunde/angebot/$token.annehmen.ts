import { createFileRoute } from "@tanstack/react-router";
import { annehmenAntwort } from "../../../../server/kunde/angebot-antwort.ts";
import { angebotAbh } from "../../../../server/kunde/angebot-umgebung.ts";

/** POST mit JSON { name, unterschrift, sofortBeginnen, optionen, termin } (höchstens 400 KB); 200 { angenommenAm }, 409 { meldung, termine } */
export const Route = createFileRoute("/api/kunde/angebot/$token/annehmen")({
  server: {
    handlers: {
      POST: ({ request, params }) => annehmenAntwort(request, params.token, angebotAbh(request)),
    },
  },
});
