/** Euro-Eingabe ("4,50", "4.5", "1.234,56") als ganze Cent; null bei allem, was kein Betrag ab 0 mit höchstens zwei Nachkommastellen ist */
export function euroZuCent(eingabe: string): number | null {
  let text = eingabe.replace(/[\s€]/g, "");
  if (text.includes(",")) text = text.replace(/\./g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const [euro = "0", cent = ""] = text.split(".");
  const wert = Number(euro) * 100 + Number(cent.padEnd(2, "0"));
  return Number.isSafeInteger(wert) ? wert : null;
}

/** Cent als Euro mit Komma und zwei Nachkommastellen, ohne Währungszeichen: 450 → "4,50" */
export function centZuEuro(cent: number): string {
  return `${Math.trunc(cent / 100)},${String(cent % 100).padStart(2, "0")}`;
}

/** Prozent-Eingabe ("20", "12,5") als Basispunkte (1 % = 100); null bei Ungültigem */
export function prozentZuBasispunkte(eingabe: string): number | null {
  const text = eingabe.replace(/[\s%]/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  return Math.round(Number(text) * 100);
}

/** Basispunkte als Prozent mit Komma: 2000 → "20", 1250 → "12,5" */
export function basispunkteZuProzent(basispunkte: number): string {
  return String(basispunkte / 100).replace(".", ",");
}

/** Betrag mit Währungszeichen und Tausenderpunkt, runde Beträge ohne Nachkomma: 186000 → "1.860 €", 49050 → "490,50 €" */
export function centKurz(cent: number): string {
  const euro = String(Math.trunc(cent / 100)).replace(/\B(?=(\d{3})+$)/g, ".");
  return `${cent % 100 === 0 ? euro : `${euro},${String(cent % 100).padStart(2, "0")}`} €`;
}
