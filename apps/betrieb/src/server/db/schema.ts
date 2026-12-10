import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgSchema,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { TypEinheit } from "../../lib/katalog.ts";
import type { BereichArt } from "../../lib/rechner/typen.ts";
export * from "./schema-rechner.ts"; // Rechner, freie Zeilen des Angebots und Plantafel (schema.ts ist voll)
export * from "./schema-plan.ts";
/** Nur der Innenteil (Rolle betrieb_innen) darf hier lesen und schreiben */
export const innen = pgSchema("innen");
/** Beide Teile (Rollen betrieb_innen und betrieb_kunde) */
export const kunde = pgSchema("kunde");

/** Anfrage eines Kunden; die ID vergibt die App, damit der Kundenteil ohne RETURNING (und ohne SELECT-Recht) einfügen kann */
export const anfrage = kunde.table(
  "anfrage",
  {
    id: uuid("id").primaryKey(),
    kanal: text("kanal").notNull(),
    weitereKanaele: text("weitere_kanaele").array().notNull().default(sql`'{}'`), // Weitere Kanäle desselben Kunden (0022, Zusammenführen)
    status: text("status").notNull().default("offen"),
    name: text("name").notNull(),
    email: text("email"),
    telefon: text("telefon"),
    strasse: text("strasse"),
    plz: text("plz"),
    ort: text("ort").notNull(),
    leistungen: text("leistungen").array().notNull(),
    wunschzeitraum: text("wunschzeitraum"),
    nachricht: text("nachricht"),
    notiz: text("notiz"), // Interne Notiz des Inhabers
    habenKontaktId: uuid("haben_kontakt_id"), // Vorgemerkter Kunde in Haben (nur Innenteil, 0019)
    gelesenAm: timestamp("gelesen_am", { withTimezone: true }),
    benachrichtigtAm: timestamp("benachrichtigt_am", { withTimezone: true }),
    fotosGemeldetAm: timestamp("fotos_gemeldet_am", { withTimezone: true }),
    erstelltAm: timestamp("erstellt_am", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("anfrage_kanal", sql`${t.kanal} in ('website', 'telefon', 'whatsapp', 'email', 'manuell')`),
    check("anfrage_status", sql`${t.status} in ('offen', 'besichtigung', 'abgesagt', 'erledigt')`),
    check("anfrage_leistungen", sql`cardinality(${t.leistungen}) > 0`),
  ],
);

/** Link für Kunden aus dem Internet; gespeichert wird nur der Hash des Tokens */
export const link = kunde.table(
  "link",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenHash: text("token_hash").notNull().unique(),
    zweck: text("zweck").notNull(),
    gueltigBis: timestamp("gueltig_bis", { withTimezone: true }).notNull(),
    erstelltAm: timestamp("erstellt_am", { withTimezone: true }).notNull().defaultNow(),
    /** Nullable für spätere Zwecke ohne Anfrage */
    anfrageId: uuid("anfrage_id").references(() => anfrage.id, { onDelete: "cascade" }),
    inhalt: jsonb("inhalt").notNull().default(sql`'{}'::jsonb`),
    erledigtAm: timestamp("erledigt_am", { withTimezone: true }),
    gesperrtAm: timestamp("gesperrt_am", { withTimezone: true }),
    zuletztBenutztAm: timestamp("zuletzt_benutzt_am", { withTimezone: true }),
  },
  (t) => [unique("link_anfrage_zweck").on(t.anfrageId, t.zweck)],
);

/** Vom Kunden genannte Menge oder Text, z. B. fenster.normal, solar.module, hinweise */
export const angabe = kunde.table(
  "angabe",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    anfrageId: uuid("anfrage_id")
      .notNull()
      .references(() => anfrage.id, { onDelete: "cascade" }),
    schluessel: text("schluessel").notNull(),
    menge: numeric("menge", { precision: 8, scale: 1, mode: "number" }),
    text: text("text"),
  },
  (t) => [
    unique("angabe_anfrage_id_schluessel").on(t.anfrageId, t.schluessel),
    check("angabe_menge", sql`${t.menge} is null or ${t.menge} >= 0`),
    check("angabe_text", sql`${t.text} is null or char_length(${t.text}) <= 2000`),
  ],
);

