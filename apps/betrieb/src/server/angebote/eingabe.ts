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

export const mengeEingabe = menge;
export const preisEingabe = preis;

// Rechner nach Bereichen und Positionen

export const zuschlagRefEingabe = z.object({
  gruppe: z.enum(["verschmutzung", "erschwernis", "erstreinigung"], { error: "Die Gruppe des Zuschlags ist ungültig" }),
  name: z.string({ error: "Der Name des Zuschlags fehlt" }).trim().min(1, "Der Name des Zuschlags fehlt").max(120, "Der Name des Zuschlags ist zu lang"),
});

const ebene = z.enum(["ug", "eg", "og1", "og2", "og3", "dg"], { error: "Die Ebene ist ungültig" });
const bereichName = z.string({ error: "Der Name darf nicht leer sein" }).trim().min(1, "Der Name darf nicht leer sein").max(120, "Der Name ist zu lang");
const art = z.string({ error: "Die Art ist ungültig" }).trim().min(1, "Die Art ist ungültig").max(60, "Die Art ist ungültig");

/** Andere Bereiche als Geschosse haben keine Ebene (wird verworfen) */
export const bereichNeuEingabe = z
  .object({
    art: z.enum(["geschoss", "dach", "aussen", "wintergarten"], { error: "Die Art des Bereichs ist ungültig" }),
    name: bereichName,
    ebene: ebene.nullable(),
  })
  .refine((d) => d.art !== "geschoss" || d.ebene !== null, "Ein Geschoss braucht eine Ebene")
  .transform((d) => ({ ...d, ebene: d.art === "geschoss" ? d.ebene : null }));

export const bereichAenderungEingabe = z.object({ name: bereichName.optional(), ebene: ebene.optional() });

export const richtungEingabe = z.union([z.literal(-1), z.literal(1)], { error: "Die Richtung ist ungültig" });

export const bausteinEingabe = z.object({
  leistung: z.enum(["fenster", "wintergarten", "solar", "stein", "dachrinne"], { error: "Die Leistung gibt es nicht" }),
  art,
});

export const positionAenderungEingabe = z.object({
  mengeZehntel: menge.optional(),
  art: art.optional(),
  /** null = Listenpreis */
  handPreisCent: preis.nullable().optional(),
  hoeheHand: z.boolean({ error: "Höhe von Hand muss ja oder nein sein" }).optional(),
});

/** Mit Menge (kleiner als die Menge der Position) wird nur dieser Teil verschoben */
export const positionZielEingabe = z.object({
  bereichId: ID("Die Bereichs-ID ist ungültig"),
  vorPositionId: ID("Die Positions-ID ist ungültig").nullable().optional(),
  mengeZehntel: menge.min(1, "Verschiebe mindestens 0,1").optional(),
});

export const ausGruppeEingabe = z.enum(["hoehe", "verschmutzung", "erschwernis", "erstreinigung"], { error: "Die Gruppe des Zuschlags ist ungültig" });
