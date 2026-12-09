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
