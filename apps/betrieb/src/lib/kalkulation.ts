import { centZuEuro } from "./geld";
import type { LeistungSchluessel, TypEinheit } from "./katalog";
import type { BereichArt } from "./rechner/typen";

/**
 * Gemeinsame Rechenbausteine und Typen (Regeln, alte Eingabe und altes Ergebnis aus Phase 4): rein, ohne Server-Importe (läuft im
 * Browser und auf dem Server). Geld in ganzen Cent, Prozente in Basispunkten, Mengen in Zehnteln. Jeder Zwischenschritt wird
 * kaufmännisch auf ganze Cent gerundet (halbe Cent aufwärts); alles bleibt ganzzahlig. Gerechnet wird in `rechner/rechnen.ts`.
 */
export type Regeln = {
  leistung: {
    schluessel: LeistungSchluessel;
    /** Art des ersten Bereichs, wenn die Leistung ins Angebot kommt */
    startArt: BereichArt;
    mindestpreisCent: number;
    ruestzeitMinuten: number;
  };
  /** Arten der Leistung (jede Leistung hat mindestens eine); gerechnet wird nur über sie */
  typen: {
    schluessel: string;
    name: string;
    einheit: TypEinheit;
    /** Brutto je Einheit, Material eingeschlossen */
    preisCent: number;
    materialCent: number;
    minutenJe10Einheiten: number;
    aktiv: boolean;
  }[];
  zuschlaege: {
    id: string;
    gruppe: string;
    name: string;
    art: "prozent" | "cent_je_einheit" | "cent_fest";
    wert: number;
  }[];
};

export type Eingabe = {
  /** Zehntel je Typschlüssel (Leistungen ohne Typen hatten „menge“; die Migration 0024 hat es auf die neue Art umgeschrieben) */
  mengen: Record<string, number>;
  /** ohne mengeZehntel = ganze Menge (bzw. ganze Menge des Typs); `typ` begrenzt den Zuschlag auf einen Typ */
  zuschlaege: { id: string; mengeZehntel?: number; typ?: string }[];
};

export type Ergebnis = {
  schritte: { text: string; betragCent: number }[];
  grundCent: number;
  zuschlaegeCent: number;
  vorMindestCent: number;
  endpreisCent: number;
  mindestGegriffen: boolean;
  minuten: number;
  umfangText: string;
  fehler: string[];
};

const euro = (cent: number) => `${centZuEuro(cent)} €`;

/** Zehntel × Preis / 10 als ganze Cent, halbe Cent aufwärts (ganzzahlig, ohne Gleitkomma-Division) */
export function malZehntel(zehntel: number, preisCent: number): number {
  return Math.floor((zehntel * preisCent + 5) / 10);
}

/** Cent × Basispunkte / 10000, halbe Cent aufwärts */
export function prozentVon(cent: number, basispunkte: number): number {
  return Math.floor((cent * basispunkte + 5000) / 10000);
}

/** "6,5 m²", "9 Stück"; ganze Zahlen ohne Komma */
export function mengeText(zehntel: number, einheit: string): string {
  const ganz = Math.trunc(zehntel / 10);
  const rest = Math.abs(zehntel % 10);
  const zahl = rest === 0 ? String(ganz) : `${ganz},${rest}`;
  switch (einheit) {
    case "m2":
      return `${zahl} m²`;
    case "stueck":
      return `${zahl} Stück`;
    case "modul":
      return `${zahl} ${zahl === "1" ? "Modul" : "Module"}`;
    case "meter":
      return `${zahl} m`;
    default:
      return `${zahl} ${einheit}`;
  }
}

/** Anfahrt: bis inklusiveKm kostenlos, darüber Pauschale plus Preis je angefangenem Kilometer darüber */
export function anfahrt(regel: { inklusiveKm: number; pauschaleCent: number; centJeKmDarueber: number }, km: number): { betragCent: number; text: string } {
  if (!(km > regel.inklusiveKm)) {
    return { betragCent: 0, text: `Anfahrt bis ${regel.inklusiveKm} km inklusive` };
  }
  const darueber = Math.ceil(km - regel.inklusiveKm);
  const betragCent = regel.pauschaleCent + darueber * regel.centJeKmDarueber;
  return {
    betragCent,
    text: `Anfahrt: Pauschale ${euro(regel.pauschaleCent)} + ${darueber} km à ${euro(regel.centJeKmDarueber)}`,
  };
}

/** Höchster Endpreis je Leistung in Cent (wie das Überschreiben von Hand) */
export const HOECHSTPREIS_CENT = 10_000_000;
