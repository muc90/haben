import { eq } from "drizzle-orm";
import { z } from "zod";
import { planungWiderspruch } from "../../lib/plan/planung.ts";
import type { Db } from "../db/index.ts";
import { planung } from "../db/schema-plan.ts";
import { pruefe } from "./schema.ts";

const UHRZEIT = "Die Uhrzeit liegt zwischen 00:00 und 24:00";
const uhrzeit = z.number({ error: UHRZEIT }).int(UHRZEIT).min(0, UHRZEIT).max(1440, UHRZEIT);
const minuten = (fehler: string, min: number, max: number) => z.number({ error: fehler }).int(fehler).min(min, fehler).max(max, fehler);

/** Einstellungen der Plantafel; Zeiten in Minuten nach Mitternacht, Dauern in ganzen Minuten; die Zeiten passen zueinander */
export const planungEingabe = z
  .object({
    vormittagAb: uhrzeit,
    nachmittagAb: uhrzeit,
    blockMinuten: minuten("Die Blocklänge liegt zwischen 30 und 720 Minuten", 30, 720),
    abbauMinuten: minuten("Der Abbau liegt zwischen 0 und 240 Minuten", 0, 240),
    pufferMinuten: minuten("Der Puffer liegt zwischen 0 und 240 Minuten", 0, 240),
    zeitGiltFuer: z.enum(["ankunft", "abfahrt"], { error: "Wähle Ankunft oder Abfahrt" }),
    mittagAn: z.boolean({ error: "Wähle, ob die Mittagspause gilt" }),
    mittagAb: uhrzeit,
    mittagMinuten: minuten("Die Mittagspause dauert zwischen 0 und 240 Minuten", 0, 240),
    besichtigungMinuten: minuten("Die Besichtigung dauert zwischen 5 und 240 Minuten", 5, 240),
  })
  .superRefine((p, ctx) => {
    const widerspruch = planungWiderspruch(p);
    if (widerspruch) ctx.addIssue({ code: "custom", message: widerspruch });
  });
export type PlanungEingabe = z.infer<typeof planungEingabe>;

/** Die Vorgaben stehen in der Migration; fehlt die Zeile doch, gelten die Spaltenvorgaben */
export async function planungLaden(db: Db): Promise<PlanungEingabe> {
  let [zeile] = await db.select().from(planung).where(eq(planung.id, 1));
  if (!zeile) {
    await db.insert(planung).values({ id: 1 }).onConflictDoNothing();
    [zeile] = await db.select().from(planung).where(eq(planung.id, 1));
  }
  if (!zeile) throw new Error("Die Einstellungen der Planung fehlen");
  // Der Haben-Artikel für Material steht nur aus Bequemlichkeit in dieser Zeile; zur Plantafel gehört er nicht
  const { id: _id, materialArtikelId: _material, ...werte } = zeile;
  return werte;
}

export async function planungSpeichern(db: Db, eingabe: unknown): Promise<void> {
  const werte = pruefe(planungEingabe, eingabe);
  await db
    .insert(planung)
    .values({ id: 1, ...werte })
    .onConflictDoUpdate({ target: planung.id, set: werte });
}
