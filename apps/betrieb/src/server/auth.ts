import { passkey } from "@better-auth/passkey";
import { withBaseline } from "@speicherstadt/auth-baseline";
import { APIError, betterAuth, type GenericEndpointContext } from "better-auth";
import { createAuthMiddleware, isAPIError } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { tanstackStartCookies } from "better-auth/tanstack-start";
import { limitAuthBody } from "./body-limit.ts";
import { CLIENT_IP_HEADER, mitClientIp } from "./client-ip.ts";
import { db, schema } from "./db/index.ts";
import { env } from "./env.ts";
import { passkeyRegeln } from "./passkey-regeln.ts";
import { checkSetupCode, eingerichtet, SETUP_CODE_HEADER } from "./setup-code.ts";

/*
 * Anmeldung des Inhabers, nur im Innenteil. Better Auth entsteht erst beim ersten Aufruf von auth(): Der Kundenteil lädt
 * dieses Modul mit dem Routenbaum, hat aber kein BETRIEB_AUTH_SECRET und erreicht keine Route, die auth() aufruft (teil.ts).
 */

/** Sitzung je Gerät: 30 Tage, jeden Tag der Nutzung um 30 Tage verlängert */
const SITZUNG_SEKUNDEN = 60 * 60 * 24 * 30;
const VERLAENGERN_SEKUNDEN = 60 * 60 * 24;

const BEREITS_EINGERICHTET = "Betrieb ist bereits eingerichtet. Es gibt nur ein Konto.";
const forbidden = (message: string) => new APIError("FORBIDDEN", { message });

function innenUmgebung() {
  const umgebung = env();
  if (umgebung.teil !== "innen") throw new Error("Die Anmeldung gibt es nur im Innenteil");
  return umgebung;
}

/** Ein Konto entsteht nur, solange es keines gibt, und nur mit dem Einrichtungscode aus dem Log */
async function anlegenPruefen(ctx: GenericEndpointContext) {
  if (await eingerichtet()) throw forbidden(BEREITS_EINGERICHTET);
  if (!checkSetupCode(ctx.headers?.get(SETUP_CODE_HEADER))) throw forbidden("Der Einrichtungscode stimmt nicht.");
}

function createAuth() {
  const umgebung = innenUmgebung();
  const basis = new URL(umgebung.authUrl);
  // Mindestwerte aus bausteine: Rate-Limit, Adresse nur aus CLIENT_IP_HEADER, Passwort 12 bis 128 Zeichen, /update-user und /change-email gesperrt
  const optionen = withBaseline(
    {
      baseURL: basis.origin,
      secret: umgebung.authSecret,
      database: drizzleAdapter(db, { provider: "pg", schema }),
      // Passwort für die Einrichtung und als Rückfallebene, sonst Passkey
      emailAndPassword: { enabled: true, minPasswordLength: 12 },
      account: { accountLinking: { enabled: false } },
      session: { expiresIn: SITZUNG_SEKUNDEN, updateAge: VERLAENGERN_SEKUNDEN },
      // Ungefangene Adapterfehler nicht von Better Call samt SQL-Parametern ausgeben lassen; handleAuth fängt sie (wie in Haben)
      onAPIError: { throw: true },
      plugins: [passkey({ rpID: basis.hostname, rpName: "Betrieb", origin: basis.origin }), tanstackStartCookies()],
      hooks: {
        before: createAuthMiddleware(async (ctx) => {
          if (ctx.path.startsWith("/sign-up/")) await anlegenPruefen(ctx);
          return passkeyRegeln(ctx);
        }),
      },
      databaseHooks: {
        user: {
          create: {
            // Zweite Prüfung direkt vor dem Schreiben; gegen gleichzeitige Anfragen hilft erst der Index user_einziges_konto
            before: async (_user, ctx) => {
              if (ctx?.path !== "/sign-up/email") throw forbidden("Ein Konto entsteht nur über die Einrichtung.");
              if (await eingerichtet()) throw forbidden(BEREITS_EINGERICHTET);
            },
          },
        },
      },
    },
    { clientIpHeader: CLIENT_IP_HEADER },
  );
  return betterAuth(optionen);
}

let instanz: ReturnType<typeof createAuth> | undefined;

/** Better Auth des Innenteils, beim ersten Aufruf aufgebaut */
export function auth() {
  instanz ??= createAuth();
  return instanz;
}

const textAntwort = (status: number, text: string) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

/**
 * Einstieg für /api/auth/*. Verliert eine von zwei gleichzeitigen Einrichtungen am Index user_einziges_konto, meldet Better
 * Auth 422 („Konto konnte nicht angelegt werden“); gibt es dann ein Konto, war es die andere Einrichtung: 403 wie sonst auch.
 * Unerwartete Fehler gehen ohne SQL-Parameter oder Codes nach außen und ins Log.
 */
export async function handleAuth(original: Request): Promise<Response> {
  try {
    const request = await limitAuthBody(mitClientIp(original));
    if (!request) return textAntwort(413, "Anfrage zu groß");
    const anlegen = request.method === "POST" && new URL(request.url).pathname.replace(/\/+$/, "") === "/api/auth/sign-up/email";
    const antwort = await auth().handler(request);
    if (anlegen && antwort.status === 422 && (await eingerichtet())) return Response.json({ message: BEREITS_EINGERICHTET }, { status: 403 });
    return antwort;
  } catch (error) {
    console.error(`Anmeldung: unerwarteter Fehler (${error instanceof Error ? error.name : "unbekannt"})`);
    return textAntwort(503, "Die Anmeldung ist vorübergehend nicht verfügbar.");
  }
}

/** Angemeldetes Konto zu den Kopfzeilen einer Anfrage, sonst null */
export async function sitzungAusHeaders(headers: Headers): Promise<{ userId: string } | null> {
  try {
    const ergebnis = await auth().api.getSession({ headers });
    return ergebnis ? { userId: ergebnis.user.id } : null;
  } catch (error) {
    // Abgelaufene oder fremde Sitzung: gilt als nicht angemeldet
    if (isAPIError(error) && error.status === "UNAUTHORIZED") return null;
    throw error;
  }
}

/** Angemeldetes Konto zur Anfrage, sonst null */
export function sitzung(request: Request): Promise<{ userId: string } | null> {
  return sitzungAusHeaders(request.headers);
}
