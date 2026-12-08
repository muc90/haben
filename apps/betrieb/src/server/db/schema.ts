import { pgSchema, text, timestamp, uuid } from "drizzle-orm/pg-core";

/** Nur der Innenteil (Rolle betrieb_innen) darf hier lesen und schreiben */
export const innen = pgSchema("innen");

/** Beide Teile (Rollen betrieb_innen und betrieb_kunde) */
export const kunde = pgSchema("kunde");

/** Link für Kunden aus dem Internet; gespeichert wird nur der Hash des Tokens */
export const link = kunde.table("link", {
  id: uuid("id").primaryKey().defaultRandom(),
  tokenHash: text("token_hash").notNull().unique(),
  zweck: text("zweck").notNull(),
  gueltigBis: timestamp("gueltig_bis", { withTimezone: true }).notNull(),
  erstelltAm: timestamp("erstellt_am", { withTimezone: true }).notNull().defaultNow(),
});
