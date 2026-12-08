import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "../env.ts";
import * as schema from "./schema.ts";

// Die Rolle steckt in der URL: betrieb_innen im Innenteil, betrieb_kunde im Kundenteil
const client = postgres(env().databaseUrl, { max: 10 });

export const db = drizzle(client, { schema });

/** Schließt die Verbindungen, damit der Prozess sich beenden kann */
export async function closeDatabase(timeoutSeconds = 5): Promise<void> {
  await client.end({ timeout: timeoutSeconds });
}

export type Db = typeof db;
export { schema };
