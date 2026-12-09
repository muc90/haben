import { createFileRoute } from "@tanstack/react-router";
import { inhaberHochladenAntwort } from "../../../server/anfragen/datei-antwort.ts";
import { sitzung } from "../../../server/auth.ts";
import { db } from "../../../server/db/index.ts";
import { env } from "../../../server/env.ts";

/**
 * POST ?schritt=<schluessel>, Body: die Bytes eines Fotos (roh, höchstens 21 MB). Nur mit Sitzung des Inhabers; die
 * CSRF-Prüfung (start.ts) gilt auch hier. Eine Server Route statt Server Function, damit der Body begrenzt gelesen wird.
 */
export const Route = createFileRoute("/dateien/anfragen/$id/fotos")({
  server: {
    handlers: {
      POST: ({ request, params }) => inhaberHochladenAntwort(request, params.id, { db, dateien: env().dateien, sitzung }),
    },
  },
});