export const foto = kunde.table(
  "foto",
  {
    id: uuid("id").primaryKey(),
    anfrageId: uuid("anfrage_id")
      .notNull()
      .references(() => anfrage.id, { onDelete: "cascade" }),
    schritt: text("schritt").notNull(),
    /** Relativer Pfad unter BETRIEB_DATEIEN */
    datei: text("datei").notNull(),
    breite: integer("breite").notNull(),
    hoehe: integer("hoehe").notNull(),
    bytes: integer("bytes").notNull(),
    quelle: text("quelle").notNull(),
    erstelltAm: timestamp("erstellt_am", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("foto_anfrage_idx").on(t.anfrageId), check("foto_quelle", sql`${t.quelle} in ('kunde', 'inhaber')`)],
);

// Tabellen für Better Auth (Kern und Passkey), wie in Haben (apps/web/src/server/db/auth-schema.ts), ohne Rollen, Einladungen und SSO
export const user = innen.table(
  "user",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  // Höchstens ein Konto (der Inhaber), auch bei zwei gleichzeitigen Einrichtungen: jede Zeile hat denselben Schlüssel
  () => [uniqueIndex("user_einziges_konto").on(sql`(true)`)],
);

export const session = innen.table(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_id_idx").on(t.userId)],
);

export const account = innen.table(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("account_user_id_idx").on(t.userId)],
);

export const verification = innen.table("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const passkey = innen.table(
  "passkey",
  {
    id: text("id").primaryKey(),
    name: text("name"),
    publicKey: text("public_key").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    credentialID: text("credential_id").notNull(),
    counter: integer("counter").notNull(),
    deviceType: text("device_type").notNull(),
    backedUp: boolean("backed_up").notNull(),
    transports: text("transports"),
    createdAt: timestamp("created_at", { withTimezone: true }),
    aaguid: text("aaguid"),
  },
  (t) => [index("passkey_user_id_idx").on(t.userId), index("passkey_credential_id_idx").on(t.credentialID)],
);

// Einstellungen (Innenteil): Beträge in Cent, Prozente in Basispunkten (1 % = 100). Alle Preise stehen in Betrieb und sind brutto (inkl. USt); der Haben-Artikel liefert nur Text, Steuersatz und § 35a.

export const leistung = innen.table(
  "leistung",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schluessel: text("schluessel").notNull().unique(),
    name: text("name").notNull(),
    /** Artikel in Haben (nur Bezeichnung, Steuersatz, § 35a; nie der Preis); null, solange keiner gewählt ist */
    habenArtikelId: uuid("haben_artikel_id"),
    /** Seit 0024 immer „typen“: jede Leistung rechnet über ihre Arten (`leistung_typ`); die Spalte bleibt nur, um nichts Weiteres umzubauen */
    eingabeEinheit: text("eingabe_einheit").notNull().default("typen"),
    /** Seit 0024 immer 0 (die Preise stehen in den Arten); nicht mehr gerechnet */
    grundpreisCent: integer("grundpreis_cent").notNull().default(0),
    mindestpreisCent: integer("mindestpreis_cent").notNull().default(0),
    minutenJe10Einheiten: integer("minuten_je_10_einheiten").notNull().default(0),
    ruestzeitMinuten: integer("ruestzeit_minuten").notNull().default(0),
    /** Erinnerung an die nächste Reinigung nach so vielen Monaten; null = keine */
    erinnerungMonate: integer("erinnerung_monate"),
    aktiv: boolean("aktiv").notNull().default(true),
    reihenfolge: integer("reihenfolge").notNull().default(0),
    /** Unterleistung (etwa „Fugen füllen“) steht im Angebot unter ihrer Hauptleistung; null = eigenständige Leistung */
    hauptLeistungId: uuid("haupt_leistung_id").references((): AnyPgColumn => leistung.id),
    /** Art des ersten Bereichs, wenn die Leistung ins Angebot kommt */
    startArt: text("start_art").$type<BereichArt>().notNull().default("geschoss"),
    /** Name der Hauptleistung als erste Unterposition ihrer Gruppe in Haben */
    gruppenName: text("gruppen_name").notNull().default("Reinigung"),
  },
  (t) => [
    check("leistung_start_art", sql`${t.startArt} in ('geschoss', 'dach', 'aussen', 'wintergarten')`),
    check("leistung_einheit", sql`${t.eingabeEinheit} in ('m2', 'modul', 'meter', 'pauschale', 'typen')`),
    check(
      "leistung_nicht_negativ",
      sql`${t.grundpreisCent} >= 0 and ${t.mindestpreisCent} >= 0 and ${t.minutenJe10Einheiten} >= 0 and ${t.ruestzeitMinuten} >= 0`,
    ),
    check("leistung_erinnerung", sql`${t.erinnerungMonate} is null or ${t.erinnerungMonate} > 0`),
    check("leistung_nicht_eigene_hauptleistung", sql`${t.hauptLeistungId} <> ${t.id}`),
  ],
);

