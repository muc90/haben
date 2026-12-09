/** Stand der Foto-Seite für das Rendern auf dem Server (Loader von /k/f/$token); nur über createIsomorphicFn().server() aufgerufen */
import { getRequest } from "@tanstack/react-start/server";
import { db } from "../db/index.ts";
import { env } from "../env.ts";
import { standFuerSeite } from "./foto-antwort.ts";

export function standVomServer(token: string): Promise<Response> {
  return standFuerSeite(getRequest(), token, { umgebung: { db, dateien: env().dateien } });
}
