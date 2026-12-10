import { EBENEN } from "../katalog";
import { mengeText, type Regeln } from "../kalkulation";
import type { Bereich, Position } from "./typen";

const FLAECHE_NAME: Partial<Record<Regeln["leistung"]["schluessel"], string>> = { wintergarten: "Glasfläche", dachrinne: "Dachrinne", stein: "Steinfläche" };

/** „9 × Fenster normal“ bzw. „6 m² Glasgeländer“; null bei unbekannter oder abgeschalteter Art */
export function artText(regeln: Regeln, art: string, zehntel: number): string | null {
  const { leistung } = regeln;
  if (leistung.eingabeEinheit === "typen") {
    const typ = regeln.typen.find((t) => t.schluessel === art);
    if (!typ?.aktiv) return null;
    return typ.einheit === "stueck" ? `${mengeText(zehntel, "stueck").replace(" Stück", "")} × ${typ.name}` : `${mengeText(zehntel, "m2")} ${typ.name}`;
  }
  if (art !== "menge" || leistung.eingabeEinheit === "pauschale") return null;
  const name = FLAECHE_NAME[leistung.schluessel];
  return `${mengeText(zehntel, leistung.eingabeEinheit)}${name ? ` ${name}` : ""}`;
}

/** Name des Bereichs im Text: Ebene-Kurzform, wenn der Name der Standardname der Ebene ist, sonst der Name */
function praefix(b: Bereich): string {
  const ebene = b.ebene ? EBENEN.find((e) => e.schluessel === b.ebene) : undefined;
  return ebene && ebene.name === b.name ? ebene.kurz : b.name;
}

/** Umfangstext einer Leistung: nach Bereichsreihenfolge, nur Mengen > 0, gleiche Art je Bereich zusammengefasst */
export function umfangText(bereiche: Bereich[], positionen: Position[], regeln: Regeln): string {
  const sortiert = [...bereiche].sort((a, b) => a.reihenfolge - b.reihenfolge);
  const teile: { bereich: Bereich; zeilen: string[] }[] = [];
  for (const bereich of sortiert) {
    const summen = new Map<string, number>();
    const eigene = positionen
      .filter((p) => p.bereichId === bereich.id && p.leistung === regeln.leistung.schluessel)
      .sort((a, b) => a.reihenfolge - b.reihenfolge);
    for (const p of eigene) {
      if (p.mengeZehntel > 0) summen.set(p.art, (summen.get(p.art) ?? 0) + p.mengeZehntel);
    }
    const zeilen = [...summen].map(([art, z]) => artText(regeln, art, z)).filter((t): t is string => t !== null);
    if (zeilen.length > 0) teile.push({ bereich, zeilen });
  }
  if (teile.length === 1) return teile[0]?.zeilen.join(", ") ?? "";
  return teile.map((t) => `${praefix(t.bereich)}: ${t.zeilen.join(", ")}`).join(" · ");
}

/**
 * Gesamtmenge einer Leistung für den Titel: „16 Stück“ (Typen in Stück zusammen; gibt es keine, die m²), „95 m²“, „12,5 m“, „24 Stück“ (Module);
 * null bei Pauschale oder Menge 0
 */
export function mengeTitel(regeln: Regeln, positionen: Pick<Position, "art" | "mengeZehntel">[]): string | null {
  const { eingabeEinheit } = regeln.leistung;
  if (eingabeEinheit === "pauschale") return null;
  const summe = (gilt: (art: string) => boolean) => positionen.filter((p) => gilt(p.art)).reduce((s, p) => s + p.mengeZehntel, 0);
  if (eingabeEinheit === "typen") {
    const einheitVon = (art: string) => regeln.typen.find((t) => t.schluessel === art && t.aktiv)?.einheit;
    const stueck = summe((a) => einheitVon(a) === "stueck");
    if (stueck > 0) return mengeText(stueck, "stueck");
    const flaeche = summe((a) => einheitVon(a) === "m2");
    return flaeche > 0 ? mengeText(flaeche, "m2") : null;
  }
  const gesamt = summe((a) => a === "menge");
  if (gesamt <= 0) return null;
  return mengeText(gesamt, eingabeEinheit === "modul" ? "stueck" : eingabeEinheit);
}

/** „Fensterreinigung, 16 Stück“; ohne Menge nur der Name */
export function titelText(name: string, regeln: Regeln, positionen: Pick<Position, "art" | "mengeZehntel">[]): string {
  const menge = mengeTitel(regeln, positionen);
  return menge ? `${name}, ${menge}` : name;
}
