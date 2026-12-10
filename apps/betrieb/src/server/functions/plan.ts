// Server Functions der Plantafel: nur der Inhaber (inhaberMiddleware), Eingaben mit Zod und deutschen Meldungen geprüft.
// Die Logik und die Tagsperre liegen in server/plan/.
import { createServerFn } from "@tanstack/react-start";
import type { z } from "zod";
import { db } from "../db/index.ts";
import { pruefe } from "../einstellungen/schema.ts";
import { fehlerMiddleware, inhaberMiddleware } from "../middleware.ts";
import { dauerSetzen, ganzerTag, teilen } from "../plan/einsatz.ts";
import {
  abwesenheitEingabe,
  abwesenheitIdEingabe,
  ausfallEingabe,
  besichtigungEingabe,
  blockiertEingabe,
  blockiertTageEingabe,
  blockiertZeitEingabe,
  blockStatusEingabe,
  dauerEingabe,
  eintragIdEingabe,
  einplanenEingabe,
  ersetzenEingabe,
  ganzerTagEingabe,
  mittagEingabe,
  reihenfolgeEingabe,
  standEingabe,
  teilenEingabe,
  verschiebenEingabe,
} from "../plan/eingabe.ts";
import { einplanen, eintragLoeschen, reihenfolge, verschieben, zurueck } from "../plan/eintraege.ts";
import { planStand } from "../plan/stand.ts";
import {
  abwesenheitEintragen,
  abwesenheitLoeschen,
  besichtigungEintragen,
  blockiertEintragen,
  blockiertEintragenTage,
  blockiertZeit,
  blockStatus,
  durchTerminErsetzen,
  mittagspause,
  tagFaelltAus,
} from "../plan/tag.ts";

/** Zuerst die Sitzung, dann übersetzt fehlerMiddleware jeden Fehler für den Browser */
const MIDDLEWARE = [inhaberMiddleware, fehlerMiddleware];

/** Prüft mit dem Schema und wirft die erste Meldung als EingabeFehler (deutsch, wörtlich an den Browser) */
const mit =
  <T>(schema: z.ZodType<T>) =>
  (eingabe: unknown): T =>
    pruefe(schema, eingabe);

/** Stand der Tafel von … bis … (höchstens 62 Tage) */
export const planStandFn = createServerFn({ method: "GET" })
  .middleware(MIDDLEWARE)
  .validator(mit(standEingabe))
  .handler(async ({ data }) => planStand(db, data.von, data.bis));

export const einplanenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(mit(einplanenEingabe))
  .handler(async ({ data }) => einplanen(db, data));

export const verschiebenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(mit(verschiebenEingabe))
  .handler(async ({ data }) => verschieben(db, data));

export const reihenfolgeFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(mit(reihenfolgeEingabe))
  .handler(async ({ data }) => reihenfolge(db, data.eintragId, data.richtung));

export const zurueckFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(mit(eintragIdEingabe))
  .handler(async ({ data }) => zurueck(db, data.eintragId));

export const teilenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(mit(teilenEingabe))
  .handler(async ({ data }) => teilen(db, data.eintragId, data.ersterTeilMinuten));

export const ganzerTagFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(mit(ganzerTagEingabe))
  .handler(async ({ data }) => ganzerTag(db, data.eintragId, data.an));

export const dauerSetzenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(mit(dauerEingabe))
  .handler(async ({ data }) => dauerSetzen(db, data.eintragId, data.minuten));

export const besichtigungEintragenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(mit(besichtigungEingabe))
  .handler(async ({ data }) => besichtigungEintragen(db, data));

export const blockiertEintragenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(mit(blockiertEingabe))
  .handler(async ({ data }) => blockiertEintragen(db, data));

/** Blockiert an mehreren Tagen (alle oder keiner) */
export const blockiertEintragenTageFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(mit(blockiertTageEingabe))
  .handler(async ({ data }) => blockiertEintragenTage(db, data));

/** Blockiert mit Startzeit verschieben (Ziehen auf der Zeitachse) */
export const blockiertZeitFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(mit(blockiertZeitEingabe))
  .handler(async ({ data }) => blockiertZeit(db, data));

export const mittagspauseFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(mit(mittagEingabe))
  .handler(async ({ data }) => mittagspause(db, data));

export const durchTerminErsetzenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(mit(ersetzenEingabe))
  .handler(async ({ data }) => durchTerminErsetzen(db, data));

export const abwesenheitEintragenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(mit(abwesenheitEingabe))
  .handler(async ({ data }) => abwesenheitEintragen(db, data));

export const abwesenheitLoeschenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(mit(abwesenheitIdEingabe))
  .handler(async ({ data }) => abwesenheitLoeschen(db, data.id));

export const tagFaelltAusFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(mit(ausfallEingabe))
  .handler(async ({ data }) => tagFaelltAus(db, data.datum, data.an));

export const blockStatusFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(mit(blockStatusEingabe))
  .handler(async ({ data }) => blockStatus(db, data.datum, data.block, data.wahl));

/** Löscht Besichtigung, Blockiert oder Mittagspause (Einsätze gehen über zurueckFn) */
export const eintragLoeschenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator(mit(eintragIdEingabe))
  .handler(async ({ data }) => eintragLoeschen(db, data.eintragId));
