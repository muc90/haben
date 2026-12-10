// Eingaben der Plantafel (Zod an der Grenze, deutsche Meldungen). Zeiten: Datum + Block + Minuten ab Mitternacht, Europe/Berlin.
import { z } from "zod";
import { MITTAG_AB_WERK } from "../../lib/plan/typen.ts";

const DATUM = "Das Datum ist ungültig";
export const datum = z
  .string({ error: DATUM })
  .regex(/^\d{4}-\d{2}-\d{2}$/, DATUM)
  .refine((d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d), DATUM);
export const id = (was: string) => z.guid(`Die ID ${was} ist ungültig`);
export const block = z.enum(["vormittag", "nachmittag"], { error: "Wähle Vormittag oder Nachmittag" });
const START = "Die Startzeit liegt zwischen 00:00 und 24:00";
export const startMinuten = z.number({ error: START }).int(START).min(0, START).max(1440, START);
const DAUER = "Die Dauer liegt zwischen 1 und 1440 Minuten";
export const dauer = z.number({ error: DAUER }).int(DAUER).min(1, DAUER).max(1440, DAUER);
/** undefined: ans Ende des Blocks; null: an den Anfang; sonst direkt hinter diesen Eintrag */
const nach = id("des Eintrags davor").nullable().optional();

/** Langer Auftrag (Spec §11.9): über den ganzen Tag; länger als ein Tag: nur der erste Teil (`ersterTeilMinuten`, ohne Abbau) */
const ganzerTagWahl = z.boolean({ error: "Wähle, ob der Einsatz über den ganzen Tag läuft" }).optional();
export const einplanenEingabe = z.object({
  auftragId: id("des Auftrags"),
  datum,
  block,
  nachEintragId: nach,
  ganzerTag: ganzerTagWahl,
  ersterTeilMinuten: dauer.optional(),
});
export const verschiebenEingabe = z.object({ eintragId: id("des Eintrags"), datum, block, nachEintragId: nach, ganzerTag: ganzerTagWahl });
export const reihenfolgeEingabe = z.object({
  eintragId: id("des Eintrags"),
  richtung: z.enum(["hoch", "runter"], { error: "Die Richtung ist ungültig" }),
});
export const eintragIdEingabe = z.object({ eintragId: id("des Eintrags") });
export const teilenEingabe = z.object({ eintragId: id("des Eintrags"), ersterTeilMinuten: dauer });
export const ganzerTagEingabe = z.object({ eintragId: id("des Eintrags"), an: z.boolean({ error: "Wähle an oder aus" }) });
export const dauerEingabe = z.object({ eintragId: id("des Eintrags"), minuten: dauer.nullable() });
export const besichtigungEingabe = z.object({ anfrageId: id("der Anfrage"), datum, block });
export const blockiertEingabe = z
  .object({
    datum,
    startMinuten: startMinuten.nullable(),
    dauerMinuten: dauer,
    titel: z.string({ error: "Der Titel fehlt" }).trim().min(1, "Der Titel darf nicht leer sein").max(200, "Der Titel ist zu lang"),
  })
  .refine((b) => b.startMinuten === null || b.startMinuten + b.dauerMinuten <= 1440, "Der Eintrag muss bis Mitternacht enden");

export const blockiertZeitEingabe = z.object({
  eintragId: id("des Eintrags"),
  startMinuten: startMinuten.multipleOf(5, "Die Startzeit geht in Schritten von 5 Minuten"),
});
/** Blockiert an mehreren Tagen (Markieren über Spalten): alle oder keiner */
export const blockiertTageEingabe = z
  .object({
    tage: z.array(datum, { error: "Wähle mindestens einen Tag" }).min(1, "Wähle mindestens einen Tag").max(62, "Höchstens 62 Tage auf einmal"),
    startMinuten: startMinuten.nullable(),
    dauerMinuten: dauer,
    titel: z.string({ error: "Der Titel fehlt" }).trim().min(1, "Der Titel darf nicht leer sein").max(200, "Der Titel ist zu lang"),
  })
  .refine((b) => b.startMinuten === null || b.startMinuten + b.dauerMinuten <= 1440, "Der Eintrag muss bis Mitternacht enden");

const MITTAG = "Die Mittagspause dauert zwischen 1 und 240 Minuten";
const AKTION = "Die Änderung der Mittagspause ist ungültig";
export const mittagEingabe = z.object({
  datum,
  aktion: z.union(
    [
      z.literal("loeschen"),
      z.literal("einfuegen"),
      z.object(
        {
          startMinuten: startMinuten.optional(),
          dauerMinuten: z.number({ error: MITTAG }).int(MITTAG).min(1, MITTAG).max(240, MITTAG).optional(),
        },
        { error: AKTION },
      ),
    ],
    // Die Union meldet sonst nur „Invalid input“: die Meldung der Änderung (dritter Zweig) weitergeben
    { error: (iss) => (iss.code === "invalid_union" ? (iss.errors?.[2]?.[0]?.message ?? AKTION) : AKTION) },
  ),
});
/** Mittagspause durch einen Termin ersetzen; die Pause ist der gespeicherte Eintrag oder die ab Werk („mittag“) dieses Tages */
export const ersetzenEingabe = z.object({
  datum,
  mittagEintragId: z.union([id("der Mittagspause"), z.literal(MITTAG_AB_WERK)]).optional(),
  auftragId: id("des Auftrags"),
});
export const abwesenheitEingabe = z
  .object({
    von: datum,
    bis: datum,
    art: z.enum(["urlaub", "krank", "sonstiges"], { error: "Wähle Urlaub, krank oder sonstiges" }),
    notiz: z.string().trim().max(500, "Die Notiz ist zu lang").nullable().optional(),
  })
  .refine((a) => a.bis >= a.von, "Das Ende liegt vor dem Anfang");
export const abwesenheitIdEingabe = z.object({ id: id("der Abwesenheit") });
export const ausfallEingabe = z.object({ datum, an: z.boolean({ error: "Wähle an oder aus" }) });
export const blockStatusEingabe = z.object({
  datum,
  block,
  wahl: z.enum(["auto", "voll", "offen"], { error: "Wähle automatisch, voll oder offen" }),
});
export const standEingabe = z.object({ von: datum, bis: datum }).refine((a) => a.bis >= a.von, "Das Ende liegt vor dem Anfang");

export type EinplanenEingabe = z.infer<typeof einplanenEingabe>;
export type VerschiebenEingabe = z.infer<typeof verschiebenEingabe>;
export type MittagEingabe = z.infer<typeof mittagEingabe>;
export type AbwesenheitEingabe = z.infer<typeof abwesenheitEingabe>;
