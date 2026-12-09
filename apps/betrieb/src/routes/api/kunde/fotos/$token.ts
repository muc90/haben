import { createFileRoute } from "@tanstack/react-router";
import { clientIpVon } from "../../../../server/client-ip.ts";
import { db } from "../../../../server/db/index.ts";
import { env } from "../../../../server/env.ts";
import { standAntwort } from "../../../../server/kunde/foto-antwort.ts";

const abh = (request: Request) => ({ umgebung: { db, dateien: env().dateien }, ip: clientIpVon(request) });

/** Foto-Schnittstelle des Kundenteils, Beschreibung in server/kunde/foto-antwort.ts. GET: Stand der Seite als JSON. */
export const Route = createFileRoute("/api/kunde/fotos/$token")({
  server: {
    handlers: {
      GET: ({ request, params }) => standAntwort(params.token, abh(request)),
    },
  },
});
