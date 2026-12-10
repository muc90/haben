import { sql } from "drizzle-orm";
import { boolean, check, index, integer, jsonb, pgSchema, text, uuid } from "drizzle-orm/pg-core";
import type { Ebene } from "../../lib/katalog.ts";
import type { BereichArt, ZuschlagGruppe, ZuschlagRef } from "../../lib/rechner/typen.ts";
// Kreis mit schema.ts (re-exportiert diese Datei): nur in Fremdschlüssel-Funktionen benutzt, also erst nach dem Laden
import { angebot, leistung } from "./schema.ts";

/** Gleiches Schema wie in schema.ts (nur der Innenteil); eigener Name, damit sich die Dateien nicht gegenseitig importieren */
const innen = pgSchema("innen");

/** Aufschlag je Ebene in Basispunkten: ug, eg, og1, og2, og3, dg, dach, hand (Werte kommen aus der Migration) */
export const hoehe = innen.table(
  "hoehe",
  {
    schluessel: text("schluessel").primaryKey(),
    prozent: integer("prozent").notNull(),
  },
  (t) => [
    check("hoehe_schluessel", sql`${t.schluessel} in ('ug', 'eg', 'og1', 'og2', 'og3', 'dg', 'dach', 'hand')`),
    check("hoehe_prozent", sql`${t.prozent} between 0 and 50000`),
  ],
);

/** Bausteine, die im Rechner als Schnellwahl stehen; Schlüssel „<leistung>:<art>“, etwa `fenster:normal` */
export const bausteinFavorit = innen.table("baustein_favorit", {
  schluessel: text("schluessel").primaryKey(),
  reihenfolge: integer("reihenfolge"),
});

/**
 * Bereich eines Angebots im Rechner: Geschoss, Dach, Außenbereich oder Wintergarten einer Leistung; `zuschlaege` gelten für alle Positionen
 * darin. `reihenfolge` zählt innerhalb der Leistung.
 */
export const angebotBereich = innen.table(
  "angebot_bereich",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    angebotId: uuid("angebot_id")
      .notNull()
      .references(() => angebot.id, { onDelete: "cascade" }),
    leistungId: uuid("leistung_id")
      .notNull()
      .references(() => leistung.id),
    art: text("art").$type<BereichArt>().notNull(),
    name: text("name").notNull(),
    ebene: text("ebene").$type<Ebene>(),
    zuschlaege: jsonb("zuschlaege").$type<ZuschlagRef[]>().notNull().default([]),
    /** Notiz für die Anlage („Terrasse hinten, Gefälle“) */
    notiz: text("notiz"),
    reihenfolge: integer("reihenfolge").notNull(),
  },
  (t) => [
    index("angebot_bereich_angebot_idx").on(t.angebotId),
    check("angebot_bereich_art", sql`${t.art} in ('geschoss', 'dach', 'aussen', 'wintergarten')`),
    check("angebot_bereich_ebene", sql`${t.ebene} is null or ${t.ebene} in ('ug', 'eg', 'og1', 'og2', 'og3', 'dg')`),
  ],
);

/** Position (Baustein mit Menge) in einem Bereich; `aus` = an dieser Position abgeschaltete Bereichszuschläge bzw. Bereichshöhe */
export const angebotPosition = innen.table(
  "angebot_position",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bereichId: uuid("bereich_id")
      .notNull()
      .references(() => angebotBereich.id, { onDelete: "cascade" }),
    leistungId: uuid("leistung_id")
      .notNull()
      .references(() => leistung.id),
    /** Typschlüssel oder „menge“ */
    art: text("art").notNull(),
    mengeZehntel: integer("menge_zehntel").notNull(),
    /** Maß wie getippt, normiert („10 × 5 + 3 × 2 m“); null ohne Maß */
    mass: text("mass"),
    handPreisCent: integer("hand_preis_cent"),
    zuschlaege: jsonb("zuschlaege").$type<ZuschlagRef[]>().notNull().default([]),
    aus: jsonb("aus").$type<("hoehe" | ZuschlagGruppe)[]>().notNull().default([]),
    hoeheHand: boolean("hoehe_hand").notNull().default(false),
    reihenfolge: integer("reihenfolge").notNull(),
  },
  (t) => [
    index("angebot_position_bereich_idx").on(t.bereichId),
    check("angebot_position_menge", sql`${t.mengeZehntel} >= 0`),
    check("angebot_position_hand_preis", sql`${t.handPreisCent} is null or ${t.handPreisCent} >= 0`),
  ],
);

/** Zusatzzeilen und optionale Positionen eines Angebots; `reihenfolge` zählt mit kalkulation.reihenfolge zusammen */
export const angebotZeile = innen.table(
  "angebot_zeile",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    angebotId: uuid("angebot_id")
      .notNull()
      .references(() => angebot.id, { onDelete: "cascade" }),
    art: text("art").notNull(),
    bezeichnung: text("bezeichnung").notNull(),
    detail: text("detail"),
    mengeZehntel: integer("menge_zehntel").notNull().default(10),
    einheit: text("einheit").notNull().default("Psch."),
    /** Einzelpreis brutto, in Cent */
    preisCent: integer("preis_cent").notNull(),
    /** 1900, 700 oder 0 */
    steuersatz: integer("steuersatz"),
    arbeitskosten: boolean("arbeitskosten").notNull(),
    reihenfolge: integer("reihenfolge"),
  },
  (t) => [
    index("angebot_zeile_angebot_idx").on(t.angebotId),
    check("angebot_zeile_art", sql`${t.art} in ('zusatz', 'optional')`),
    check("angebot_zeile_steuersatz", sql`${t.steuersatz} in (1900, 700, 0)`),
  ],
);
