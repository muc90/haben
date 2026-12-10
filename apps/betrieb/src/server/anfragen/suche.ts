// Treffer der Schnellsuche: dieselben Zeilen wie im Eingang (eingangLaden), damit Status und Auskunft dort und hier gleich sind
import type { StatusAnzeige } from "../../lib/eingang-stand.ts";
import { passtZurSuche } from "../../lib/eingang-filter.ts";
import type { Db } from "../db/index.ts";
import { type EingangZeile, eingangLaden } from "./eingang.ts";

export type SuchTreffer = {
  id: string;
  name: string;
  ort: string;
  leistungen: string[];
  eingangAm: Date;
  archiviert: boolean;
  status: StatusAnzeige;
  detail: string;
};

/** Ohne Suche so viele der neuesten offenen Anfragen („Zuletzt“), mit Suche höchstens so viele Treffer */
export const ZULETZT_ANZAHL = 5;
export const TREFFER_ANZAHL = 8;

function treffer(z: EingangZeile, archiviert: boolean): SuchTreffer {
  return {
    id: z.id,
    name: z.name,
    ort: z.ort,
    leistungen: z.leistungen,
    eingangAm: z.eingangAm,
    archiviert,
    status: z.stand.status,
    detail: z.stand.detail,
  };
}

/**
 * Leer: die 5 zuletzt eingegangenen offenen Anfragen. Sonst höchstens 8 aus Offen (in der Reihenfolge des Eingangs) und danach dem
 * Archiv, gesucht wie im Filter des Eingangs (Name, Ort, E-Mail, Telefon ab 3 Ziffern). Der Stand kommt aus eingangStand.
 * Geladen wird der ganze Eingang: Nur so stimmen die Doppelten und damit der Stand mit der Liste überein.
 */
export async function anfragenSuchen(db: Db, suche: string, jetzt: Date = new Date()): Promise<SuchTreffer[]> {
  const { offen, archiv } = await eingangLaden(db, jetzt);
  const text = suche.trim();
  if (!text) {
    return [...offen]
      .sort((a, b) => b.eingangAm.getTime() - a.eingangAm.getTime())
      .slice(0, ZULETZT_ANZAHL)
      .map((z) => treffer(z, false));
  }
  const passend = (zeilen: EingangZeile[], archiviert: boolean) => zeilen.filter((z) => passtZurSuche(z, text)).map((z) => treffer(z, archiviert));
  return [...passend(offen, false), ...passend(archiv, true)].slice(0, TREFFER_ANZAHL);
}
