/** Felder des Rechners: Mengen und Beträge lesen und schreiben. Rein, ohne Server-Importe (läuft im Browser). */

/** Höchstmenge in Zehnteln wie auf dem Server (9999,0) */
const MAX_ZEHNTEL = 99_990;

/** Menge aus einem Feld („6,5“, „24“) in ganzen Zehnteln; null bei leerem Feld */
export function zehntelLesen(text: string): number | null | "ungueltig" {
  const t = text.trim().replace(",", ".");
  if (t === "") return null;
  if (!/^\d+(\.\d)?$/.test(t)) return "ungueltig";
  const [ganz = "0", zehntel = "0"] = t.split(".");
  const wert = Number(ganz) * 10 + Number(zehntel);
  return wert > MAX_ZEHNTEL ? "ungueltig" : wert;
}

/** Zehntel für ein Feld: „6,5“, „24“; leer ohne Wert */
export function zehntelText(zehntel: number | undefined): string {
  if (zehntel === undefined) return "";
  const rest = zehntel % 10;
  return rest === 0 ? String(zehntel / 10) : `${Math.trunc(zehntel / 10)},${rest}`;
}

const EURO = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** „1.234,56 €“ (nur zur Anzeige; gerechnet wird in Cent) */
export const euroText = (cent: number) => `${EURO.format(cent / 100)} €`;
