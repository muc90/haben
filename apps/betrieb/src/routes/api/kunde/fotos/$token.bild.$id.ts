import { createFileRoute } from "@tanstack/react-router";
import { clientIpVon } from "../../../../server/client-ip.ts";
import { db } from "../../../../server/db/index.ts";
import { env } from "../../../../server/env.ts";
import { bildAntwort } from "../../../../server/kunde/foto-antwort.ts";

const abh = (request: Request) => ({ umgebung: { db, dateien: env().dateien }, ip: clientIpVon(request) });

/** GET: das gespeicherte JPEG (image/jpeg, Cache-Control: private, no-store) */
export const Route = createFileRoute("/api/kunde/fotos/$token/bild/$id")({
  server: {
    handlers: {
      GET: ({ request, params }) => bildAntwort(params.token, params.id, abh(request)),
    },
  },
});
