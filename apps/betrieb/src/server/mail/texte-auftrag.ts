// Mails rund um die Seite „Ihr Auftrag“: Eingang eines Widerrufs, ein neu gewählter Termin (eingetragen oder nicht mehr frei), neue
// Terminvorschläge, ein verschobener Termin, das Storno und die Meldungen der Kunden an den Inhaber. Nur Text, Kunde in Sie-Form, Inhaber in Du-Form. Zu den rechtlichen Folgen sagen die Mails
// an den Kunden nichts: nur, was einging und wann.
import { datumLang, zeitpunktLang } from "./texte.ts";

const GRUSS = (absender: string) => ["", "Bei Fragen antworten Sie einfach auf diese Mail.", "", "Freundliche Grüße", absender];
/** „18. Januar 2027“ für einen Tag „2027-01-18“ (mittags UTC: derselbe Tag in Deutschland) */
const tagLang = (datum: string) => datumLang(new Date(`${datum}T12:00:00Z`));

export const widerrufEingangBetreff = (nummer: string): string => `Eingang Ihres Widerrufs zum Angebot ${nummer}`;

/** Eingangsbestätigung eines Widerrufs über „Ihr Auftrag“: nur der Eingang mit Datum und Uhrzeit, nie, ob er gilt */
export function widerrufEingangText(a: { anrede: string; nummer: string; eingegangenAm: Date; absender: string }): string {
  return [
    `${a.anrede},`,
    "",
    `Ihr Widerruf des Vertrags über das Angebot ${a.nummer} ist am ${zeitpunktLang(a.eingegangenAm)} bei mir eingegangen.`,
    ...GRUSS(a.absender),
  ].join("\n");
}

export const terminNeuBetreff = (nummer: string): string => `Ihr Termin zum Angebot ${nummer}`;

/** „Ihr Termin“, nachdem der Lauf einen aus neuen Vorschlägen gewählten Termin eingetragen hat. `termin` fertig formatiert */
export function terminNeuText(a: { anrede: string; nummer: string; termin: string; ort: string | null; absender: string }): string {
  return [
    `${a.anrede},`,
    "",
    `vielen Dank für Ihre Wahl. Ihr Termin zum Angebot ${a.nummer} steht fest:`,
    "",
    a.termin,
    ...(a.ort ? [`Einsatzort: ${a.ort}`] : []),
    ...GRUSS(a.absender),
  ].join("\n");
}

export const terminNichtFreiBetreff = (nummer: string): string => `Ihr gewählter Termin ist nicht mehr frei: Angebot ${nummer}`;

/**
 * Der gewählte Termin war beim Eintragen doch schon belegt. Mit `adresse` (Link zu „Ihr Auftrag“) und übrigen Vorschlägen: bitte dort
 * neu wählen; ohne übrige Vorschläge meldet sich der Betrieb.
 */
export function terminNichtFreiText(a: { anrede: string; termin: string; adresse: string; weitere: boolean; absender: string }): string {
  return [
    `${a.anrede},`,
    "",
    `der Termin, den Sie gewählt haben (${a.termin}), ist leider doch nicht mehr frei. Das tut mir leid.`,
    "",
    ...(a.weitere
      ? ["Bitte wählen Sie hier einen anderen der vorgeschlagenen Termine:", "", a.adresse]
      : ["Ich melde mich mit neuen Terminen bei Ihnen. Ihren Auftrag finden Sie weiterhin hier:", "", a.adresse]),
    ...GRUSS(a.absender),
  ].join("\n");
}

const MELDUNG_BETREFF = {
  termin_passt_nicht: "Termin passt nicht",
  neue_termine: "Keiner der neuen Termine passt",
  widerruf: "Widerruf eingegangen",
  sofort_beginnen: "Früher beginnen verlangt",
  termin_nicht_frei: "Gewählter Termin nicht eingetragen",
  wahl_ueberholt: "Gewählter Termin nicht eingetragen",
  eingang_fehlt: "Eingangsbestätigung zum Widerruf fehlt",
} as const;
export type MeldungMail = keyof typeof MELDUNG_BETREFF;

export const meldungInhaberBetreff = (art: MeldungMail, nummer: string): string => `${MELDUNG_BETREFF[art]}: Angebot ${nummer}`;

/**
 * Was beim Widerruf beim Inhaber liegt: verspätet (`letzterTag`: der letzte Tag der Frist, wenn der Widerruf danach kam) und wohin die
 * Eingangsbestätigung geht (`eingangAn` leer: keine Adresse, er bestätigt selbst)
 */
function widerrufSaetze(w: { letzterTag: string | null; eingangAn: string | null }): string[] {
  return [
    ...(w.letzterTag ? [`Der Widerruf kam nach Ablauf der 14 Tage (letzter Tag: ${tagLang(w.letzterTag)}). Ob er gilt, entscheidest du.`] : []),
    w.eingangAn
      ? `Die Eingangsbestätigung geht automatisch an ${w.eingangAn}. Klappt das nicht, bekommst du einen Hinweis.`
      : "Der Kunde hat keine E-Mail-Adresse: bestätige den Eingang bitte selbst.",
    "Storniert ist noch nichts; das machst du in der Anfrage.",
  ];
}

