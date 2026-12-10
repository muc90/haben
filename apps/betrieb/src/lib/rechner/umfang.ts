import { EBENEN } from "../katalog";
import { mengeText, type Regeln } from "../kalkulation";
import type { Bereich, Position } from "./typen";

/** „9 × Fenster normal“, „6 m² Glasgeländer“, „32 m Dachrinne“, bei einer Pauschale nur der Name; null bei unbekannter oder abgeschalteter Art */
export function artText(regeln: Regeln, art: string, zehntel: number): string | null {
  const typ = regeln.typen.find((t) => t.schluessel === art);
  if (!typ?.aktiv) return null;
  switch (typ.einheit) {
    case "stueck":
      return `${mengeText(zehntel, "stueck").replace(" Stück", "")} × ${typ.name}`;
    case "pauschale":
      return typ.name;
    default:
      return `${mengeText(zehntel, typ.einheit)} ${typ.name}`;
  }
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
 * Gesamtmenge einer Leistung für den Titel: „16 Stück“, „95 m²“, „12,5 m“. Haupteinheit ist die Einheit der ersten aktiven Art; die Mengen
 * aller Arten in dieser Einheit zählen zusammen. Steht in ihr nichts, gilt die nächste Einheit in der Reihenfolge der Arten (Fenster nur mit
 * Glasgeländer: die m²). Pauschalen zählen nie; null ohne Menge.
 */
export function mengeTitel(regeln: Regeln, positionen: Pick<Position, "art" | "mengeZehntel">[]): string | null {
  const einheiten = [...new Set(regeln.typen.filter((t) => t.aktiv).map((t) => t.einheit))].filter((e) => e !== "pauschale");
  for (const einheit of einheiten) {
    const gesamt = mengeInEinheit(regeln, positionen, einheit);
    if (gesamt > 0) return mengeText(gesamt, einheit);
  }
  return null;
}

/** Summe der Mengen (Zehntel) aller Positionen, deren aktive Art in `einheit` zählt; Pauschalen zählen nie (0) */
export function mengeInEinheit(regeln: Regeln, positionen: Pick<Position, "art" | "mengeZehntel">[], einheit: string): number {
  if (einheit === "pauschale") return 0;
  const arten = new Set(regeln.typen.filter((t) => t.aktiv && t.einheit === einheit).map((t) => t.schluessel));
  return positionen.filter((p) => arten.has(p.art)).reduce((s, p) => s + p.mengeZehntel, 0);
}

/** „Fensterreinigung, 16 Stück“; ohne Menge nur der Name */
export function titelText(name: string, regeln: Regeln, positionen: Pick<Position, "art" | "mengeZehntel">[]): string {
  const menge = mengeTitel(regeln, positionen);
  return menge ? `${name}, ${menge}` : name;
}
