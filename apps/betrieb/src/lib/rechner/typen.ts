/** Typen des Rechners nach Bereichen und Positionen. Rein, ohne Server-Importe. Geld in Cent, Prozente in Basispunkten, Mengen in Zehnteln. */
import type { Ebene, LeistungSchluessel } from "../katalog";

/** Keller ist ein Geschoss mit Ebene „ug“ */
export type BereichArt = "geschoss" | "dach" | "aussen" | "wintergarten";

export type ZuschlagGruppe = "verschmutzung" | "erschwernis" | "erstreinigung";
export type ZuschlagRef = { gruppe: ZuschlagGruppe; name: string };

/** Bereich einer Leistung; `reihenfolge` zählt innerhalb der Leistung */
export type Bereich = {
  id: string;
  leistung: LeistungSchluessel;
  art: BereichArt;
  name: string;
  ebene: Ebene | null;
  zuschlaege: ZuschlagRef[];
  /** Notiz für die Anlage */
  notiz: string | null;
  reihenfolge: number;
};

export type Position = {
  id: string;
  bereichId: string;
  leistung: LeistungSchluessel;
  /** Typschlüssel oder „menge“ */
  art: string;
  mengeZehntel: number;
  /** Maß wie getippt, normiert („10 × 5 + 3 × 2 m“); null ohne Maß */
  mass: string | null;
  handPreisCent: number | null;
  zuschlaege: ZuschlagRef[];
  hoeheHand: boolean;
  /** an dieser Position abgeschaltete Bereichszuschläge bzw. Bereichshöhe */
  aus: ("hoehe" | ZuschlagGruppe)[];
  reihenfolge: number;
};

/** Aufschlag je Ebene in Basispunkten; „hand“ = Höhe von Hand */
export type Hoehen = Record<Ebene | "dach" | "hand", number>;

export type ZellenZustand = "bereich" | "eigen" | "aus" | "leer" | "nicht_moeglich";
export type Zelle = { zustand: ZellenZustand; prozent?: number; betragCent: number };
export type ZellenSchluessel = "hoehe" | ZuschlagGruppe;

export type PositionErgebnis = {
  positionId: string;
  grundCent: number;
  betragCent: number;
  schritte: { text: string; betragCent: number }[];
  zellen: Record<ZellenSchluessel, Zelle>;
};

export type LeistungErgebnis = {
  leistung: LeistungSchluessel;
  /** Summe der Positionen vor dem Mindestpreis */
  summeCent: number;
  endpreisCent: number;
  /** Material der Positionen (`materialVon`), höchstens der Endpreis; der Rest ist Arbeit */
  materialCent: number;
  mindestGegriffen: boolean;
  minuten: number;
  umfangText: string;
  positionen: PositionErgebnis[];
  fehler: string[];
};
