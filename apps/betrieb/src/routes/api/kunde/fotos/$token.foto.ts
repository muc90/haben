import { createFileRoute } from "@tanstack/react-router";
import { clientIpVon } from "../../../../server/client-ip.ts";
import { db } from "../../../../server/db/index.ts";
import { env } from "../../../../server/env.ts";
import { hochladenAntwort } from "../../../../server/kunde/foto-antwort.ts";

const abh = (request: Request) => ({ umgebung: { db, dateien: env().dateien }, ip: clientIpVon(request) });

/** POST ?schritt=<schluessel>, Body: die Bytes eines Fotos (roh, kein multipart, höchstens 21 MB); Antwort 201 { id, schritt, breite, hoehe } */
export const Route = createFileRoute("/api/kunde/fotos/$token/foto")({
  server: {
    handlers: {
      POST: ({ request, params }) => hochladenAntwort(request, params.token, abh(request)),
    },
  },
});
