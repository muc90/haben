// Nur für die Entwicklung: Testanfrage mit Foto-Link für die Prüfung der Foto-Seite im Browser anlegen und wieder löschen.
// Läuft im Innenteil-Container (Rolle betrieb_innen aus BETRIEB_DATABASE_URL, Fotos unter BETRIEB_DATEIEN):
//   docker compose exec -T -u bun -w /app/apps/betrieb betrieb-innen bun scripts/foto-testlink.ts anlegen
//   docker compose exec -T -u bun -w /app/apps/betrieb betrieb-innen bun scripts/foto-testlink.ts loeschen
// Erkennbar sind die Testanfragen am Namen; „loeschen“ entfernt alle davon samt Link, Angaben, Fotos und Dateien.
import { rm, rmdir } from "node:fs/promises";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import type { Db } from "../src/server/db/index.ts";
import * as schema from "../src/server/db/schema.ts";
import { linkErzeugen } from "../src/server/links.ts";

const NAME = "Testanfrage Fotoseite";

const url = process.env.BETRIEB_DATABASE_URL;
const dateien = process.env.BETRIEB_DATEIEN;
if (!url || !dateien) throw new Error("BETRIEB_DATABASE_URL und BETRIEB_DATEIEN müssen gesetzt sein (im Container betrieb-innen ausführen)");

const sql = postgres(url, { max: 1, onnotice: () => {} });
const db = drizzle(sql, { schema }) as unknown as Db;

async function anlegen() {
  const id = crypto.randomUUID();
  await sql`insert into kunde.anfrage (id, kanal, name, ort, leistungen) values (${id}, 'manuell', ${NAME}, 'Hausham', ${["fenster", "solar"]})`;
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
  const zeilen = await sql<{ id: string }[]>`delete from kunde.anfrage where name = ${NAME} returning id`;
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
