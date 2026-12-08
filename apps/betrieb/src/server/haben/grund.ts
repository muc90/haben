import type { HabenGrund } from "../../lib/haben-grund.ts";
import { HabenApiError } from "./fehler.ts";

/** Grund eines Fehlers aus der Haben-API: nicht erreichbar, Token ungültig (401), Rechte fehlen (403), sonst unbekannt */
export function grundAus(error: unknown): HabenGrund {
  if (!(error instanceof HabenApiError)) return "unbekannt";
  if (error.code === "nicht_erreichbar") return "nicht_erreichbar";
  if (error.status === 401) return "token_ungueltig";
  if (error.status === 403) return "rechte_fehlen";
  return "unbekannt";
}
