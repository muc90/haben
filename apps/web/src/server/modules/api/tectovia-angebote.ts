import { z } from "zod";
import {
  DraftPdfError,
  finalizeQuote,
  getQuote,
  QuoteChoiceError,
  QuoteError,
  quoteDraftInputOf,
  quoteDraftPdf,
  quoteIssues,
  setQuoteDecision,
  updateQuoteDraft,
} from "../rechnungen/index.ts";
import { fail, fileResult, notFound, validate, type ApiRequest, type ApiResult } from "./http.ts";
import { getQuoteHandler } from "./quotes.ts";
import type { ApiRoute } from "./routes.ts";
import { requestSchemas } from "./schemas.ts";

/*
 * Tectovia-Fork (tectovia/FORK-AENDERUNGEN.md): Betrieb, das Werkzeug für Anfragen, Angebote und Einsätze, schreibt
 * seine Angebotsentwürfe über die REST-API fest. Derselbe Weg wie der Knopf in Haben (finalizeQuote); nur Entwürfe mit
 * externer Referenz, also aus der API, damit ein Token keine von Hand angelegten Entwürfe festschreibt. Dazu die Antwort des
 * Kunden aus der Online-Annahme in Betrieb, wie „Angenommen“ bzw. „Abgelehnt“ am Angebot in Haben (setQuoteDecision).
 * Vor dem Festschreiben das echte PDF eines Entwurfs, wie „Entwurf als PDF“ in Haben (quoteDraftPdf): dieselbe Vorlage wie
 * beim Festschreiben, „ENTWURF“ statt der Nummer, ohne Nummer zu ziehen und ohne etwas zu speichern.
 * Und die gegliederte Nummerierung eines Entwurfs (2. / 2.1), wie der Schalter im Editor: Die öffentliche API setzt sie nicht, Betrieb
 * schickt Unterleistungen aber als Gruppe (Überschrift und Zwischensumme).
 */

const QUOTE_NOT_FOUND = "Angebot nicht gefunden.";

/** Externe Quelle von Betrieb: Nur deren Entwürfe schreibt das Recht angebote:festschreiben fest, wie bei Rechnungen je Quelle */
export const BETRIEB_SOURCE = "betrieb";

const finalizeRequestSchema = z.object({}).strict().register(requestSchemas, { id: "TectoviaQuoteFinalize" });

async function festschreibenHandler(request: ApiRequest): Promise<ApiResult> {
  const parsed = validate(finalizeRequestSchema, request.body ?? {});
  if ("failure" in parsed) return parsed.failure;
  const id = request.params.id!;
  const data = await getQuote(id);
  if (!data) return notFound(QUOTE_NOT_FOUND);
  if (data.quote.externalSource !== BETRIEB_SOURCE) {
    return fail("forbidden", `Nur Angebote mit der externen Quelle „${BETRIEB_SOURCE}“ lassen sich über die API festschreiben.`);
  }
  if (data.quote.status === "final") return getQuoteHandler(request);
  const issues = await quoteIssues(id);
  if (issues.length > 0) {
    return fail("unprocessable", `Noch nicht bereit: ${issues.join(", ")}.`, { issues: issues.map((message) => ({ path: "", message })) });
  }
  try {
    await finalizeQuote(request.actor, id);
  } catch (error) {
    if (!(error instanceof QuoteError)) throw error;
    // Gleichzeitiger Aufruf: Der andere hat zuerst gesperrt und festgeschrieben; dann gilt auch dieser als erfolgreich
    if ((await getQuote(id))?.quote.status === "final") return getQuoteHandler(request);
    return fail("conflict", error.message);
  }
  return getQuoteHandler(request);
}

