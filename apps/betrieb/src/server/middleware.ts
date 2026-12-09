import { createMiddleware } from "@tanstack/react-start";
import { getRequestHeaders, setResponseStatus } from "@tanstack/react-start/server";
import { sitzungAusHeaders } from "./auth.ts";
import { fuerBrowser } from "./fehler.ts";

export const NICHT_ANGEMELDET = "Nicht angemeldet. Bitte melde dich an.";

/**
 * Für jede Server Function mit Daten des Innenteils: ohne Sitzung des Inhabers 401, der Handler läuft nicht.
 * Der Handler bekommt die Kennung des Kontos als `context.userId`.
 */
export const inhaberMiddleware = createMiddleware({ type: "function" }).server(async ({ next }) => {
  const angemeldet = await sitzungAusHeaders(getRequestHeaders());
  if (!angemeldet) {
    setResponseStatus(401);
    throw new Error(NICHT_ANGEMELDET);
  }
  return next({ context: { userId: angemeldet.userId } });
});

/** Nach `inhaberMiddleware`: Fehler aus Validator und Handler gehen nur mit einer Meldung für den Inhaber an den Browser (fehler.ts) */
export const fehlerMiddleware = createMiddleware({ type: "function" }).server(async ({ next }) => {
  try {
    return await next();
  } catch (fehler) {
    throw fuerBrowser(fehler);
  }
});
