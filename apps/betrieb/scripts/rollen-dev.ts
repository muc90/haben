// Richtet in der Entwicklung die Rollen betrieb_innen und betrieb_kunde (Passwort "betrieb") und die Datenbank betrieb ein,
// falls sie fehlen. Läuft als Superuser des Dienstes db: B bun apps/betrieb/scripts/rollen-dev.ts
import postgres from "postgres";

const url = process.env.BETRIEB_ADMIN_URL ?? "postgres://haben:haben@db:5432/haben";
const sql = postgres(url, { max: 1, onnotice: () => {} });
try {
  for (const rolle of ["betrieb_innen", "betrieb_kunde"]) {
    const [vorhanden] = await sql`select 1 from pg_roles where rolname = ${rolle}`;
    if (vorhanden) {
      console.log(`Rolle ${rolle} existiert schon`);
      continue;
    }
    await sql.unsafe(`create role ${rolle} login password 'betrieb'`);
    console.log(`Rolle ${rolle} angelegt`);
  }
  const [datenbank] = await sql`select 1 from pg_database where datname = 'betrieb'`;
  if (datenbank) console.log("Datenbank betrieb existiert schon");
  else {
    await sql.unsafe("create database betrieb");
    console.log("Datenbank betrieb angelegt");
  }
} finally {
  await sql.end();
}
