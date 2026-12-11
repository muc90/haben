/** Vorgabetexte des Angebots: Einleitung und Schluss, solange nichts Eigenes gespeichert ist. */

/** Haben setzt vor die Einleitung eines Angebots keine Anrede (nur bei Mahnungen), darum steht sie hier */
export const VORGABE_EINLEITUNG = "Guten Tag,\n\nvielen Dank für Ihre Anfrage. Gern bieten wir Ihnen folgende Leistungen zum Festpreis an:";

export const VORGABE_SCHLUSS = [
  "Grundlage des Festpreises sind die angegebenen Mengen und Maße. Weicht das tatsächliche Aufmaß um mehr als 10 % ab, passen wir den Preis entsprechend an.",
  "Die genaue Aufstellung der Mengen und Maße finden Sie in der Anlage.",
  "Den Termin stimmen wir nach Wetterlage mit Ihnen ab.",
].join("\n\n");

/** Gespeicherter Text, sonst die Vorgabe; ein leer gespeicherter Text bleibt leer */
export function angebotTexte(a: { einleitung: string | null; schluss: string | null }): { einleitung: string; schluss: string } {
  return { einleitung: a.einleitung ?? VORGABE_EINLEITUNG, schluss: a.schluss ?? VORGABE_SCHLUSS };
}
