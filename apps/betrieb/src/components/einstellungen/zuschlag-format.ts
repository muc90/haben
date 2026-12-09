import { basispunkteZuProzent, centZuEuro } from "../../lib/geld.ts";
import type { Zuschlag } from "../../server/einstellungen/leistungen.ts";

export const GRUPPEN = [
  ["hoehe", "Höhe"],
  ["verschmutzung", "Verschmutzung"],
  ["erschwernis", "Erschwernis"],
  ["erstreinigung", "Erstreinigung"],
] as const;
export const ARTEN = [
  ["prozent", "Prozent vom Preis"],
  ["cent_je_einheit", "Euro je Einheit"],
  ["cent_fest", "Euro fest"],
] as const;

/** Name der Einheit einer Leistung im Satz „je 10 …“ und „je …“ */
export const EINHEIT_PLURAL = { m2: "m²", modul: "Module", meter: "m", pauschale: "Pauschalen", typen: "Einheiten" } as const;
export const EINHEIT_EINZAHL = { m2: "m²", modul: "Modul", meter: "m", pauschale: "Pauschale", typen: "Einheit" } as const;

/** Wert eines Zuschlags mit Vorzeichen: „+20 %“, „+1,50 € / m²“, „+25,00 €“ */
export function wertText(z: Pick<Zuschlag, "art" | "wert">, einheit: string): string {
  if (z.art === "prozent") return `+${basispunkteZuProzent(z.wert)} %`;
  if (z.art === "cent_fest") return `+${centZuEuro(z.wert)} €`;
  return `+${centZuEuro(z.wert)} € / ${einheit}`;
}
