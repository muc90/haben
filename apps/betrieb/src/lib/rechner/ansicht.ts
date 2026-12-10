/** Was der Rechner am Bildschirm zeigt und wohin er etwas legt: Spalten, Ziel, Verschieben, neue Bereiche, Texte. Rein, läuft im Browser. */
import { basispunkteZuProzent } from "../geld";
import { EBENEN, type Ebene, type LeistungSchluessel } from "../katalog";
import type { Regeln } from "../kalkulation";
import { hoeheVon, rechnenLeistung } from "./rechnen";
import type { Bereich, BereichArt, Hoehen, Position, PositionErgebnis, ZellenSchluessel } from "./typen";

const SPALTEN: readonly ZellenSchluessel[] = ["hoehe", "verschmutzung", "erschwernis", "erstreinigung"];

/** Kurzköpfe der Zuschlagsspalten; der volle Name steht im title */
export const SPALTEN_KOPF: Record<ZellenSchluessel, { kurz: string; name: string }> = {
  hoehe: { kurz: "Höhe", name: "Höhe" },
  verschmutzung: { kurz: "Schm.", name: "Verschmutzung" },
  erschwernis: { kurz: "Ersch.", name: "Erschwernis" },
  erstreinigung: { kurz: "Erst", name: "Erstreinigung" },
};

/**
 * Zuschlagsspalten in Verwendung (alle Bereiche zeigen dieselben): Höhe, sobald ein Bereich eine Höhe hat oder eine Position Höhe von
 * Hand; eine Gruppe, sobald sie an einem Bereich oder einer Position hängt; dazu die gerade scharfe Gruppe.
 */
export function zuschlagSpalten(bereiche: Bereich[], positionen: Position[], hoehen: Hoehen, scharf: ZellenSchluessel | null = null): ZellenSchluessel[] {
  const da = new Set<ZellenSchluessel>(scharf ? [scharf] : []);
  if (bereiche.some((b) => hoeheVon(b, hoehen) > 0) || positionen.some((p) => p.hoeheHand)) da.add("hoehe");
  for (const z of [...bereiche.flatMap((b) => b.zuschlaege), ...positionen.flatMap((p) => p.zuschlaege)]) da.add(z.gruppe);
  return SPALTEN.filter((s) => da.has(s));
}

const nachReihe = <T extends { reihenfolge: number }>(xs: readonly T[]) => [...xs].sort((a, b) => a.reihenfolge - b.reihenfolge);

/** Ziel für Bausteine: der gewählte Bereich, solange es ihn gibt, sonst der erste */
export function zielBereich(bereiche: Bereich[], gewaehlt: string | null): string | null {
  if (gewaehlt && bereiche.some((b) => b.id === gewaehlt)) return gewaehlt;
  return nachReihe(bereiche)[0]?.id ?? null;
}

export type PositionZiel = { bereichId: string; vorPositionId?: string | null; mengeZehntel?: number };

/**
 * Stand nach dem Verschieben einer ganzen Position (vor `vorPositionId`, sonst ans Ende), wie es der Server speichert: beide Bereiche
 * neu nummeriert; in einem anderen Bereich gelten dessen Zuschläge, `aus` wird geleert. Für die sofortige Anzeige beim Ziehen.
 */
export function positionenVerschieben<P extends Position>(positionen: readonly P[], id: string, ziel: PositionZiel): P[] {
  const p = positionen.find((x) => x.id === id);
  if (!p || ziel.vorPositionId === id) return [...positionen];
  const neu = { ...p, bereichId: ziel.bereichId, aus: ziel.bereichId === p.bereichId ? p.aus : [] };
  const ohne = positionen.filter((x) => x.id !== id);
  const imZiel = nachReihe(ohne.filter((x) => x.bereichId === ziel.bereichId));
  const stelle = ziel.vorPositionId ? imZiel.findIndex((x) => x.id === ziel.vorPositionId) : -1;
  imZiel.splice(stelle < 0 ? imZiel.length : stelle, 0, neu);
  const reihe = new Map(imZiel.map((x, i) => [x.id, i]));
  const imQuelle = nachReihe(ohne.filter((x) => x.bereichId === p.bereichId && p.bereichId !== ziel.bereichId));
  for (const [i, x] of imQuelle.entries()) reihe.set(x.id, i);
  return [...ohne, neu].map((x) => (reihe.has(x.id) ? { ...(x.id === id ? neu : x), reihenfolge: reihe.get(x.id) ?? 0 } : x));
}

