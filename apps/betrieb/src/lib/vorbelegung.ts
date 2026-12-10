/** Vorbelegung des Rechners aus der Anfrage und den Angaben des Kunden. Rein, ohne Server-Importe (läuft im Browser). */
import type { Ebene } from "./katalog.ts";
import type { Regeln } from "./kalkulation.ts";
import type { BereichArt } from "./rechner/typen.ts";

/** Eine Leistung mit ihren aktuellen Preisregeln und ihrer Hauptleistung (Unterleistung), so wie sie der Rechner im Browser bekommt */
export type RechnerLeistung = { id: string; schluessel: string; name: string; aktiv: boolean; hauptLeistungId: string | null; regeln: Regeln };

/** Angabe des Kunden: Schlüssel wie auf der Foto-Seite („fenster.normal“, „wintergarten.flaeche“, „solar.module“), Menge als Zahl */
export type KundenAngabe = { schluessel: string; menge: number | null };

/** Menge in ganzen Zehnteln; null bei fehlender, ungültiger oder Null-Menge */
function zehntel(menge: number | null | undefined): number | null {
  if (menge === null || menge === undefined || !Number.isFinite(menge)) return null;
  const z = Math.round(menge * 10);
  return z > 0 ? z : null;
}

/**
 * Mengen je Art aus den Angaben des Kunden. Die Fensterreinigung fragt je Typ („fenster.normal“), die Arten tragen dieselben Schlüssel.
 * Die anderen Leistungen fragen auf der Foto-Seite genau eine Menge („wintergarten.flaeche“, „solar.module“, „dachrinne.laenge“): Sie gehört
 * zur ersten aktiven Art (eine Angabe zu einer ausgeblendeten Art zählt dafür nicht). Ist die erste Art eine Pauschale, steht sie einmal da.
 */
function mengenFuer(l: RechnerLeistung, angaben: Map<string, number | null>): Record<string, number> {
  const mengen: Record<string, number> = {};
  const aktiv = l.regeln.typen.filter((t) => t.aktiv);
  for (const typ of aktiv) {
    const z = zehntel(angaben.get(`${l.schluessel}.${typ.schluessel}`));
    if (z !== null) mengen[typ.schluessel] = z;
  }
  const erste = aktiv[0];
  if (Object.keys(mengen).length > 0 || !erste) return mengen;
  if (erste.einheit === "pauschale") return { [erste.schluessel]: 10 };
  const zuArt = new Set(l.regeln.typen.map((t) => `${l.schluessel}.${t.schluessel}`));
  for (const [schluessel, menge] of angaben) {
    if (!schluessel.startsWith(`${l.schluessel}.`) || zuArt.has(schluessel)) continue;
    const z = zehntel(menge);
    if (z !== null) mengen[erste.schluessel] = z;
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

const START_NAME: Record<BereichArt, string> = { geschoss: "Erdgeschoss", dach: "Dach", aussen: "Außenbereich", wintergarten: "Wintergarten" };

/** Erster Bereich einer Leistung nach ihrer Startart (Einstellungen); ein Geschoss ist das Erdgeschoss */
export function startBereich(startArt: BereichArt): { art: BereichArt; name: string; ebene: Ebene | null } {
  return { art: startArt, name: START_NAME[startArt], ebene: startArt === "geschoss" ? "eg" : null };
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
      const positionen = Object.entries(mengenFuer(l, nachSchluessel)).map(([art, mengeZehntel]) => ({ leistungId: l.id, art, mengeZehntel }));
      return { leistungId: l.id, ...startBereich(l.regeln.leistung.startArt), positionen };
    });
}
