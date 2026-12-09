import { createFileRoute } from "@tanstack/react-router";
import { clientIpVon } from "../../../../server/client-ip.ts";
import { db } from "../../../../server/db/index.ts";
import { env } from "../../../../server/env.ts";
import { loeschenAntwort } from "../../../../server/kunde/foto-antwort.ts";

const abh = (request: Request) => ({ umgebung: { db, dateien: env().dateien }, ip: clientIpVon(request) });

/** DELETE: ein eigenes Foto löschen */
export const Route = createFileRoute("/api/kunde/fotos/$token/foto/$id")({
  server: {
    handlers: {
      DELETE: ({ request, params }) => loeschenAntwort(params.token, params.id, abh(request)),
    },
  },
});
