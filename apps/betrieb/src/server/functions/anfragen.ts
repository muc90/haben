import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { type AnfrageEingabe, anfrageAnlegen, anfrageEingabe } from "../anfragen/anfragen.ts";
import { anfrageName, eingangLaden, startStand } from "../anfragen/eingang.ts";
import { db } from "../db/index.ts";
import { pruefe } from "../einstellungen/schema.ts";
import { fehlerMiddleware, inhaberMiddleware } from "../middleware.ts";

/** Zuerst die Sitzung, dann übersetzt fehlerMiddleware jeden Fehler aus Validator und Handler für den Browser (wie in Haben) */
const MIDDLEWARE = [inhaberMiddleware, fehlerMiddleware];

export const eingangLadenFn = createServerFn({ method: "GET" })
  .middleware(MIDDLEWARE)
  .validator(z.object({ archiv: z.boolean() }))
  .handler(async ({ data }) => eingangLaden(db, { archiv: data.archiv }));

/** Die Prüfung mit deutschen Meldungen schon an der Grenze; anfrageAnlegen prüft für andere Aufrufer noch einmal */
export const anfrageAnlegenFn = createServerFn({ method: "POST" })
  .middleware(MIDDLEWARE)
  .validator((eingabe: AnfrageEingabe) => pruefe(anfrageEingabe, eingabe))
  .handler(async ({ data }) => anfrageAnlegen(db, data));

export const startStandFn = createServerFn({ method: "GET" })
  .middleware(MIDDLEWARE)
  .handler(async () => startStand(db));

/** Name einer Anfrage für die vorläufige Seite der Anfrage (Task 9 ersetzt sie); null, wenn es sie nicht gibt */
export const anfrageKurzFn = createServerFn({ method: "GET" })
  .middleware(MIDDLEWARE)
  .validator(z.guid())
  .handler(async ({ data: id }) => anfrageName(db, id));