async function vorschauHandler(request: ApiRequest): Promise<ApiResult> {
  const id = request.params.id!;
  const data = await getQuote(id);
  if (!data) return notFound(QUOTE_NOT_FOUND);
  if (data.quote.externalSource !== BETRIEB_SOURCE) {
    return fail("forbidden", `Nur Entwürfe mit der externen Quelle „${BETRIEB_SOURCE}“ haben eine Vorschau über die API.`);
  }
  const notDraft = () => fail("conflict", "Das Angebot ist festgeschrieben; sein PDF liefert GET /angebote/{id}/pdf.");
  if (data.quote.status !== "draft") return notDraft();
  try {
    // null nur, wenn der Entwurf inzwischen festgeschrieben wurde
    const file = await quoteDraftPdf(id);
    return file ? fileResult(file.pdf, "application/pdf", file.filename) : notDraft();
  } catch (error) {
    if (error instanceof DraftPdfError) return fail("unprocessable", error.message);
    throw error;
  }
}

const outlineRequestSchema = z
  .object({ gegliedert: z.boolean().describe("true: Gruppen nummeriert (2. Überschrift, 2.1, 2.2); false: fortlaufend 1, 2, 3") })
  .strict()
  .register(requestSchemas, { id: "TectoviaQuoteOutline" });

async function gliederungHandler(request: ApiRequest): Promise<ApiResult> {
  const parsed = validate(outlineRequestSchema, request.body);
  if ("failure" in parsed) return parsed.failure;
  const id = request.params.id!;
  const data = await getQuote(id);
  if (!data) return notFound(QUOTE_NOT_FOUND);
  if (data.quote.externalSource !== BETRIEB_SOURCE) {
    return fail("conflict", `Nur Entwürfe mit der externen Quelle „${BETRIEB_SOURCE}“ lassen sich über die API gliedern.`);
  }
  if (data.quote.status !== "draft") return fail("conflict", "Das Angebot ist festgeschrieben; seine Gliederung bleibt, wie sie ist.");
  if (data.quote.groupedNumbering === parsed.data.gegliedert) return getQuoteHandler(request);
  try {
    // Derselbe Weg wie Speichern im Editor: alles bleibt, wie es gespeichert ist, nur der Schalter ändert sich
    await updateQuoteDraft(request.actor, id, { ...quoteDraftInputOf(data.quote, data.lines), groupedNumbering: parsed.data.gegliedert });
  } catch (error) {
    // Inzwischen festgeschrieben (lockDraft)
    if (error instanceof QuoteError) return fail("conflict", error.message);
    throw error;
  }
  return getQuoteHandler(request);
}

const decisionRequestSchema = z
  .object({
    decision: z.enum(["angenommen", "abgelehnt"]).nullable().describe("Antwort des Kunden; null nimmt eine Antwort zurück"),
    choices: z
      .array(z.number().int().min(1).max(200))
      .max(200)
      .optional()
      .describe("Nur mit angenommen: gewählte optionale und alternative Positionen (Nummer der Position im Angebot)"),
  })
  .strict()
  .refine((d) => d.choices === undefined || d.decision === "angenommen", {
    message: "choices nur zusammen mit angenommen",
    path: ["choices"],
  })
  .register(requestSchemas, { id: "TectoviaQuoteDecision" });

async function antwortHandler(request: ApiRequest): Promise<ApiResult> {
  const parsed = validate(decisionRequestSchema, request.body);
  if ("failure" in parsed) return parsed.failure;
  const id = request.params.id!;
  const data = await getQuote(id);
  if (!data) return notFound(QUOTE_NOT_FOUND);
  // Wiederholung mit gleichem Inhalt ändert nichts, auch nicht den Zeitpunkt der Annahme (steht auf der Auftragsbestätigung)
  if (unchanged(data.quote.decision, data.choices, parsed.data)) return getQuoteHandler(request);
  try {
    await setQuoteDecision(request.actor, id, parsed.data.decision, parsed.data.choices ?? null);
  } catch (error) {
    if (error instanceof QuoteChoiceError) return fail("unprocessable", error.message, { issues: [{ path: "choices", message: error.message }] });
    if (error instanceof QuoteError) return fail("conflict", error.message);
    throw error;
  }
  return getQuoteHandler(request);
}

function unchanged(decision: string | null, choices: number[], wanted: { decision: "angenommen" | "abgelehnt" | null; choices?: number[] }): boolean {
  if (decision !== wanted.decision) return false;
  if (wanted.choices === undefined) return true;
  const sorted = [...new Set(wanted.choices)].sort((a, b) => a - b);
  return sorted.length === choices.length && sorted.every((p, i) => p === choices[i]);
}

