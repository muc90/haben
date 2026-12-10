/** Vorgabetexte des Angebots: Einleitung und Schluss, solange nichts Eigenes gespeichert ist. */

export const VORGABE_EINLEITUNG = "vielen Dank für Ihre Anfrage. Gern bieten wir Ihnen folgende Leistungen zum Festpreis an:";

export const VORGABE_SCHLUSS = [
  "Grundlage des Festpreises sind die angegebenen Mengen und Maße. Weicht das tatsächliche Aufmaß um mehr als 10 % ab, passen wir den Preis entsprechend an.",
  "Den Termin stimmen wir nach Wetterlage mit Ihnen ab.",
].join("\n\n");

/** Gespeicherter Text, sonst die Vorgabe; ein leer gespeicherter Text bleibt leer */
export function angebotTexte(a: { einleitung: string | null; schluss: string | null }): { einleitung: string; schluss: string } {
  return { einleitung: a.einleitung ?? VORGABE_EINLEITUNG, schluss: a.schluss ?? VORGABE_SCHLUSS };
}
