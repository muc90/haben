// Jeder Versand einer Anfrage, auch der früherer Angebote (ersetzt, storniert): Nummer, wann verschickt, ob eine Anlage dabei war, die
// Annahme mit Weg und ob ihr Nachweis abliegt, das Storno des Auftrags. Für den Reiter Dokumente (der Nachweis einer früheren Annahme
// muss auffindbar bleiben), die früheren Fassungen im Reiter Angebot und den Verlauf. Eine Abfrage, gleich wie viele Angebote.
import { desc, eq } from "drizzle-orm";
import type { StornoGrund } from "../../lib/auftrag-stand.ts";
import type { AnnahmeWeg } from "../../lib/eingang-stand.ts";
import type { Db } from "../db/index.ts";
import { angebot } from "../db/schema.ts";
import { auftrag } from "../db/schema-plan.ts";
import { annahme, versand } from "../db/schema-versand.ts";

export type AngebotVersand = {
  angebotId: string;
  versandId: string;
  /** Die Nummer aus Haben, wie sie im Schnappschuss des Versands steht */
  nummer: string;
  /** Beim letzten (erneuten) Senden; bei einer Zusage von Hand ohne Mail: beim Anlegen */
  verschicktAm: Date;
  anlage: boolean;
  /** Das Angebot wurde durch ein neues ersetzt (`versand.beendet` oder Status des Angebots) */
  ersetzt: boolean;
  annahme: null | { id: string; am: Date; weg: AnnahmeWeg; nachweis: boolean };
  storno: null | { am: Date; grund: StornoGrund | null };
};

/** Alle Versände der Anfrage, jüngster zuerst */
export async function versaendeDerAnfrage(db: Db, anfrageId: string): Promise<AngebotVersand[]> {
  const zeilen = await db
    .select({
      angebotId: angebot.id,
      angebotStatus: angebot.status,
      versandId: versand.id,
      inhalt: versand.inhalt,
      verschicktAm: versand.verschicktAm,
      anlage: versand.anlageDatei,
      beendet: versand.beendet,
      annahmeId: annahme.id,
      angenommenAm: annahme.angenommenAm,
      weg: annahme.weg,
      nachweis: auftrag.nachweisDatei,
      storniertAm: auftrag.storniertAm,
      stornoGrund: auftrag.stornoGrund,
    })
    .from(versand)
    .innerJoin(angebot, eq(angebot.id, versand.angebotId))
    .leftJoin(annahme, eq(annahme.versandId, versand.id))
    .leftJoin(auftrag, eq(auftrag.angebotId, angebot.id))
    .where(eq(angebot.anfrageId, anfrageId))
    .orderBy(desc(versand.verschicktAm), desc(versand.id));
  return zeilen.map((z) => ({
    angebotId: z.angebotId,
    versandId: z.versandId,
    nummer: z.inhalt.nummer,
    verschicktAm: z.verschicktAm,
    anlage: z.anlage !== null,
    ersetzt: z.beendet === "ersetzt" || z.angebotStatus === "ersetzt",
    annahme: z.annahmeId && z.angenommenAm && z.weg ? { id: z.annahmeId, am: z.angenommenAm, weg: z.weg, nachweis: z.nachweis !== null } : null,
    storno: z.storniertAm ? { am: z.storniertAm, grund: z.stornoGrund } : null,
  }));
}
