import { createServerFn } from "@tanstack/react-start";
import { type AnfrageEingabe, anfrageAnlegen } from "../anfragen/anfragen.ts";
import { anfrageName, eingangLaden, startStand } from "../anfragen/eingang.ts";
import { db } from "../db/index.ts";
import { inhaberMiddleware } from "../middleware.ts";

/** Prüfung und Fehlermeldungen liegen in der Logik (anfragen/); die Server Functions reichen die Eingabe nur durch */
const durchreichen = <T>(daten: T) => daten;

export const eingangLadenFn = createServerFn({ method: "GET" })
  .middleware([inhaberMiddleware])
  .validator(durchreichen<{ archiv: boolean }>)
  .handler(async ({ data }) => eingangLaden(db, { archiv: data.archiv === true }));

export const anfrageAnlegenFn = createServerFn({ method: "POST" })
  .middleware([inhaberMiddleware])
  .validator(durchreichen<AnfrageEingabe>)
  .handler(async ({ data }) => anfrageAnlegen(db, data));

export const startStandFn = createServerFn({ method: "GET" })
  .middleware([inhaberMiddleware])
  .handler(async () => startStand(db));

/** Name einer Anfrage für die vorläufige Seite der Anfrage (Task 9 ersetzt sie); null, wenn es sie nicht gibt */
export const anfrageKurzFn = createServerFn({ method: "GET" })
  .middleware([inhaberMiddleware])
  .validator(durchreichen<string>)
  .handler(async ({ data: id }) => anfrageName(db, id));
