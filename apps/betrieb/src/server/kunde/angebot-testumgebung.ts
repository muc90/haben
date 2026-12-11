/**
 * Gemeinsamer Aufbau der Tests von angebot.ts und angebot-antwort.ts: Versand-Testumgebung (Datenbank, Angebot), dazu eine
 * Verbindung als Rolle betrieb_kunde wie im Kundenteil und Versände mit echtem Link. Nur aus Tests importieren.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { beforeEach } from "vitest";
import type { Kundenart, Termin, VersandInhalt } from "../../lib/annahme.ts";
import { pngDataUrl } from "../../lib/png-testdaten.ts";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import { linkErzeugen } from "../links.ts";
import { DATEIEN, testAngebot, type VersandUmgebung, versandTestumgebung } from "../versand/versand-testumgebung.ts";

/** Montag, 4. Januar 2027: frühester Termin ohne „Sofort beginnen“ ist der 19. Januar */
export const HEUTE = "2027-01-04";
export const FRUEH: Termin = { datum: "2027-01-12", block: "vormittag" };
export const SPAET: Termin = { datum: "2027-01-25", block: "vormittag" };
export const SPAETER: Termin = { datum: "2027-01-26", block: "nachmittag" };
/** Ein lesbares PNG wie aus dem Unterschriftsfeld (RGBA, 8 Bit), über 500 Zeichen */
export const UNTERSCHRIFT = pngDataUrl();

/**
 * Gültig bis, wenn ein Test nichts anderes sagt: weit in der Zukunft. Die Datenbank prüft eine Annahme der Kundenrolle gegen ihre echte
 * Uhr (Migration 0037), die Tests rechnen mit HEUTE; ein naher Tag ließe sie nach diesem Tag scheitern.
 */
export const GUELTIG_BIS = "2099-12-31";

export const INHALT: VersandInhalt = {
  nummer: "AN-2027-0001",
  name: "Maria Huber",
  anrede: "Guten Tag Maria Huber",
  einsatzort: "Seestraße 12, 82319 Starnberg",
  zeilen: [
    { nr: 1, text: "Fensterreinigung", detail: "12 Fenster", bruttoCent: 25000, optional: false, arbeitskosten: true, ustBp: 1900 },
    { nr: 2, text: "Anfahrt", detail: null, bruttoCent: 7100, optional: false, arbeitskosten: true, ustBp: 1900 },
    { nr: 3, text: "Dachrinne leeren", detail: null, bruttoCent: 2800, optional: true, arbeitskosten: false, ustBp: 1900 },
  ],
  summeCent: 32100,
  dauerMinuten: 150,
  rechtstexte: { agb: "AGB beim Versand", widerruf: "Widerruf beim Versand", datenschutz: "Datenschutz beim Versand", geprueft: false },
  zeiten: { vormittagAb: 480, nachmittagAb: 780, blockMinuten: 240 },
};

export type AngebotTestumgebung = VersandUmgebung & {
  /** Als Rolle betrieb_kunde, wie im Kundenteil */
  kunde: Db;
  dateien: string;
};

export type VersandOptionen = {
  art?: Kundenart;
  termine?: Termin[];
  gueltigBis?: string;
  beendet?: "storniert" | "ersetzt";
  termineSpaeter?: boolean;
  inhalt?: VersandInhalt;
  /** PDF und Anlage unter DATEIEN/angebote/ ablegen */
  dateien?: boolean;
};

export function angebotTestumgebung(): AngebotTestumgebung {
  const u = versandTestumgebung() as AngebotTestumgebung;
  u.dateien = DATEIEN;
  // Nach dem beforeEach der Versand-Umgebung (erst dort kommt die Datenbank an); eine Verbindungsgruppe je Rolle und Datei
  beforeEach(() => {
    u.kunde ??= drizzle(u.testDb.sql("kunde"), { schema }) as unknown as Db;
  });
  return u;
}

