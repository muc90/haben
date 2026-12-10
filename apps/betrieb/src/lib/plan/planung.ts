// Einstellungen „Planung“ für den Planungskern: aus der flachen Form der Einstellungen (Tabelle `innen.planung`).
// Rein, läuft im Browser und auf dem Server.
import type { Planung } from "./typen.ts";

/** Flache Form der Einstellungen (wie `PlanungEingabe`, ohne Server-Import) */
export type PlanungFlach = Omit<Planung, "mittag"> & { mittagAn: boolean; mittagAb: number; mittagMinuten: number };

export const alsPlanung = (p: PlanungFlach): Planung => ({
  vormittagAb: p.vormittagAb,
  nachmittagAb: p.nachmittagAb,
  blockMinuten: p.blockMinuten,
  abbauMinuten: p.abbauMinuten,
  pufferMinuten: p.pufferMinuten,
  zeitGiltFuer: p.zeitGiltFuer,
  mittag: { an: p.mittagAn, ab: p.mittagAb, minuten: p.mittagMinuten },
});
