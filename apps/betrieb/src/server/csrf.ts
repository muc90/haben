import type { createCsrfMiddleware } from "@tanstack/react-start";
import { env } from "./env.ts";

type CsrfOptions = NonNullable<Parameters<typeof createCsrfMiddleware>[0]>;

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
/** Kundenteil: bekommt später eine eigene Prüfung (Links statt Sitzungscookie); eine Sitzung des Innenteils gilt dort nie */
const KUNDEN_PREFIX = "/api/kunde/";

/**
 * Schreibende Anfragen nur von der eigenen Seite: Sec-Fetch-Site, sonst Origin oder Referer müssen
 * zu BETRIEB_AUTH_URL passen. Ergänzt SameSite=Lax des Sitzungscookies. Ohne alle drei Header (kein Browser)
 * entscheidet allein die Anmeldung. /api/auth prüft zusätzlich selbst (Better Auth).
 */
export const csrfOptions: CsrfOptions = {
  filter: ({ request, pathname }) => !SAFE_METHODS.has(request.method) && !pathname.startsWith(KUNDEN_PREFIX),
  origin: (origin) => origin === new URL(env().authUrl).origin,
  allowRequestsWithoutOriginCheck: true,
  failureResponse: () => new Response("Anfrage von fremder Seite abgelehnt", { status: 403 }),
};
