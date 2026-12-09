/** Haben-Artikel je Leistung für die Angebotsvorschau im Rechner. Haben nicht erreichbar ist kein Fehler: die Vorschau zeigt dann den Namen. */
import { eq } from "drizzle-orm";
import type { Db } from "../db/index.ts";
import { leistung } from "../db/schema.ts";
import { type HabenArtikel, habenClient } from "../haben/client.ts";

export type VorschauArtikel = {
  /** ID der Leistung → Artikel; null = nicht verknüpft oder in Haben gelöscht; fehlt = gerade nicht lesbar */
  artikel: Record<string, HabenArtikel | null>;
  /** false, wenn mindestens ein verknüpfter Artikel nicht gelesen werden konnte */
  verfuegbar: boolean;
};

export async function vorschauArtikel(db: Db): Promise<VorschauArtikel> {
  const leistungen = await db.select({ id: leistung.id, artikelId: leistung.habenArtikelId }).from(leistung).where(eq(leistung.aktiv, true));
  const artikel: VorschauArtikel["artikel"] = {};
  let verfuegbar = true;
  await Promise.all(
    leistungen.map(async (l) => {
      if (!l.artikelId) {
        artikel[l.id] = null;
        return;
      }
      try {
        artikel[l.id] = await habenClient().artikel.lesen(l.artikelId);
      } catch {
        verfuegbar = false;
      }
    }),
  );
  return { artikel, verfuegbar };
}
