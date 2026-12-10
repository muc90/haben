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
  leistungenLaden,
  leistungSpeichern,
  typSpeichern,
  zuschlagLoeschen,
  zuschlagSpeichern,
  zuschlagVerschieben,
} from "../einstellungen/leistungen.ts";
import type { AnfahrtEingabe, LeistungEingabe, TypEingabe, ZuschlagEingabe } from "../einstellungen/schema.ts";

/**
 * Zuerst die Sitzung, dann übersetzt fehlerMiddleware die Fehler für den Browser: EingabeFehler (alle Meldungen der Einstellungen)
 * wörtlich, alles andere als „Interner Fehler“ mit Fehler-ID statt roher Datenbankmeldungen
 */
const MIDDLEWARE = [inhaberMiddleware, fehlerMiddleware];

/** Prüfung und Fehlermeldungen liegen in der Logik (einstellungen/); die Server Functions reichen die Eingabe nur durch */
const durchreichen = <T>(daten: T) => daten;

/** Übersicht: Verbindung zu Haben, Leistungen, Anfahrt. Ist Haben nicht erreichbar, bleibt die Seite benutzbar. */
export const einstellungenUebersicht = createServerFn({ method: "GET" })
  .middleware(MIDDLEWARE)
  .handler(async () => {
    const [haben, leistungen, anfahrt, hoehen, planung] = await Promise.all([
      habenClient().pruefen(),
      leistungenLaden(),
      anfahrtLaden(),
      hoehenLaden(db),
      planungLaden(db),
    ]);
    return { haben, leistungen, anfahrt, hoehen, planung } satisfies {
      haben: unknown;
      leistungen: LeistungMitArtikel[];
      anfahrt: Anfahrt;
      hoehen: Hoehen;
      planung: PlanungEingabe;
    };
  });

/** Eine Leistung samt der Artikel zur Auswahl; `artikelListe` ist null, wenn Haben nicht antwortet */
export const leistungDetail = createServerFn({ method: "GET" })
  .middleware(MIDDLEWARE)
  .validator(durchreichen<string>)
  .handler(async ({ data: schluessel }) => {
    let habenGrund: HabenGrund | null = null;
    const [leistungen, artikelListe] = await Promise.all([
      leistungenLaden(),
      habenClient()
        .artikel.liste()
        .catch((error): HabenArtikel[] | null => {
          habenGrund = grundAus(error);
          return null;
        }),
    ]);
    return { leistung: leistungen.find((l) => l.schluessel === schluessel) ?? null, artikelListe, habenGrund: habenGrund as HabenGrund | null };
  });

export const leistungSpeichernFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(durchreichen<{ schluessel: string; eingabe: LeistungEingabe }>)
  .handler(async ({ data }) => leistungSpeichern(data.schluessel, data.eingabe));

export const typSpeichernFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(durchreichen<{ id: string; eingabe: TypEingabe }>)
  .handler(async ({ data }) => typSpeichern(data.id, data.eingabe));

export const zuschlagSpeichernFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(durchreichen<{ schluessel: string; eingabe: ZuschlagEingabe }>)
  .handler(async ({ data }) => zuschlagSpeichern(data.schluessel, data.eingabe));

export const zuschlagLoeschenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(durchreichen<string>)
  .handler(async ({ data }) => zuschlagLoeschen(data));

export const zuschlagVerschiebenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(durchreichen<{ id: string; richtung: "hoch" | "runter" }>)
  .handler(async ({ data }) => zuschlagVerschieben(data.id, data.richtung));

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
