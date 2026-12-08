import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { sitzungAusHeaders } from "../auth.ts";
import { eingerichtet } from "../setup-code.ts";

/** Öffentlich (nur im Innenteil erreichbar): ob es das Konto schon gibt und ob jemand angemeldet ist */
export const anmeldestatus = createServerFn({ method: "GET" }).handler(async () => {
  const [konto, angemeldet] = await Promise.all([eingerichtet(), sitzungAusHeaders(getRequestHeaders())]);
  return { eingerichtet: konto, angemeldet: angemeldet !== null };
});
