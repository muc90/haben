import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, jsonb, pgSchema, primaryKey, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import type { Kundenart, VersandInhalt } from "../../lib/annahme.ts";
// Kreis mit schema.ts (re-exportiert diese Datei): nur in Fremdschlüssel-Funktionen benutzt, also erst nach dem Laden
import { angebot, link } from "./schema.ts";

/** Gleiches Schema wie in schema.ts; eigener Name, damit sich die Dateien nicht gegenseitig importieren */
const kunde = pgSchema("kunde");
const innen = pgSchema("innen");

type Block = "vormittag" | "nachmittag";

/**
 * Das verschickte Angebot, wie der Kunde es sieht: eingefroren (Inhalt und PDF) beim Versenden. Der Kundenteil liest nur;
 * Anlegen und Ändern übernimmt der Innenteil.
 */
export const versand = kunde.table(
  "versand",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    angebotId: uuid("angebot_id")
      .notNull()
      .unique()
      .references(() => angebot.id, { onDelete: "cascade" }),
    linkId: uuid("link_id")
      .notNull()
      .references(() => link.id, { onDelete: "cascade" }),
    kundenart: text("kundenart").$type<Kundenart>(),
    inhalt: jsonb("inhalt").$type<VersandInhalt>().notNull(),
    /** Relativ zu BETRIEB_DATEIEN */
    pdfDatei: text("pdf_datei").notNull(),
    pdfSha256: text("pdf_sha256").notNull(),
    anlageDatei: text("anlage_datei"),
    gueltigBis: date("gueltig_bis").notNull(),
    termineSpaeter: boolean("termine_spaeter").notNull().default(false),
    wunsch: text("wunsch").$type<"beruecksichtigt" | "nicht_moeglich">(),
    verschicktAm: timestamp("verschickt_am", { withTimezone: true }).notNull().defaultNow(),
    beendet: text("beendet").$type<"storniert" | "ersetzt">(),
    /**
     * Der geltende Termin, wie die Seite „Ihr Auftrag“ ihn zeigt: der Innenteil spiegelt ihn von der Plantafel (versand/termin-spiegel.ts).
     * `geplant` mit Tag und Block, `offen` ohne; null: die Annahme ist noch nicht verarbeitet.
     */
    terminStand: text("termin_stand").$type<"geplant" | "offen">(),
    terminDatum: date("termin_datum"),
    terminBlock: text("termin_block").$type<Block>(),
  },
  (t) => [
    check("versand_kundenart", sql`${t.kundenart} in ('privat', 'firma')`),
    check("versand_termin_stand", sql`${t.terminStand} in ('geplant', 'offen')`),
    check("versand_termin_block", sql`${t.terminBlock} in ('vormittag', 'nachmittag')`),
    check(
      "versand_termin_geplant",
      sql`(${t.terminStand} = 'geplant') = (${t.terminDatum} is not null and ${t.terminBlock} is not null) or ${t.terminStand} is null`,
    ),
    check("versand_wunsch", sql`${t.wunsch} in ('beruecksichtigt', 'nicht_moeglich')`),
    check("versand_beendet", sql`${t.beendet} in ('storniert', 'ersetzt')`),
  ],
);

/** Terminvorschlag zu einem Versand: ein Tag und ein Block */
export const terminvorschlag = kunde.table(
  "terminvorschlag",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    versandId: uuid("versand_id")
      .notNull()
      .references(() => versand.id, { onDelete: "cascade" }),
    datum: date("datum").notNull(),
    block: text("block").$type<Block>().notNull(),
  },
  (t) => [
    unique("terminvorschlag_versand_termin").on(t.versandId, t.datum, t.block),
    check("terminvorschlag_block", sql`${t.block} in ('vormittag', 'nachmittag')`),
  ],
);

/** Die technische Sperre „eine Buchung pro Termin“: Wer den Termin zuerst einträgt, hat ihn; höchstens ein Termin je Versand */
export const buchung = kunde.table(
  "buchung",
  {
    datum: date("datum").notNull(),
    block: text("block").$type<Block>().notNull(),
    versandId: uuid("versand_id")
      .notNull()
      .unique()
      .references(() => versand.id, { onDelete: "cascade" }),
    erstelltAm: timestamp("erstellt_am", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.datum, t.block] }), check("buchung_block", sql`${t.block} in ('vormittag', 'nachmittag')`)],
);

