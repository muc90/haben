/** Mengen aus dem Eingabefeld: eine Zahl oder Maße wie „10 × 5 + 3 × 2“. Rein, läuft im Browser und auf dem Server. */

export type MengeEinheit = "stueck" | "m2" | "modul" | "meter" | "pauschale";

const ZAHL = "\\d+(?:[.,]\\d+)?";
const TERM = `${ZAHL}(?:\\s*[x×*]\\s*${ZAHL})*`;
const MENGE = new RegExp(`^${TERM}(?:\\s*\\+\\s*${TERM})*$`, "i");

/**
 * Menge in Zehnteln und, wenn Malzeichen oder „+“ getippt wurden, das normierte Maß („10 × 5 + 3 × 2 m“; bei m² mit „ m“ hinten).
 * Null bei allem, was keine Rechnung aus Zahlen mit Komma oder Punkt, x × * und + ist (auch negativ, Exponent).
 */
export function mengeLesen(eingabe: string, einheit: MengeEinheit): { zehntel: number; mass: string | null } | null {
  const text = eingabe.trim();
  if (!MENGE.test(text)) return null;
  const terme = text.split("+").map((t) => t.split(/[x×*]/i).map((z) => z.trim().replace(",", ".")));
  const summe = terme.reduce((s, faktoren) => s + faktoren.reduce((p, z) => p * Number(z), 1), 0);
  if (!Number.isFinite(summe)) return null;
  const zehntel = Math.round(summe * 10);
  if (terme.length === 1 && terme[0]?.length === 1) return { zehntel, mass: null };
  const mass = terme.map((faktoren) => faktoren.map((z) => z.replace(".", ",")).join(" × ")).join(" + ");
  return { zehntel, mass: einheit === "m2" ? `${mass} m` : mass };
}

/** Größte Menge einer Position in Zehnteln (wie die Prüfung am Server) */
const HOECHSTENS = 99_990;

export type MengeAuswertung = { art: "gleich" } | { art: "fehler" } | { art: "menge"; zehntel: number } | { art: "mass"; zehntel: number; mass: string };

/**
 * Was das Mengenfeld beim Verlassen oder mit Enter speichert: leer oder unverändert nichts; eine Zahl als Menge (der Server löscht dann
 * das Maß); Maße als Menge mit Maß. Unsinn und Mengen über 9999 sind ein Fehler, die Position behält dann ihren Wert.
 */
export function mengeAuswerten(eingabe: string, einheit: MengeEinheit, alt: { zehntel: number; mass: string | null }): MengeAuswertung {
  if (eingabe.trim() === "") return { art: "gleich" };
  const neu = mengeLesen(eingabe, einheit);
  if (!neu || neu.zehntel > HOECHSTENS) return { art: "fehler" };
  if (neu.zehntel === alt.zehntel && neu.mass === alt.mass) return { art: "gleich" };
  return neu.mass === null ? { art: "menge", zehntel: neu.zehntel } : { art: "mass", zehntel: neu.zehntel, mass: neu.mass };
}
