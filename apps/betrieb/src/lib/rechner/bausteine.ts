import type { LeistungSchluessel } from "../katalog";
import type { RechnerLeistung } from "../vorbelegung";
import { einheitKurz, euroKurz } from "./ansicht";
import type { BereichArt } from "./typen";

export type Kachel = { schluessel: string; leistung: LeistungSchluessel; art: string; name: string; preisCent: number; einheit: string; favorit: boolean };
/**
 * Gruppe der Bausteine: je Leistung eine (mit ihrer ID, für „Leistung hinzufügen“, ihrer Hauptleistung und ihrem Startbereich aus den
 * aktuellen Einstellungen); „Favoriten“ hat keine Leistung
 */
export type BausteinGruppe = {
  gruppe: string;
  leistung: LeistungSchluessel | null;
  leistungId: string | null;
  hauptLeistungId: string | null;
  startArt: BereichArt | null;
  kacheln: Kachel[];
};

/** Eine Gruppe der Liste mit den Unterleistungen ihrer Leistung (im Entwurf je ein Zwischentitel unter der Hauptleistung) */
export type BausteinAbschnitt = BausteinGruppe & { unter: BausteinGruppe[] };

/** Preis einer Kachel: „8 € / Stück“, „7 € / m²“, „4,50 € / m“, „90 € pauschal“; für die Ansage mit „je“ statt „/“ */
export function kachelPreis(k: Pick<Kachel, "preisCent" | "einheit">, trenner: "/" | "je" = "/"): string {
  const euro = euroKurz(k.preisCent);
  if (k.einheit === "pauschale") return `${euro} pauschal`;
  const einheit = k.einheit === "stueck" ? "Stück" : k.einheit === "modul" ? "Modul" : einheitKurz(k.einheit);
  return `${euro} ${trenner} ${einheit}`;
}

/** Alle Kacheln einer Leistung, je aktive Art eine; Schlüssel „<leistung>:<art>“ (so stehen auch die Favoriten) */
function kachelnVon(l: RechnerLeistung, favoriten: string[]): Kachel[] {
  const schluessel = l.regeln.leistung.schluessel;
  return l.regeln.typen
    .filter((t) => t.aktiv)
    .map((t) => ({
      schluessel: `${schluessel}:${t.schluessel}`,
      leistung: schluessel,
      art: t.schluessel,
      name: t.name,
      preisCent: t.preisCent,
      einheit: t.einheit,
      favorit: favoriten.includes(`${schluessel}:${t.schluessel}`),
    }));
}

/** Gruppen ohne Kacheln fallen weg, außer einer Hauptleistung, deren Unterleistungen Kacheln haben: sie bleibt als Kopf stehen */
function mitInhalt(gruppen: BausteinGruppe[]): BausteinGruppe[] {
  // Nur eine echte Hauptleistung (selbst ohne Hauptleistung) bleibt als Kopf: eine Kette ergäbe sonst eine leere Gruppe
  const kopf = (g: BausteinGruppe) =>
    g.leistungId !== null && g.hauptLeistungId === null && gruppen.some((u) => u.hauptLeistungId === g.leistungId && u.kacheln.length > 0);
  return gruppen.filter((g) => g.kacheln.length > 0 || kopf(g));
}

/**
 * Bausteine je aktive Leistung, in der Reihenfolge der Leistungen; leere Gruppen fehlen. Flach, eine Gruppe je Leistung (so suchen
 * Antippen und Favoriten ihre Leistung); die Liste ordnet Unterleistungen mit `bausteinAbschnitte` unter ihre Hauptleistung. Sind
 * Favoriten gesetzt, steht davor die Gruppe „Favoriten“ (in der gespeicherten Reihenfolge); die Kacheln bleiben dabei auch in ihrer Leistung.
 */
export function bausteine(regeln: RechnerLeistung[], favoriten: string[]): BausteinGruppe[] {
  const gruppen = mitInhalt(
    regeln
      .filter((l) => l.aktiv)
      .map(
        (l): BausteinGruppe => ({
          gruppe: l.name,
          leistung: l.regeln.leistung.schluessel,
          leistungId: l.id,
          hauptLeistungId: l.hauptLeistungId,
          startArt: l.regeln.leistung.startArt,
          kacheln: kachelnVon(l, favoriten),
        }),
      ),
  );
  const alle = gruppen.flatMap((g) => g.kacheln);
  const favs = favoriten.map((f) => alle.find((k) => k.schluessel === f)).filter((k) => k !== undefined);
  const kopf: BausteinGruppe = { gruppe: "Favoriten", leistung: null, leistungId: null, hauptLeistungId: null, startArt: null, kacheln: favs };
  return favs.length > 0 ? [kopf, ...gruppen] : gruppen;
}

/**
 * Für die Liste: jede Unterleistung unter ihrer Hauptleistung (Zwischentitel wie im Entwurf), in der Reihenfolge der Einstellungen. Fehlt
 * die Hauptleistung (abgeschaltet) oder ist sie selbst Unterleistung, steht die Unterleistung für sich, wie im Angebot.
 */
export function bausteinAbschnitte(gruppen: BausteinGruppe[]): BausteinAbschnitt[] {
  const hauptDa = (g: BausteinGruppe) => g.hauptLeistungId !== null && gruppen.some((h) => h.leistungId === g.hauptLeistungId && h.hauptLeistungId === null);
  return gruppen
    .filter((g) => !hauptDa(g))
    .map((g) => ({ ...g, unter: g.leistungId === null ? [] : gruppen.filter((u) => hauptDa(u) && u.hauptLeistungId === g.leistungId) }));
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
 * ihre Kacheln; Favoriten passen auch über den Namen ihrer Leistung. Gruppen ohne Treffer fallen weg, außer einer Hauptleistung mit
 * Treffern in ihren Unterleistungen (Kopf ohne eigene Kacheln); leere Suche liefert alle.
 */
export function bausteineFiltern(gruppen: BausteinGruppe[], suche: string): BausteinGruppe[] {
  if (suche.trim() === "") return gruppen;
  const leistungName = new Map(gruppen.filter((g) => g.leistung !== null).map((g) => [g.leistung, g.gruppe]));
  return mitInhalt(
    gruppen.map((g) => {
      const name = (k: Kachel) => (g.leistung === null ? (leistungName.get(k.leistung) ?? "") : g.gruppe);
      return { ...g, kacheln: g.kacheln.filter((k) => passtSuche(k.name, suche) || passtSuche(name(k), suche)) };
    }),
  );
}
