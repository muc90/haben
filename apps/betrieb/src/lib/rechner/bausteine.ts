import type { LeistungSchluessel } from "../katalog";
import type { RechnerLeistung } from "../vorbelegung";

export type Kachel = { schluessel: string; leistung: LeistungSchluessel; art: string; name: string; preisCent: number; einheit: string; favorit: boolean };
export type KachelGruppe = { gruppe: string; kacheln: Kachel[] };

const GRUPPEN = ["Fenster und Türen", "Glasflächen", "Dach", "Außenflächen", "Wintergarten", "Weitere"] as const;
const MENGE_NAME: Record<string, string> = { solar: "Solarmodule", dachrinne: "Dachrinne", stein: "Stein", wintergarten: "Wintergarten" };
const MENGE_GRUPPE: Record<string, string> = { solar: "Dach", dachrinne: "Dach", stein: "Außenflächen", wintergarten: "Wintergarten" };

/** Alle Kacheln einer Leistung ohne Favoritenordnung; Schlüssel „<leistung>.<art>“ (so stehen auch die Favoriten) */
function kachelnVon(l: RechnerLeistung): { gruppe: string; kachel: Omit<Kachel, "favorit"> }[] {
  const { leistung, typen } = l.regeln;
  const schluessel = leistung.schluessel;
  if (leistung.eingabeEinheit === "typen") {
    return typen
      .filter((t) => t.aktiv)
      .map((t) => ({
        gruppe: t.einheit === "m2" ? "Glasflächen" : t.schluessel === "dach" ? "Dach" : "Fenster und Türen",
        kachel: {
          schluessel: `${schluessel}.${t.schluessel}`,
          leistung: schluessel,
          art: t.schluessel,
          name: t.name,
          preisCent: t.preisCent,
          einheit: t.einheit,
        },
      }));
  }
  const pauschale = leistung.eingabeEinheit === "pauschale";
  return [
    {
      gruppe: pauschale ? "Weitere" : (MENGE_GRUPPE[schluessel] ?? "Weitere"),
      kachel: {
        schluessel: `${schluessel}.menge`,
        leistung: schluessel,
        art: "menge",
        name: pauschale ? "Pauschale" : (MENGE_NAME[schluessel] ?? l.name),
        preisCent: leistung.grundpreisCent,
        einheit: leistung.eingabeEinheit,
      },
    },
  ];
}

/** Bausteine nach Gruppen; Favoriten stehen nur in der ersten Gruppe „Favoriten“, leere Gruppen fehlen */
export function bausteine(regeln: RechnerLeistung[], favoriten: string[]): KachelGruppe[] {
  const alle = regeln.filter((l) => l.aktiv).flatMap(kachelnVon);
  const gruppen: KachelGruppe[] = [];
  const favs = favoriten.map((f) => alle.find((a) => a.kachel.schluessel === f)).filter((a) => a !== undefined);
  if (favs.length > 0) gruppen.push({ gruppe: "Favoriten", kacheln: favs.map((a) => ({ ...a.kachel, favorit: true })) });
  for (const gruppe of GRUPPEN) {
    const kacheln = alle.filter((a) => a.gruppe === gruppe && !favoriten.includes(a.kachel.schluessel)).map((a) => ({ ...a.kachel, favorit: false }));
    if (kacheln.length > 0) gruppen.push({ gruppe, kacheln });
  }
  return gruppen;
}
