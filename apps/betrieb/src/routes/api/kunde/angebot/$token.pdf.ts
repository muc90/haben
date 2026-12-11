import { createFileRoute } from "@tanstack/react-router";
import { angebotDateiAntwort } from "../../../../server/kunde/angebot-antwort.ts";
import { angebotAbh } from "../../../../server/kunde/angebot-umgebung.ts";

/** GET: das Angebot als PDF, wie es mit der Mail verschickt wurde (inline) */
export const Route = createFileRoute("/api/kunde/angebot/$token/pdf")({
  server: {
    handlers: {
      GET: ({ request, params }) => angebotDateiAntwort(params.token, "angebot", angebotAbh(request)),
    },
  },
});
