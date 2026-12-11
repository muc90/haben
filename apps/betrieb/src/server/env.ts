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
      /** Ordner für Fotos */
      dateien: string;
      /** Öffentliche Adresse des Kundenteils, für Links in Mails */
      kundeUrl: string;
      /** Ohne Host verschickt Betrieb nichts */
      smtp?: SmtpEinstellung;
      mailAbsender?: string;
      /** Empfänger der Benachrichtigungen; ohne Angabe die E-Mail des Kontos */
      mailInhaber?: string;
      /** openrouteservice für Orte und Fahrzeiten; ohne Schlüssel schätzt Betrieb aus der Luftlinie */
      orsApiKey?: string;
      /**
       * Anfragen-Hintergrundlauf (Benachrichtigungen, Erinnerungen an Kunden, Erneuern der Foto-Links): nur mit
       * BETRIEB_ANFRAGEN_LAUF=an; ab Werk aus, damit alte Anfragen nicht auf einmal Mails auslösen
       */
      anfragenLauf: boolean;
    }
  | {
      teil: "kunde";
      databaseUrl: string;
      authUrl: string;
      dateien: string;
      /** Erlaubte Origin des Website-Formulars; ohne sie ist der Formular-Endpunkt aus */
      formularHerkunft?: string;
      /** Geheimnis für die Turnstile-Prüfung; Pflicht, sobald formularHerkunft gesetzt ist */
      turnstileSecret?: string;
      /** Telefonnummer des Betriebs für „Rufen Sie mich an“ auf den Kundenseiten; ohne sie verweisen sie auf die E-Mail */
      telefon?: string;
    };

export type SmtpEinstellung = { host: string; port: number; sicherheit: "tls" | "starttls" | "keine"; benutzer?: string; passwort?: string };

const SMTP_NAMEN = ["BETRIEB_SMTP_HOST", "BETRIEB_SMTP_PORT", "BETRIEB_SMTP_SICHERHEIT", "BETRIEB_SMTP_BENUTZER", "BETRIEB_SMTP_PASSWORT"];
const STANDARD_PORT = { tls: 465, starttls: 587, keine: 25 } as const;

const adresse = z.string().url();
const TELEFON = z.string().regex(/^\+?[0-9][0-9 ()/-]{4,28}[0-9]$/, "Ziffern mit Leerzeichen, /, - oder Klammern, etwa 08151 123456");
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

/** Eine genaue Origin (Schema, Host, optional Port), wie der Browser sie im Origin-Header schickt: kein Pfad, keine Abfrage, kein Schrägstrich am Ende */
function herkunft(raw: Record<string, string | undefined>, name: string): string {
  const wert = pflicht(raw, name, webAdresse);
  if (new URL(wert).origin !== wert) throw new Error(`${name} ist ungültig: nur Schema, Host und ggf. Port, z. B. https://www.tectovia.de`);
  return wert;
}

const EINFACHE_ADRESSE = /^[^\s<>@"',;]+@[^\s<>@"',;]+\.[^\s<>@"',;]+$/;
const ADRESSE_MIT_NAMEN = /^[^<>\r\n]+ <([^\s<>@"',;]+@[^\s<>@"',;]+\.[^\s<>@"',;]+)>$/;

/** Eine Adresse, beim Absender auch `Name <adresse>`; Zeilenumbrüche und mehrere Adressen schließt das aus (Header-Einschleusung) */
function mailAdresse(raw: Record<string, string | undefined>, name: string, mitNamen: boolean): string {
  const wert = pflicht(raw, name);
  if (EINFACHE_ADRESSE.test(wert) || (mitNamen && ADRESSE_MIT_NAMEN.test(wert))) return wert;
  throw new Error(`${name} ist ungültig: keine gültige E-Mail-Adresse${mitNamen ? ", auch Name <adresse> ist möglich" : ""}`);
}

