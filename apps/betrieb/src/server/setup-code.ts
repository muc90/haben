import { checkSetupCode as pruefen, createSetupCode } from "@speicherstadt/auth-security/setup-code";
import { count } from "drizzle-orm";
import { db, schema } from "./db/index.ts";
import { env } from "./env.ts";

/** Kopfzeile, in der die Seite /einrichten den Code an /api/auth/sign-up/email mitschickt */
export const SETUP_CODE_HEADER = "x-betrieb-setup-code";

/** Prozessweit statt je Modul: im Build bringen Nitro-Plugin und SSR-Bundle je eine eigene Kopie dieser Datei mit */
const ERZEUGT = Symbol.for("betrieb.setupCode");
const ablage = globalThis as { [ERZEUGT]?: string };

function konfiguriert(): string | undefined {
  const e = env();
  return e.teil === "innen" ? e.setupCode : undefined;
}

/**
 * Code für die Einrichtung. Ohne ihn könnte jeder, der einen frisch gestarteten Innenteil zuerst erreicht, das einzige Konto
 * anlegen. Er kommt aus BETRIEB_SETUP_CODE oder wird beim Start erzeugt und ins Log geschrieben (wie in Haben).
 */
export function setupCode(): string {
  const wert = konfiguriert();
  if (wert) return wert;
  ablage[ERZEUGT] ??= createSetupCode();
  return ablage[ERZEUGT];
}

/** Vergleich in konstanter Zeit; Groß- und Kleinschreibung, Leerzeichen und Bindestriche zählen nicht */
export function checkSetupCode(eingabe: string | null | undefined): boolean {
  return pruefen(eingabe, setupCode());
}

/** Ob es das Konto des Inhabers schon gibt */
export async function eingerichtet(): Promise<boolean> {
  const [zeile] = await db.select({ n: count() }).from(schema.user);
  return (zeile?.n ?? 0) > 0;
}

/** Schreibt den Code ins Log, solange es noch kein Konto gibt */
export async function announceSetupCode(): Promise<void> {
  if (await eingerichtet()) return;
  const quelle = konfiguriert() ? "aus BETRIEB_SETUP_CODE" : setupCode();
  console.log(`Betrieb ist noch nicht eingerichtet. Einrichtungscode für ${env().authUrl}/einrichten: ${quelle}`);
}
