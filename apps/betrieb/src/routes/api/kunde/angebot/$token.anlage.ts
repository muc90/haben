import { createFileRoute } from "@tanstack/react-router";
import { angebotDateiAntwort } from "../../../../server/kunde/angebot-antwort.ts";
import { angebotAbh } from "../../../../server/kunde/angebot-umgebung.ts";

/** GET: die Aufstellung der Mengen als PDF, wie sie mit der Mail verschickt wurde (inline) */
export const Route = createFileRoute("/api/kunde/angebot/$token/anlage")({
  server: {
    handlers: {
      GET: ({ request, params }) => angebotDateiAntwort(params.token, "anlage", angebotAbh(request)),
    },
  },
});
