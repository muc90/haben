import { z } from "zod";

export const MAX_PROZENT_BASISPUNKTE = 50_000;

const betrag = z
  .number({ error: "Der Betrag muss eine ganze Zahl ab 0 sein" })
  .int("Der Betrag muss eine ganze Zahl ab 0 sein")
  .min(0, "Der Betrag muss eine ganze Zahl ab 0 sein");
const name = z.string().trim().min(1, "Der Name braucht 1 bis 60 Zeichen").max(60, "Der Name braucht 1 bis 60 Zeichen");
const artikelId = z.guid("Die Artikel-ID ist ungültig");

export const EINHEITEN = ["m2", "modul", "meter", "pauschale", "typen"] as const;
export const GRUPPEN = ["hoehe", "verschmutzung", "erschwernis", "erstreinigung"] as const;
export const ARTEN = ["prozent", "cent_je_einheit", "cent_fest"] as const;

/** `habenArtikelId`: fehlt = Verknüpfung bleibt, null = lösen, sonst verknüpfen (nur dann wird Haben gefragt, und nur bei einer Änderung) */
export const leistungEingabe = z.object({
  habenArtikelId: artikelId.nullable().optional(),
  /** Brutto je Eingabeeinheit; bei Leistungen mit Typen ignoriert */
  grundpreisCent: betrag,
  mindestpreisCent: betrag,
  minutenJe10Einheiten: betrag,
  ruestzeitMinuten: betrag,
  erinnerungMonate: z
    .number({ error: "Die Erinnerung braucht ganze Monate ab 1" })
    .int("Die Erinnerung braucht ganze Monate ab 1")
    .min(1, "Die Erinnerung braucht ganze Monate ab 1")
    .max(120, "Die Erinnerung braucht ganze Monate ab 1")
    .nullable(),
  aktiv: z.boolean().optional(),
});
export type LeistungEingabe = z.infer<typeof leistungEingabe>;

export const typEingabe = z.object({ preisCent: betrag, minutenJe10Einheiten: betrag, aktiv: z.boolean({ error: "Aktiv muss ja oder nein sein" }) });
export type TypEingabe = z.infer<typeof typEingabe>;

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

/** Fehler in der Eingabe; die Meldung ist für den Inhaber bestimmt */
export class EingabeFehler extends Error {
  constructor(meldung: string) {
    super(meldung);
    this.name = "EingabeFehler";
  }
}

/** Prüft die Eingabe und wirft den ersten Fehler als EingabeFehler mit deutscher Meldung */
export function pruefe<T>(schema: z.ZodType<T>, eingabe: unknown): T {
  const ergebnis = schema.safeParse(eingabe);
  if (!ergebnis.success) throw new EingabeFehler(ergebnis.error.issues[0]?.message ?? "Die Eingabe ist ungültig");
  return ergebnis.data;
}