/** „Nach oben“ (-1) bzw. „Nach unten“ (1) im eigenen Bereich als Ziel für das Verschieben; am Rand null */
export function reiheZiel(positionen: readonly Position[], id: string, richtung: -1 | 1): { bereichId: string; vorPositionId: string | null } | null {
  const p = positionen.find((x) => x.id === id);
  if (!p) return null;
  const liste = nachReihe(positionen.filter((x) => x.bereichId === p.bereichId));
  const i = liste.findIndex((x) => x.id === id);
  if (richtung === -1) {
    const vorher = liste[i - 1];
    return vorher ? { bereichId: p.bereichId, vorPositionId: vorher.id } : null;
  }
  if (i >= liste.length - 1) return null;
  return { bereichId: p.bereichId, vorPositionId: liste[i + 2]?.id ?? null };
}

export type Ziehen =
  | { art: "baustein"; leistung: LeistungSchluessel; artSchluessel: string }
  | { art: "position"; id: string }
  | { art: "zuschlag"; schluessel: string }
  | null;
export type Ablage = {
  markiert: string;
  aktion:
    | { art: "einfuegen"; bereichId: string }
    | { art: "verschieben"; ziel: { bereichId: string; vorPositionId: string | null } }
    | { art: "zuschlag"; bereichId: string; positionId: string | null };
};

/**
 * Wo etwas landet: ein Baustein im Bereich; eine Position vor der Position darunter oder am Ende des Bereichs; auf sich selbst nirgends;
 * eine Zuschlag-Marke an einer Position oder am Kopf eines Bereichs (`kopf`), nicht auf der freien Fläche darunter.
 */
export function ablage(ziehen: Ziehen, ort: { bereichId: string; positionId: string | null; kopf?: boolean }): Ablage | null {
  if (!ziehen) return null;
  if (ziehen.art === "baustein") return { markiert: `b:${ort.bereichId}`, aktion: { art: "einfuegen", bereichId: ort.bereichId } };
  if (ziehen.art === "zuschlag") {
    if (ort.positionId) return { markiert: `p:${ort.positionId}`, aktion: { art: "zuschlag", bereichId: ort.bereichId, positionId: ort.positionId } };
    return ort.kopf ? { markiert: `b:${ort.bereichId}`, aktion: { art: "zuschlag", bereichId: ort.bereichId, positionId: null } } : null;
  }
  if (ort.positionId === ziehen.id) return null;
  return {
    markiert: ort.positionId ? `p:${ort.positionId}` : `b:${ort.bereichId}`,
    aktion: { art: "verschieben", ziel: { bereichId: ort.bereichId, vorPositionId: ort.positionId } },
  };
}

export type NeuerBereich = { art: BereichArt; name: string; ebene: Ebene | null; stelle: number; hinweis?: string };

/** „+ Geschoss“: die Ebene über dem höchsten Geschoss (bis Dachgeschoss), Name = Name der Ebene, direkt hinter dem letzten Geschoss */
export function naechstesGeschoss(bereiche: Bereich[]): NeuerBereich {
  const sortiert = nachReihe(bereiche);
  const index = (e: Ebene | null) => EBENEN.findIndex((x) => x.schluessel === e);
  const hoechste = Math.max(-1, ...sortiert.filter((b) => b.art === "geschoss").map((b) => index(b.ebene)));
  const ebene = hoechste < 0 ? EBENEN[1] : EBENEN[Math.min(hoechste + 1, EBENEN.length - 1)];
  const letztes = sortiert.map((b) => b.art).lastIndexOf("geschoss");
  return { art: "geschoss", name: ebene?.name ?? "Erdgeschoss", ebene: ebene?.schluessel ?? "eg", stelle: letztes + 1 };
}

