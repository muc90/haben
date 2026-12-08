// Nur für die Entwicklung: Testanfrage mit Foto-Link für die Prüfung der Foto-Seite im Browser anlegen und wieder löschen.
// Läuft im Innenteil-Container (Rolle betrieb_innen aus BETRIEB_DATABASE_URL, Fotos unter BETRIEB_DATEIEN):
//   docker compose exec -T -u bun -w /app/apps/betrieb betrieb-innen bun scripts/foto-testlink.ts anlegen
//   docker compose exec -T -u bun -w /app/apps/betrieb betrieb-innen bun scripts/foto-testlink.ts loeschen
// Erkennbar sind die Testanfragen an Name, Kanal „manuell“ und der Markierung in der Nachricht zusammen; „loeschen“ entfernt nur
// solche samt Link, Angaben, Fotos und Dateien. Das Skript läuft nur, wenn die Adressen der Teile auf localhost zeigen.
import { rm, rmdir } from "node:fs/promises";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import type { Db } from "../src/server/db/index.ts";
import * as schema from "../src/server/db/schema.ts";
import { linkErzeugen } from "../src/server/links.ts";

const NAME = "Testanfrage Fotoseite";
const MARKE = "[testlink] angelegt von scripts/foto-testlink.ts, nur Entwicklung";

/** Nur auf einem Entwicklungsrechner: Alle gesetzten Adressen müssen auf localhost zeigen */
for (const name of ["BETRIEB_AUTH_URL", "BETRIEB_KUNDE_URL"]) {
  const wert = process.env[name];
  const host = wert ? URL.parse(wert)?.hostname : "localhost";
  if (host !== "localhost" && host !== "127.0.0.1") throw new Error(`${name} zeigt nicht auf localhost (${wert}); das Skript ist nur für die Entwicklung`);
}

const url = process.env.BETRIEB_DATABASE_URL;
const dateien = process.env.BETRIEB_DATEIEN;
if (!url || !dateien) throw new Error("BETRIEB_DATABASE_URL und BETRIEB_DATEIEN müssen gesetzt sein (im Container betrieb-innen ausführen)");

const sql = postgres(url, { max: 1, onnotice: () => {} });
const db = drizzle(sql, { schema }) as unknown as Db;

async function anlegen() {
  const id = crypto.randomUUID();
  await sql`insert into kunde.anfrage (id, kanal, name, ort, leistungen, nachricht) values (${id}, 'manuell', ${NAME}, 'Hausham', ${["fenster", "solar"]}, ${MARKE})`;
  const { token, gueltigBis } = await linkErzeugen(db, {
    anfrageId: id,
    zweck: "fotos",
    inhalt: { anrede: "Guten Tag Maria Huber", leistungen: ["fenster", "solar"] },
  });
  const basis = process.env.BETRIEB_KUNDE_URL ?? "http://localhost:3101";
  console.log(`Testanfrage ${id} angelegt, Link gültig bis ${gueltigBis.toISOString()}`);
  console.log(`${basis}/k/f/${token}`);
}

async function loeschen() {
  const zeilen = await sql<{ id: string }[]>`delete from kunde.anfrage where name = ${NAME} and kanal = 'manuell' and nachricht = ${MARKE} returning id`;
  for (const { id } of zeilen) {
    if (!/^[0-9a-f-]{36}$/.test(id)) continue;
    await rm(join(dateien as string, "fotos", id), { recursive: true, force: true });
  }
  // Den Ordner fotos/ nur entfernen, wenn er danach leer ist; echte Fotos bleiben unberührt
  await rmdir(join(dateien as string, "fotos")).catch(() => {});
  console.log(`${zeilen.length} Testanfrage(n) samt Dateien gelöscht`);
}

try {
  const befehl = process.argv[2];
  if (befehl === "anlegen") await anlegen();
  else if (befehl === "loeschen") await loeschen();
  else console.error("Aufruf: bun scripts/foto-testlink.ts anlegen | loeschen");
} finally {
  await sql.end();
}
