import { randomBytes } from "node:crypto";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

export type Rolle = "eigentuemer" | "innen" | "kunde";

export interface BetriebTestDb {
  url(rolle: Rolle): string;
  /** Die Verbindungsgruppe der Rolle: bei jedem Aufruf dieselbe, `close()` beendet alle */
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

const MIGRATIONEN = fileURLToPath(new URL("../../../drizzle", import.meta.url));

/**
 * Führt die Migrationen aus, mit `bis` nur bis zu dieser einschließlich (Tag wie im Journal, etwa „0022_anfrage_kanaele“). Ein späterer
 * Aufruf ohne `bis` holt den Rest nach; so lassen sich Datenumwandlungen einer Migration an alten Daten prüfen.
 */
export async function migrieren(url: string, optionen: { bis?: string } = {}): Promise<void> {
  let ordner = MIGRATIONEN;
  if (optionen.bis) {
    ordner = await mkdtemp(join(tmpdir(), "betrieb-migrationen-"));
    await cp(MIGRATIONEN, ordner, { recursive: true });
    const pfad = join(ordner, "meta", "_journal.json");
    const journal = JSON.parse(await readFile(pfad, "utf8")) as { entries: { tag: string }[] };
    const i = journal.entries.findIndex((e) => e.tag === optionen.bis);
    if (i < 0) throw new Error(`Die Migration ${optionen.bis} gibt es nicht`);
    await writeFile(pfad, JSON.stringify({ ...journal, entries: journal.entries.slice(0, i + 1) }));
  }
  const client = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await migrate(drizzle(client), { migrationsFolder: ordner });
  } finally {
    await client.end();
    if (ordner !== MIGRATIONEN) await rm(ordner, { recursive: true, force: true });
  }
}

/** Frische Datenbank betrieb_t_<zufall> auf dem Server aus TEST_DATABASE_URL, migriert wie in der Entwicklung (mit `bis` nur bis dahin) */
export async function betriebTestDb(optionen: { bis?: string } = {}): Promise<BetriebTestDb> {
  const basis = process.env.TEST_DATABASE_URL;
  if (!basis) throw new Error("TEST_DATABASE_URL fehlt");
  const name = `betrieb_t_${randomBytes(6).toString("hex")}`;
  const admin = postgres(basis, { max: 1, onnotice: () => {} });
  const offen = new Map<Rolle, postgres.Sql>();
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

  // Je Rolle eine Verbindungsgruppe für die ganze Testdatei, beim ersten Aufruf geöffnet. Eine neue je Aufruf füllte bei Dateien, die
  // `sql(rolle)` in jedem Test aufrufen, max_connections des Testservers; parallel laufende Dateien warteten dann bis zum Timeout.
  // Vier statt zwei: Mehrere Teile einer Datei teilen sich jetzt die Gruppe, auch während ein Test eine Transaktion offen hält.
  const sql = (rolle: Rolle): postgres.Sql => {
    const vorhanden = offen.get(rolle);
    if (vorhanden) return vorhanden;
    const client = postgres(urls[rolle], { max: 4, onnotice: () => {} });
    offen.set(rolle, client);
    return client;
  };

  try {
    await migrieren(urls.eigentuemer, optionen);
  } catch (error) {
    await loeschen(basis, name);
    throw error;
  }

  return {
    url: (rolle) => urls[rolle],
    sql,
    async close() {
      await Promise.all([...offen.values()].map((c) => c.end({ timeout: 2 })));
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