/** „+ Bereich“: Dach, Außenflächen und Wintergarten hinten, Keller vorn; nur, was es noch nicht gibt */
export function weitereBereiche(bereiche: Bereich[]): NeuerBereich[] {
  const ende = bereiche.length;
  const alle: (NeuerBereich & { da: boolean })[] = [
    { art: "dach", name: "Dach", ebene: null, stelle: ende, hinweis: "Solar, Dachrinne", da: bereiche.some((b) => b.art === "dach") },
    { art: "aussen", name: "Außenflächen", ebene: null, stelle: ende, hinweis: "Stein", da: bereiche.some((b) => b.art === "aussen") },
    { art: "wintergarten", name: "Wintergarten", ebene: null, stelle: ende, hinweis: "Glasflächen", da: bereiche.some((b) => b.art === "wintergarten") },
    { art: "geschoss", name: "Keller", ebene: "ug", stelle: 0, da: bereiche.some((b) => b.art === "geschoss" && b.ebene === "ug") },
  ];
  return alle.filter((b) => !b.da).map(({ da: _da, ...b }) => b);
}

/** Feste Breite einer Zeile ohne den Namen: Griff, Menge, Zuschlagsspalten, Preis, Betrag, ⋯ und die Abstände (Entwurf) */
const festeBreite = (spalten: number) => 262 + 44 * spalten + 3 * (7 + spalten) + 22;

/** Passt der Name (mindestens 130 px) nicht mehr neben die Zahlen, steht er darüber; die Zahlen bleiben in ihren Spalten */
export function istZweizeilig(breite: number, spalten: number): boolean {
  return breite - festeBreite(spalten) < 130;
}

export function spaltenVorlage(spalten: number, zweizeilig: boolean): string {
  return ["14px", ...(zweizeilig ? [] : ["minmax(0,180px)"]), "102px", ...Array.from({ length: spalten }, () => "44px"), "58px 64px 24px minmax(0,1fr)"].join(
    " ",
  );
}

/**
 * Ergebnis je Position für die Anzeige: der Stand des Servers; Positionen mit noch nicht gespeicherter Menge rechnet der Browser mit
 * demselben Rechenkern und den aktuellen Regeln, bis der Server antwortet.
 */
export function ergebnisseMitEntwurf(p: {
  bereiche: Bereich[];
  positionen: Position[];
  server: ReadonlyMap<string, PositionErgebnis>;
  regeln: Partial<Record<LeistungSchluessel, Regeln>>;
  hoehen: Hoehen;
  mengen: ReadonlyMap<string, number>;
}): Map<string, PositionErgebnis> {
  const ergebnisse = new Map(p.server);
  if (p.mengen.size === 0) return ergebnisse;
  const positionen = p.positionen.map((x) => (p.mengen.has(x.id) ? { ...x, mengeZehntel: p.mengen.get(x.id) ?? x.mengeZehntel } : x));
  const leistungen = new Set(positionen.filter((x) => p.mengen.has(x.id)).map((x) => x.leistung));
  for (const l of leistungen) {
    const regeln = p.regeln[l];
    if (!regeln) continue;
    for (const e of rechnenLeistung(regeln, p.bereiche, positionen, p.hoehen).positionen) {
      if (p.mengen.has(e.positionId)) ergebnisse.set(e.positionId, e);
    }
  }
  return ergebnisse;
}

/** Kurzform eines Bereichs in Texten: „1. OG“ für das unbenannte Geschoss, sonst der Name */
export function bereichKurz(b: Pick<Bereich, "name" | "ebene">): string {
  const ebene = b.ebene ? EBENEN.find((e) => e.schluessel === b.ebene) : undefined;
  return ebene && ebene.name === b.name ? ebene.kurz : b.name;
}

