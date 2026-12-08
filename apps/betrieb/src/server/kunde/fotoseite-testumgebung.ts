/** Gemeinsamer Aufbau der Tests von fotoseite*.ts: Testdatenbank, zwei Anfragen mit Foto-Link, temporärer Ordner für Fotos */
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import type { Db } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import type { BetriebTestDb } from "../db/test-db.ts";
import { linkErzeugen } from "../links.ts";

export const ANFRAGE_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
export const ANFRAGE_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

export type FotoTestumgebung = {
  testDb: BetriebTestDb;
  admin: ReturnType<BetriebTestDb["sql"]>;
  /** Als Rolle betrieb_kunde, wie im Kundenteil */
  db: Db;
  dateien: string;
  tokenA: string;
  tokenB: string;
  /** Legt Anfragen und Links neu an und leert den Ordner */
  zuruecksetzen(): Promise<void>;
  /** Alle Dateien unter fotos/, relativ */
  dateienListe(): Promise<string[]>;
  schliessen(): Promise<void>;
};

export async function fotoTestumgebung(): Promise<FotoTestumgebung> {
  const { betriebTestDb } = await import("../db/test-db.ts");
  const testDb = await betriebTestDb();
  const admin = testDb.sql("eigentuemer");
  const eigentuemer = drizzle(admin, { schema }) as unknown as Db;
  const db = drizzle(testDb.sql("kunde"), { schema }) as unknown as Db;
  const dateien = await mkdtemp(join(tmpdir(), "betrieb-fotos-"));

  const u: FotoTestumgebung = {
    testDb,
    admin,
    db,
    dateien,
    tokenA: "",
    tokenB: "",
    async zuruecksetzen() {
      await admin`delete from kunde.anfrage`;
      await rm(join(dateien, "fotos"), { recursive: true, force: true });
      for (const [id, name, leistungen] of [
        [ANFRAGE_A, "Huber", ["fenster", "solar"]],
        [ANFRAGE_B, "Berger", ["solar"]],
      ] as const) {
        await admin`insert into kunde.anfrage (id, kanal, name, ort, leistungen) values (${id}, 'website', ${name}, 'Hausham', ${[...leistungen]})`;
      }
      u.tokenA = (
        await linkErzeugen(eigentuemer, {
          anfrageId: ANFRAGE_A,
          zweck: "fotos",
          inhalt: { anrede: "Guten Tag Maria Huber", leistungen: ["fenster", "solar"], fenstertypen: ["klein", "normal", "gelaender"] },
        })
      ).token;
      u.tokenB = (
        await linkErzeugen(eigentuemer, { anfrageId: ANFRAGE_B, zweck: "fotos", inhalt: { anrede: "Guten Tag Max Berger", leistungen: ["solar"] } })
      ).token;
    },
    async dateienListe() {
      try {
        return (await readdir(join(dateien, "fotos"), { recursive: true, withFileTypes: true }))
          .filter((e) => e.isFile())
          .map((e) => join(e.parentPath, e.name).slice(dateien.length + 1))
          .sort();
      } catch {
        return [];
      }
    },
    async schliessen() {
      await testDb.close();
      await rm(dateien, { recursive: true, force: true });
    },
  };
  return u;
}
