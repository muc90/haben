import { leistungenKurz } from "../../lib/katalog.ts";

/** Reine Textfunktionen für die Mails. Nur Text, keine HTML-Mail; die Vorlagen sind noch nicht änderbar. */

const DATUM = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Berlin" });

/** „7. Januar 2027“ in der Zeitzone Europe/Berlin */
export function datumLang(datum: Date): string {
  return DATUM.format(datum);
}

/** Mail an den Kunden, Sie-Form, Inhaber in Ich-Form */
export function fotoLinkText(a: { anrede: string; adresse: string; gueltigBis: Date; absender: string }): string {
  return [
    `${a.anrede},`,
    "",
    "vielen Dank für Ihre Anfrage. Damit ich Ihr Vorhaben besser einschätzen kann, bitte ich Sie um ein paar Fotos.",
    "Über diesen persönlichen Link können Sie die Fotos direkt hochladen:",
    "",
    a.adresse,
    "",
    `Der Link ist bis zum ${datumLang(a.gueltigBis)} gültig.`,
    "",
    "Bei Fragen antworten Sie einfach auf diese Mail.",
    "",
    "Freundliche Grüße",
    a.absender,
  ].join("\n");
}

/**
 * Nachfassen per Hintergrundlauf: Der Kunde hat noch nicht abgeschickt, vielleicht schon einige Fotos hochgeladen. Der neue Link
 * führt zur selben Anfrage, Fotos und Angaben bleiben erhalten.
 */
export function fotoLinkNachfassText(a: { anrede: string; adresse: string; gueltigBis: Date; absender: string }): string {
  return [
    `${a.anrede},`,
    "",
    "Ihre Fotos sind noch nicht bei mir angekommen. Über diesen persönlichen Link können Sie sie hochladen und abschicken.",
    "Sie können dort weitermachen, wo Sie aufgehört haben; was Sie schon hochgeladen haben, bleibt erhalten:",
    "",
    a.adresse,
    "",
    `Der Link ist bis zum ${datumLang(a.gueltigBis)} gültig. Ein früherer Link gilt nicht mehr.`,
    "",
    "Bei Fragen antworten Sie einfach auf diese Mail.",
    "",
    "Freundliche Grüße",
    a.absender,
  ].join("\n");
}

/** Benachrichtigung an den Inhaber: kurz und sachlich. `leistungen` sind Schlüssel, die Mail zeigt die Kurznamen des Katalogs. */
export function neueAnfrageText(a: { name: string; ort: string; leistungen: string[]; adresseInnen: string }): string {
  return [
    "Neue Anfrage eingegangen.",
    "",
    `Name: ${a.name}`,
    `Ort: ${a.ort}`,
    `Leistungen: ${leistungenKurz(a.leistungen)}`,
    "",
    `Anfrage öffnen: ${a.adresseInnen}`,
  ].join("\n");
}

export function fotosDaText(a: { name: string; anzahl: number; adresseInnen: string }): string {
  const fotos = a.anzahl === 1 ? "1 Foto" : `${a.anzahl} Fotos`;
  return [`${a.name} hat ${fotos} hochgeladen.`, "", `Anfrage öffnen: ${a.adresseInnen}`].join("\n");
}
