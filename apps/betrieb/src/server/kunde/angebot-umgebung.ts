/** Abhängigkeiten der Annahmeseite aus der Umgebung des Kundenteils: Datenbank, Dateiordner, Adresse des Kunden, Telefonnummer */
import { getRequest } from "@tanstack/react-start/server";
import { clientIpVon } from "../client-ip.ts";
import { db } from "../db/index.ts";
import { env } from "../env.ts";
import { type AngebotAbhaengigkeiten, angebotStandFuerSeite } from "./angebot-antwort.ts";

const telefon = (): string | null => {
  const e = env();
  return e.teil === "kunde" ? (e.telefon ?? null) : null;
};

/** Für die Routen unter /api/kunde/angebot/$token… */
export const angebotAbh = (request: Request): AngebotAbhaengigkeiten => ({ db, dateien: env().dateien, ip: clientIpVon(request), telefon: telefon() });

/** Stand für das Rendern von /k/a/$token auf dem Server; nur über createIsomorphicFn().server() aufgerufen */
export function angebotStandVomServer(token: string): Promise<Response> {
  return angebotStandFuerSeite(getRequest(), token, { db, dateien: env().dateien, telefon: telefon() });
}
