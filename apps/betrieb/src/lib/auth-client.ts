import { passkeyClient } from "@better-auth/passkey/client";
import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient({ plugins: [passkeyClient()] });

/** Meldung aus einer Antwort des Auth-Clients oder einem Fehler, sonst `ersatz` */
export function fehlertext(fehler: unknown, ersatz: string): string {
  const meldung = (fehler as { message?: unknown } | null)?.message;
  return typeof meldung === "string" && meldung !== "" ? meldung : ersatz;
}
