import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { type KalkulationSpeichernEingabe, type ZeileEingabe, kalkulationSpeichernEingabe, kmEingabe, zeileEingabe } from "../angebote/eingabe.ts";
import { angebotEntwurfHolen, angebotKmSetzen, kalkulationEntfernen, kalkulationSpeichern, zeileLoeschen, zeileSpeichern } from "../angebote/kalkulation.ts";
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
