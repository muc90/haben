// Nur für die Entwicklung (Spec §11.3): Testdaten für die Plantafel anlegen und wieder löschen. Bis zur Annahme in Phase 6
// entstehen Aufträge nur hier: je Testkunde eine Anfrage, ein Einsatzort, ein Entwurfs-Angebot mit Kalkulation und der Auftrag
// dazu; dazu zwei Anfragen „Besichtigung nötig“. Läuft im Innenteil-Container (Rolle betrieb_innen aus BETRIEB_DATABASE_URL):
//   docker compose exec -T -u bun -w /app/apps/betrieb betrieb-innen bun scripts/plan-testdaten.ts anlegen
//   docker compose exec -T -u bun -w /app/apps/betrieb betrieb-innen bun scripts/plan-testdaten.ts loeschen
// Erkennbar sind die Testdaten an Name („Test Plantafel …“), Kanal „manuell“ und der Markierung in der Nachricht zusammen
// (Einsatzorte an Bezeichnung und Markierung in den Hinweisen). „loeschen“ entfernt nur solche, samt Angebot, Kalkulation,
// Auftrag und allen Planeinträgen dazu; echte Daten bleiben unberührt. Das Skript läuft nur, wenn die Adressen auf localhost zeigen.
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import type { Db } from "../src/server/db/index.ts";
import * as schema from "../src/server/db/schema.ts";
import { leistungenLaden } from "../src/server/angebote/regeln.ts";
import { auftragAnlegen } from "../src/server/plan/auftraege.ts";

const NAME = "Test Plantafel";
const MARKE = "[plantest] angelegt von scripts/plan-testdaten.ts, nur Entwicklung";

for (const name of ["BETRIEB_AUTH_URL", "BETRIEB_KUNDE_URL"]) {
  const wert = process.env[name];
  const host = wert ? URL.parse(wert)?.hostname : "localhost";
  if (host !== "localhost" && host !== "127.0.0.1") throw new Error(`${name} zeigt nicht auf localhost (${wert}); das Skript ist nur für die Entwicklung`);
}
const url = process.env.BETRIEB_DATABASE_URL;
if (!url) throw new Error("BETRIEB_DATABASE_URL muss gesetzt sein (im Container betrieb-innen ausführen)");

const sql = postgres(url, { max: 1, onnotice: () => {} });
const db = drizzle(sql, { schema }) as unknown as Db;

type Kunde = { name: string; strasse: string; plz: string; ort: string; wunsch: string | null; minuten: Record<string, number> };
/** Orte rund um Hausham, Minuten je Leistung (Kalkulation ohne Abbau) */
const KUNDEN: Kunde[] = [
  { name: "Huber", strasse: "Rathausplatz 1", plz: "83734", ort: "Hausham", wunsch: "möglichst bald", minuten: { fenster: 120 } },
  { name: "Maier", strasse: "Marktplatz 1", plz: "83714", ort: "Miesbach", wunsch: "ab März", minuten: { fenster: 90, solar: 60 } },
  { name: "Rieder", strasse: "Rathausstraße 1", plz: "83727", ort: "Schliersee", wunsch: null, minuten: { solar: 45 } },
  { name: "Gruber", strasse: "Rathausplatz 1", plz: "83684", ort: "Tegernsee", wunsch: "Frühjahr", minuten: { fenster: 240 } },
  { name: "Steiner", strasse: "Rathausplatz 1", plz: "83703", ort: "Gmund am Tegernsee", wunsch: "vor Ostern", minuten: { fenster: 420 } },
  { name: "Bauer", strasse: "Marktplatz 1", plz: "83607", ort: "Holzkirchen", wunsch: null, minuten: { fenster: 60 } },
];
const BESICHTIGUNG = [
  { name: "Wimmer", strasse: "Rathausplatz 1", plz: "83737", ort: "Irschenberg" },
  { name: "Lechner", strasse: "Rathausplatz 2", plz: "83734", ort: "Hausham" },
];

async function vorhanden(): Promise<number> {
  const [z] = await sql`select count(*)::int as n from kunde.anfrage where name like ${`${NAME} %`} and kanal = 'manuell' and nachricht = ${MARKE}`;
  return z?.n ?? 0;
}

