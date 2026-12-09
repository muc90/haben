/** Was in einem Entwurf nicht mehr zu den Einstellungen passt (gelöschte Zuschläge, gelöschte oder abgeschaltete Arten). Rein, ohne Datenbank. */
import type { Regeln } from "../../lib/kalkulation.ts";
import type { Bereich, Position, ZuschlagRef } from "../../lib/rechner/typen.ts";
import type { RechnerLeistung } from "../../lib/vorbelegung.ts";

export type PositionMitLeistung = Position & { leistungId: string };
export type RechnerDaten = { bereiche: Bereich[]; positionen: PositionMitLeistung[] };

export type RechnerHinweis = { positionId: string; text: string } | { bereichId: string; text: string };

export type Bereinigung = {
  /** Positionen, deren Art es nicht mehr gibt oder die abgeschaltet ist */
  entfernen: string[];
  /** Positionen mit bereinigten eigenen Zuschlägen */
  positionZuschlaege: Map<string, ZuschlagRef[]>;
  /** Bereiche mit Zuschlägen, die keine Leistung mehr kennt */
  bereichZuschlaege: Map<string, ZuschlagRef[]>;
  /** Leistungen, deren Positionen sich ändern (werden neu gerechnet) */
  leistungen: Set<string>;
  hinweise: RechnerHinweis[];
};

export const zuschlagBekannt = (regeln: Regeln, ref: ZuschlagRef) => regeln.zuschlaege.some((z) => z.gruppe === ref.gruppe && z.name === ref.name);

/** Gibt es die Art bei der Leistung (aktiver Typ bzw. „menge“ bei Leistungen ohne Typen)? */
export function artGueltig(regeln: Regeln, art: string): boolean {
  if (regeln.leistung.eingabeEinheit === "typen") return regeln.typen.some((t) => t.schluessel === art && t.aktiv);
  return art === "menge";
}

/** Wie Phase 4 (`zuschlaegeBereinigen`), jetzt je Position: die Hinweise zeigt der Stand, die nächste Speicherung entfernt */
export function bereinigung(daten: RechnerDaten, leistungen: readonly RechnerLeistung[]): Bereinigung {
  const b: Bereinigung = { entfernen: [], positionZuschlaege: new Map(), bereichZuschlaege: new Map(), leistungen: new Set(), hinweise: [] };
  for (const p of daten.positionen) {
    const regeln = leistungen.find((l) => l.id === p.leistungId)?.regeln;
    if (!regeln) continue;
    if (!artGueltig(regeln, p.art)) {
      const name = regeln.typen.find((t) => t.schluessel === p.art)?.name ?? p.art;
      b.entfernen.push(p.id);
      b.leistungen.add(p.leistungId);
      b.hinweise.push({ positionId: p.id, text: `Die Art „${name}“ gibt es nicht mehr. Die Position wird beim nächsten Speichern entfernt.` });
      continue;
    }
    const bleiben = p.zuschlaege.filter((z) => zuschlagBekannt(regeln, z));
    if (bleiben.length === p.zuschlaege.length) continue;
    b.positionZuschlaege.set(p.id, bleiben);
    b.leistungen.add(p.leistungId);
    for (const z of p.zuschlaege.filter((x) => !bleiben.includes(x))) {
      b.hinweise.push({ positionId: p.id, text: `Den Zuschlag „${z.name}“ gibt es nicht mehr. Er wird beim nächsten Speichern entfernt.` });
    }
  }
  for (const bereich of daten.bereiche) {
    const bleiben = bereich.zuschlaege.filter((z) => leistungen.some((l) => zuschlagBekannt(l.regeln, z)));
    if (bleiben.length === bereich.zuschlaege.length) continue;
    b.bereichZuschlaege.set(bereich.id, bleiben);
    for (const z of bereich.zuschlaege.filter((x) => !bleiben.includes(x))) {
      b.hinweise.push({ bereichId: bereich.id, text: `Den Zuschlag „${z.name}“ gibt es nicht mehr. Er wird beim nächsten Speichern entfernt.` });
    }
  }
  return b;
}

/** Die Daten nach der Bereinigung (so, wie sie danach gespeichert sind) */
export function bereinigt(daten: RechnerDaten, b: Bereinigung): RechnerDaten {
  return {
    bereiche: daten.bereiche.map((x) => ({ ...x, zuschlaege: b.bereichZuschlaege.get(x.id) ?? x.zuschlaege })),
    positionen: daten.positionen.filter((p) => !b.entfernen.includes(p.id)).map((p) => ({ ...p, zuschlaege: b.positionZuschlaege.get(p.id) ?? p.zuschlaege })),
  };
}
