import { FRUEHER_BEGINNEN_KNOPF } from "../../lib/annahme.ts";
import { euroText } from "../../lib/haben-angebot.ts";
import { leistungenKurz } from "../../lib/katalog.ts";

/** Reine Textfunktionen für die Mails. Nur Text, keine HTML-Mail; die Vorlagen sind noch nicht änderbar. */

const DATUM = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Berlin" });

const UHR = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Europe/Berlin" });

/** „7. Januar 2027“ in der Zeitzone Europe/Berlin */
export function datumLang(datum: Date): string {
  return DATUM.format(datum);
}

/** „7. Januar 2027 um 14:05 Uhr“ in der Zeitzone Europe/Berlin */
export const zeitpunktLang = (zeit: Date): string => `${datumLang(zeit)} um ${UHR.format(zeit)} Uhr`;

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

export const angebotBetreff = (nummer: string, absender: string): string => `Ihr Angebot ${nummer} von ${absender}`;

/**
 * Das Angebot an den Kunden, Sie-Form, Inhaber in Ich-Form: was anhängt, der Link zum Annehmen, bis wann das Angebot gilt und, mit
 * Vorschlägen, dass die Termine nur gelten, solange sie frei sind. `gueltigBis` als „2027-02-01“.
 */
export function angebotMailText(a: {
  anrede: string;
  nummer: string;
  summeCent: number;
  adresse: string;
  gueltigBis: string;
  termine: number;
  absender: string;
}): string {
  // Mittags UTC: derselbe Kalendertag in Deutschland
  const bis = datumLang(new Date(`${a.gueltigBis}T12:00:00Z`));
  return [
    `${a.anrede},`,
    "",
    `anbei erhalten Sie Ihr Angebot ${a.nummer} über ${euroText(a.summeCent)} als PDF, dazu eine Aufstellung der Mengen und Maße.`,
    "",
    a.termine > 0 ? "Annehmen und einen der vorgeschlagenen Termine wählen können Sie hier:" : "Annehmen können Sie hier:",
    "",
    a.adresse,
    "",
    `Das Angebot gilt bis zum ${bis}.`,
    a.termine > 0
      ? "Die vorgeschlagenen Termine kann ich Ihnen nur anbieten, solange sie frei sind."
      : "Einen Termin schlage ich Ihnen nach Ihrer Annahme vor.",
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

/**
 * Der Termin nach der Verarbeitung einer Annahme: auf der Plantafel eingetragen, keiner gewählt (folgt), oder gewählt, aber beim
 * Eintragen schon belegt. `text` ist fertig formatiert.
 */
export type TerminLage = { art: "eingeplant"; text: string } | { art: "folgt" } | { art: "belegt"; text: string };

export const annahmeBetreff = (nummer: string): string => `Bestätigung Ihres Auftrags zum Angebot ${nummer}`;

/**
 * Bestätigung an den Kunden nach der Annahme, Sie-Form, Inhaber in Ich-Form. Nur Fakten der Annahme, keine Zusagen zum Recht; die
 * Anhänge sind das angenommene Angebot und der Nachweis. `optionen` sind die Texte der gewählten optionalen Positionen.
 */
export function annahmeBestaetigungText(a: {
  anrede: string;
  nummer: string;
  summeCent: number;
  optionen: string[];
  termin: TerminLage;
  absender: string;
}): string {
  const termin =
    a.termin.art === "eingeplant"
      ? `Ihr Termin: ${a.termin.text}`
      : a.termin.art === "folgt"
        ? "Einen Termin schlage ich Ihnen in den nächsten Tagen vor."
        : `Der gewählte Termin (${a.termin.text}) ist leider doch schon vergeben. Ich schicke Ihnen in Kürze neue Terminvorschläge.`;
  return [
    `${a.anrede},`,
    "",
    `vielen Dank für Ihren Auftrag. Ihre Annahme zum Angebot ${a.nummer} ist bei mir eingegangen.`,
    "",
    `Festpreis: ${euroText(a.summeCent)}`,
    ...(a.optionen.length > 0 ? [`Zusätzlich gewählt: ${a.optionen.join(", ")}`] : []),
    termin,
    "",
    "Im Anhang finden Sie das Angebot, wie Sie es angenommen haben, und den Nachweis Ihrer Annahme.",
    "",
    "Bei Fragen antworten Sie einfach auf diese Mail.",
    "",
    "Freundliche Grüße",
    a.absender,
  ].join("\n");
}

const ZUSAGE: Record<"telefon" | "email" | "persoenlich", string> = {
  telefon: "Ihre Zusage am Telefon",
  email: "Ihre Zusage per E-Mail",
  persoenlich: "Ihre persönliche Zusage",
};

/**
 * Bestätigung an den Kunden, wenn der Inhaber die Zusage selbst eingetragen hat (Telefon, E-Mail, persönlich), Sie-Form, Inhaber in
 * Ich-Form. Anhänge: das Angebot und der Nachweis. `privat` nur bei Privatkunden: der Link zur Seite „Ihr Auftrag“ mit dem Knopf für
 * den früheren Beginn, der erste Tag nach der Widerrufsfrist („2027-01-19“) und die Widerrufsbelehrung aus dem Schnappschuss, die als
 * letzter Teil unter dem Gruß steht.
 */
export function zusageBestaetigungText(a: {
  anrede: string;
  nummer: string;
  weg: keyof typeof ZUSAGE;
  summeCent: number;
  optionen: string[];
  termin: TerminLage;
  privat: { adresse: string; fruehestens: string; widerruf: string } | null;
  absender: string;
}): string {
  const termin =
    a.termin.art === "eingeplant"
      ? `Ihr Termin: ${a.termin.text}`
      : a.termin.art === "folgt"
        ? "Einen Termin schlage ich Ihnen in den nächsten Tagen vor."
        : `Der vereinbarte Termin (${a.termin.text}) ist leider doch schon vergeben. Ich melde mich in Kürze mit neuen Terminen.`;
  const p = a.privat;
  const auftrag = p
    ? [
        "",
        "Ihren Auftrag mit Termin finden Sie jederzeit hier:",
        "",
        p.adresse,
        "",
        `Ich beginne frühestens am ${datumLang(new Date(`${p.fruehestens}T12:00:00Z`))}, nach Ablauf Ihrer Widerrufsfrist von 14 Tagen. Soll ich schon früher kommen, drücken Sie dort „${FRUEHER_BEGINNEN_KNOPF}“.`,
      ]
    : [];
  const widerruf = p?.widerruf.trim() ? ["", "", "Widerrufsbelehrung", "", p.widerruf.trim()] : [];
  return [
    `${a.anrede},`,
    "",
    `vielen Dank für ${ZUSAGE[a.weg]}. Hiermit bestätige ich Ihren Auftrag zum Angebot ${a.nummer}.`,
    "",
    `Festpreis: ${euroText(a.summeCent)}`,
    ...(a.optionen.length > 0 ? [`Zusätzlich gewählt: ${a.optionen.join(", ")}`] : []),
    termin,
    ...auftrag,
    "",
    "Im Anhang finden Sie das Angebot und den Nachweis Ihrer Zusage.",
    "",
    "Bei Fragen antworten Sie einfach auf diese Mail.",
    "",
    "Freundliche Grüße",
    a.absender,
    ...widerruf,
  ].join("\n");
}

export const annahmeInhaberBetreff = (nummer: string): string => `Angebot ${nummer} angenommen`;

const WEG: Record<"online" | "telefon" | "email" | "persoenlich", string> = {
  online: "online",
  telefon: "am Telefon",
  email: "per E-Mail",
  persoenlich: "persönlich",
};

/**
 * Benachrichtigung an den Inhaber: wer welches Angebot wann angenommen hat, Preis, Termin (eingetragen, folgt oder belegt mit der
 * Bitte um neue Vorschläge), bei Privatkunden „Sofort beginnen“, ob die Bestätigung mangels Adresse an ihm hängt und ob der Versand
 * inzwischen beendet war. Geht gleich nach dem Anlegen des Auftrags hinaus, unabhängig von der Bestätigung an den Kunden.
 */
export function annahmeInhaberText(a: {
  name: string;
  nummer: string;
  angenommenAm: Date;
  weg: keyof typeof WEG;
  summeCent: number;
  optionen: string[];
  termin: TerminLage;
  /** Null bei Firmenkunden */
  sofort: string | null;
  /** Der Kunde hat keine E-Mail-Adresse: Die Bestätigung muss der Inhaber selbst übergeben */
  ohneAdresse: boolean;
  beendet: "storniert" | "ersetzt" | null;
  adresseInnen: string;
}): string {
  const termin =
    a.termin.art === "eingeplant"
      ? `Termin: ${a.termin.text} (steht auf der Plantafel)`
      : a.termin.art === "folgt"
        ? "Termin: keiner gewählt; der Auftrag wartet unter „Noch einzuplanen“."
        : `Der gewählte Termin (${a.termin.text}) war nicht mehr frei. Der Auftrag wartet unter „Noch einzuplanen“; bitte neue Terminvorschläge schicken.`;
  return [
    `${a.name} hat das Angebot ${a.nummer} angenommen (${WEG[a.weg]}, ${zeitpunktLang(a.angenommenAm)}).`,
    "",
    `Festpreis: ${euroText(a.summeCent)}`,
    ...(a.optionen.length > 0 ? [`Zusätzlich gewählt: ${a.optionen.join(", ")}`] : []),
    termin,
    ...(a.sofort ? [`Sofort beginnen: ${a.sofort}`] : []),
    ...(a.ohneAdresse ? ["", "Der Kunde hat keine E-Mail-Adresse; die Bestätigung mit dem Nachweis musst du ihm selbst geben."] : []),
    ...(a.beendet ? ["", `Achtung: Dieser Versand war beim Verarbeiten schon ${a.beendet}. Die Annahme gilt trotzdem; bitte prüfen.`] : []),
    "",
    `Anfrage öffnen: ${a.adresseInnen}`,
  ].join("\n");
}

export const haengtBetreff = (nummer: string): string => `Eine Annahme hängt: Angebot ${nummer}`;

/**
 * Hinweis an den Inhaber, dass eine Annahme nicht weiterkommt: der Auftrag lässt sich seit über 10 Minuten nicht anlegen, oder die
 * Bestätigung an den Kunden scheiterte dreimal (`grund: "pruefsumme"`: die gespeicherte Angebotsdatei passt nicht zur Prüfsumme,
 * „vorbereitung“: Datei oder Nachweis fehlten beim Vorbereiten).
 */
export function haengtText(a: {
  nummer: string;
  name: string;
  schritt: "auftrag" | "bestaetigung";
  grund: "pruefsumme" | "vorbereitung" | null;
  adresseInnen: string;
}): string {
  const was =
    a.schritt === "auftrag"
      ? [
          `Die Annahme des Angebots ${a.nummer} (${a.name}) kommt seit über 10 Minuten nicht weiter: Der Auftrag lässt sich nicht anlegen.`,
          "",
          "Öffne die Anfrage; die Kalkulation hat keine Arbeitszeit oder der Auftrag lässt sich nicht anlegen. Der Lauf versucht es weiter.",
        ]
      : [
          `Die Bestätigung der Annahme des Angebots ${a.nummer} (${a.name}) ist dreimal gescheitert.`,
          "",
          a.grund === "pruefsumme"
            ? "Die gespeicherte Angebotsdatei passt nicht zur Prüfsumme; so geht die Bestätigung nicht hinaus."
            : a.grund === "vorbereitung"
              ? "Die Bestätigung ließ sich nicht vorbereiten: Die gespeicherte Angebotsdatei fehlt, oder der Nachweis ließ sich nicht erstellen. Näheres steht im Protokoll des Servers."
              : "Die Bestätigung an den Kunden kam nicht an; prüfe die E-Mail-Adresse.",
          "Der Lauf versucht es noch 24 Stunden lang stündlich. Auftrag und Nachweis sind angelegt.",
        ];
  return [...was, "", `Anfrage öffnen: ${a.adresseInnen}`].join("\n");
}
