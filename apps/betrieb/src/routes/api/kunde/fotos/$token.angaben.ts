import { createFileRoute } from "@tanstack/react-router";
import { clientIpVon } from "../../../../server/client-ip.ts";
import { db } from "../../../../server/db/index.ts";
import { env } from "../../../../server/env.ts";
import { angabenAntwort } from "../../../../server/kunde/foto-antwort.ts";

const abh = (request: Request) => ({ umgebung: { db, dateien: env().dateien }, ip: clientIpVon(request) });

/** POST mit JSON { angaben: [{ schluessel, menge?, text? }] } */
export const Route = createFileRoute("/api/kunde/fotos/$token/angaben")({
  server: {
    handlers: {
      POST: ({ request, params }) => angabenAntwort(request, params.token, abh(request)),
    },
  },
});
