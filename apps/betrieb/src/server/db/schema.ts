import { sql } from "drizzle-orm";
import { boolean, check, index, integer, pgSchema, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";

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

// Einstellungen (Innenteil): Beträge in Cent, Prozente in Basispunkten (1 % = 100). Den Grundpreis liefert der Haben-Artikel, er steht hier nicht.

export const leistung = innen.table(
  "leistung",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    schluessel: text("schluessel").notNull().unique(),
    name: text("name").notNull(),
    /** Artikel in Haben (Grundpreis = unitPrice); null, solange keiner gewählt ist */
    habenArtikelId: uuid("haben_artikel_id"),
    eingabeEinheit: text("eingabe_einheit").notNull(),
    mindestpreisCent: integer("mindestpreis_cent").notNull().default(0),
    minutenJe10Einheiten: integer("minuten_je_10_einheiten").notNull().default(0),
    ruestzeitMinuten: integer("ruestzeit_minuten").notNull().default(0),
    /** Erinnerung an die nächste Reinigung nach so vielen Monaten; null = keine */
    erinnerungMonate: integer("erinnerung_monate"),
    aktiv: boolean("aktiv").notNull().default(true),
    reihenfolge: integer("reihenfolge").notNull().default(0),
  },
  (t) => [
    check("leistung_einheit", sql`${t.eingabeEinheit} in ('m2', 'modul', 'meter', 'pauschale', 'typen')`),
    check("leistung_nicht_negativ", sql`${t.mindestpreisCent} >= 0 and ${t.minutenJe10Einheiten} >= 0 and ${t.ruestzeitMinuten} >= 0`),
    check("leistung_erinnerung", sql`${t.erinnerungMonate} is null or ${t.erinnerungMonate} > 0`),
  ],
);

/** Typen einer Leistung mit eigenem Preis je Stück oder m² (bisher nur die Fensterreinigung); die Liste ist fest, siehe lib/katalog.ts */
export const leistungTyp = innen.table(
  "leistung_typ",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    leistungId: uuid("leistung_id")
      .notNull()
      .references(() => leistung.id, { onDelete: "cascade" }),
    schluessel: text("schluessel").notNull(),
    name: text("name").notNull(),
    einheit: text("einheit").notNull(),
    preisCent: integer("preis_cent").notNull().default(0),
    minutenJe10Einheiten: integer("minuten_je_10_einheiten").notNull().default(0),
    aktiv: boolean("aktiv").notNull().default(true),
    reihenfolge: integer("reihenfolge").notNull().default(0),
  },
  (t) => [
    unique("leistung_typ_schluessel").on(t.leistungId, t.schluessel),
    check("leistung_typ_einheit", sql`${t.einheit} in ('stueck', 'm2')`),
    check("leistung_typ_nicht_negativ", sql`${t.preisCent} >= 0 and ${t.minutenJe10Einheiten} >= 0`),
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
