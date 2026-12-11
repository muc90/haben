import { sql } from "drizzle-orm";
import { boolean, check, index, pgSchema, text, timestamp, uuid } from "drizzle-orm/pg-core";
// Kreis mit schema.ts (re-exportiert diese Datei): nur in einer Fremdschlüssel-Funktion benutzt, also erst nach dem Laden
import { anfrage } from "./schema.ts";

/** Gleiches Schema wie in schema.ts (nur der Innenteil); eigener Name, damit sich die Dateien nicht gegenseitig importieren */
const innen = pgSchema("innen");

/** Notiz zu einem Gespräch mit dem Kunden; nur der Innenteil liest und schreibt sie */
export const gespraechsnotiz = innen.table(
  "gespraechsnotiz",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    anfrageId: uuid("anfrage_id")
      .notNull()
      .references(() => anfrage.id, { onDelete: "cascade" }),
    art: text("art").$type<"telefon" | "persoenlich" | "sonstiges">().notNull(),
    text: text("text").notNull(),
    erstelltAm: timestamp("erstellt_am", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("gespraechsnotiz_anfrage_idx").on(t.anfrageId),
    check("gespraechsnotiz_art", sql`${t.art} in ('telefon', 'persoenlich', 'sonstiges')`),
    check("gespraechsnotiz_text", sql`char_length(${t.text}) between 1 and 2000`),
  ],
);

/** Arten der Mails im Protokoll; die Prüfung in der Datenbank nennt dieselben */
export const MAIL_ARTEN = [
  "foto_link",
  "neue_anfrage",
  "fotos_da",
  "angebot",
  "annahme_bestaetigung",
  "zusage_bestaetigung",
  "termin_neu",
  "termin_vorschlaege",
  "widerruf_eingang",
  "storno",
  "kunde_meldung",
] as const;
export type MailArt = (typeof MAIL_ARTEN)[number];

/** Protokoll jedes Mailversuchs des Innenteils, auch der gescheiterten */
export const mailVersand = innen.table(
  "mail_versand",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    anfrageId: uuid("anfrage_id").references(() => anfrage.id, { onDelete: "cascade" }),
    art: text("art").notNull(),
    an: text("an").notNull(),
    ok: boolean("ok").notNull(),
    fehler: text("fehler"),
    /** „Genau einmal“-Marke der Mails an den Inhaber („annahme:<id>:angenommen“), nie mit Daten von Kunden */
    kennung: text("kennung"),
    erstelltAm: timestamp("erstellt_am", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("mail_versand_anfrage_idx").on(t.anfrageId),
    index("mail_versand_kennung_idx").on(t.kennung),
    check("mail_versand_art", sql`${t.art} in (${sql.raw(MAIL_ARTEN.map((a) => `'${a}'`).join(", "))})`),
  ],
);
