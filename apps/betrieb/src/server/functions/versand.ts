// Server Functions zum Versand eines Angebots: nur der Inhaber, Eingaben mit Zod und deutschen Meldungen geprüft. Die Logik liegt in
// server/versand/.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { db } from "../db/index.ts";
import { pruefe } from "../einstellungen/schema.ts";
import { fehlerMiddleware, inhaberMiddleware } from "../middleware.ts";
import { versandSeite } from "../versand/seite.ts";
import { angebotVersenden, versandEingabe } from "../versand/versenden.ts";
import { terminAusschnitt } from "../versand/vorschlaege.ts";

const MIDDLEWARE = [inhaberMiddleware, fehlerMiddleware];

const id = z.guid("Die ID ist ungültig");
const ausschnittEingabe = z.object({
  angebotId: id,
  montag: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Das Datum ist ungültig"),
});

/** Karte „Versenden“: Kundenart, Wunsch, Wochenausschnitt, Vorschau der Mail, Stand nach dem Versand */
export const versandSeiteFn = createServerFn({ method: "GET" })
  .middleware(MIDDLEWARE)
  .validator(id)
  .handler(async ({ data }) => versandSeite(db, data));

/** Wochenausschnitt (zwei Wochen ab Montag) mit den freien Blöcken für das Angebot, zum Blättern */
export const freieTermineFn = createServerFn({ method: "GET" })
  .middleware(MIDDLEWARE)
  .validator((eingabe: unknown) => pruefe(ausschnittEingabe, eingabe))
  .handler(async ({ data }) => terminAusschnitt(db, data.angebotId, data.montag));

/** Verschickt das Angebot; eine gescheiterte Mail ist kein Fehler (`ok: false` mit Grund, der Versand bleibt) */
export const angebotVersendenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator((eingabe: unknown) => pruefe(versandEingabe, eingabe))
  .handler(async ({ data }) => angebotVersenden(db, data));
