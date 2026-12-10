import type { LeistungSchluessel } from "../katalog";
import type { RechnerLeistung } from "../vorbelegung";

export type Kachel = { schluessel: string; leistung: LeistungSchluessel; art: string; name: string; preisCent: number; einheit: string; favorit: boolean };
/** Gruppe der Bausteine: je Leistung eine (mit ihrer ID, für „Leistung hinzufügen“); „Favoriten“ hat keine Leistung */
export type BausteinGruppe = { gruppe: string; leistung: LeistungSchluessel | null; leistungId: string | null; kacheln: Kachel[] };

const MENGE_NAME: Record<string, string> = { solar: "Solarmodule", dachrinne: "Dachrinne", stein: "Stein", wintergarten: "Wintergarten" };

/** Alle Kacheln einer Leistung; Schlüssel „<leistung>:<art>“ (so stehen auch die Favoriten) */
function kachelnVon(l: RechnerLeistung, favoriten: string[]): Kachel[] {
  const { leistung, typen } = l.regeln;
  const schluessel = leistung.schluessel;
  const favorit = (art: string) => favoriten.includes(`${schluessel}:${art}`);
  if (leistung.eingabeEinheit === "typen") {
    return typen
      .filter((t) => t.aktiv)
      .map((t) => ({
        schluessel: `${schluessel}:${t.schluessel}`,
        leistung: schluessel,
        art: t.schluessel,
        name: t.name,
        preisCent: t.preisCent,
        einheit: t.einheit,
        favorit: favorit(t.schluessel),
      }));
  }
  const pauschale = leistung.eingabeEinheit === "pauschale";
  return [
    {
      schluessel: `${schluessel}:menge`,
      leistung: schluessel,
      art: "menge",
      name: pauschale ? "Pauschale" : (MENGE_NAME[schluessel] ?? l.name),
      preisCent: leistung.grundpreisCent,
      einheit: leistung.eingabeEinheit,
      favorit: favorit("menge"),
    },
  ];
}

/**
 * Bausteine je aktive Leistung, in der Reihenfolge der Leistungen; leere Gruppen fehlen. Sind Favoriten gesetzt, steht davor die Gruppe
 * „Favoriten“ (in der gespeicherten Reihenfolge); die Kacheln bleiben dabei auch in ihrer Leistung.
 */
export function bausteine(regeln: RechnerLeistung[], favoriten: string[]): BausteinGruppe[] {
  const gruppen = regeln
    .filter((l) => l.aktiv)
    .map((l): BausteinGruppe => ({ gruppe: l.name, leistung: l.regeln.leistung.schluessel, leistungId: l.id, kacheln: kachelnVon(l, favoriten) }))
    .filter((g) => g.kacheln.length > 0);
  const alle = gruppen.flatMap((g) => g.kacheln);
  const favs = favoriten.map((f) => alle.find((k) => k.schluessel === f)).filter((k) => k !== undefined);
  return favs.length > 0 ? [{ gruppe: "Favoriten", leistung: null, leistungId: null, kacheln: favs }, ...gruppen] : gruppen;
}

/** Für die Suche: klein, ä/ö/ü wie a/o/u (auch als ae/oe/ue geschrieben), ß wie ss */
function normal(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/ß/g, "ss")
    .replace(/([aou])e/g, "$1");
}

/** Passt `text` zur Suche (leere Suche passt immer)? Für die festen Kacheln unter „Sonstiges“ */
export function passtSuche(text: string, suche: string): boolean {
  const s = normal(suche.trim());
  return s === "" || normal(text).includes(s);
}

/**
 * Suche in den Bausteinen: Name der Art oder der Leistung, ohne Groß/Klein und ohne Umlaut-Unterschied. Passt die Leistung, bleiben alle
 * ihre Kacheln; Favoriten passen auch über den Namen ihrer Leistung. Gruppen ohne Treffer fallen weg; leere Suche liefert alle.
 */
export function bausteineFiltern(gruppen: BausteinGruppe[], suche: string): BausteinGruppe[] {
  if (suche.trim() === "") return gruppen;
  const leistungName = new Map(gruppen.filter((g) => g.leistung !== null).map((g) => [g.leistung, g.gruppe]));
  return gruppen
    .map((g) => {
      const name = (k: Kachel) => (g.leistung === null ? (leistungName.get(k.leistung) ?? "") : g.gruppe);
      return { ...g, kacheln: g.kacheln.filter((k) => passtSuche(k.name, suche) || passtSuche(name(k), suche)) };
    })
    .filter((g) => g.kacheln.length > 0);
}
