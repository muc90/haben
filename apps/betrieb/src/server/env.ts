import { z } from "zod";

export type BetriebEnv =
  | {
      teil: "innen";
      databaseUrl: string;
      authUrl: string;
      authSecret: string;
      habenApiUrl: string;
      habenApiToken: string;
      habenOeffentlicheUrl?: string;
      setupCode?: string;
    }
  | { teil: "kunde"; databaseUrl: string; authUrl: string };

const adresse = z.string().url();
const webAdresse = z
  .string()
  .url()
  .regex(/^https?:\/\//, "muss mit http:// oder https:// beginnen");

/** Leere Werte gelten als nicht gesetzt, wie bei Haben */
function ohneLeere(raw: Record<string, string | undefined>): Record<string, string | undefined> {
  return Object.fromEntries(Object.entries(raw).map(([name, wert]) => [name, wert === "" ? undefined : wert]));
}

function pflicht(raw: Record<string, string | undefined>, name: string, pruefung: z.ZodType<string> = z.string()): string {
  const wert = raw[name];
  if (wert === undefined) throw new Error(`${name} fehlt`);
  const ergebnis = pruefung.safeParse(wert);
  if (!ergebnis.success) throw new Error(`${name} ist ungültig: ${ergebnis.error.issues[0]?.message ?? "falscher Wert"}`);
  return ergebnis.data;
}

/** Liest und prüft die Umgebungsvariablen; wirft einen Error mit deutscher Meldung */
export function parseEnv(eingabe: Record<string, string | undefined>): BetriebEnv {
  const raw = ohneLeere(eingabe);
  const teil = raw.BETRIEB_TEIL;
  if (teil !== "innen" && teil !== "kunde") throw new Error("BETRIEB_TEIL muss innen oder kunde sein");
  const databaseUrl = pflicht(raw, "BETRIEB_DATABASE_URL", adresse);
  const authUrl = pflicht(raw, "BETRIEB_AUTH_URL", adresse);
  if (teil === "kunde") {
    // Der Kundenteil ist aus dem Internet erreichbar: Er soll nie ein Geheimnis des Innenteils kennen
    if (raw.HABEN_API_TOKEN !== undefined) throw new Error("Der Kundenteil darf kein HABEN_API_TOKEN haben");
    if (raw.BETRIEB_AUTH_SECRET !== undefined) throw new Error("Der Kundenteil darf kein BETRIEB_AUTH_SECRET haben");
    return { teil, databaseUrl, authUrl };
  }
  return {
    teil,
    databaseUrl,
    authUrl,
    authSecret: pflicht(raw, "BETRIEB_AUTH_SECRET", z.string().min(32, "mindestens 32 Zeichen")),
    habenApiUrl: pflicht(raw, "HABEN_API_URL", adresse),
    habenApiToken: pflicht(raw, "HABEN_API_TOKEN"),
    // Adresse von Haben im Browser des Inhabers (die API-Adresse gilt oft nur im Docker-Netz); ohne sie gibt es keinen Link „Zu Haben“
    habenOeffentlicheUrl: raw.HABEN_OEFFENTLICHE_URL === undefined ? undefined : pflicht(raw, "HABEN_OEFFENTLICHE_URL", webAdresse),
    setupCode: raw.BETRIEB_SETUP_CODE === undefined ? undefined : pflicht(raw, "BETRIEB_SETUP_CODE", z.string().min(12, "mindestens 12 Zeichen")),
  };
}

let gecacht: BetriebEnv | undefined;

/** Einmal aus process.env geparst und gemerkt */
export function env(): BetriebEnv {
  gecacht ??= parseEnv(process.env);
  return gecacht;
}

/** Prüft die Umgebung beim Start; bei einem Fehler Meldung ins Log und beenden, bevor der Server Anfragen annimmt */
export function startPruefung(raw: Record<string, string | undefined> = process.env, beenden: (code: number) => void = (code) => process.exit(code)): void {
  try {
    gecacht = parseEnv(raw);
  } catch (error) {
    console.error(`Betrieb startet nicht: ${error instanceof Error ? error.message : String(error)}`);
    beenden(1);
  }
}
