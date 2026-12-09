import { createFileRoute } from "@tanstack/react-router";
import { clientIpVon } from "../../../../server/client-ip.ts";
import { db } from "../../../../server/db/index.ts";
import { env } from "../../../../server/env.ts";
import { abschickenAntwort } from "../../../../server/kunde/foto-antwort.ts";

const abh = (request: Request) => ({ umgebung: { db, dateien: env().dateien }, ip: clientIpVon(request) });

/** POST: Fotos abschicken; danach zeigt der Link nur noch das Ergebnis */
export const Route = createFileRoute("/api/kunde/fotos/$token/abschicken")({
  server: {
    handlers: {
      POST: ({ request, params }) => abschickenAntwort(params.token, abh(request)),
    },
  },
});
