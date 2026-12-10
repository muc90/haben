/** Was der Rechner am Bildschirm zeigt und wohin er etwas legt: Spalten, Ziel, Verschieben, neue Bereiche, Texte. Rein, läuft im Browser. */
import { basispunkteZuProzent } from "../geld";
import { EBENEN, type Ebene, type KundenLeistung, type LeistungSchluessel } from "../katalog";
import type { Regeln } from "../kalkulation";
import { hoeheVon, rechnenLeistung } from "./rechnen";
import type { Bereich, BereichArt, Hoehen, Position, PositionErgebnis, ZellenSchluessel } from "./typen";

const SPALTEN: readonly ZellenSchluessel[] = ["hoehe", "verschmutzung", "erschwernis", "erstreinigung"];

/** Kurzköpfe der Zuschlagsspalten; der volle Name steht im title */
export const SPALTEN_KOPF: Record<ZellenSchluessel, { kurz: string; name: string }> = {
  hoehe: { kurz: "HÖ", name: "Höhe" },
  verschmutzung: { kurz: "VS", name: "Verschmutzung" },
  erschwernis: { kurz: "EW", name: "Erschwernis" },
  erstreinigung: { kurz: "ER", name: "Erstreinigung" },
};

/**
 * Zuschlagsspalten in Verwendung (alle Bereiche zeigen dieselben): Höhe, sobald ein Bereich eine Höhe hat oder eine Position Höhe von
 * Hand; eine Gruppe, sobald sie an einem Bereich oder einer Position hängt. Mit `leistung` zählen nur Bereiche und Positionen dieser
 * Leistung (Rechner in der Position).
 */
