import { z } from "zod";
import { finalizeQuote, getQuote, QuoteError, quoteIssues } from "../rechnungen/index.ts";
import { fail, notFound, validate, type ApiRequest, type ApiResult } from "./http.ts";
import { getQuoteHandler } from "./quotes.ts";
import type { ApiRoute } from "./routes.ts";
import { requestSchemas } from "./schemas.ts";

/*
 * Tectovia-Fork (tectovia/FORK-AENDERUNGEN.md): Betrieb, das Werkzeug für Anfragen, Angebote und Einsätze, schreibt
 * seine Angebotsentwürfe über die REST-API fest. Derselbe Weg wie der Knopf in Haben (finalizeQuote); nur Entwürfe mit
 * externer Referenz, also aus der API, damit ein Token keine von Hand angelegten Entwürfe festschreibt.
 */

const QUOTE_NOT_FOUND = "Angebot nicht gefunden.";

const finalizeRequestSchema = z.object({}).strict().register(requestSchemas, { id: "TectoviaQuoteFinalize" });

async function festschreibenHandler(request: ApiRequest): Promise<ApiResult> {
  const parsed = validate(finalizeRequestSchema, request.body ?? {});
  if ("failure" in parsed) return parsed.failure;
  const id = request.params.id!;
  const data = await getQuote(id);
  if (!data) return notFound(QUOTE_NOT_FOUND);
  if (data.quote.status === "final") return getQuoteHandler(request);
  if (data.quote.externalSource === null) return fail("forbidden", "Nur Entwürfe aus der API lassen sich über die API festschreiben.");
  const issues = await quoteIssues(id);
  if (issues.length > 0) {
    return fail("unprocessable", `Noch nicht bereit: ${issues.join(", ")}.`, { issues: issues.map((message) => ({ path: "", message })) });
  }
  try {
    await finalizeQuote(request.actor, id);
  } catch (error) {
    if (error instanceof QuoteError) return fail("conflict", error.message);
    throw error;
  }
  return getQuoteHandler(request);
}

export const TECTOVIA_QUOTE_ROUTES: ApiRoute[] = [
  {
    method: "POST",
    path: "/angebote/{id}/festschreiben",
    scope: "angebote:festschreiben",
    tag: "Angebote",
    summary: "Angebotsentwurf festschreiben (Tectovia)",
    description:
      "Wie „Festschreiben“ am Angebot in Haben: Nummer, PDF und Sperre. Nur Entwürfe mit externer Referenz, also aus der API. " +
      "Idempotent: Ein festgeschriebenes Angebot kommt unverändert zurück.",
    requestBody: "TectoviaQuoteFinalize",
    responses: { 200: { schema: "Quote", description: "Festgeschrieben (oder schon festgeschrieben)" } },
    errors: {
      403: "Dem Token fehlt das Recht angebote:festschreiben, oder der Entwurf wurde nicht über die API angelegt",
      409: "Das Angebot lässt sich nicht festschreiben, etwa wegen einer doppelten Kundennummer bei Zähler je Kunde",
      422: "Nicht bereit (Hinweise wie im Editor in issues); der Entwurf bleibt unverändert",
    },
    handler: festschreibenHandler,
  },
];
