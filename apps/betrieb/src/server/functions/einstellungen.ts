import { createServerFn } from "@tanstack/react-start";
import type { HabenGrund } from "../../lib/haben-grund.ts";
import { habenClient, type HabenArtikel } from "../haben/client.ts";
import { grundAus } from "../haben/grund.ts";
import { fehlerMiddleware, inhaberMiddleware } from "../middleware.ts";
import { db } from "../db/index.ts";
import { type PlanungEingabe, planungLaden, planungSpeichern } from "../einstellungen/planung.ts";
import { type Hoehen, favoritenLaden, favoritSetzen, hoehenLaden, hoeheSpeichern } from "../einstellungen/hoehen.ts";
import { type Anfahrt, anfahrtLaden, anfahrtSpeichern } from "../einstellungen/anfahrt.ts";
import {
  type LeistungMitArtikel,
  leistungAendern,
  leistungAnlegen,
  leistungenLaden,
  leistungLoeschen,
  leistungVerschieben,
  zuschlagLoeschen,
  zuschlagSpeichern,
  zuschlagVerschieben,
} from "../einstellungen/leistungen.ts";
import { habenArtikelAnlegen } from "../einstellungen/haben-artikel.ts";
import { typAendern, typAnlegen, typLoeschen, typVerschieben } from "../einstellungen/arten.ts";
import type {
  AnfahrtEingabe,
  LeistungAendernEingabe,
  LeistungAnlegenEingabe,
  TypAendernEingabe,
  TypAnlegenEingabe,
  ZuschlagEingabe,
} from "../einstellungen/schema.ts";

/**
 * Zuerst die Sitzung, dann übersetzt fehlerMiddleware die Fehler für den Browser: EingabeFehler (alle Meldungen der Einstellungen)
 * wörtlich, alles andere als „Interner Fehler“ mit Fehler-ID statt roher Datenbankmeldungen
 */
const MIDDLEWARE = [inhaberMiddleware, fehlerMiddleware];

/** Prüfung und Fehlermeldungen liegen in der Logik (einstellungen/); die Server Functions reichen die Eingabe nur durch */
const durchreichen = <T>(daten: T) => daten;

/** Übersicht: Verbindung zu Haben, Anfahrt, Höhe, Planung. Ist Haben nicht erreichbar, bleibt die Seite benutzbar. Die Leistungen stehen in den Stammdaten. */
export const einstellungenUebersicht = createServerFn({ method: "GET" })
  .middleware(MIDDLEWARE)
  .handler(async () => {
    const [haben, anfahrt, hoehen, planung] = await Promise.all([habenClient().pruefen(), anfahrtLaden(), hoehenLaden(db), planungLaden(db)]);
    return { haben, anfahrt, hoehen, planung } satisfies { haben: unknown; anfahrt: Anfahrt; hoehen: Hoehen; planung: PlanungEingabe };
  });

/** Stammdaten: alle Leistungen mit Arten und Zuschlägen, dazu die Artikel aus Haben zur Auswahl; `artikelListe` ist null, wenn Haben nicht antwortet */
export const stammdatenLaden = createServerFn({ method: "GET" })
  .middleware(MIDDLEWARE)
  .handler(async () => {
    let habenGrund: HabenGrund | null = null;
    const [leistungen, artikelListe] = await Promise.all([
      leistungenLaden(db),
      habenClient()
        .artikel.liste()
        .catch((error): HabenArtikel[] | null => {
          habenGrund = grundAus(error);
          return null;
        }),
    ]);
    return { leistungen: leistungen satisfies LeistungMitArtikel[], artikelListe, habenGrund: habenGrund as HabenGrund | null };
  });

export const leistungAnlegenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(durchreichen<LeistungAnlegenEingabe>)
  .handler(async ({ data }) => leistungAnlegen(db, data));

/** „Artikel in Haben anlegen“: legt den Artikel der Leistung an und verknüpft ihn; Haben-Fehler kommen als `fehler`, nicht als Ausnahme */
export const habenArtikelAnlegenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(durchreichen<string>)
  .handler(async ({ data }) => habenArtikelAnlegen(db, data));

export const leistungAendernFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(durchreichen<{ schluessel: string; eingabe: LeistungAendernEingabe }>)
  .handler(async ({ data }) => leistungAendern(db, data.schluessel, data.eingabe));

export const leistungVerschiebenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(durchreichen<{ schluessel: string; richtung: -1 | 1 }>)
  .handler(async ({ data }) => leistungVerschieben(db, data.schluessel, data.richtung));

export const leistungLoeschenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(durchreichen<string>)
  .handler(async ({ data }) => leistungLoeschen(db, data));

export const typAnlegenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(durchreichen<{ schluessel: string; eingabe: TypAnlegenEingabe }>)
  .handler(async ({ data }) => typAnlegen(db, data.schluessel, data.eingabe));

export const typAendernFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(durchreichen<{ id: string; eingabe: TypAendernEingabe }>)
  .handler(async ({ data }) => typAendern(db, data.id, data.eingabe));

export const typVerschiebenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(durchreichen<{ id: string; richtung: -1 | 1 }>)
  .handler(async ({ data }) => typVerschieben(db, data.id, data.richtung));

export const typLoeschenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(durchreichen<string>)
  .handler(async ({ data }) => typLoeschen(db, data));

export const zuschlagSpeichernFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(durchreichen<{ schluessel: string; eingabe: ZuschlagEingabe }>)
  .handler(async ({ data }) => zuschlagSpeichern(db, data.schluessel, data.eingabe));

export const zuschlagLoeschenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(durchreichen<string>)
  .handler(async ({ data }) => zuschlagLoeschen(db, data));

export const zuschlagVerschiebenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(durchreichen<{ id: string; richtung: "hoch" | "runter" }>)
  .handler(async ({ data }) => zuschlagVerschieben(db, data.id, data.richtung));

export const anfahrtSpeichernFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(durchreichen<AnfahrtEingabe>)
  .handler(async ({ data }) => anfahrtSpeichern(data));

export const hoeheSpeichernFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(durchreichen<{ schluessel: string; prozent: number }>)
  .handler(async ({ data }) => hoeheSpeichern(db, data.schluessel, data.prozent));

export const planungSpeichernFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(durchreichen<PlanungEingabe>)
  .handler(async ({ data }) => planungSpeichern(db, data));

export const favoritenFn = createServerFn({ method: "GET" })
  .middleware(MIDDLEWARE)
  .handler(async () => favoritenLaden(db));

export const favoritSetzenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(durchreichen<{ schluessel: string; an: boolean }>)
  .handler(async ({ data }) => favoritSetzen(db, data.schluessel, data.an));