async function anlegen() {
  if ((await vorhanden()) > 0) throw new Error("Es gibt schon Testdaten der Plantafel; erst „loeschen“ aufrufen");
  const leistungen = await leistungenLaden(db);
  for (const k of KUNDEN) {
    const anfrageId = crypto.randomUUID();
    const schluessel = Object.keys(k.minuten);
    await sql`insert into kunde.anfrage (id, kanal, name, strasse, plz, ort, leistungen, wunschzeitraum, nachricht)
      values (${anfrageId}, 'manuell', ${`${NAME} ${k.name}`}, ${k.strasse}, ${k.plz}, ${k.ort}, ${schluessel}, ${k.wunsch}, ${MARKE})`;
    const [o] = await sql`insert into innen.objekt (haben_kontakt_id, bezeichnung, strasse, plz, ort, hinweise)
      values (${crypto.randomUUID()}, ${NAME}, ${k.strasse}, ${k.plz}, ${k.ort}, ${MARKE}) returning id`;
    const [a] = await sql`insert into innen.angebot (anfrage_id, objekt_id) values (${anfrageId}, ${o?.id}) returning id`;
    for (const [s, minuten] of Object.entries(k.minuten)) {
      const l = leistungen.find((x) => x.schluessel === s);
      if (!l) throw new Error(`Leistung ${s} fehlt`);
      const ergebnis = {
        leistung: s,
        summeCent: 0,
        endpreisCent: 0,
        mindestGegriffen: false,
        minuten,
        umfangText: "Testdaten Plantafel",
        positionen: [],
        fehler: [],
      };
      await sql`insert into innen.kalkulation (angebot_id, leistung_id, regeln, ergebnis, endpreis_cent)
        values (${a?.id}, ${l.id}, ${JSON.stringify(l.regeln)}::jsonb, ${JSON.stringify(ergebnis)}::jsonb, 0)`;
    }
    const auftragId = await auftragAnlegen(db, a?.id as string);
    console.log(`Auftrag ${auftragId}: ${NAME} ${k.name}, ${k.ort}`);
  }
  for (const b of BESICHTIGUNG) {
    await sql`insert into kunde.anfrage (id, kanal, status, name, strasse, plz, ort, leistungen, nachricht)
      values (${crypto.randomUUID()}, 'manuell', 'besichtigung', ${`${NAME} ${b.name}`}, ${b.strasse}, ${b.plz}, ${b.ort}, ${["fenster"]}, ${MARKE})`;
  }
  console.log(`${KUNDEN.length} Testaufträge und ${BESICHTIGUNG.length} Anfragen „Besichtigung nötig“ angelegt`);
}

async function loeschen() {
  const ergebnis = await sql.begin(async (tx) => {
    const anfragen = await tx`select id from kunde.anfrage where name like ${`${NAME} %`} and kanal = 'manuell' and nachricht = ${MARKE}`;
    const ids = anfragen.map((z) => z.id as string);
    // Aufträge zuerst (Planeinträge hängen per Kaskade daran), dann die Anfragen (Angebot, Kalkulation, Besichtigungen per Kaskade)
    const auftraege = ids.length ? await tx`delete from innen.auftrag where anfrage_id in ${tx(ids)} returning id` : [];
    if (ids.length) await tx`delete from kunde.anfrage where id in ${tx(ids)}`;
    const objekte = await tx`delete from innen.objekt where bezeichnung = ${NAME} and hinweise = ${MARKE} returning id`;
    return { anfragen: ids.length, auftraege: auftraege.length, objekte: objekte.length };
  });
  console.log(`Gelöscht: ${ergebnis.anfragen} Testanfragen, ${ergebnis.auftraege} Aufträge samt Planeinträgen, ${ergebnis.objekte} Einsatzorte`);
}

try {
  const befehl = process.argv[2];
  if (befehl === "anlegen") await anlegen();
  else if (befehl === "loeschen") await loeschen();
  else console.error("Aufruf: bun scripts/plan-testdaten.ts anlegen | loeschen");
} finally {
  await sql.end();
}
