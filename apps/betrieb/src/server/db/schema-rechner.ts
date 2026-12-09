import { sql } from "drizzle-orm";
import { check, integer, pgSchema, text } from "drizzle-orm/pg-core";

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
