import { createServerFn } from "@tanstack/react-start";
import { habenClient, type HabenArtikel } from "../haben/client.ts";
import { inhaberMiddleware } from "../middleware.ts";
import { type Anfahrt, anfahrtLaden, anfahrtSpeichern } from "../einstellungen/anfahrt.ts";
import {
  type LeistungMitArtikel,
  leistungenLaden,
  leistungSpeichern,
  zuschlagLoeschen,
  zuschlagSpeichern,
  zuschlagVerschieben,
} from "../einstellungen/leistungen.ts";
import type { AnfahrtEingabe, LeistungEingabe, ZuschlagEingabe } from "../einstellungen/schema.ts";

/** Prüfung und Fehlermeldungen liegen in der Logik (einstellungen/); die Server Functions reichen die Eingabe nur durch */
const durchreichen = <T>(daten: T) => daten;

/** Übersicht: Verbindung zu Haben, Leistungen, Anfahrt. Ist Haben nicht erreichbar, bleibt die Seite benutzbar. */
export const einstellungenUebersicht = createServerFn({ method: "GET" })
  .middleware([inhaberMiddleware])
  .handler(async () => {
    const [haben, leistungen, anfahrt] = await Promise.all([habenClient().pruefen(), leistungenLaden(), anfahrtLaden()]);
    return { haben, leistungen, anfahrt } satisfies { haben: unknown; leistungen: LeistungMitArtikel[]; anfahrt: Anfahrt };
  });

/** Eine Leistung samt der Artikel zur Auswahl; `artikelListe` ist null, wenn Haben nicht antwortet */
export const leistungDetail = createServerFn({ method: "GET" })
  .middleware([inhaberMiddleware])
  .validator(durchreichen<string>)
  .handler(async ({ data: schluessel }) => {
    const [leistungen, artikelListe] = await Promise.all([
      leistungenLaden(),
      habenClient()
        .artikel.liste()
        .catch((): HabenArtikel[] | null => null),
    ]);
    return { leistung: leistungen.find((l) => l.schluessel === schluessel) ?? null, artikelListe };
  });

export const leistungSpeichernFn = createServerFn({ method: "POST" })
  .middleware([inhaberMiddleware])
  .validator(durchreichen<{ schluessel: string; eingabe: LeistungEingabe }>)
  .handler(async ({ data }) => leistungSpeichern(data.schluessel, data.eingabe));

export const zuschlagSpeichernFn = createServerFn({ method: "POST" })
  .middleware([inhaberMiddleware])
  .validator(durchreichen<{ schluessel: string; eingabe: ZuschlagEingabe }>)
  .handler(async ({ data }) => zuschlagSpeichern(data.schluessel, data.eingabe));

export const zuschlagLoeschenFn = createServerFn({ method: "POST" })
  .middleware([inhaberMiddleware])
  .validator(durchreichen<string>)
  .handler(async ({ data }) => zuschlagLoeschen(data));

export const zuschlagVerschiebenFn = createServerFn({ method: "POST" })
  .middleware([inhaberMiddleware])
  .validator(durchreichen<{ id: string; richtung: "hoch" | "runter" }>)
  .handler(async ({ data }) => zuschlagVerschieben(data.id, data.richtung));

export const anfahrtSpeichernFn = createServerFn({ method: "POST" })
  .middleware([inhaberMiddleware])
  .validator(durchreichen<AnfahrtEingabe>)
  .handler(async ({ data }) => anfahrtSpeichern(data));