export function zuschlagSpalten(alleBereiche: Bereich[], allePositionen: Position[], hoehen: Hoehen, leistung?: LeistungSchluessel): ZellenSchluessel[] {
  const bereiche = leistung ? alleBereiche.filter((b) => b.leistung === leistung) : alleBereiche;
  const positionen = leistung ? allePositionen.filter((p) => p.leistung === leistung) : allePositionen;
  const da = new Set<ZellenSchluessel>();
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
 * eine Zuschlag-Marke an einer Position oder am Kopf eines Bereichs (`kopf`), nicht auf der freien Fläche darunter. Ein Baustein auf
 * einem Bereich einer anderen Leistung (`leistung` des Bereichs) wird angenommen, aber nur leise markiert (`u:`): er geht wie beim
 * Antippen in einen Bereich seiner eigenen Leistung (`bausteinEinsetzen`).
 */
export function ablage(ziehen: Ziehen, ort: { bereichId: string; positionId: string | null; kopf?: boolean; leistung?: string }): Ablage | null {
  if (!ziehen) return null;
  if (ziehen.art === "baustein") {
    const fremd = ort.leistung !== undefined && ort.leistung !== ziehen.leistung;
    return { markiert: `${fremd ? "u" : "b"}:${ort.bereichId}`, aktion: { art: "einfuegen", bereichId: ort.bereichId } };
  }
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

/** Rechner in der Position (Entwurf `rechnerHtml`): Griff, Menge, je Zuschlagsspalte 44 px, Preis, Betrag, ⋮ und 4 px Abstand dazwischen */
const RECHNER_FEST = { griff: 14, menge: 98, spalte: 44, preis: 58, betrag: 70, menue: 24, abstand: 4, art: 140 };

/**
 * Spaltenvorlage des Rechners in der Position (Entwurf: Art mindestens 140 px, Zuschlagsspalten 44 px). Passt die Art bei `breite`
 * nicht daneben, steht sie darüber (zweizeilig); dann wächst die Spalte Preis, damit die Beträge rechts bleiben. Ungemessen (0): einzeilig.
 */
export function rechnerRaster(spalten: number, breite: number): { zweizeilig: boolean; vorlage: string } {
  const f = RECHNER_FEST;
  const fest = f.griff + f.menge + f.spalte * spalten + f.preis + f.betrag + f.menue + f.abstand * (5 + spalten);
  const zuschlaege = Array.from({ length: spalten }, () => `${f.spalte}px`);
  const zweizeilig = breite > 0 && breite - fest < f.art;
  const vorlage = zweizeilig
    ? [`${f.griff}px`, `${f.menge}px`, ...zuschlaege, `minmax(${f.preis}px,1fr)`, `${f.betrag}px`, `${f.menue}px`]
    : [`${f.griff}px`, `minmax(${f.art}px,1fr)`, `${f.menge}px`, ...zuschlaege, `${f.preis}px`, `${f.betrag}px`, `${f.menue}px`];
  return { zweizeilig, vorlage: vorlage.join(" ") };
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

const KURZ: Record<string, string> = { stueck: "Stk", m2: "m²", modul: "Mod.", meter: "m", pauschale: "Psch." };
const LANG: Record<string, string> = { stueck: "Stück", m2: "m²", modul: "Module", meter: "Meter", pauschale: "Pauschalen" };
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

/**
 * Was beim Öffnen der Seite offen ist: Gibt es noch keine Position mit Menge, die erste Leistung ohne Menge (angefragt, noch keine
 * Menge) in der Reihenfolge des Angebots, ihr erster Bereich ist Ziel der Bausteine; sonst nichts
 */
export function startOffen(s: {
  eintraege: readonly ({ art: "leistung"; kalkulationId: string } | { art: "zeile"; zeileId: string })[];
  kalkulationen: readonly { id: string; leistungSchluessel: string; leer: boolean }[];
  bereiche: readonly Pick<Bereich, "id" | "leistung" | "reihenfolge">[];
  positionen: readonly Pick<Position, "id" | "mengeZehntel">[];
}): { kalkulationId: string; bereichId: string | null } | null {
  if (hatMenge(s.positionen, new Map())) return null;
  for (const e of s.eintraege) {
    const k = e.art === "leistung" ? s.kalkulationen.find((x) => x.id === e.kalkulationId) : undefined;
    if (!k?.leer) continue;
    const bereich = nachReihe(s.bereiche.filter((b) => b.leistung === k.leistungSchluessel))[0];
    return { kalkulationId: k.id, bereichId: bereich?.id ?? null };
  }
  return null;
}

const GESCHOSSE = [...EBENEN.filter((e) => e.schluessel !== "ug").map((e) => e.name), "Keller", "Garage", "Wintergarten"];

/** Vorschläge für den Namen eines neuen Bereichs der fünf festen Leistungen (Entwurf Phase 6); sie behalten ihre eigenen Listen */
const VORSCHLAEGE_FEST: Record<KundenLeistung, readonly string[]> = {
  fenster: GESCHOSSE,
  solar: ["Süddach", "Norddach", "Ostdach", "Westdach", "Garage", "Carport"],
  dachrinne: ["Nordseite", "Südseite", "Ostseite", "Westseite", "Garage"],
  wintergarten: ["Wintergarten", "Terrassendach", "Vordach"],
  stein: ["Hof", "Einfahrt", "Terrasse", "Weg ums Haus", "Treppe", "Garagenzufahrt"],
};

/** Vorschläge für selbst angelegte Leistungen je Startbereich: passende Namen, ohne dass der Inhaber sie pflegen muss */
const VORSCHLAEGE_JE_START: Record<BereichArt, readonly string[]> = {
  geschoss: GESCHOSSE,
  dach: ["Süddach", "Norddach", "Ostdach", "Westdach", "Garage", "Carport"],
  aussen: ["Hof", "Einfahrt", "Terrasse", "Weg ums Haus", "Treppe", "Garagenzufahrt"],
  wintergarten: ["Wintergarten", "Terrassendach", "Vordach"],
};

/** Namensvorschläge für „+ Bereich“ ohne die schon vergebenen Namen: die eigene Liste einer festen Leistung, sonst die ihres Startbereichs */
export function bereichVorschlaege(leistung: LeistungSchluessel, startArt: BereichArt, vorhanden: string[]): string[] {
  const liste = Object.hasOwn(VORSCHLAEGE_FEST, leistung) ? VORSCHLAEGE_FEST[leistung as KundenLeistung] : VORSCHLAEGE_JE_START[startArt];
  return liste.filter((n) => !vorhanden.includes(n));
}

/** Auswahl „Ebene (Höhe)“ im Menü eines Bereichs: Geschosse, Dach, Boden, Wintergarten */
export const EBENEN_WAHL: { schluessel: string; kurz: string; art: BereichArt; ebene: Ebene | null }[] = [
  ...EBENEN.map((e) => ({ schluessel: e.schluessel, kurz: e.kurz, art: "geschoss" as const, ebene: e.schluessel })),
  { schluessel: "dach", kurz: "Dach", art: "dach", ebene: null },
  { schluessel: "boden", kurz: "Boden", art: "aussen", ebene: null },
  { schluessel: "wintergarten", kurz: "Wintergarten", art: "wintergarten", ebene: null },
];

/** Der gewählte Eintrag aus `EBENEN_WAHL` für einen Bereich; ein Geschoss ohne Ebene („Garage“) hat keinen */
export function ebeneWahlVon(b: Pick<Bereich, "art" | "ebene">): string | null {
  return EBENEN_WAHL.find((e) => e.art === b.art && (e.art !== "geschoss" || e.ebene === b.ebene))?.schluessel ?? null;
}
