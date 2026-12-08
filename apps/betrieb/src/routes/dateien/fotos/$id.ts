import { createFileRoute } from "@tanstack/react-router";
import { fotoDateiAntwort } from "../../../server/anfragen/datei-antwort.ts";
import { sitzung } from "../../../server/auth.ts";
import { db } from "../../../server/db/index.ts";
import { env } from "../../../server/env.ts";

/** GET: das JPEG eines Fotos, nur mit Sitzung des Inhabers (sonst 401); nur im Innenteil erreichbar (server/teil.ts) */
export const Route = createFileRoute("/dateien/fotos/$id")({
  server: {
    handlers: {
      GET: ({ request, params }) => fotoDateiAntwort(request, params.id, { db, dateien: env().dateien, sitzung }),
    },
  },
});
