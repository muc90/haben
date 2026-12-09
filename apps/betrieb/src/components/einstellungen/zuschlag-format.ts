import { basispunkteZuProzent, centZuEuro } from "../../lib/geld.ts";
import type { Zuschlag } from "../../server/einstellungen/leistungen.ts";

/** Gruppen, die für neue Zuschläge angeboten werden; „Höhe“ kommt jetzt aus den Ebenen */
export const GRUPPEN = [
  ["verschmutzung", "Verschmutzung"],
  ["erschwernis", "Erschwernis"],
  ["erstreinigung", "Erstreinigung"],
] as const;
export const HOEHE_HINWEIS = "Wird nicht mehr verwendet: Die Höhe kommt jetzt aus den Ebenen.";

/** Gruppen der Karte: „Höhe“ steht nur noch da, wenn die Leistung noch Zuschläge dieser Gruppe hat (nichts wird gelöscht), und ohne „+ Zuschlag“ */
export function gruppenZeigen(zuschlaege: readonly Pick<Zuschlag, "gruppe">[]): { id: string; titel: string; veraltet: boolean }[] {
  const aktuell = GRUPPEN.map(([id, titel]) => ({ id: id as string, titel: titel as string, veraltet: false }));
  return zuschlaege.some((z) => z.gruppe === "hoehe") ? [{ id: "hoehe", titel: "Höhe", veraltet: true }, ...aktuell] : aktuell;
}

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