/**
 * Was der Kunde auf „Ihr Auftrag“ gemeldet hat, an den Inhaber: wer, wann, und was jetzt bei ihm liegt. `name`: bei Widerruf und
 * früherem Beginn der eingegebene, sonst der Name der Annahme; `text`: die Nachricht des Kunden, als reiner Text übernommen;
 * `termin`: der betroffene Termin, fertig formatiert; `widerruf`: nur beim Widerruf.
 */
export function meldungInhaberText(a: {
  art: MeldungMail;
  name: string;
  nummer: string;
  am: Date;
  text: string | null;
  termin: string | null;
  widerruf?: { letzterTag: string | null; eingangAn: string | null };
  adresseInnen: string;
}): string {
  const wann = zeitpunktLang(a.am);
  const termin = a.termin ? ` (${a.termin})` : "";
  const was: Record<MeldungMail, string[]> = {
    termin_passt_nicht: [`${a.name} schreibt am ${wann}, dass der Termin${termin} nicht passt.`, "Der Termin bleibt stehen, bis du ihn änderst."],
    neue_termine: [`${a.name} schreibt am ${wann}, dass keiner der neuen Terminvorschläge passt.`, "Bitte schick weitere Vorschläge oder melde dich."],
    widerruf: [
      `${a.name} hat am ${wann} den Vertrag über das Angebot ${a.nummer} online widerrufen.`,
      ...widerrufSaetze(a.widerruf ?? { letzterTag: null, eingangAn: null }),
    ],
    sofort_beginnen: [
      `${a.name} hat am ${wann} ausdrücklich verlangt, dass du schon vor Ablauf der Widerrufsfrist beginnst.`,
      "Am Auftrag ist „frühestens“ aufgehoben; du kannst ihn früher einplanen.",
    ],
    termin_nicht_frei: [
      `${a.name} hat aus den neuen Vorschlägen${termin} gewählt. Der Block war beim Eintragen nicht mehr frei, oder du hattest die Vorschläge inzwischen ersetzt.`,
      "Der Termin ist nicht eingetragen; der Kunde hat eine Mail bekommen, dass er neu wählen soll.",
    ],
    wahl_ueberholt: [
      `${a.name} hat aus den neuen Vorschlägen${termin} gewählt. Der Auftrag stand da schon auf der Plantafel; die Wahl ist nicht eingetragen.`,
      "Sag dem Kunden bitte, welcher Termin gilt.",
    ],
    eingang_fehlt: [
      `Zum Widerruf von ${a.name} vom ${wann}:`,
      "Die Eingangsbestätigung zum Widerruf konnte nicht verschickt werden – bitte bestätige den Eingang selbst.",
    ],
  };
  return [...was[a.art], ...(a.text ? ["", "Nachricht des Kunden:", a.text] : []), "", `Anfrage öffnen: ${a.adresseInnen}`].join("\n");
}

export const terminVerschobenBetreff = (nummer: string): string => `Ihr neuer Termin zum Angebot ${nummer}`;

/** Der Inhaber hat den Termin auf der Plantafel verschoben (oder einen eingetragen) und dabei „Kunde informieren“ gewählt */
export function terminVerschobenText(a: { anrede: string; nummer: string; termin: string; ort: string | null; absender: string }): string {
  return [
    `${a.anrede},`,
    "",
    `Ihr Termin zum Angebot ${a.nummer} ist jetzt:`,
    "",
    a.termin,
    ...(a.ort ? [`Einsatzort: ${a.ort}`] : []),
    ...GRUSS(a.absender),
  ].join("\n");
}

export const neueVorschlaegeBetreff = (nummer: string): string => `Neue Terminvorschläge zum Angebot ${nummer}`;

/** Neue Terminvorschläge nach der Annahme; der Kunde wählt auf „Ihr Auftrag“. `termine` fertig formatiert, `adresse` der Link dorthin */
export function neueVorschlaegeText(a: { anrede: string; nummer: string; termine: string[]; adresse: string; absender: string }): string {
  return [
    `${a.anrede},`,
    "",
    `für Ihren Auftrag zum Angebot ${a.nummer} schlage ich Ihnen ${a.termine.length === 1 ? "diesen Termin" : "diese Termine"} vor:`,
    "",
    ...a.termine.map((t) => `- ${t}`),
    "",
    "Bitte wählen Sie hier den Termin, der Ihnen passt:",
    "",
    a.adresse,
    ...GRUSS(a.absender),
  ].join("\n");
}

export const stornoBetreff = (nummer: string): string => `Stornierung Ihres Auftrags zum Angebot ${nummer}`;

/** Je Grund ein schlichter Satz; zu Zahlungen und rechtlichen Folgen sagt die Mail nichts */
const STORNO_SATZ = {
  widerruf: "Ihr Widerruf ist damit bearbeitet.",
  absage_kunde: "Ihre Absage ist damit bearbeitet.",
  absage_inhaber: "Leider kann ich den Auftrag nicht ausführen. Das tut mir leid.",
} as const;

/** Der Auftrag ist storniert; `termin`: der Termin, der damit entfällt (fertig formatiert), sonst null */
export function stornoText(a: { anrede: string; nummer: string; grund: keyof typeof STORNO_SATZ; termin: string | null; absender: string }): string {
  return [
    `${a.anrede},`,
    "",
    `Ihr Auftrag zum Angebot ${a.nummer} ist storniert.`,
    STORNO_SATZ[a.grund],
    ...(a.termin ? ["", `Der Termin am ${a.termin} entfällt.`] : []),
    ...GRUSS(a.absender),
  ].join("\n");
}
