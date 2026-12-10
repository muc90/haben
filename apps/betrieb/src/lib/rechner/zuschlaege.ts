/**
 * Zuschläge im Rechner: Marken der Zuschlagleiste, Anzeige einer Zuschlagszelle und was ein Klick, ein Ablegen oder ein Antippen
 * bewirkt. Rein, läuft im Browser; gespeichert wird über die Server Functions (die prüfen noch einmal).
 */
import { basispunkteZuProzent } from "../geld";
import type { Regeln } from "../kalkulation";
import { bereichKurz, euroKurz } from "./ansicht";
import { hoeheVon } from "./rechnen";
import type { Bereich, Hoehen, Position, Zelle, ZellenSchluessel, ZuschlagGruppe, ZuschlagRef } from "./typen";

/** Eine Marke der Zuschlagleiste; `ref` null = „Höhe von Hand“ */
export type Marke = { schluessel: string; gruppe: ZellenSchluessel; name: string; wert: string; ref: ZuschlagRef | null };

/** Was eine Bedienung bewirkt: nur eine Ansage (nichts gespeichert) oder eine Änderung mit ihrer Ansage */
export type Entscheidung =
  | { art: "ansage"; text: string }
  | { art: "positionZuschlag"; ref: ZuschlagRef; an: boolean; text: string }
  | { art: "positionAus"; gruppe: ZellenSchluessel; aus: boolean; text: string }
  | { art: "hoeheHand"; positionIds: string[]; an: boolean; text: string }
  | { art: "bereichZuschlag"; ref: ZuschlagRef; an: boolean; text: string };

const GRUPPEN: readonly ZuschlagGruppe[] = ["verschmutzung", "erschwernis", "erstreinigung"];
const istGruppe = (g: string): g is ZuschlagGruppe => (GRUPPEN as readonly string[]).includes(g);

type Zuschlag = Regeln["zuschlaege"][number];
const wertText = (z: Pick<Zuschlag, "art" | "wert">) =>
  z.art === "prozent"
    ? `+${basispunkteZuProzent(z.wert)} %`
    : z.art === "cent_je_einheit"
      ? `+${euroKurz(z.wert)} je Einheit`
      : `+${euroKurz(z.wert)} einmalig`;

export const zuschlagBekannt = (regeln: Regeln | undefined, ref: ZuschlagRef) =>
  regeln?.zuschlaege.some((z) => z.gruppe === ref.gruppe && z.name === ref.name) ?? false;

/**
 * Marken der Leiste: „Höhe von Hand“ (nur wenn ein Bereich ohne Höhe da ist), dann jeder Zuschlag der aktiven Leistungen nach Gruppe und
 * Name, einmal je Name. Der Wert steht dabei, wenn er bei allen Leistungen gleich ist, sonst „je Leistung“.
 */
export function zuschlagMarken(leistungen: readonly { aktiv: boolean; regeln: Regeln }[], bereiche: readonly Bereich[], hoehen: Hoehen): Marke[] {
  const werte = new Map<string, { gruppe: ZuschlagGruppe; name: string; werte: Set<string> }>();
  for (const l of leistungen.filter((x) => x.aktiv)) {
    for (const z of l.regeln.zuschlaege) {
      if (!istGruppe(z.gruppe)) continue;
      const schluessel = `${z.gruppe}:${z.name}`;
      const da = werte.get(schluessel) ?? { gruppe: z.gruppe, name: z.name, werte: new Set<string>() };
      da.werte.add(wertText(z));
      werte.set(schluessel, da);
    }
  }
  const marken = [...werte].map(
    ([schluessel, w]): Marke => ({
      schluessel,
      gruppe: w.gruppe,
      name: w.name,
      wert: w.werte.size === 1 ? ([...w.werte][0] ?? "") : "je Leistung",
      ref: { gruppe: w.gruppe, name: w.name },
    }),
  );
  marken.sort((a, b) => GRUPPEN.indexOf(a.gruppe as ZuschlagGruppe) - GRUPPEN.indexOf(b.gruppe as ZuschlagGruppe) || a.name.localeCompare(b.name, "de"));
  const ohneHoehe = bereiche.some((b) => hoeheVon(b, hoehen) === 0);
  const hand: Marke = { schluessel: "hoehe", gruppe: "hoehe", name: "Höhe von Hand", wert: `+${basispunkteZuProzent(hoehen.hand)} %`, ref: null };
  return ohneHoehe ? [hand, ...marken] : marken;
}

/**
 * Marken für den Streifen „Zuschläge“: nur die Zuschläge der Leistung `leistung` (Schlüssel; die des Ziel-Bereichs, sonst die der offenen
 * Position), jeder Name einmal, dazu „Höhe von Hand“ wie in `zuschlagMarken`. Ohne Leistung keine Marke.
 */
export function streifenMarken(
  leistungen: readonly { schluessel: string; aktiv: boolean; regeln: Regeln }[],
  leistung: string | null,
  bereiche: readonly Bereich[],
  hoehen: Hoehen,
): Marke[] {
  if (leistung === null) return [];
  const marken = zuschlagMarken(
    leistungen.filter((l) => l.schluessel === leistung),
    bereiche,
    hoehen,
  );
  // Derselbe Name in zwei Gruppen: nur die erste Marke
  return marken.filter((m, i) => marken.findIndex((x) => x.name === m.name) === i);
}

