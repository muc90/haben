/** Texte der Seite einer Anfrage; ohne Server-Importe, für den Browser */
import type { AngabeEinheit } from "./foto-schritte.ts";

/** Fertiger Satz zum Teilen; der Kunde wird gesiezt */
export function whatsappText(name: string, adresse: string): string {
  return `Guten Tag ${name}, hier ist Ihr Link für die Fotos: ${adresse}`;
}

/** WhatsApp mit vorbereitetem Text und ohne Empfänger: Den Kontakt wählt der Inhaber in WhatsApp selbst */
export function whatsappAdresse(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

const MENGE = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 });

export const mengeText = (menge: number) => MENGE.format(menge);

const EINHEIT: Record<AngabeEinheit, string> = { stueck: "Stück", m2: "m²", meter: "m", text: "" };

export const einheitText = (einheit: AngabeEinheit) => EINHEIT[einheit];

/** Status der Anfrage im Seitenkopf; „offen“ braucht keinen */
export const STATUS_TEXT: Record<string, string | undefined> = { besichtigung: "Besichtigung nötig", abgesagt: "Abgesagt", erledigt: "Erledigt" };

/**
 * Meldung eines Fehlers aus einer Server Function für die Seite: Der Server schickt nur Meldungen für den Inhaber (fehlerMiddleware).
 * Kommt keine Antwort an (TypeError von fetch), steht hier eine eigene Meldung statt des englischen Browsertexts.
 */
export function fehlerText(e: unknown, sonst = "Das hat nicht geklappt."): string {
  if (e instanceof TypeError) return "Der Server antwortet nicht. Bitte prüfe die Verbindung und versuche es noch einmal.";
  return e instanceof Error && e.message ? e.message : sonst;
}
