// Stand eines Auftrags aus einem angenommenen Angebot, für die Karte „Auftrag“ im Reiter Termine der Anfrage und für die Prüfung auf dem
// Server (versand/neue-vorschlaege.ts): Statuswort, ob neue Terminvorschläge gehen, welcher Storno-Grund vorgewählt ist, und was ein
// Storno auslöst. Rein, läuft auch im Browser.
import type { StatusAnzeige } from "./eingang-stand.ts";
import type { MeldungArt, Termin } from "./annahme.ts";

export type StornoGrund = "widerruf" | "absage_kunde" | "absage_inhaber";

export const STORNO_GRUND_TEXT: Record<StornoGrund, string> = {
  widerruf: "Widerruf des Kunden",
  absage_kunde: "Absage des Kunden",
  absage_inhaber: "Absage von mir",
};

export type AuftragLage = {
  status: "offen" | "eingeplant" | "erledigt" | "storniert";
  storniertAm: Date | string | null;
  /** Der Einsatz auf der Plantafel, den der Kunde sieht; null ohne */
  termin: Termin | null;
  /** Tag, der ausfiel, während der Auftrag dort stand */
  ausgefallenAm: string | null;
  /** Vom Kunden gewählt, vom Lauf noch nicht eingetragen */
  gewaehlt: Termin | null;
  /** Neue Vorschläge nach der Annahme, die noch zur Wahl stehen */
  vorschlaege: Termin[];
  meldungen: { art: MeldungArt; bearbeitetAm: Date | string | null }[];
};

/** Eine unbearbeitete Meldung dieser Art */
export const offeneMeldung = (l: Pick<AuftragLage, "meldungen">, art: MeldungArt): boolean => l.meldungen.some((m) => m.art === art && !m.bearbeitetAm);

const laeuft = (l: Pick<AuftragLage, "status">) => l.status === "offen" || l.status === "eingeplant";
const willAnderen = (l: AuftragLage) => offeneMeldung(l, "termin_passt_nicht") || offeneMeldung(l, "neue_termine");

/**
 * Neue Terminvorschläge gehen bei einem laufenden Auftrag ohne offenen Widerruf: ohne Termin auf der Tafel, nach einem Ausfall oder
 * wenn der Kunde einen anderen will. Einen geplanten Termin ohne Wunsch des Kunden verschiebt der Inhaber auf der Plantafel.
 */
export function neueVorschlaegeMoeglich(l: AuftragLage): boolean {
  if (!laeuft(l) || offeneMeldung(l, "widerruf")) return false;
  return l.termin === null || l.ausgefallenAm !== null || willAnderen(l);
}

/** Der Grund, den der Storno-Dialog vorwählt: der Widerruf, wenn einer offen ist */
export const stornoVorwahl = (l: Pick<AuftragLage, "meldungen">): StornoGrund => (offeneMeldung(l, "widerruf") ? "widerruf" : "absage_kunde");

/** Statuswort der Karte: zuerst, was den Inhaber braucht (Widerruf, Wunsch des Kunden, Ausfall), dann der Stand des Termins */
export function auftragStatus(l: AuftragLage): StatusAnzeige {
  if (l.status === "storniert") return { wort: "Storniert", ton: "danger" };
  if (l.status === "erledigt") return { wort: "Erledigt", ton: "ok" };
  if (offeneMeldung(l, "widerruf")) return { wort: "Widerrufen, noch nicht storniert", ton: "danger", stufe: "urgent" };
  if (offeneMeldung(l, "termin_passt_nicht")) return { wort: "Termin passt nicht", ton: "warn", stufe: "notice" };
  if (offeneMeldung(l, "neue_termine")) return { wort: "Keiner der Termine passt", ton: "warn", stufe: "notice" };
  if (l.termin) return { wort: "Eingeplant", ton: "ok" };
  if (l.ausgefallenAm) return { wort: "Termin ausgefallen", ton: "warn", stufe: "notice" };
  if (l.gewaehlt) return { wort: "Termin gewählt", ton: "info" };
  if (l.vorschlaege.length > 0) return { wort: "Vorschläge verschickt", ton: "info" };
  return { wort: "Noch einzuplanen", ton: "neutral" };
}

const MAIL_FOLGE: Record<StornoGrund, (name: string) => string> = {
  widerruf: (name) => `${name} bekommt per E-Mail die Nachricht, dass der Widerruf bearbeitet ist.`,
  absage_kunde: (name) => `${name} bekommt eine Bestätigung der Absage per E-Mail.`,
  absage_inhaber: (name) => `${name} bekommt eine E-Mail, dass du den Auftrag absagst.`,
};

/** Was das Storno auslöst, für den Dialog: Termin, Mail an den Kunden (oder dass er keine Adresse hat), Haben. `termin` fertig formatiert */
export function stornoFolge(grund: StornoGrund, k: { name: string; termin: string | null; mail: boolean }): string {
  return [
    k.termin ? `Der Termin am ${k.termin} wird frei.` : "Auf der Plantafel steht kein Termin.",
    k.mail ? MAIL_FOLGE[grund](k.name) : `${k.name} hat keine E-Mail-Adresse. Sag dem Kunden selbst Bescheid.`,
    "In Haben wird das Angebot als abgelehnt markiert.",
  ].join(" ");
}
