import { z } from "zod";
import { HOECHSTPREIS_CENT } from "../../lib/kalkulation.ts";

const ID = (meldung: string) => z.guid(meldung);
const menge = z
  .number({ error: "Die Menge muss eine ganze Zahl von 0 bis 99990 (Zehntel) sein" })
  .int("Die Menge muss eine ganze Zahl von 0 bis 99990 (Zehntel) sein")
  .min(0, "Die Menge darf nicht negativ sein")
  .max(99_990, "Die Menge ist zu groß");
const preis = z
  .number({ error: "Der Preis muss eine ganze Zahl von 0 bis 10 000 000 Cent sein" })
  .int("Der Preis muss eine ganze Zahl von 0 bis 10 000 000 Cent sein")
  .min(0, "Der Preis darf nicht negativ sein")
  .max(HOECHSTPREIS_CENT, "Der Preis ist zu hoch");

/** Nur die Eingabe des Inhabers; das Ergebnis rechnet der Server (zusätzliche Felder wie `endpreisCent` werden verworfen) */
export const kalkulationEingabe = z.object({
  mengen: z.record(z.string().min(1).max(60), menge),
  zuschlaege: z
    .array(z.object({ id: ID("Die Zuschlags-ID ist ungültig"), mengeZehntel: menge.optional(), typ: z.string().min(1).max(60).optional() }))
    .max(100, "Zu viele Zuschläge"),
});

export const kalkulationSpeichernEingabe = z.object({
  eingabe: kalkulationEingabe,
  /** fehlt = bisheriges Überschreiben bleibt, null = aufheben, Zahl = von Hand gesetzter Endpreis in Cent */
  ueberschriebenCent: preis.nullable().optional(),
});
export type KalkulationSpeichernEingabe = z.infer<typeof kalkulationSpeichernEingabe>;

export const zeileEingabe = z.object({
  id: ID("Die Zeilen-ID ist ungültig").optional(),
  art: z.enum(["zusatz", "optional"], { error: "Die Art der Zeile ist ungültig" }),
  bezeichnung: z.string().trim().min(1, "Die Bezeichnung darf nicht leer sein").max(200, "Die Bezeichnung ist zu lang"),
  detail: z.string().trim().max(1000, "Das Detail ist zu lang").nullable().optional(),
  mengeZehntel: menge,
  einheit: z.string().trim().min(1, "Die Einheit darf nicht leer sein").max(20, "Die Einheit ist zu lang"),
  preisCent: preis,
  steuersatz: z.union([z.literal(1900), z.literal(700), z.literal(0)], { error: "Der Steuersatz muss 19 %, 7 % oder 0 % sein" }),
  arbeitskosten: z.boolean({ error: "Arbeitskosten müssen ja oder nein sein" }),
});
export type ZeileEingabe = z.infer<typeof zeileEingabe>;

export const kmEingabe = z
  .number({ error: "Die Entfernung muss eine ganze Zahl von 0 bis 2000 km sein" })
  .int("Die Entfernung muss eine ganze Zahl von 0 bis 2000 km sein")
  .min(0, "Die Entfernung darf nicht negativ sein")
  .max(2000, "Die Entfernung ist zu groß")
  .nullable();

export const uuid = (meldung = "Die ID ist ungültig") => ID(meldung);
