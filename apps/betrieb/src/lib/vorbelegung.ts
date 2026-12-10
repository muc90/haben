/** Vorbelegung des Rechners aus der Anfrage und den Angaben des Kunden. Rein, ohne Server-Importe (läuft im Browser). */
import type { Ebene } from "./katalog.ts";
import type { Regeln } from "./kalkulation.ts";
import type { BereichArt } from "./rechner/typen.ts";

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

function mengenFuer(l: RechnerLeistung, angaben: Map<string, number | null>): Record<string, number> {
  const mengen: Record<string, number> = {};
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

/** Bereich der Vorbelegung mit seinen Positionen (Reihenfolge = Listenreihenfolge); er gehört zur Leistung `leistungId` */
export type VorbelegungBereich = {
  leistungId: string;
  art: BereichArt;
  name: string;
  ebene: Ebene | null;
  positionen: { leistungId: string; art: string; mengeZehntel: number }[];
};

/** Erster Bereich einer Leistung: Dach für Solar und Dachrinne, Außenbereich für Stein, Wintergarten; sonst (Fenster) das Erdgeschoss */
export function startBereich(schluessel: string): { art: BereichArt; name: string; ebene: Ebene | null } {
  if (schluessel === "solar" || schluessel === "dachrinne") return { art: "dach", name: "Dach", ebene: null };
  if (schluessel === "stein") return { art: "aussen", name: "Außenbereich", ebene: null };
  if (schluessel === "wintergarten") return { art: "wintergarten", name: "Wintergarten", ebene: null };
  return { art: "geschoss", name: "Erdgeschoss", ebene: "eg" };
}

/**
 * Bereiche eines neuen Entwurfs: je angefragter, aktiver Leistung (in der Reihenfolge der Einstellungen) ihr Startbereich mit den Angaben
 * des Kunden als Positionen; eine Pauschale als Position mit Menge 1. Die Angaben nennen keine Geschosse, Fenster stehen im Erdgeschoss.
 */
export function vorbelegungBereiche(
  anfrage: { leistungen: readonly string[] },
  angaben: readonly KundenAngabe[],
  leistungen: readonly RechnerLeistung[],
): VorbelegungBereich[] {
  const nachSchluessel = new Map(angaben.map((a) => [a.schluessel, a.menge]));
  return leistungen
    .filter((l) => l.aktiv && anfrage.leistungen.includes(l.schluessel))
    .map((l) => {
      const positionen =
        l.regeln.leistung.eingabeEinheit === "pauschale"
          ? [{ leistungId: l.id, art: "menge", mengeZehntel: 10 }]
          : Object.entries(mengenFuer(l, nachSchluessel)).map(([art, mengeZehntel]) => ({ leistungId: l.id, art, mengeZehntel }));
      return { leistungId: l.id, ...startBereich(l.schluessel), positionen };
    });
}
