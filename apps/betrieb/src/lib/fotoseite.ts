/** Reine Logik der Foto-Seite im Kundenteil (Browser und SSR): wann ein Schritt erledigt ist, Fortschritt, Marken, Zahlen und Daten */
import type { FotoSchritt } from "./foto-schritte.ts";

/** Antwort von GET /api/kunde/fotos/$token, Daten als ISO-Text */
export type FotoStand = {
  anrede: string;
  leistungen: string[];
  schritte: FotoSchritt[];
  angaben: { schluessel: string; menge: number | null; text: string | null }[];
  fotos: { id: string; schritt: string }[];
  gueltigBis: string;
  erledigtAm: string | null;
};

/** Was ein Schritt gerade hat: Zahl der Fotos und die Werte seiner Angaben (Menge oder Text) */
export type SchrittWerte = { fotoZahl: number; werte: Record<string, number | string | null | undefined> };

/** Diese Schritte sind freiwillig; sie zählen im Fortschritt nur, wenn sie erledigt sind */
const FREIWILLIG = new Set(["schwer_erreichbar", "hinweise"]);

export const istFreiwillig = (schritt: FotoSchritt): boolean => FREIWILLIG.has(schritt.schluessel);

const hatWert = (wert: number | string | null | undefined): boolean => (typeof wert === "string" ? wert.trim() !== "" : typeof wert === "number" && wert > 0);

/** Erledigt mit einem Foto; ohne Fotos (Hinweise) mit Text; bei Fenstern auch mit einer Angabe größer 0 */
export function schrittErledigt(schritt: FotoSchritt, stand: SchrittWerte): boolean {
  const angabeDa = () => schritt.angaben.some((a) => hatWert(stand.werte[a.schluessel]));
  if (!schritt.fotos) return angabeDa();
  if (stand.fotoZahl > 0) return true;
  return schritt.schluessel === "fenster" && angabeDa();
}

export type FortschrittEintrag = { schritt: FotoSchritt; nummer: number; fertig: boolean; aktiv: boolean };

/** „erledigt von gesamt“ für Leiste und Liste; aktiv ist der erste offene Schritt */
export function fortschritt(schritte: FotoSchritt[], erledigt: (schritt: FotoSchritt) => boolean) {
  const fertig = schritte.map(erledigt);
  const ersterOffen = fertig.indexOf(false);
  const eintraege: FortschrittEintrag[] = schritte.map((schritt, i) => ({ schritt, nummer: i + 1, fertig: fertig[i] ?? false, aktiv: i === ersterOffen }));
  const gesamt = schritte.filter((s, i) => !istFreiwillig(s) || fertig[i]).length;
  return { erledigt: fertig.filter(Boolean).length, gesamt, eintraege };
}

export const fotosText = (n: number): string => (n === 1 ? "1 Foto" : `${n} Fotos`);

/** Marke oben rechts am Schritt: „4 Fotos“ oder „erledigt“ (grün), sonst „offen“ oder „freiwillig“ */
export function marke(schritt: FotoSchritt, fotoZahl: number, fertig: boolean): { text: string; ok: boolean } {
  if (fertig) return { text: schritt.fotos && schritt.angaben.length === 0 ? fotosText(fotoZahl) : "erledigt", ok: true };
  return { text: istFreiwillig(schritt) ? "freiwillig" : "offen", ok: false };
}

const MAX_MENGE = 9999;

/** Eingabe eines Mengenfelds: Komma oder Punkt; leer ist null; alles andere als 0 bis 9999 ist ungültig */
export function mengeLesen(text: string): number | null | "ungueltig" {
  const t = text.trim().replace(",", ".");
  if (t === "") return null;
  if (!/^\d+(\.\d+)?$/.test(t)) return "ungueltig";
  const zahl = Number(t);
  return zahl > MAX_MENGE ? "ungueltig" : zahl;
}

/** Menge für ein Eingabefeld, mit Komma */
export const mengeText = (menge: number | null): string => (menge === null ? "" : String(menge).replace(".", ","));

/** „Maria Huber“ aus „Guten Tag Maria Huber“; null, wenn die Anrede anders lautet */
export function dankeName(anrede: string): string | null {
  const name = /^Guten Tag (.+)$/.exec(anrede.trim())?.[1]?.trim();
  return name || null;
}

const DATUM = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "long", timeZone: "Europe/Berlin" });

/** „7. Januar“, in deutscher Zeit, auf Server und Browser gleich */
export const datumKurz = (iso: string): string => DATUM.format(new Date(iso));

/** Grund, warum „Fotos abschicken“ noch nicht geht; null, wenn alles bereit ist. Kein Foto geht stillschweigend verloren. */
export function abschickenSperre(z: { laufend: number; fehlgeschlagen: number; feldFehler: boolean }): string | null {
  if (z.laufend > 0) return "Bitte warten Sie, bis alle Fotos hochgeladen sind.";
  if (z.fehlgeschlagen === 1) return "1 Foto wurde nicht hochgeladen. Bitte versuchen Sie es erneut oder verwerfen Sie es.";
  if (z.fehlgeschlagen > 1) return `${z.fehlgeschlagen} Fotos wurden nicht hochgeladen. Bitte versuchen Sie es erneut oder verwerfen Sie sie.`;
  if (z.feldFehler) return "Bitte prüfen Sie die markierten Angaben.";
  return null;
}
