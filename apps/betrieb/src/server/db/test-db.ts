import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

export type Rolle = "eigentuemer" | "innen" | "kunde";

export interface BetriebTestDb {
  url(rolle: Rolle): string;
  sql(rolle: Rolle): postgres.Sql;
  close(): Promise<void>;
}

const ROLLEN = { innen: "betrieb_innen", kunde: "betrieb_kunde" } as const;
const PASSWORT = "betrieb";

function mitDatenbank(url: string, datenbank: string, benutzer?: { name: string; passwort: string }): string {
  const u = new URL(url);
  u.pathname = `/${datenbank}`;
  if (benutzer) {
    u.username = benutzer.name;
    u.password = benutzer.passwort;
  }
  return u.toString();
}

/**
 * Rollen gelten für den ganzen Server. Vitest startet Testdateien parallel, also können zwei Läufe die Rolle gleichzeitig
 * anlegen: "existiert schon" (42710) und die Kollision im Katalog (23505) sind kein Fehler.
 */
async function rolleAnlegen(admin: postgres.Sql, name: string): Promise<void> {
  const [vorhanden] = await admin`select 1 from pg_roles where rolname = ${name}`;
  if (vorhanden) return;
  try {
    await admin.unsafe(`create role ${name} login password '${PASSWORT}'`);
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code !== "42710" && code !== "23505") throw error;
  }
}

/** Frische Datenbank betrieb_t_<zufall> auf dem Server aus TEST_DATABASE_URL, migriert wie in der Entwicklung */
export async function betriebTestDb(): Promise<BetriebTestDb> {
  const basis = process.env.TEST_DATABASE_URL;
  if (!basis) throw new Error("TEST_DATABASE_URL fehlt");
  const name = `betrieb_t_${randomBytes(6).toString("hex")}`;
  const admin = postgres(basis, { max: 1, onnotice: () => {} });
  const offen = new Set<postgres.Sql>();
  try {
    await rolleAnlegen(admin, ROLLEN.innen);
    await rolleAnlegen(admin, ROLLEN.kunde);
    await admin.unsafe(`create database ${name}`);
  } finally {
    await admin.end();
  }

  const urls: Record<Rolle, string> = {
    eigentuemer: mitDatenbank(basis, name),
    innen: mitDatenbank(basis, name, { name: ROLLEN.innen, passwort: PASSWORT }),
    kunde: mitDatenbank(basis, name, { name: ROLLEN.kunde, passwort: PASSWORT }),
  };

  const sql = (rolle: Rolle): postgres.Sql => {
    const client = postgres(urls[rolle], { max: 2, onnotice: () => {} });
    offen.add(client);
    return client;
  };

  try {
    const eigentuemer = postgres(urls.eigentuemer, { max: 1, onnotice: () => {} });
    try {
      await migrate(drizzle(eigentuemer), { migrationsFolder: fileURLToPath(new URL("../../../drizzle", import.meta.url)) });
    } finally {
      await eigentuemer.end();
    }
  } catch (error) {
    await loeschen(basis, name);
    throw error;
  }

  return {
    url: (rolle) => urls[rolle],
    sql,
    async close() {
      await Promise.all([...offen].map((c) => c.end({ timeout: 2 })));
      offen.clear();
      await loeschen(basis, name);
    },
  };
}

async function loeschen(basis: string, name: string): Promise<void> {
  const admin = postgres(basis, { max: 1, onnotice: () => {} });
  try {
    await admin.unsafe(`drop database if exists ${name} with (force)`);
  } finally {
    await admin.end();
  }
}
