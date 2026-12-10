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

const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/**
 * Passen die Zeiten zueinander? Vormittag ab + Blocklänge höchstens „Nachmittag ab“, der Nachmittag endet spätestens um
 * 24:00, eine geltende Mittagspause liegt zwischen „Vormittag ab“ und dem Ende des Nachmittags. Die Meldung, sonst null.
 */
export function planungWiderspruch(
  p: Pick<PlanungFlach, "vormittagAb" | "nachmittagAb" | "blockMinuten" | "mittagAn" | "mittagAb" | "mittagMinuten">,
): string | null {
  const vormittagEnde = p.vormittagAb + p.blockMinuten;
  const nachmittagEnde = p.nachmittagAb + p.blockMinuten;
  if (vormittagEnde > p.nachmittagAb)
    return `Der Vormittag endet erst nach Beginn des Nachmittags (${hm(vormittagEnde)}): verkürze den Block oder lass den Nachmittag später beginnen.`;
  if (nachmittagEnde > 1440) return "Der Nachmittag endet erst nach 24:00: verkürze den Block oder lass den Nachmittag früher beginnen.";
  if (p.mittagAn && (p.mittagAb < p.vormittagAb || p.mittagAb + p.mittagMinuten > nachmittagEnde))
    return `Die Mittagspause liegt außerhalb des Arbeitstags: sie muss zwischen ${hm(p.vormittagAb)} und ${hm(nachmittagEnde)} liegen.`;
  return null;
}
