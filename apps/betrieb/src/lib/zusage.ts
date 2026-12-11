// Texte der Zusage von Hand, die Server und Dialog gleich brauchen: Der Dialog erkennt an der Meldung, dass das Angebot inzwischen
// abgelaufen ist, und bietet dann „Trotzdem zum alten Preis annehmen“ an.
import { formatDatum } from "./datum.ts";
import { plusTage } from "./plan/datum.ts";

export const ABGELAUFEN_ANFANG = "Das Angebot ist seit dem ";

/** „Das Angebot ist seit dem 02.02.2027 abgelaufen.“: der erste Tag nach `gueltigBis` („2027-02-01“) */
export const abgelaufenText = (gueltigBis: string): string => `${ABGELAUFEN_ANFANG}${formatDatum(plusTage(gueltigBis, 1))} abgelaufen.`;

/** Meldung, wenn ein Privatkunde ohne „Sofort beginnen“ einen Termin vor dem ersten Tag nach der Widerrufsfrist bekommen soll */
export const vorFristText = (fruehester: string): string =>
  `Vor dem ${formatDatum(fruehester)} geht es nur, wenn der Kunde den früheren Beginn verlangt. Die Bestätigung enthält dafür einen Knopf.`;
