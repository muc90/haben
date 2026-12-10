import { z } from "zod";
import { EingabeFehler } from "../../lib/eingabe-fehler.ts";

export const MAX_PROZENT_BASISPUNKTE = 50_000;

const betrag = z
  .number({ error: "Der Betrag muss eine ganze Zahl ab 0 sein" })
  .int("Der Betrag muss eine ganze Zahl ab 0 sein")
  .min(0, "Der Betrag muss eine ganze Zahl ab 0 sein");
const name = z.string().trim().min(1, "Der Name braucht 1 bis 60 Zeichen").max(60, "Der Name braucht 1 bis 60 Zeichen");
const artikelId = z.guid("Die Artikel-ID ist ungültig");

export const GRUPPEN = ["hoehe", "verschmutzung", "erschwernis", "erstreinigung"] as const;
export const ARTEN = ["prozent", "cent_je_einheit", "cent_fest"] as const;
/** Startbereich einer Leistung (Art des ersten Bereichs im Angebot) */
export const START_ARTEN = ["geschoss", "dach", "aussen", "wintergarten"] as const;
/** Einheit einer Art (`leistung_typ.einheit`) */
export const TYP_EINHEITEN = ["stueck", "m2", "meter", "pauschale"] as const;

/** ID einer Art (uuid); eine kaputte ID wird deutsch abgelehnt statt als Datenbankfehler */
export const artId = z.guid("Die Art gibt es nicht");
/** ID eines Zuschlags (uuid), ebenso deutsch abgelehnt */
export const zuschlagId = z.guid("Den Zuschlag gibt es nicht");
/** Schlüssel einer Leistung, wie `schluesselAus` ihn bildet */
export const leistungSchluessel = z.string("Die Leistung gibt es nicht").regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Die Leistung gibt es nicht");
/** Richtung beim Ordnen: −1 nach oben, 1 nach unten */
export const richtung = z.union([z.literal(-1), z.literal(1)], { error: "Die Richtung ist ungültig" });

export const MATERIAL_MELDUNG = "Material darf nicht mehr kosten als der Preis.";

const startArt = z.enum(START_ARTEN, { error: "Der Startbereich ist ungültig" });
const hauptLeistungId = z.guid("Die Hauptleistung ist ungültig").nullable();

/** Neue Leistung; Schlüssel und erste Art bildet der Server aus dem Namen */
export const leistungAnlegenEingabe = z.object({ name, startArt, hauptLeistungId: hauptLeistungId.optional() });
export type LeistungAnlegenEingabe = z.infer<typeof leistungAnlegenEingabe>;

/**
 * Änderung einer Leistung; nur die genannten Felder ändern sich. `habenArtikelId`: fehlt = Verknüpfung bleibt, null = lösen, sonst
 * verknüpfen (nur dann wird Haben gefragt, und nur bei einer Änderung). Preise und Minuten stehen in den Arten.
 */
export const leistungAendernEingabe = z
  .object({
    name,
    startArt,
    hauptLeistungId,
    gruppenName: z.string().trim().min(1, "Der Name in der Gruppe braucht 1 bis 60 Zeichen").max(60, "Der Name in der Gruppe braucht 1 bis 60 Zeichen"),
    habenArtikelId: artikelId.nullable(),
    mindestpreisCent: betrag,
    ruestzeitMinuten: betrag,
    erinnerungMonate: z
      .number({ error: "Die Erinnerung braucht ganze Monate ab 1" })
      .int("Die Erinnerung braucht ganze Monate ab 1")
      .min(1, "Die Erinnerung braucht ganze Monate ab 1")
      .max(120, "Die Erinnerung braucht ganze Monate ab 1")
      .nullable(),
    aktiv: z.boolean({ error: "Aktiv muss ja oder nein sein" }),
  })
  .partial();
export type LeistungAendernEingabe = z.infer<typeof leistungAendernEingabe>;

const typFelder = z.object({
  name,
  einheit: z.enum(TYP_EINHEITEN, { error: "Die Einheit ist ungültig" }),
  /** Brutto je Einheit, Material eingeschlossen */
  preisCent: betrag,
  /** Brutto-Materialanteil je Einheit; nie mehr als der Preis, damit der Arbeitsanteil (§ 35a) nicht negativ wird */
  materialCent: betrag,
  minutenJe10Einheiten: betrag,
  aktiv: z.boolean({ error: "Aktiv muss ja oder nein sein" }),
});
const materialHoechstensPreis = (t: { preisCent: number; materialCent: number }) => t.materialCent <= t.preisCent;

/** Neue Art; sie ist aktiv */
export const typAnlegenEingabe = typFelder.omit({ aktiv: true }).refine(materialHoechstensPreis, { message: MATERIAL_MELDUNG, path: ["materialCent"] });
export type TypAnlegenEingabe = z.infer<typeof typAnlegenEingabe>;

/** Änderung einer Art; nur die genannten Felder. Material gegen Preis prüft `typVollstaendig` mit den gespeicherten Werten zusammen. */
export const typAendernEingabe = typFelder.partial();
export type TypAendernEingabe = z.infer<typeof typAendernEingabe>;
export const typVollstaendig = typFelder.refine(materialHoechstensPreis, { message: MATERIAL_MELDUNG, path: ["materialCent"] });

export const zuschlagEingabe = z
  .object({
    id: z.guid().optional(),
    gruppe: z.enum(GRUPPEN, { error: "Die Gruppe ist ungültig" }),
    name,
    art: z.enum(ARTEN, { error: "Die Art ist ungültig" }),
    wert: betrag,
  })
  .refine((z) => z.art !== "prozent" || z.wert <= MAX_PROZENT_BASISPUNKTE, { message: "Prozent liegen zwischen 0 und 500", path: ["wert"] });
export type ZuschlagEingabe = z.infer<typeof zuschlagEingabe>;

export const anfahrtEingabe = z.object({
  inklusiveKm: betrag,
  pauschaleCent: betrag,
  centJeKmDarueber: betrag,
  startort: z.string().trim().min(1, "Der Startort darf nicht leer sein").max(120, "Der Startort ist zu lang"),
});
export type AnfahrtEingabe = z.infer<typeof anfahrtEingabe>;

/** Fehler in der Eingabe (rein in lib, damit die Vorschau im Browser denselben nutzt) */
export { EingabeFehler };

/** Prüft die Eingabe und wirft den ersten Fehler als EingabeFehler mit deutscher Meldung */
export function pruefe<T>(schema: z.ZodType<T>, eingabe: unknown): T {
  const ergebnis = schema.safeParse(eingabe);
  if (!ergebnis.success) throw new EingabeFehler(ergebnis.error.issues[0]?.message ?? "Die Eingabe ist ungültig");
  return ergebnis.data;
}