/** Marke der Bereichshöhe: „Höhe 1. OG +20 %“, „Höhe Dach +30 %“; ohne Höhe null */
export function hoeheText(b: Bereich, hoehen: Hoehen): string | null {
  const bp = hoeheVon(b, hoehen);
  if (bp <= 0) return null;
  const wo = b.art === "dach" ? "Dach" : (EBENEN.find((e) => e.schluessel === b.ebene)?.kurz ?? b.name);
  return `Höhe ${wo} +${basispunkteZuProzent(bp)} %`;
}

const KURZ: Record<string, string> = { stueck: "Stk", m2: "m²", modul: "Mod.", meter: "m", pauschale: "pausch." };
const LANG: Record<string, string> = { stueck: "Stück", m2: "m²", modul: "Module", meter: "Meter", pauschale: "pauschal" };
export const einheitKurz = (einheit: string) => KURZ[einheit] ?? einheit;
export const einheitLang = (einheit: string) => LANG[einheit] ?? einheit;

const GANZ = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });
const MIT_CENT = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** „8 €“, „12,50 €“ für Kacheln und Listen */
export const euroKurz = (cent: number) => `${(cent % 100 === 0 ? GANZ : MIT_CENT).format(cent / 100)} €`;

/** „Vom Kunden: alles steht im Erdgeschoss …“: nur im unveränderten Entwurf, wenn der erste Bereich Positionen hat, bis „Passt so“ */
export function vorbelegungHinweis(
  angebot: { status: string; erstelltAm: Date | string; geaendertAm: Date | string },
  bereiche: Bereich[],
  positionen: Position[],
  weggeklickt: boolean,
): boolean {
  if (weggeklickt || angebot.status !== "entwurf") return false;
  if (new Date(angebot.geaendertAm).getTime() !== new Date(angebot.erstelltAm).getTime()) return false;
  const erster = nachReihe(bereiche)[0];
  return erster !== undefined && positionen.some((p) => p.bereichId === erster.id);
}

/** „Weiter zu Kunde und Angebot“ erst mit einer Position mit Menge (sonst wäre jede Leistung leer und das Angebot ohne Zeile); getippte Mengen zählen */
export function hatMenge(positionen: readonly Pick<Position, "id" | "mengeZehntel">[], mengen: ReadonlyMap<string, number>): boolean {
  return positionen.some((p) => (mengen.get(p.id) ?? p.mengeZehntel) > 0);
}

/** Vorschläge für den Namen eines neuen Bereichs je Leistung (Entwurf Phase 6) */
const VORSCHLAEGE: Record<LeistungSchluessel, readonly string[]> = {
  fenster: [...EBENEN.filter((e) => e.schluessel !== "ug").map((e) => e.name), "Keller", "Garage", "Wintergarten"],
  solar: ["Süddach", "Norddach", "Ostdach", "Westdach", "Garage", "Carport"],
  dachrinne: ["Nordseite", "Südseite", "Ostseite", "Westseite", "Garage"],
  wintergarten: ["Wintergarten", "Terrassendach", "Vordach"],
  stein: ["Hof", "Einfahrt", "Terrasse", "Weg ums Haus", "Treppe", "Garagenzufahrt"],
};

/** Namensvorschläge für „+ Bereich“ einer Leistung ohne die schon vergebenen Namen */
export function bereichVorschlaege(leistung: LeistungSchluessel, vorhanden: string[]): string[] {
  return (VORSCHLAEGE[leistung] ?? []).filter((n) => !vorhanden.includes(n));
}

/** Auswahl der Bereiche in „+ Bereich“ am Angebotsblatt: Geschosse, Dach, Boden, Wintergarten */
export const EBENEN_WAHL: { schluessel: string; kurz: string; art: BereichArt; ebene: Ebene | null }[] = [
  ...EBENEN.map((e) => ({ schluessel: e.schluessel, kurz: e.kurz, art: "geschoss" as const, ebene: e.schluessel })),
  { schluessel: "dach", kurz: "Dach", art: "dach", ebene: null },
  { schluessel: "boden", kurz: "Boden", art: "aussen", ebene: null },
  { schluessel: "wintergarten", kurz: "Wintergarten", art: "wintergarten", ebene: null },
];
