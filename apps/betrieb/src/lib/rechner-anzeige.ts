/** Was der Rechner je Leistung anzeigt, und die Felder dafür. Rein, ohne Server-Importe (läuft im Browser). */
import { type Eingabe, type Ergebnis, type Regeln, rechnen } from "./kalkulation.ts";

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

/** Stand einer Kalkulation, wie ihn der Server nach dem Speichern bzw. im Angebotsstand liefert */
export type ServerKalkulation = {
  ergebnis: Ergebnis;
  endpreisCent: number;
  ueberschriebenCent: number | null;
  ueberschriebenVonCent: number | null;
  ueberschriebenVeraltet: boolean;
  wirksamCent: number;
  regelnGeaendert: boolean;
};

/**
 * Ergebnis, Rechenwert und wirksamer Preis einer Leistung. Ungespeicherte Änderungen rechnet der Browser live mit den aktuellen
 * Regeln; sonst gilt das Ergebnis des Servers. Ein ausstehendes Überschreiben (`ueberschreiben`: Zahl setzt, null hebt auf) gilt vor
 * dem gespeicherten.
 */
export function anzeige(p: { regeln: Regeln; eingabe: Eingabe; server: ServerKalkulation | null; geaendert: boolean; ueberschreiben?: number | null }): {
  ergebnis: Ergebnis;
  rechenCent: number;
  ueberschriebenCent: number | null;
  wirksamCent: number;
} {
  const ergebnis = p.geaendert || !p.server ? rechnen(p.regeln, p.eingabe) : p.server.ergebnis;
  const ueberschriebenCent = p.ueberschreiben !== undefined ? p.ueberschreiben : (p.server?.ueberschriebenCent ?? null);
  return { ergebnis, rechenCent: ergebnis.endpreisCent, ueberschriebenCent, wirksamCent: ueberschriebenCent ?? ergebnis.endpreisCent };
}