/** Arten einer Leistung mit eigenem Preis je Stück, m², Meter oder pauschal; jede Leistung hat mindestens eine (Tabellenname aus der Zeit der Fenstertypen) */
export const leistungTyp = innen.table(
  "leistung_typ",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    leistungId: uuid("leistung_id")
      .notNull()
      .references(() => leistung.id, { onDelete: "cascade" }),
    schluessel: text("schluessel").notNull(),
    name: text("name").notNull(),
    einheit: text("einheit").$type<TypEinheit>().notNull(),
    /** Brutto je Einheit, Material eingeschlossen */
    preisCent: integer("preis_cent").notNull().default(0),
    /** Brutto-Materialanteil je Einheit (ohne § 35a) */
    materialCent: integer("material_cent").notNull().default(0),
    minutenJe10Einheiten: integer("minuten_je_10_einheiten").notNull().default(0),
    aktiv: boolean("aktiv").notNull().default(true),
    reihenfolge: integer("reihenfolge").notNull().default(0),
  },
  (t) => [
    unique("leistung_typ_schluessel").on(t.leistungId, t.schluessel),
    check("leistung_typ_einheit", sql`${t.einheit} in ('stueck', 'm2', 'meter', 'pauschale')`),
    check("leistung_typ_nicht_negativ", sql`${t.preisCent} >= 0 and ${t.minutenJe10Einheiten} >= 0`),
    check("leistung_typ_material", sql`${t.materialCent} >= 0 and ${t.materialCent} <= ${t.preisCent}`),
  ],
);

export const zuschlag = innen.table(
  "zuschlag",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    leistungId: uuid("leistung_id")
      .notNull()
      .references(() => leistung.id, { onDelete: "cascade" }),
    gruppe: text("gruppe").notNull(),
    name: text("name").notNull(),
    art: text("art").notNull(),
    /** Basispunkte bei `prozent`, sonst Cent */
    wert: integer("wert").notNull(),
    reihenfolge: integer("reihenfolge").notNull().default(0),
  },
  (t) => [
    index("zuschlag_leistung_idx").on(t.leistungId),
    check("zuschlag_gruppe", sql`${t.gruppe} in ('hoehe', 'verschmutzung', 'erschwernis', 'erstreinigung')`),
    check("zuschlag_art", sql`${t.art} in ('prozent', 'cent_je_einheit', 'cent_fest')`),
    check("zuschlag_wert", sql`${t.wert} >= 0 and (${t.art} <> 'prozent' or ${t.wert} <= 50000)`),
  ],
);

/** Genau eine Zeile (id = 1) */
export const anfahrt = innen.table(
  "anfahrt",
  {
    id: integer("id").primaryKey().default(1),
    inklusiveKm: integer("inklusive_km").notNull().default(20),
    pauschaleCent: integer("pauschale_cent").notNull().default(0),
    centJeKmDarueber: integer("cent_je_km_darueber").notNull().default(0),
    startort: text("startort").notNull().default("Hausham"),
  },
  (t) => [
    check("anfahrt_eine_zeile", sql`${t.id} = 1`),
    check("anfahrt_nicht_negativ", sql`${t.inklusiveKm} >= 0 and ${t.pauschaleCent} >= 0 and ${t.centJeKmDarueber} >= 0`),
  ],
);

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
    erstelltAm: timestamp("erstellt_am", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("mail_versand_anfrage_idx").on(t.anfrageId), check("mail_versand_art", sql`${t.art} in ('foto_link', 'neue_anfrage', 'fotos_da')`)],
);

