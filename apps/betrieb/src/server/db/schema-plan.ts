import { sql } from "drizzle-orm";
import { boolean, check, date, doublePrecision, index, integer, pgSchema, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
// Kreis mit schema.ts (re-exportiert diese Datei): nur in Fremdschlüssel-Funktionen benutzt, also erst nach dem Laden
import { angebot, anfrage, objekt } from "./schema.ts";

/** Gleiches Schema wie in schema.ts (nur der Innenteil); eigener Name, damit sich die Dateien nicht gegenseitig importieren */
const innen = pgSchema("innen");

/** Einstellungen der Plantafel (Zeiten sind Minuten nach Mitternacht, Europe/Berlin); genau eine Zeile mit id = 1 (Werte kommen aus der Migration) */
export const planung = innen.table(
  "planung",
  {
    id: integer("id").primaryKey().default(1),
    vormittagAb: integer("vormittag_ab").notNull().default(480),
    nachmittagAb: integer("nachmittag_ab").notNull().default(780),
    blockMinuten: integer("block_minuten").notNull().default(240),
    abbauMinuten: integer("abbau_minuten").notNull().default(20),
    pufferMinuten: integer("puffer_minuten").notNull().default(30),
    /** Ob die Zeit eines Termins die Ankunft beim Kunden oder die Abfahrt von zu Hause meint */
    zeitGiltFuer: text("zeit_gilt_fuer").$type<"ankunft" | "abfahrt">().notNull().default("ankunft"),
    mittagAn: boolean("mittag_an").notNull().default(true),
    mittagAb: integer("mittag_ab").notNull().default(720),
    mittagMinuten: integer("mittag_minuten").notNull().default(60),
    besichtigungMinuten: integer("besichtigung_minuten").notNull().default(30),
    /**
     * Haben-Artikel „L-MAT“ für Materialzeilen (`materialArtikel`); null, solange Betrieb ihn nicht gefunden oder angelegt hat. Steht hier,
     * weil `planung` die einfachste vorhandene Einstellung mit genau einer Zeile ist; `planungLaden` gibt ihn nicht an die Plantafel.
     */
    materialArtikelId: uuid("material_artikel_id"),
  },
  (t) => [
    check("planung_eine_zeile", sql`${t.id} = 1`),
    check("planung_vormittag_ab", sql`${t.vormittagAb} between 0 and 1440`),
    check("planung_nachmittag_ab", sql`${t.nachmittagAb} between 0 and 1440`),
    check("planung_block_minuten", sql`${t.blockMinuten} between 30 and 720`),
    check("planung_abbau_minuten", sql`${t.abbauMinuten} between 0 and 240`),
    check("planung_puffer_minuten", sql`${t.pufferMinuten} between 0 and 240`),
    check("planung_zeit_gilt_fuer", sql`${t.zeitGiltFuer} in ('ankunft', 'abfahrt')`),
    check("planung_mittag_ab", sql`${t.mittagAb} between 0 and 1440`),
    check("planung_mittag_minuten", sql`${t.mittagMinuten} between 0 and 240`),
    check("planung_besichtigung_minuten", sql`${t.besichtigungMinuten} between 5 and 240`),
  ],
);

/** Auftrag zu einem angenommenen Angebot: was noch einzuplanen ist (`dauer_minuten` aus der Kalkulation, ohne Abbau) */
export const auftrag = innen.table(
  "auftrag",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    angebotId: uuid("angebot_id")
      .notNull()
      .unique()
      .references(() => angebot.id),
    anfrageId: uuid("anfrage_id")
      .notNull()
      .references(() => anfrage.id),
    objektId: uuid("objekt_id").references(() => objekt.id),
    dauerMinuten: integer("dauer_minuten").notNull(),
    sofortBeginnen: boolean("sofort_beginnen"),
    fruehestens: date("fruehestens"),
    status: text("status").$type<"offen" | "eingeplant" | "erledigt" | "storniert">().notNull().default("offen"),
    /** Tag, der ausfiel, während der Auftrag dort eingeplant war: Hinweis „schicke dem Kunden neue Terminvorschläge“ (Versand Phase 6) */
    ausgefallenAm: date("ausgefallen_am"),
    erstelltAm: timestamp("erstellt_am", { withTimezone: true }).notNull().defaultNow(),
    storniertAm: timestamp("storniert_am", { withTimezone: true }),
    stornoGrund: text("storno_grund").$type<"widerruf" | "absage_kunde" | "absage_inhaber">(),
    /** Haben führt das Angebot nach dem Storno als „abgelehnt“; leer bei einem stornierten Auftrag: Der Lauf meldet es noch (versand/storno.ts) */
    habenAbgelehntAm: timestamp("haben_abgelehnt_am", { withTimezone: true }),
    /** Datei mit dem Nachweis der Annahme, relativ zu BETRIEB_DATEIEN */
    nachweisDatei: text("nachweis_datei"),
  },
  (t) => [
    check("auftrag_storno_grund", sql`${t.stornoGrund} in ('widerruf', 'absage_kunde', 'absage_inhaber')`),
    check("auftrag_status", sql`${t.status} in ('offen', 'eingeplant', 'erledigt', 'storniert')`),
    check("auftrag_dauer", sql`${t.dauerMinuten} > 0`),
  ],
);

