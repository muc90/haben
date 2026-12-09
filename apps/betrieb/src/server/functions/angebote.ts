import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { type KalkulationSpeichernEingabe, type ZeileEingabe, kalkulationSpeichernEingabe, kmEingabe, zeileEingabe } from "../angebote/eingabe.ts";
import { angebotEntwurfHolen, angebotKmSetzen, kalkulationEntfernen, kalkulationSpeichern, zeileLoeschen, zeileSpeichern } from "../angebote/kalkulation.ts";
import { entwurfInHaben, gueltigBisSetzen, habenSeite } from "../angebote/entwurf.ts";
import { festschreiben, neuesAngebotDaraus } from "../angebote/festschreiben.ts";
import { kundeAnlegen, kundeLoesen, kundeSeite, kundeSuchen, kundeWaehlen, objektAnlegen, objektWaehlen } from "../angebote/kunde.ts";
import { rechnerRegelnLaden } from "../angebote/regeln.ts";
import { angebotStand } from "../angebote/stand.ts";
import { db } from "../db/index.ts";
import { pruefe } from "../einstellungen/schema.ts";
import { fehlerMiddleware, inhaberMiddleware } from "../middleware.ts";

/** Zuerst die Sitzung, dann übersetzt fehlerMiddleware jeden Fehler für den Browser (wie in Haben) */
const MIDDLEWARE = [inhaberMiddleware, fehlerMiddleware];

const id = z.guid("Die ID ist ungültig");

/** Aktuelle Regeln aller Leistungen und die Anfahrtsregel für die Live-Rechnung im Browser (nur lesen) */
export const rechnerRegelnFn = createServerFn({ method: "GET" })
  .middleware(MIDDLEWARE)
  .handler(async () => rechnerRegelnLaden(db));

/** Legt den Entwurf zur Anfrage an, falls keiner da ist (mehrfach aufrufbar) */
export const angebotEntwurfHolenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(id)
  .handler(async ({ data }) => angebotEntwurfHolen(db, data));

export const angebotStandFn = createServerFn({ method: "GET" })
  .middleware(MIDDLEWARE)
  .validator(id)
  .handler(async ({ data }) => angebotStand(db, data));

export const kalkulationSpeichernFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator((d: { angebotId: string; leistungId: string } & KalkulationSpeichernEingabe) => ({
    angebotId: pruefe(id, d.angebotId),
    leistungId: pruefe(id, d.leistungId),
    ...pruefe(kalkulationSpeichernEingabe, d),
  }))
  .handler(async ({ data }) => kalkulationSpeichern(db, data.angebotId, data.leistungId, data));

export const kalkulationEntfernenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ angebotId: id, leistungId: id }))
  .handler(async ({ data }) => kalkulationEntfernen(db, data.angebotId, data.leistungId));

export const zeileSpeichernFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator((d: { angebotId: string; zeile: ZeileEingabe }) => ({ angebotId: pruefe(id, d.angebotId), zeile: pruefe(zeileEingabe, d.zeile) }))
  .handler(async ({ data }) => zeileSpeichern(db, data.angebotId, data.zeile));

export const zeileLoeschenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(id)
  .handler(async ({ data }) => zeileLoeschen(db, data));

export const angebotKmSetzenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator((d: { angebotId: string; km: number | null }) => ({ angebotId: pruefe(id, d.angebotId), km: pruefe(kmEingabe, d.km) }))
  .handler(async ({ data }) => angebotKmSetzen(db, data.angebotId, data.km));

const kundeDaten = z.object({
  name: z.string().max(1000),
  strasse: z.string().max(1000),
  plz: z.string().max(1000),
  ort: z.string().max(1000),
  email: z.string().max(5000).optional(),
  telefon: z.string().max(1000).optional(),
});
const objektDaten = z.object({
  bezeichnung: z.string().max(1000).optional(),
  strasse: z.string().max(1000),
  plz: z.string().max(1000),
  ort: z.string().max(1000),
  hinweise: z.string().max(5000).optional(),
});

export const kundeSeiteFn = createServerFn({ method: "GET" })
  .middleware(MIDDLEWARE)
  .validator(id)
  .handler(async ({ data }) => kundeSeite(db, data));

export const kundeSuchenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.string().max(1000))
  .handler(async ({ data }) => kundeSuchen(data));

export const kundeWaehlenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ angebotId: id, habenKontaktId: id }))
  .handler(async ({ data }) => kundeWaehlen(db, data.angebotId, data.habenKontaktId));

export const kundeLoesenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(id)
  .handler(async ({ data }) => kundeLoesen(db, data));

export const kundeAnlegenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ angebotId: id, daten: kundeDaten }))
  .handler(async ({ data }) => kundeAnlegen(db, data.angebotId, data.daten));

export const objektAnlegenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ angebotId: id, daten: objektDaten }))
  .handler(async ({ data }) => objektAnlegen(db, data.angebotId, data.daten));

export const objektWaehlenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ angebotId: id, objektId: id.nullable() }))
  .handler(async ({ data }) => objektWaehlen(db, data.angebotId, data.objektId));

/** Seite „Angebot in Haben“: der Entwurf, wie Haben ihn liefert (Haben-Fehler als Meldung im Ergebnis) */
export const habenSeiteFn = createServerFn({ method: "GET" })
  .middleware(MIDDLEWARE)
  .validator(id)
  .handler(async ({ data }) => habenSeite(db, data));

/** Legt den Entwurf in Haben an oder aktualisiert ihn (wiederholbar, ein Angebot je externer Referenz) */
export const entwurfInHabenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(id)
  .handler(async ({ data }) => ({ habenAngebotId: (await entwurfInHaben(db, data)).id }));

export const gueltigBisSetzenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ angebotId: id, datum: z.string().max(20) }))
  .handler(async ({ data }) => gueltigBisSetzen(db, data.angebotId, data.datum));

/** Schreibt das Angebot in Haben fest (vergibt die Nummer); wiederholbar, bei einem Fehler bleibt es Entwurf */
export const festschreibenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(id)
  .handler(async ({ data }) => festschreiben(db, data));

/** Neuer Entwurf mit kopierter Kalkulation; das festgeschriebene Angebot gilt danach als ersetzt */
export const neuesAngebotDarausFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(id)
  .handler(async ({ data }) => neuesAngebotDaraus(db, data));
