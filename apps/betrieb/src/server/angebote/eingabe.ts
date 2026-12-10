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
    /** Schlüssel der Leistung, zu der der Bereich gehört */
    leistung: z.string({ error: "Die Leistung fehlt" }).trim().min(1, "Die Leistung fehlt").max(60, "Die Leistung ist ungültig"),
  })
  .refine((d) => d.art !== "geschoss" || d.ebene !== null, "Ein Geschoss braucht eine Ebene")
  .transform((d) => ({ ...d, ebene: d.art === "geschoss" ? d.ebene : null }));

export const bereichAenderungEingabe = z.object({ name: bereichName.optional(), ebene: ebene.optional() });

export const stelleEingabe = z
  .number({ error: "Die Stelle ist ungültig" })
  .int("Die Stelle ist ungültig")
  .min(0, "Die Stelle ist ungültig")
  .max(1000, "Die Stelle ist ungültig");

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

// Angebotsblatt: Reihenfolge, Texte, Rückgängig

export const eintragEingabe = z.object({
  art: z.enum(["leistung", "zeile"], { error: "Die Art des Eintrags ist ungültig" }),
  id: ID("Die ID des Eintrags ist ungültig"),
});

const TEXT_ZU_LANG = "Der Text ist zu lang (höchstens 2000 Zeichen)";
const text = z.string({ error: "Der Text ist ungültig" }).max(2000, TEXT_ZU_LANG);

/** Text unter einer Position; leer (auch nur Leerzeichen) = null, also das Detail des Haben-Artikels */
export const positionsTextEingabe = text.nullable().transform((t) => (t === null || t.trim() === "" ? null : t.trim()));

/** null = Vorgabe; ein leerer Text bleibt leer (kein Text im Angebot) */
export const angebotTexteEingabe = z.object({ einleitung: text.nullable().optional(), schluss: text.nullable().optional() });

const ganz = z.number({ error: "Die Zahl ist ungültig" }).int("Die Zahl ist ungültig");
const centOderNull = preis.nullable();
const zuschlaege = z.array(zuschlagRefEingabe).max(20, "Zu viele Zuschläge");

/**
 * Was `leistungEntfernen` zurückgibt und der Browser für „Rückgängig“ zurückschickt; geprüft wird gegen Angebot und IDs. Regeln und
 * Ergebnis der Kalkulation kommen nicht vom Browser, der Server rechnet neu.
 */
export const schnappschussEingabe = z.object({
  kalkulation: z.object({
    id: ID("Die Kalkulations-ID ist ungültig"),
    angebotId: ID("Die Angebots-ID ist ungültig"),
    leistungId: ID("Die Leistungs-ID ist ungültig"),
    ueberschriebenCent: centOderNull,
    ueberschriebenVonCent: centOderNull,
    ueberschriebenAm: z.coerce.date({ error: "Das Datum ist ungültig" }).nullable(),
    reihenfolge: ganz.min(0),
    text: text.nullable(),
  }),
  bereiche: z
    .array(
      z.object({
        id: ID("Die Bereichs-ID ist ungültig"),
        angebotId: ID("Die Angebots-ID ist ungültig"),
        leistungId: ID("Die Leistungs-ID ist ungültig"),
        art: z.enum(["geschoss", "dach", "aussen", "wintergarten"], { error: "Die Art des Bereichs ist ungültig" }),
        name: bereichName,
        ebene: ebene.nullable(),
        zuschlaege,
        notiz: text.nullable(),
        reihenfolge: ganz.min(0),
      }),
    )
    .max(100, "Zu viele Bereiche"),
  positionen: z
    .array(
      z.object({
        id: ID("Die Positions-ID ist ungültig"),
        bereichId: ID("Die Bereichs-ID ist ungültig"),
        leistungId: ID("Die Leistungs-ID ist ungültig"),
        art,
        mengeZehntel: menge,
        mass: z.string({ error: "Das Maß ist ungültig" }).max(200, "Das Maß ist zu lang").nullable(),
        handPreisCent: centOderNull,
        zuschlaege,
        aus: z.array(ausGruppeEingabe).max(4, "Zu viele Gruppen"),
        hoeheHand: z.boolean({ error: "Höhe von Hand muss ja oder nein sein" }),
        reihenfolge: ganz.min(0),
      }),
    )
    .max(2000, "Zu viele Positionen"),
});
export type Schnappschuss = z.infer<typeof schnappschussEingabe>;

/** Eine gelöschte freie Zeile, wie sie war (mit ID und Stelle) */
export const zeileWiederherstellenEingabe = zeileEingabe.extend({
  id: ID("Die Zeilen-ID ist ungültig"),
  angebotId: ID("Die Angebots-ID ist ungültig"),
  /** Ältere Zeilen haben keinen eigenen Satz (dann 19 %) */
  steuersatz: zeileEingabe.shape.steuersatz.nullable(),
  reihenfolge: ganz.min(0).nullable(),
});