function smtpLesen(raw: Record<string, string | undefined>): SmtpEinstellung | undefined {
  const host = raw.BETRIEB_SMTP_HOST;
  if (host === undefined) {
    const lose = SMTP_NAMEN.find((name) => raw[name] !== undefined);
    if (lose) throw new Error(`${lose} ist gesetzt, aber BETRIEB_SMTP_HOST fehlt`);
    return undefined;
  }
  const sicherheit =
    raw.BETRIEB_SMTP_SICHERHEIT === undefined
      ? "tls"
      : (pflicht(raw, "BETRIEB_SMTP_SICHERHEIT", z.enum(["tls", "starttls", "keine"])) as SmtpEinstellung["sicherheit"]);
  if (sicherheit === "keine" && host !== "mailpit" && host !== "localhost") {
    throw new Error("BETRIEB_SMTP_SICHERHEIT ist ungültig: keine Verschlüsselung nur bei den Hosts mailpit und localhost");
  }
  const port = raw.BETRIEB_SMTP_PORT === undefined ? STANDARD_PORT[sicherheit] : Number(raw.BETRIEB_SMTP_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("BETRIEB_SMTP_PORT ist ungültig: Zahl von 1 bis 65535");
  const benutzer = raw.BETRIEB_SMTP_BENUTZER;
  const passwort = raw.BETRIEB_SMTP_PASSWORT;
  if (benutzer !== undefined && passwort === undefined) throw new Error("BETRIEB_SMTP_PASSWORT fehlt");
  if (passwort !== undefined && benutzer === undefined) throw new Error("BETRIEB_SMTP_BENUTZER fehlt");
  return { host, port, sicherheit, benutzer, passwort };
}

/** Liest und prüft die Umgebungsvariablen; wirft einen Error mit deutscher Meldung */
export function parseEnv(eingabe: Record<string, string | undefined>): BetriebEnv {
  const raw = ohneLeere(eingabe);
  const teil = raw.BETRIEB_TEIL;
  if (teil !== "innen" && teil !== "kunde") throw new Error("BETRIEB_TEIL muss innen oder kunde sein");
  const databaseUrl = pflicht(raw, "BETRIEB_DATABASE_URL", adresse);
  const authUrl = pflicht(raw, "BETRIEB_AUTH_URL", adresse);
  const dateien = pflicht(raw, "BETRIEB_DATEIEN");
  if (teil === "kunde") {
    // Der Kundenteil ist aus dem Internet erreichbar: Er soll nie ein Geheimnis des Innenteils kennen
    if (raw.HABEN_API_TOKEN !== undefined) throw new Error("Der Kundenteil darf kein HABEN_API_TOKEN haben");
    if (raw.BETRIEB_AUTH_SECRET !== undefined) throw new Error("Der Kundenteil darf kein BETRIEB_AUTH_SECRET haben");
    // Auch kein SMTP-Zugang: Mails verschickt nur der Innenteil
    if (raw.ORS_API_KEY !== undefined) throw new Error("Der Kundenteil darf keinen ORS_API_KEY haben");
    if (raw.BETRIEB_ANFRAGEN_LAUF !== undefined) throw new Error("Der Kundenteil darf kein BETRIEB_ANFRAGEN_LAUF haben");
    if (SMTP_NAMEN.some((name) => raw[name] !== undefined)) throw new Error("Der Kundenteil darf keinen SMTP-Zugang haben");
    const formularHerkunft = raw.BETRIEB_FORMULAR_HERKUNFT === undefined ? undefined : herkunft(raw, "BETRIEB_FORMULAR_HERKUNFT");
    const turnstileSecret = formularHerkunft === undefined ? raw.BETRIEB_TURNSTILE_SECRET : pflicht(raw, "BETRIEB_TURNSTILE_SECRET");
    const telefon = raw.BETRIEB_TELEFON === undefined ? undefined : pflicht(raw, "BETRIEB_TELEFON", TELEFON);
    return { teil, databaseUrl, authUrl, dateien, formularHerkunft, turnstileSecret, telefon };
  }
  const smtp = smtpLesen(raw);
  if (smtp && raw.BETRIEB_MAIL_ABSENDER === undefined) {
    throw new Error("BETRIEB_MAIL_ABSENDER fehlt: Mit BETRIEB_SMTP_HOST braucht Betrieb einen Absender, z. B. Tectovia <info@tectovia.de>");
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
    dateien,
    kundeUrl: pflicht(raw, "BETRIEB_KUNDE_URL", webAdresse),
    smtp,
    mailAbsender: raw.BETRIEB_MAIL_ABSENDER === undefined ? undefined : mailAdresse(raw, "BETRIEB_MAIL_ABSENDER", true),
    mailInhaber: raw.BETRIEB_MAIL_INHABER === undefined ? undefined : mailAdresse(raw, "BETRIEB_MAIL_INHABER", false),
    orsApiKey: raw.ORS_API_KEY?.trim() || undefined,
    anfragenLauf:
      raw.BETRIEB_ANFRAGEN_LAUF === undefined ? false : pflicht(raw, "BETRIEB_ANFRAGEN_LAUF", z.enum(["an", "aus"], { error: "an oder aus" })) === "an",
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
