/** Gesprächsnotizen zu einer Anfrage: Telefonat, Besuch oder Sonstiges, neueste zuerst */
import { desc, eq } from "drizzle-orm";
import type { Db } from "../db/index.ts";
import { anfrage, gespraechsnotiz } from "../db/schema.ts";
import { EingabeFehler } from "../einstellungen/schema.ts";
import { istUuid } from "../fotos/ablage.ts";

const TEXT_MAX = 2000;
export type NotizArt = "telefon" | "persoenlich" | "sonstiges";
export type Notiz = { id: string; art: string; text: string; erstelltAm: Date };

/** Legt eine Notiz an; der Text wird getrimmt, leer und über 2000 Zeichen gehen nicht */
export async function notizAnlegen(db: Db, e: { anfrageId: string; art: NotizArt; text: string }): Promise<{ id: string }> {
  const text = e.text.trim();
  if (text === "") throw new EingabeFehler("Die Notiz ist leer.");
  if (text.length > TEXT_MAX) throw new EingabeFehler("Die Notiz ist zu lang.");
  if (!istUuid(e.anfrageId)) throw new EingabeFehler("Diese Anfrage gibt es nicht.");
  const [gefunden] = await db.select({ id: anfrage.id }).from(anfrage).where(eq(anfrage.id, e.anfrageId));
  if (!gefunden) throw new EingabeFehler("Diese Anfrage gibt es nicht.");
  const [neu] = await db.insert(gespraechsnotiz).values({ anfrageId: e.anfrageId, art: e.art, text }).returning({ id: gespraechsnotiz.id });
  if (!neu) throw new Error("Die Notiz wurde nicht angelegt.");
  return neu;
}

export async function notizLoeschen(db: Db, id: string): Promise<void> {
  if (!istUuid(id)) return;
  await db.delete(gespraechsnotiz).where(eq(gespraechsnotiz.id, id));
}

export async function notizenVon(db: Db, anfrageId: string): Promise<Notiz[]> {
  if (!istUuid(anfrageId)) return [];
  return db
    .select({ id: gespraechsnotiz.id, art: gespraechsnotiz.art, text: gespraechsnotiz.text, erstelltAm: gespraechsnotiz.erstelltAm })
    .from(gespraechsnotiz)
    .where(eq(gespraechsnotiz.anfrageId, anfrageId))
    .orderBy(desc(gespraechsnotiz.erstelltAm), desc(gespraechsnotiz.id));
}
