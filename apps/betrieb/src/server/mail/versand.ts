import { smtpOptions } from "@speicherstadt/mail/smtp";
import { type SQL, sql } from "drizzle-orm";
import nodemailer from "nodemailer";
import type { Db } from "../db/index.ts";
import { mailVersand } from "../db/schema.ts";
import type { MailArt } from "../db/schema-vorgang.ts";
import { env, type SmtpEinstellung } from "../env.ts";

export type { MailArt };

export type MailAnhang = { name: string; inhalt: Uint8Array; typ: "application/pdf" };

/** Wie nodemailer sie nimmt; `attachments` nur, wenn es Anhänge gibt */
export type MailNachricht = {
  from: string;
  to: string;
  subject: string;
  text: string;
  attachments?: { filename: string; content: Buffer; contentType: string }[];
};

/** Das Wenige, was der Versand vom Transport braucht; Tests geben einen eigenen mit */
export interface MailTransport {
  sendMail(nachricht: MailNachricht): Promise<unknown>;
}

export type MailErgebnis = { ok: true } | { ok: false; grund: string };

const KEIN_ZUGANG = "Kein E-Mail-Zugang eingerichtet";

function innenEnv() {
  const e = env();
  return e.teil === "innen" ? e : undefined;
}

/** Ohne SMTP-Host verschickt Betrieb nichts */
export function mailEingerichtet(): boolean {
  const e = innenEnv();
  return e?.smtp !== undefined && e.mailAbsender !== undefined;
}

/** Anzeigename aus `Name <adresse>`; ohne Namen die Adresse selbst */
export function absenderName(absender: string): string {
  return absender.match(/^(.+?)\s*<[^<>]+>$/)?.[1] ?? absender;
}

/** Verhindert Header-Einschleusung und mehrere Empfänger; liefert den Grund oder nichts */
function pruefen(mail: { an: string; betreff: string }): string | undefined {
  if (/[\r\n]/.test(mail.an)) return "Ungültige Adresse: Zeilenumbruch";
  if (/[,;]/.test(mail.an)) return "Ungültige Adresse: nur ein Empfänger erlaubt";
  if (/[\r\n]/.test(mail.betreff)) return "Ungültiger Betreff: Zeilenumbruch";
  return undefined;
}

export function transportBauen(smtp: SmtpEinstellung): MailTransport {
  const zugang = { host: smtp.host, port: smtp.port, user: smtp.benutzer, password: smtp.passwort };
  const grenzen = { connectMs: 15_000, socketMs: 30_000 };
  if (smtp.sicherheit === "keine") {
    // Nur für Mailpit in der Entwicklung (env erlaubt es nur bei mailpit/localhost); smtpOptions verlangt immer TLS
    return nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: false,
      ignoreTLS: true,
      connectionTimeout: grenzen.connectMs,
      greetingTimeout: grenzen.connectMs,
      socketTimeout: grenzen.socketMs,
      ...(smtp.benutzer ? { auth: { user: smtp.benutzer, pass: smtp.passwort ?? "" } } : {}),
    });
  }
  return nodemailer.createTransport(smtpOptions({ ...zugang, security: smtp.sicherheit }, grenzen));
}

type Protokoll = { anfrageId?: string; art: MailArt; an: string; kennung?: string };

/**
 * Spalte `fehler` im Protokoll. Mit `kennung` (nur Mails an den Inhaber, nie mit Daten von Kunden, etwa „annahme:<id>:angenommen“)
 * steht sie vorn: allein bei Erfolg, „<kennung>: <grund>“ bei einem Fehler. So lässt sich ohne eigene Spalte finden, ob genau diese
 * Mail schon hinausging (`kennungTreffer`).
 */
function fehlerSpalte(kennung: string | undefined, ergebnis: MailErgebnis): string | null {
  if (!kennung) return ergebnis.ok ? null : ergebnis.grund;
  return ergebnis.ok ? kennung : `${kennung}: ${ergebnis.grund}`;
}

/** Bedingung „Zeile gehört zu dieser Kennung“ für Abfragen auf innen.mail_versand */
export const kennungTreffer = (kennung: string | SQL) => sql`(${mailVersand.fehler} = ${kennung} or ${mailVersand.fehler} like ${kennung} || ': %')`;

/** Ein gescheitertes Protokoll darf das Ergebnis nicht ändern: Die Mail ist dann schon raus */
async function protokollieren(db: Db, m: Protokoll, ergebnis: MailErgebnis): Promise<void> {
  try {
    await db.insert(mailVersand).values({ anfrageId: m.anfrageId ?? null, art: m.art, an: m.an, ok: ergebnis.ok, fehler: fehlerSpalte(m.kennung, ergebnis) });
  } catch (error) {
    // Nur Metadaten: Ein Datenbankfehler kann Empfänger und Betreff als Parameter enthalten
    const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : undefined;
    console.error("Mailprotokoll konnte nicht geschrieben werden", {
      art: m.art,
      anfrageId: m.anfrageId,
      fehler: error instanceof Error ? error.name : typeof error,
      code,
    });
  }
}

/** Ein Versuch, der gar nicht erst zum Versand kam (etwa weil ein Anhang nicht stimmt), steht wie ein gescheiterter im Protokoll */
export async function fehlversuchProtokollieren(db: Db, m: Protokoll, grund: string): Promise<void> {
  await protokollieren(db, m, { ok: false, grund });
}

/** Verschickt eine Mail und protokolliert jeden Versuch in innen.mail_versand. Wirft nicht bei Mailfehlern. */
export async function mailSenden(
  db: Db,
  mail: { anfrageId?: string; art: MailArt; an: string; betreff: string; text: string; anhaenge?: MailAnhang[]; kennung?: string },
  transport?: MailTransport,
): Promise<MailErgebnis> {
  const e = innenEnv();
  let ergebnis: MailErgebnis;
  const ungueltig = pruefen(mail);
  if (!e?.smtp || !e.mailAbsender) {
    ergebnis = { ok: false, grund: KEIN_ZUGANG };
  } else if (ungueltig) {
    ergebnis = { ok: false, grund: ungueltig };
  } else {
    try {
      const anhaenge = mail.anhaenge?.map((a) => ({ filename: a.name, content: Buffer.from(a.inhalt), contentType: a.typ }));
      await (transport ?? transportBauen(e.smtp)).sendMail({
        from: e.mailAbsender,
        to: mail.an,
        subject: mail.betreff,
        text: mail.text,
        ...(anhaenge?.length ? { attachments: anhaenge } : {}),
      });
      ergebnis = { ok: true };
    } catch (error) {
      ergebnis = { ok: false, grund: error instanceof Error ? error.message : String(error) };
    }
  }
  await protokollieren(db, mail, ergebnis);
  return ergebnis;
}
