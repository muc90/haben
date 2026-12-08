import { createFileRoute } from "@tanstack/react-router";
import { clientIpVon } from "../../../server/client-ip.ts";
import { db } from "../../../server/db/index.ts";
import { env } from "../../../server/env.ts";
import { formularAntwort } from "../../../server/kunde/anfrage-eingang.ts";
import { turnstilePruefung } from "../../../server/kunde/turnstile.ts";

// Nur im Kundenteil erreichbar (server/teil.ts). Ohne BETRIEB_FORMULAR_HERKUNFT antwortet der Endpunkt mit 404.
function behandeln(request: Request): Promise<Response> {
  const e = env();
  const formular = e.teil === "kunde" ? e : undefined;
  return formularAntwort(request, {
    erlaubteHerkunft: formular?.formularHerkunft,
    ip: clientIpVon(request),
    db,
    turnstile: turnstilePruefung(formular?.turnstileSecret ?? ""),
  });
}

export const Route = createFileRoute("/api/kunde/anfrage")({
  server: {
    handlers: {
      POST: ({ request }) => behandeln(request),
      OPTIONS: ({ request }) => behandeln(request),
    },
  },
});
