import { createServerFn } from "@tanstack/react-start";
import { env } from "../env.ts";

/** Adresse von Haben für den Link „Zu Haben“: die Adresse der Schnittstelle ohne Pfad (nur im Innenteil, nach der Anmeldung) */
export const habenLink = createServerFn({ method: "GET" }).handler(async () => {
  const e = env();
  return e.teil === "innen" ? new URL(e.habenApiUrl).origin : "";
});