/** Ein verschickter Versand mit echtem Link (Token) und Vorschlägen, wie versenden.ts ihn anlegt */
export async function versandMitLink(u: AngebotTestumgebung, o: VersandOptionen = {}): Promise<{ versandId: string; token: string }> {
  const { angebotId, anfrageId } = await testAngebot(u);
  const versandId = crypto.randomUUID();
  const eigentuemer = drizzle(u.sql, { schema }) as unknown as Db;
  const link = await linkErzeugen(eigentuemer, { anfrageId, zweck: "angebot", inhalt: { versandId }, gueltigTage: 400 });
  const pdf = `angebote/${versandId}.pdf`;
  const anlage = `angebote/${versandId}-anlage.pdf`;
  await u.sql`insert into kunde.versand (id, angebot_id, link_id, kundenart, inhalt, pdf_datei, pdf_sha256, anlage_datei, gueltig_bis, termine_spaeter, beendet)
    values (${versandId}, ${angebotId}, ${link.id}, ${o.art ?? "privat"}, ${JSON.stringify(o.inhalt ?? INHALT)}::jsonb, ${pdf}, 'x', ${anlage},
      ${o.gueltigBis ?? GUELTIG_BIS}, ${o.termineSpaeter ?? false}, ${o.beendet ?? null})`;
  for (const t of o.termine ?? [FRUEH, SPAET, SPAETER]) {
    await u.sql`insert into kunde.terminvorschlag (versand_id, datum, block) values (${versandId}, ${t.datum}, ${t.block})`;
  }
  if (o.dateien) {
    await mkdir(join(u.dateien, "angebote"), { recursive: true });
    await writeFile(join(u.dateien, pdf), "%PDF-1.7 Angebot");
    await writeFile(join(u.dateien, anlage), "%PDF-1.7 Anlage");
  }
  return { versandId, token: link.token };
}

/**
 * Ein angenommener Versand, wie er nach Schritt 1 des Laufs aussieht: Annahme (online, `angenommenAm`, Termin SPAET), keine Buchung,
 * keine Vorschläge mehr; `neueTermine` legt danach neue Vorschläge an (wie „Neue Terminvorschläge“ des Inhabers).
 */
export async function angenommenerVersand(
  u: AngebotTestumgebung,
  o: VersandOptionen & {
    sofort?: boolean | null;
    angenommenAm?: string;
    ohneTermin?: boolean;
    neueTermine?: Termin[];
    /** Was Schritt 1 in den Versand spiegelt; ohne: noch nicht verarbeitet */
    terminStand?: "geplant" | "offen";
    geplant?: Termin;
  } = {},
): Promise<{ versandId: string; token: string }> {
  const v = await versandMitLink(u, { ...o, termine: [] });
  const sofort = o.sofort === undefined ? (o.art === "firma" ? null : false) : o.sofort;
  const termin = o.ohneTermin ? null : SPAET;
  await u.sql`insert into kunde.annahme (versand_id, weg, name, sofort_beginnen, datum, block, angenommen_am)
    values (${v.versandId}, 'online', 'Maria Huber', ${sofort}, ${termin?.datum ?? null}, ${termin?.block ?? null}, ${o.angenommenAm ?? "2027-01-04T10:00:00Z"})`;
  if (o.terminStand) {
    await u.sql`update kunde.versand set termin_stand = ${o.terminStand}, termin_datum = ${o.geplant?.datum ?? null}, termin_block = ${o.geplant?.block ?? null}
      where id = ${v.versandId}`;
  }
  for (const t of o.neueTermine ?? []) {
    await u.sql`insert into kunde.terminvorschlag (versand_id, datum, block) values (${v.versandId}, ${t.datum}, ${t.block})`;
  }
  return v;
}

/**
 * Die Datenbank mit einer Schranke: Jede Transaktion wartet vor ihrer ersten Anweisung auf `vor` (zwei Kunden gleichzeitig). Ersetzt
 * einen Test-Haken in der Signatur der Funktionen; die Prüfungen vor der Transaktion laufen ungehindert.
 */
export function mitSchranke(db: Db, vor: () => Promise<void>): Db {
  return new Proxy(db, {
    get(ziel, name, empfaenger) {
      if (name !== "transaction") return Reflect.get(ziel, name, empfaenger);
      return (arbeit: (tx: unknown) => Promise<unknown>) =>
        ziel.transaction(async (tx) => {
          await vor();
          return arbeit(tx);
        });
    },
  });
}

/** Eine Schranke für `anzahl` Beteiligte: Erst wenn alle angekommen sind, geht es für alle weiter */
export function schranke(anzahl: number): () => Promise<void> {
  let warten = anzahl;
  let los: () => void = () => {};
  const offen = new Promise<void>((r) => {
    los = r;
  });
  return async () => {
    warten -= 1;
    if (warten === 0) los();
    await offen;
  };
}