/** Eintrag auf der Plantafel; welche Felder je Art gelten, prüft `planeintrag_art_felder` */
export const planeintrag = innen.table(
  "planeintrag",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    art: text("art").$type<"einsatz" | "besichtigung" | "blockiert" | "mittagspause">().notNull(),
    datum: date("datum").notNull(),
    block: text("block").$type<"vormittag" | "nachmittag">(),
    reihenfolge: integer("reihenfolge"),
    /** Nur blockiert und mittagspause; bei blockiert heißt null: ganzer Tag */
    startMinuten: integer("start_minuten"),
    dauerMinuten: integer("dauer_minuten").notNull(),
    /** Dauer von Hand gesetzt, nicht aus der Kalkulation */
    dauerVonHand: boolean("dauer_von_hand").notNull().default(false),
    /** Einsatz über beide Blöcke des Tages */
    ganzerTag: boolean("ganzer_tag").notNull().default(false),
    auftragId: uuid("auftrag_id").references(() => auftrag.id, { onDelete: "cascade" }),
    anfrageId: uuid("anfrage_id").references(() => anfrage.id, { onDelete: "cascade" }),
    /** Bei geteiltem Einsatz, etwa „1/2“ */
    teil: text("teil"),
    /** Nur blockiert */
    titel: text("titel"),
    erstelltAm: timestamp("erstellt_am", { withTimezone: true }).notNull().defaultNow(),
    geaendertAm: timestamp("geaendert_am", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("planeintrag_datum_idx").on(t.datum),
    check("planeintrag_art", sql`${t.art} in ('einsatz', 'besichtigung', 'blockiert', 'mittagspause')`),
    check("planeintrag_block", sql`${t.block} is null or ${t.block} in ('vormittag', 'nachmittag')`),
    check("planeintrag_dauer", sql`${t.dauerMinuten} > 0`),
    check("planeintrag_start", sql`${t.startMinuten} is null or ${t.startMinuten} between 0 and 1440`),
    check(
      "planeintrag_art_felder",
      sql`(${t.art} = 'einsatz' and ${t.auftragId} is not null and ${t.anfrageId} is null and (${t.block} is not null or ${t.ganzerTag}))
        or (${t.art} = 'besichtigung' and ${t.anfrageId} is not null and ${t.auftragId} is null and ${t.block} is not null)
        or (${t.art} = 'blockiert' and ${t.titel} is not null and ${t.auftragId} is null and ${t.anfrageId} is null)
        or (${t.art} = 'mittagspause' and ${t.startMinuten} is not null and ${t.auftragId} is null and ${t.anfrageId} is null)`,
    ),
  ],
);

/** Urlaub, Krankheit und anderes; ganze Tage von … bis … */
export const abwesenheit = innen.table(
  "abwesenheit",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    art: text("art").$type<"urlaub" | "krank" | "sonstiges">().notNull(),
    von: date("von").notNull(),
    bis: date("bis").notNull(),
    notiz: text("notiz"),
  },
  (t) => [check("abwesenheit_art", sql`${t.art} in ('urlaub', 'krank', 'sonstiges')`), check("abwesenheit_zeitraum", sql`${t.bis} >= ${t.von}`)],
);

/** Abweichungen für einen einzelnen Tag: fällt aus, Block auf „voll“ oder „offen“ gestellt, Mittagspause entfernt */
export const tagstatus = innen.table(
  "tagstatus",
  {
    datum: date("datum").primaryKey(),
    faelltAus: boolean("faellt_aus").notNull().default(false),
    vormittag: text("vormittag").$type<"auto" | "voll" | "offen">().notNull().default("auto"),
    nachmittag: text("nachmittag").$type<"auto" | "voll" | "offen">().notNull().default("auto"),
    mittagGeloescht: boolean("mittag_geloescht").notNull().default(false),
  },
  (t) => [
    check("tagstatus_vormittag", sql`${t.vormittag} in ('auto', 'voll', 'offen')`),
    check("tagstatus_nachmittag", sql`${t.nachmittag} in ('auto', 'voll', 'offen')`),
  ],
);

/** Zwischenspeicher: Koordinaten zu einer normalisierten Adresse */
export const ort = innen.table(
  "ort",
  {
    schluessel: text("schluessel").primaryKey(),
    lat: doublePrecision("lat").notNull(),
    lon: doublePrecision("lon").notNull(),
    genauigkeit: text("genauigkeit").$type<"adresse" | "ort">().notNull(),
    quelle: text("quelle").$type<"ors" | "schaetzung">().notNull(),
    geprueftAm: timestamp("geprueft_am", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("ort_genauigkeit", sql`${t.genauigkeit} in ('adresse', 'ort')`), check("ort_quelle", sql`${t.quelle} in ('ors', 'schaetzung')`)],
);

/** Zwischenspeicher: Fahrstrecke und -zeit zwischen zwei Orten (Schlüssel aus `ort`) */
export const fahrt = innen.table(
  "fahrt",
  {
    von: text("von").notNull(),
    nach: text("nach").notNull(),
    meter: integer("meter").notNull(),
    sekunden: integer("sekunden").notNull(),
    quelle: text("quelle").$type<"ors" | "schaetzung">().notNull(),
    geprueftAm: timestamp("geprueft_am", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.von, t.nach] }), check("fahrt_quelle", sql`${t.quelle} in ('ors', 'schaetzung')`)],
);

/** Zwischenspeicher: Wettervorhersage je Tag */
export const wetter = innen.table("wetter", {
  datum: date("datum").primaryKey(),
  symbol: text("symbol").notNull(),
  regenProzent: integer("regen_prozent").notNull(),
  windKmh: integer("wind_kmh").notNull(),
  abgerufenAm: timestamp("abgerufen_am", { withTimezone: true }).notNull().defaultNow(),
});