export const TECTOVIA_QUOTE_ROUTES: ApiRoute[] = [
  {
    method: "POST",
    path: "/angebote/{id}/festschreiben",
    scope: "angebote:festschreiben",
    tag: "Angebote",
    summary: "Angebotsentwurf festschreiben (Tectovia)",
    description:
      "Wie „Festschreiben“ am Angebot in Haben: Nummer, PDF und Sperre. Nur Entwürfe mit der externen Quelle „betrieb“. " +
      "Idempotent: Ein festgeschriebenes Angebot kommt unverändert zurück.",
    requestBody: "TectoviaQuoteFinalize",
    responses: { 200: { schema: "Quote", description: "Festgeschrieben (oder schon festgeschrieben)" } },
    errors: {
      403: "Dem Token fehlt das Recht angebote:festschreiben, oder das Angebot hat nicht die externe Quelle „betrieb“",
      409: "Das Angebot lässt sich nicht festschreiben, etwa wegen einer doppelten Kundennummer bei Zähler je Kunde",
      422: "Nicht bereit (Hinweise wie im Editor in issues); der Entwurf bleibt unverändert",
    },
    handler: festschreibenHandler,
  },
  {
    method: "GET",
    path: "/angebote/{id}/vorschau",
    scope: "angebote:entwuerfe",
    tag: "Angebote",
    summary: "PDF eines Angebotsentwurfs (Tectovia)",
    description:
      "Wie „Entwurf als PDF“ in Haben: dieselbe Vorlage wie beim Festschreiben, mit „ENTWURF“ statt der Nummer. Vergibt keine " +
      "Nummer und speichert nichts. Nur Entwürfe mit der externen Quelle „betrieb“.",
    responses: { 200: { schema: null, mediaType: "application/pdf", description: "Das PDF des Entwurfs" } },
    errors: {
      403: "Dem Token fehlt das Recht angebote:entwuerfe, oder das Angebot hat nicht die externe Quelle „betrieb“",
      409: "Das Angebot ist festgeschrieben",
      422: "Dem Entwurf fehlt der Kunde",
    },
    handler: vorschauHandler,
  },
  {
    method: "POST",
    path: "/angebote/{id}/gliederung",
    scope: "angebote:entwuerfe",
    tag: "Angebote",
    summary: "Gegliederte Nummerierung eines Angebotsentwurfs (Tectovia)",
    description:
      "Wie „Positionen nach Überschriften nummerieren“ im Editor: Überschriften beginnen Gruppen (2., 2.1, 2.2), sonst 1, 2, 3. Positionen und " +
      "alle anderen Angaben bleiben. Nur Entwürfe mit der externen Quelle „betrieb“. Wiederholbar.",
    requestBody: "TectoviaQuoteOutline",
    responses: { 200: { schema: "Quote", description: "Der Entwurf" } },
    errors: {
      403: "Dem Token fehlt das Recht angebote:entwuerfe",
      404: "Angebot nicht gefunden",
      409: "Das Angebot ist festgeschrieben oder hat nicht die externe Quelle „betrieb“",
    },
    handler: gliederungHandler,
  },
  {
    method: "POST",
    path: "/angebote/{id}/antwort",
    scope: "angebote:antwort",
    tag: "Angebote",
    summary: "Antwort des Kunden auf ein Angebot festhalten (Tectovia)",
    description:
      "Wie „Angenommen“ bzw. „Abgelehnt“ am Angebot in Haben, mit der Auswahl optionaler und alternativer Positionen; null nimmt die " +
      "Antwort zurück. Nicht mehr, sobald aus dem Angebot eine Rechnung entstanden ist.",
    requestBody: "TectoviaQuoteDecision",
    responses: { 200: { schema: "Quote", description: "Das Angebot mit der Antwort (listStatus) und der Auswahl (choices)" } },
    errors: {
      409: "Das Angebot ist Entwurf oder schon abgerechnet, oder zum Auftrag ist ein Lieferschein festgeschrieben",
      422: "Die Auswahl passt nicht zu den Positionen des Angebots",
    },
    handler: antwortHandler,
  },
];
