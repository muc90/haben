/** Vorbelegung des Rechners aus der Anfrage und den Angaben des Kunden. Rein, ohne Server-Importe (läuft im Browser). */
import type { Eingabe, Regeln } from "./kalkulation.ts";

/** Eine Leistung mit ihren aktuellen Preisregeln, so wie sie der Rechner im Browser bekommt */
export type RechnerLeistung = { id: string; schluessel: string; name: string; aktiv: boolean; regeln: Regeln };

/** Angabe des Kunden: Schlüssel wie auf der Foto-Seite („fenster.normal“, „wintergarten.flaeche“, „solar.module“), Menge als Zahl */
export type KundenAngabe = { schluessel: string; menge: number | null };

/** Menge in ganzen Zehnteln; null bei fehlender, ungültiger oder Null-Menge */
function zehntel(menge: number | null | undefined): number | null {
  if (menge === null || menge === undefined || !Number.isFinite(menge)) return null;
  const z = Math.round(menge * 10);
  return z > 0 ? z : null;
}

function mengenFuer(l: RechnerLeistung, angaben: Map<string, number | null>): Eingabe["mengen"] {
  const mengen: Eingabe["mengen"] = {};
  const { eingabeEinheit } = l.regeln.leistung;
  if (eingabeEinheit === "pauschale") return mengen;
  if (eingabeEinheit === "typen") {
    // Nur Typen, die es in den Einstellungen gibt und die aktiv sind
    for (const typ of l.regeln.typen) {
      const z = typ.aktiv ? zehntel(angaben.get(`${l.schluessel}.${typ.schluessel}`)) : null;
      if (z !== null) mengen[typ.schluessel] = z;
    }
    return mengen;
  }
  // Die Foto-Seite fragt je Leistung ohne Typen genau eine Menge ab („wintergarten.flaeche“, „solar.module“, „dachrinne.laenge“)
  for (const [schluessel, menge] of angaben) {
    if (!schluessel.startsWith(`${l.schluessel}.`)) continue;
    const z = zehntel(menge);
    if (z !== null) mengen.menge = z;
    break;
  }
  return mengen;
}

/**
 * Eingabe je Leistung der Anfrage, in der Reihenfolge der Einstellungen. Leistungen, die es nicht gibt oder die abgeschaltet sind,
 * fallen weg, ebenso unbekannte oder abgeschaltete Typen und leere Mengen. Zuschläge wählt der Inhaber selbst.
 */
export function vorbelegung(
  anfrage: { leistungen: readonly string[] },
  angaben: readonly KundenAngabe[],
  regeln: readonly RechnerLeistung[],
): { leistungId: string; eingabe: Eingabe }[] {
  const nachSchluessel = new Map(angaben.map((a) => [a.schluessel, a.menge]));
  return regeln
    .filter((l) => l.aktiv && anfrage.leistungen.includes(l.schluessel))
    .map((l) => ({ leistungId: l.id, eingabe: { mengen: mengenFuer(l, nachSchluessel), zuschlaege: [] } }));
}
