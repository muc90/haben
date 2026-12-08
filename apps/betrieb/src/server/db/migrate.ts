import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

// Läuft mit dem Eigentümer der Datenbank, nicht mit einer der App-Rollen
const url = process.env.BETRIEB_MIGRATION_DATABASE_URL;
if (!url) throw new Error("BETRIEB_MIGRATION_DATABASE_URL fehlt");

// Eine Verbindung: die Sperre gilt für die Sitzung, in der auch migriert wird
const client = postgres(url, { max: 1, onnotice: () => {} });
const LOCK = 0x62657472; // "betr"
try {
  await client`select pg_advisory_lock(${LOCK})`;
  await migrate(drizzle(client), { migrationsFolder: fileURLToPath(new URL("../../../drizzle", import.meta.url)) });
  await client`select pg_advisory_unlock(${LOCK})`;
} finally {
  await client.end();
}
console.log("Migrationen angewendet");
