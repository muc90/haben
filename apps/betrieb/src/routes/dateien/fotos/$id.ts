import { createFileRoute } from "@tanstack/react-router";
import { fotoDateiAntwort, fotoLoeschenAntwort } from "../../../server/anfragen/datei-antwort.ts";
import { sitzung } from "../../../server/auth.ts";
import { db } from "../../../server/db/index.ts";
import { env } from "../../../server/env.ts";

/**
 * GET: das JPEG eines Fotos; DELETE: ein eigenes Foto löschen (nur quelle = inhaber). Beides nur mit Sitzung des Inhabers
 * (sonst 401) und nur im Innenteil erreichbar (server/teil.ts); DELETE zusätzlich mit CSRF-Prüfung (start.ts).
 */
export const Route = createFileRoute("/dateien/fotos/$id")({
  server: {
    handlers: {
      GET: ({ request, params }) => fotoDateiAntwort(request, params.id, { db, dateien: env().dateien, sitzung }),
      DELETE: ({ request, params }) => fotoLoeschenAntwort(request, params.id, { db, dateien: env().dateien, sitzung }),
    },
  },
});