export type ZellenAnsicht = { art: "bereich" | "aus" | "eigen" | "strich" | "nichts"; text: string };

/** Text einer Zelle: Prozent, sonst Betrag */
export const zellenWert = (z: Zelle) => (z.prozent !== undefined ? `${basispunkteZuProzent(z.prozent)} %` : z.betragCent > 0 ? euroKurz(z.betragCent) : "");

/** Zelle einer Zuschlagsspalte nach dem Ergebnis des Servers */
export function zelleAnsicht(zelle: Zelle | undefined): ZellenAnsicht {
  if (!zelle || zelle.zustand === "leer") return { art: "strich", text: "–" };
  if (zelle.zustand === "nicht_moeglich") return { art: "nichts", text: "" };
  if (zelle.zustand === "aus") return { art: "aus", text: "aus" };
  return { art: zelle.zustand, text: zellenWert(zelle) };
}

/** Höhe gilt an der Position schon über den Bereich (Ebene oder Dach), solange sie dort nicht abgeschaltet ist */
const hoeheVomBereich = (p: Position, b: Bereich, hoehen: Hoehen) => hoeheVon(b, hoehen) > 0 && !p.aus.includes("hoehe");

/** Klick auf eine Zelle: Bereichszuschlag hier aus bzw. wieder an, eigenen Zuschlag oder Höhe von Hand entfernen */
export function zelleKlick(spalte: ZellenSchluessel, zelle: Zelle, p: Position, b: Bereich, name: string): Entscheidung | null {
  if (zelle.zustand === "bereich" || zelle.zustand === "aus") {
    const aus = zelle.zustand === "bereich";
    const was = spalte === "hoehe" ? "Höhe" : (b.zuschlaege.find((z) => z.gruppe === spalte)?.name ?? "Zuschlag");
    return { art: "positionAus", gruppe: spalte, aus, text: `${was} für ${name} ${aus ? "aus" : "an"}` };
  }
  if (zelle.zustand !== "eigen") return null;
  if (spalte === "hoehe") return { art: "hoeheHand", positionIds: [p.id], an: false, text: `Höhe von Hand an ${name} entfernt` };
  const ref = p.zuschlaege.find((z) => z.gruppe === spalte);
  return ref ? { art: "positionZuschlag", ref, an: false, text: `${ref.name} von ${name} entfernt` } : null;
}

/** Gezogene Marke auf eine Position */
export function anPosition(m: Marke, p: Position, b: Bereich, regeln: Regeln | undefined, name: string, leistungName: string, hoehen: Hoehen): Entscheidung {
  const wo = `${name} (${bereichKurz(b)})`;
  if (m.ref === null) {
    if (hoeheVomBereich(p, b, hoehen)) return { art: "ansage", text: `Höhe kommt schon aus ${b.name}` };
    return p.hoeheHand
      ? { art: "hoeheHand", positionIds: [p.id], an: false, text: `Höhe von Hand an ${wo} entfernt` }
      : { art: "hoeheHand", positionIds: [p.id], an: true, text: `Höhe von Hand an ${wo} angehängt` };
  }
  const ref = m.ref;
  if (!zuschlagBekannt(regeln, ref)) return { art: "ansage", text: `„${ref.name}“ gibt es bei ${leistungName} nicht` };
  const eigen = p.zuschlaege.find((z) => z.gruppe === ref.gruppe);
  if (eigen?.name === ref.name) return { art: "positionZuschlag", ref, an: false, text: `${ref.name} von ${wo} entfernt` };
  const vomBereich = b.zuschlaege.find((z) => z.gruppe === ref.gruppe);
  if (!eigen && vomBereich?.name === ref.name) {
    if (!p.aus.includes(ref.gruppe)) return { art: "ansage", text: `${ref.name} gilt schon für ${b.name}` };
    return { art: "positionAus", gruppe: ref.gruppe, aus: false, text: `${ref.name} an ${wo} wieder an` };
  }
  return { art: "positionZuschlag", ref, an: true, text: `${ref.name} an ${wo} angehängt` };
}

/** Gezogene oder angetippte Marke auf einen Bereichskopf; „Höhe von Hand“ geht an jede Position des Bereichs */
export function anBereich(m: Marke, b: Bereich, positionen: readonly Position[], hoehen: Hoehen): Entscheidung {
  if (m.ref === null) {
    if (hoeheVon(b, hoehen) > 0) return { art: "ansage", text: `Höhe kommt schon aus ${b.name}` };
    if (positionen.length === 0) return { art: "ansage", text: `Noch keine Positionen in ${b.name}` };
    const ohne = positionen.filter((p) => !p.hoeheHand);
    return ohne.length === 0
      ? { art: "hoeheHand", positionIds: positionen.map((p) => p.id), an: false, text: `Höhe von Hand in ${b.name} entfernt` }
      : { art: "hoeheHand", positionIds: ohne.map((p) => p.id), an: true, text: `Höhe von Hand an alle Positionen in ${b.name} angehängt` };
  }
  const ref = m.ref;
  if (b.zuschlaege.some((z) => z.gruppe === ref.gruppe && z.name === ref.name)) {
    return { art: "bereichZuschlag", ref, an: false, text: `${ref.name} von ${b.name} entfernt` };
  }
  const n = positionen.length;
  return { art: "bereichZuschlag", ref, an: true, text: `${ref.name} an ${b.name} angehängt, gilt für ${n === 1 ? "1 Position" : `${n} Positionen`}` };
}