/** Annahme des Angebots; der Kundenteil legt sie an (nur die Spalten bis `block`), den Rest setzt der Innenteil */
export const annahme = kunde.table(
  "annahme",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    versandId: uuid("versand_id")
      .notNull()
      .unique()
      // Ein angenommener Versand lässt sich nicht löschen, auch nicht über Angebot, Link oder Anfrage: Die Annahme ist der Nachweis.
      // "no action" statt "restrict": sperrt ebenso, meldet aber 23503 (foreign_key_violation) statt 23001.
      .references(() => versand.id, { onDelete: "no action" }),
    weg: text("weg").$type<"online" | "telefon" | "email" | "persoenlich">().notNull(),
    name: text("name").notNull(),
    /** PNG als Data-URL */
    unterschrift: text("unterschrift"),
    ip: text("ip"),
    /** Null bei Firmenkunden */
    sofortBeginnen: boolean("sofort_beginnen"),
    /** Haben-Positionsnummern der gewählten Optionen */
    optionen: jsonb("optionen").$type<number[]>().notNull().default(sql`'[]'::jsonb`),
    datum: date("datum"),
    block: text("block").$type<Block>(),
    angenommenAm: timestamp("angenommen_am", { withTimezone: true }).notNull().defaultNow(),
    verarbeitetAm: timestamp("verarbeitet_am", { withTimezone: true }),
    habenGemeldetAm: timestamp("haben_gemeldet_am", { withTimezone: true }),
    bestaetigtAm: timestamp("bestaetigt_am", { withTimezone: true }),
    /** Ausgang von Schritt 1 für den gewählten Termin: true belegt, false eingeplant, null ohne Termin (oder noch nicht verarbeitet) */
    terminBelegt: boolean("termin_belegt"),
    /** Bei einer Zusage von Hand die Adresse der Bestätigung, wie der Inhaber sie im Dialog sah; online null */
    bestaetigungAn: text("bestaetigung_an"),
  },
  (t) => [
    check("annahme_weg", sql`${t.weg} in ('online', 'telefon', 'email', 'persoenlich')`),
    check("annahme_unterschrift", sql`char_length(${t.unterschrift}) <= 300000`),
    check("annahme_block", sql`${t.block} in ('vormittag', 'nachmittag')`),
  ],
);

/** Meldung des Kunden zu einem Versand (Termin passt nicht, neue Termine, Widerruf, sofort beginnen) */
export const meldung = kunde.table(
  "meldung",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    versandId: uuid("versand_id")
      .notNull()
      .references(() => versand.id, { onDelete: "cascade" }),
    art: text("art").$type<"termin_passt_nicht" | "neue_termine" | "widerruf" | "sofort_beginnen">().notNull(),
    name: text("name"),
    text: text("text"),
    ip: text("ip"),
    erstelltAm: timestamp("erstellt_am", { withTimezone: true }).notNull().defaultNow(),
    bearbeitetAm: timestamp("bearbeitet_am", { withTimezone: true }),
    /** Eingangsbestätigung verschickt */
    quittiertAm: timestamp("quittiert_am", { withTimezone: true }),
    /** Vom Lauf übernommen (früher Beginnen am Auftrag eingetragen); danach nie wieder angewendet */
    uebernommenAm: timestamp("uebernommen_am", { withTimezone: true }),
  },
  (t) => [
    index("meldung_versand_idx").on(t.versandId),
    check("meldung_art", sql`${t.art} in ('termin_passt_nicht', 'neue_termine', 'widerruf', 'sofort_beginnen')`),
    check("meldung_text", sql`char_length(${t.text}) <= 2000`),
  ],
);

/** Die Rechtstexte des Betriebs für die Seite des Kunden; genau eine Zeile (id = 1), nur der Innenteil liest sie */
export const rechtstext = innen.table(
  "rechtstext",
  {
    id: integer("id").primaryKey().default(1),
    agb: text("agb").notNull(),
    widerruf: text("widerruf").notNull(),
    datenschutz: text("datenschutz").notNull(),
    geprueft: boolean("geprueft").notNull().default(false),
  },
  (t) => [check("rechtstext_eine_zeile", sql`${t.id} = 1`)],
);
