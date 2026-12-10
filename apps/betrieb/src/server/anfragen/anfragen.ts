import { z } from "zod";
import { KANAELE } from "../../lib/anfrage.ts";
import { KUNDEN_LEISTUNGEN, type KundenLeistung } from "../../lib/katalog.ts";
import type { Db } from "../db/index.ts";
import { anfrage } from "../db/schema.ts";
import { pruefe } from "../einstellungen/schema.ts";

const SCHLUESSEL = KUNDEN_LEISTUNGEN.map((l) => l.schluessel) as [KundenLeistung, ...KundenLeistung[]];

/** Leere Eingaben eines Felds gelten als nicht ausgefüllt */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((wert) => (typeof wert === "string" && wert.trim() === "" ? undefined : wert), schema.optional());
const text = (max: number, meldung: string) => z.string().trim().max(max, meldung);

export const anfrageEingabe = z
  .object({
    kanal: z.enum(KANAELE, { error: "Der Kanal ist ungültig" }),
    name: text(100, "Der Name ist zu lang").min(1, "Bitte den Namen angeben"),
    telefon: optional(text(40, "Die Telefonnummer ist zu lang")),
    email: optional(z.string().trim().max(200, "Die E-Mail-Adresse ist zu lang").pipe(z.email("Die E-Mail-Adresse ist ungültig"))),
    strasse: optional(text(120, "Die Straße ist zu lang")),
    plz: optional(
      z
        .string()
        .trim()
        .regex(/^\d{5}$/, "Die PLZ hat fünf Ziffern"),
    ),
    ort: text(100, "Der Ort ist zu lang").min(1, "Bitte den Ort angeben"),
    leistungen: z.array(z.enum(SCHLUESSEL, { error: "Diese Leistung gibt es nicht" })).min(1, "Bitte mindestens eine Leistung wählen"),
    wunschzeitraum: optional(text(200, "Der Wunschzeitraum ist zu lang")),
    nachricht: optional(text(2000, "Die Nachricht ist zu lang (höchstens 2000 Zeichen)")),
    /** Beim Anlegen gewählter Kunde aus Haben; wird an der Anfrage vorgemerkt (in Haben entsteht nichts) */
    habenKontaktId: optional(z.guid("Der Kunde aus Haben ist ungültig")),
  })
  .refine((e) => e.telefon !== undefined || e.email !== undefined, { message: "Bitte Telefon oder E-Mail angeben", path: ["telefon"] });

export type AnfrageEingabe = z.input<typeof anfrageEingabe>;

/**
 * Legt eine Anfrage an, die der Inhaber nach einem Anruf oder einer Nachricht aufnimmt. Sie ist ungelesen und steht im Eingang
 * unter „Neu“, bis er sie öffnet. Ein Foto-Link entsteht erst auf der Seite der Anfrage.
 */
export async function anfrageAnlegen(db: Db, eingabe: AnfrageEingabe): Promise<{ id: string }> {
  const e = pruefe(anfrageEingabe, eingabe);
  const id = crypto.randomUUID();
  await db.insert(anfrage).values({
    id,
    kanal: e.kanal,
    name: e.name,
    telefon: e.telefon,
    email: e.email,
    strasse: e.strasse,
    plz: e.plz,
    ort: e.ort,
    leistungen: [...new Set(e.leistungen)],
    wunschzeitraum: e.wunschzeitraum,
    nachricht: e.nachricht,
    habenKontaktId: e.habenKontaktId,
  });
  return { id };
}