/** Ort, an dem eine Leistung erbracht wird; gehört zu einem Kontakt in Haben */
export const objekt = innen.table(
  "objekt",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    habenKontaktId: uuid("haben_kontakt_id").notNull(),
    bezeichnung: text("bezeichnung"),
    strasse: text("strasse").notNull(),
    plz: text("plz").notNull(),
    ort: text("ort").notNull(),
    /** Tor, Hund, Wasser, Parken */
    hinweise: text("hinweise"),
    erstelltAm: timestamp("erstellt_am", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("objekt_kontakt_idx").on(t.habenKontaktId)],
);

/** Angebot zu einer Anfrage; die ID ist die externalId in Haben */
export const angebot = innen.table(
  "angebot",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    anfrageId: uuid("anfrage_id")
      .notNull()
      .references(() => anfrage.id, { onDelete: "cascade" }),
    habenKontaktId: uuid("haben_kontakt_id"),
    objektId: uuid("objekt_id").references(() => objekt.id),
    habenAngebotId: uuid("haben_angebot_id").unique(),
    status: text("status").notNull().default("entwurf"),
    habenNummer: text("haben_nummer"),
    gueltigBis: date("gueltig_bis"),
    /** Entfernung für die Anfahrt */
    km: integer("km"),
    /** Schnappschuss der Anfahrtsregel (inklusiveKm, pauschaleCent, centJeKmDarueber) zum Zeitpunkt, an dem km gesetzt wurde */
    anfahrtRegel: jsonb("anfahrt_regel"),
    ersetztDurch: uuid("ersetzt_durch").references((): AnyPgColumn => angebot.id),
    erstelltAm: timestamp("erstellt_am", { withTimezone: true }).notNull().defaultNow(),
    geaendertAm: timestamp("geaendert_am", { withTimezone: true }).notNull().defaultNow(),
    festgeschriebenAm: timestamp("festgeschrieben_am", { withTimezone: true }),
    /** Brutto in Cent, mit dem Haben festgeschrieben hat (maßgeblich, auch wenn Betrieb anders rechnet) */
    habenBruttoCent: integer("haben_brutto_cent"),
    /** Texte des Angebots (an Haben als intro/note); null = Vorgabe aus lib/angebot-texte.ts */
    einleitung: text("einleitung"),
    schluss: text("schluss"),
  },
  (t) => [
    check("angebot_status", sql`${t.status} in ('entwurf', 'festgeschrieben', 'ersetzt')`),
    uniqueIndex("angebot_ein_entwurf").on(t.anfrageId).where(sql`${t.status} = 'entwurf'`),
  ],
);

/** Kalkulation einer Leistung im Angebot; `regeln` ist der Schnappschuss der Preisregeln zum Zeitpunkt der Berechnung */
export const kalkulation = innen.table(
  "kalkulation",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    angebotId: uuid("angebot_id")
      .notNull()
      .references(() => angebot.id, { onDelete: "cascade" }),
    leistungId: uuid("leistung_id")
      .notNull()
      .references(() => leistung.id),
    eingabe: jsonb("eingabe"),
    regeln: jsonb("regeln").notNull(),
    ergebnis: jsonb("ergebnis").notNull(),
    endpreisCent: integer("endpreis_cent").notNull(),
    ueberschriebenCent: integer("ueberschrieben_cent"),
    /** Berechneter Endpreis in dem Moment, in dem von Hand überschrieben wurde (zusammen mit dem Überschreiben gelöscht) */
    ueberschriebenVonCent: integer("ueberschrieben_von_cent"),
    ueberschriebenAm: timestamp("ueberschrieben_am", { withTimezone: true }),
    /** Stelle im Angebot; eine Zählung mit angebot_zeile.reihenfolge (die Anfahrt steht immer zuletzt) */
    reihenfolge: integer("reihenfolge").notNull().default(0),
    /** Text unter der Position; null = Detail des Haben-Artikels */
    text: text("text"),
    /**
     * Hauptleistung, unter der die Kalkulation beim Festschreiben in Haben gruppiert war (null = keine Gruppe). Nur außerhalb des
     * Entwurfs gelesen; der Entwurf folgt den heutigen Einstellungen (`leistung.haupt_leistung_id`).
     */
    festHauptLeistungId: uuid("fest_haupt_leistung_id").references(() => leistung.id, { onDelete: "set null" }),
  },
  (t) => [unique("kalkulation_angebot_leistung").on(t.angebotId, t.leistungId)],
);
