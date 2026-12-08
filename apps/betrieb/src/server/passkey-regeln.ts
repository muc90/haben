import { APIError, type GenericEndpointContext } from "better-auth";
import { getSessionFromCtx } from "better-auth/api";
import { and, eq, isNotNull, ne, count } from "drizzle-orm";
import { passkeyNameError } from "../lib/passkey-name.ts";
import { db, schema } from "./db/index.ts";

/*
 * Regeln für Passkeys des Inhabers, als Hook vor Better Auth (auth.ts). In Haben (server/auth.ts, passwort-anmeldung.ts) gelten
 * dieselben zwei Regeln: Namen prüft checkPasskeyName, die Mindestzahl beim Entfernen der Trigger passkey_minimum mit der Meldung
 * unten. Betrieb hat den Schalter „nur mit Passkey“ nicht; hier zählt, ob es ein Passwort gibt: Ohne Passwort bleibt mindestens
 * ein Passkey, sonst wäre das Konto verschlossen.
 */

/** Meldung wie in Haben, wenn der Trigger passkey_minimum das Entfernen ablehnt */
export const PASSKEY_MINIMUM_MELDUNG = "Solange die Anmeldung nur mit Passkey geht, bleiben mindestens zwei Passkeys";

const NAME_PFADE = new Set(["/passkey/update-passkey", "/passkey/verify-registration"]);

function namePruefen(ctx: GenericEndpointContext) {
  if (!NAME_PFADE.has(ctx.path)) return;
  const meldung = passkeyNameError(ctx.body?.name);
  if (meldung) throw new APIError("BAD_REQUEST", { code: "PASSKEY_NAME", message: meldung });
}

/** Der letzte Passkey geht nur, solange ein Passwort bleibt; ohne Sitzung entscheidet Better Auth (401) */
async function letztenPasskeyPruefen(ctx: GenericEndpointContext) {
  if (ctx.path !== "/passkey/delete-passkey") return;
  const sitzung = await getSessionFromCtx(ctx, { disableCookieCache: true, disableRefresh: true });
  if (!sitzung) return;
  const userId = sitzung.user.id;
  const id = typeof ctx.body?.id === "string" ? ctx.body.id : "";
  const [uebrig] = await db
    .select({ n: count() })
    .from(schema.passkey)
    .where(and(eq(schema.passkey.userId, userId), ne(schema.passkey.id, id)));
  if ((uebrig?.n ?? 0) > 0) return;
  const [passwort] = await db
    .select({ id: schema.account.id })
    .from(schema.account)
    .where(and(eq(schema.account.userId, userId), eq(schema.account.providerId, "credential"), isNotNull(schema.account.password)))
    .limit(1);
  if (!passwort) throw new APIError("BAD_REQUEST", { code: "PASSKEY_MINIMUM", message: PASSKEY_MINIMUM_MELDUNG });
}

/** Hook vor jedem Aufruf von Better Auth */
export async function passkeyRegeln(ctx: GenericEndpointContext): Promise<void> {
  namePruefen(ctx);
  await letztenPasskeyPruefen(ctx);
}
