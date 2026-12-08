/** Foto-Link einer Anfrage: erstellen bzw. erneuern, per Mail schicken, sperren (nur Innenteil) */
import { and, asc, eq } from "drizzle-orm";
import type { LeistungSchluessel } from "../../lib/katalog.ts";
import type { Db } from "../db/index.ts";
import { anfrage, leistung, leistungTyp } from "../db/schema.ts";
import { EingabeFehler } from "../einstellungen/schema.ts";
import { env } from "../env.ts";
import { linkAdresse, linkErzeugen, linkSperren } from "../links.ts";
import { absenderName, type MailErgebnis, type MailTransport, mailSenden } from "../mail/versand.ts";
import { fotoLinkText } from "../mail/texte.ts";
import { GIBT_ES_NICHT } from "./detail.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OHNE_EMAIL = "Diese Anfrage hat keine E-Mail-Adresse. Erstelle den Link ohne Mail und schick ihn selbst.";
export const FOTO_LINK_BETREFF = "Fotos für Ihr Angebot";

export type FotoLinkErgebnis = {
  /** Die Adresse des neuen Links; sie steht nirgends sonst, die Seite zeigt sie nur jetzt */
  adresse: string;
  gueltigBis: Date;
  /** null, wenn nicht per Mail */
  mail: MailErgebnis | null;
};

/** Die aktiven Typen der Fensterreinigung in ihrer Reihenfolge; der Kundenteil kann innen nicht lesen, sie stehen im Link */
async function aktiveFenstertypen(db: Db): Promise<string[]> {
  const zeilen = await db
    .select({ schluessel: leistungTyp.schluessel })
    .from(leistungTyp)
    .innerJoin(leistung, eq(leistung.id, leistungTyp.leistungId))
    .where(and(eq(leistung.schluessel, "fenster"), eq(leistungTyp.aktiv, true)))
    .orderBy(asc(leistungTyp.reihenfolge), asc(leistungTyp.schluessel));
  return zeilen.map((z) => z.schluessel);
}

/**
 * Erstellt den Foto-Link oder ersetzt ihn (der bisherige gilt danach nicht mehr) und schickt ihn bei `perMail` an die E-Mail der
 * Anfrage. Scheitert die Mail, bleibt der Link gültig: Die Adresse kommt immer zurück, der Grund steht in `mail`.
 */
export async function fotoLinkSenden(db: Db, id: string, { perMail }: { perMail: boolean }, transport?: MailTransport): Promise<FotoLinkErgebnis> {
  if (!UUID.test(id)) throw new EingabeFehler(GIBT_ES_NICHT);
  const [a] = await db.select({ name: anfrage.name, email: anfrage.email, leistungen: anfrage.leistungen }).from(anfrage).where(eq(anfrage.id, id));
  if (!a) throw new EingabeFehler(GIBT_ES_NICHT);
  if (perMail && !a.email) throw new EingabeFehler(OHNE_EMAIL);

  const anrede = `Guten Tag ${a.name}`;
  const { token, gueltigBis } = await linkErzeugen(db, {
    anfrageId: id,
    zweck: "fotos",
    inhalt: { anrede, leistungen: a.leistungen as LeistungSchluessel[], fenstertypen: await aktiveFenstertypen(db) },
  });
  const adresse = linkAdresse(token);
  if (!perMail || !a.email) return { adresse, gueltigBis, mail: null };

  const e = env();
  const absender = absenderName(e.teil === "innen" ? (e.mailAbsender ?? "") : "");
  const mail = await mailSenden(
    db,
    { anfrageId: id, art: "foto_link", an: a.email, betreff: FOTO_LINK_BETREFF, text: fotoLinkText({ anrede, adresse, gueltigBis, absender }) },
    transport,
  );
  return { adresse, gueltigBis, mail };
}

export async function fotoLinkSperren(db: Db, id: string): Promise<void> {
  if (!UUID.test(id)) throw new EingabeFehler(GIBT_ES_NICHT);
  await linkSperren(db, id, "fotos");
}
