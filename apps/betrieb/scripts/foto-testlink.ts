// Nur für die Entwicklung: Testanfrage mit Foto-Link für die Prüfung der Foto-Seite im Browser anlegen und wieder löschen.
// „rechner“ legt stattdessen eine Testanfrage mit Angaben und erzeugten Fotos für die Prüfung des Rechners an.
// Läuft im Innenteil-Container (Rolle betrieb_innen aus BETRIEB_DATABASE_URL, Fotos unter BETRIEB_DATEIEN):
//   docker compose exec -T -u bun -w /app/apps/betrieb betrieb-innen bun scripts/foto-testlink.ts anlegen
//   docker compose exec -T -u bun -w /app/apps/betrieb betrieb-innen bun scripts/foto-testlink.ts rechner
//   docker compose exec -T -u bun -w /app/apps/betrieb betrieb-innen bun scripts/foto-testlink.ts loeschen
// Erkennbar sind die Testanfragen an Name, Kanal „manuell“ und der Markierung in der Nachricht zusammen; „loeschen“ entfernt nur
// solche samt Link, Angaben, Fotos, Angebot mit Kalkulation und Dateien. Das Skript läuft nur, wenn die Adressen der Teile auf localhost zeigen.
import { rm, rmdir } from "node:fs/promises";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import sharp from "sharp";
import type { Db } from "../src/server/db/index.ts";
import * as schema from "../src/server/db/schema.ts";
import { fotoDatei, fotoSpeichern } from "../src/server/fotos/ablage.ts";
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

/** Ein schlichtes Testbild (Fläche mit Beschriftung), damit die Fotospalte etwas zeigt */
async function testbild(text: string, farbe: string): Promise<Uint8Array> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="${farbe}"/><text x="400" y="320" font-size="56" font-family="sans-serif" fill="#fff" text-anchor="middle">${text}</text></svg>`;
  return new Uint8Array(await sharp(Buffer.from(svg)).jpeg({ quality: 70 }).toBuffer());
}

/** Testanfrage für den Rechner: Fenster, Wintergarten und Solar mit Angaben des Kunden und je Schritt einem Foto */
async function rechner() {
  const id = crypto.randomUUID();
  const leistungen = ["fenster", "wintergarten", "solar"];
  await sql`insert into kunde.anfrage (id, kanal, name, ort, leistungen, nachricht) values (${id}, 'manuell', ${NAME}, 'Hausham', ${leistungen}, ${MARKE})`;
  const angaben: [string, number | null, string | null][] = [
    ["fenster.normal", 9, null],
    ["fenster.tuer", 2, null],
    ["fenster.gelaender", 6.5, null],
    ["wintergarten.flaeche", 24, null],
    ["solar.module", 18, null],
    ["hinweise", null, "Tor hinten links, Hund im Garten"],
  ];
  for (const [schluessel, menge, text] of angaben) {
    await sql`insert into kunde.angabe (anfrage_id, schluessel, menge, text) values (${id}, ${schluessel}, ${menge}, ${text})`;
  }
  const fotos: [string, string, string][] = [
    ["hausseiten", "Hausseite Süd", "#4a7a9c"],
    ["hausseiten", "Hausseite West", "#5b8c5a"],
    ["fenster", "Fenster normal", "#8c6d5a"],
    ["wintergarten", "Wintergarten", "#6d5a8c"],
    ["solar", "Solardach", "#3c4859"],
  ];
  for (const [schritt, text, farbe] of fotos) {
    const fotoId = crypto.randomUUID();
    const jpeg = await testbild(text, farbe);
    await fotoSpeichern(dateien as string, id, fotoId, jpeg);
    await sql`insert into kunde.foto (id, anfrage_id, schritt, datei, breite, hoehe, bytes, quelle)
      values (${fotoId}, ${id}, ${schritt}, ${fotoDatei(id, fotoId)}, 800, 600, ${jpeg.byteLength}, 'kunde')`;
  }
  const basis = process.env.BETRIEB_AUTH_URL ?? "http://localhost:3100";
  console.log(`Testanfrage ${id} für den Rechner angelegt`);
  console.log(`${basis}/anfragen/${id}`);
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
  else if (befehl === "rechner") await rechner();
  else if (befehl === "loeschen") await loeschen();
  else console.error("Aufruf: bun scripts/foto-testlink.ts anlegen | rechner | loeschen");
} finally {
  await sql.end();
}
