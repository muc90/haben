/** Reine Logik der Seite „Stammdaten“: Suchparameter, Baum der Leistungen, Suche in den Arten, Texte. Ohne React, damit sie testbar bleibt. */
import { KUNDEN_LEISTUNGEN } from "../../lib/katalog.ts";
import { passtSuche } from "../../lib/rechner/bausteine.ts";
import type { BereichArt } from "../../lib/rechner/typen.ts";
import type { ArtMitNutzung, LeistungMitArtikel } from "../../server/einstellungen/leistungen.ts";

export type Reiter = "arten" | "zuschlaege";
/** `drawer`: Leistung bearbeiten oder neu anlegen; `art`: ID einer Art oder „neu“ */
export type StammdatenSuche = { leistung?: string; reiter?: Reiter; art?: string; drawer?: "leistung" | "neue-leistung" };

const text = (x: unknown) => (typeof x === "string" && x !== "" ? x : undefined);

/** Suchparameter der Seite; Unbekanntes fällt weg. Die Arten-Ansicht ist die Vorgabe und steht nicht in der Adresse. */
export function stammdatenSuche(search: Record<string, unknown>): StammdatenSuche {
  const s: StammdatenSuche = {};
  const leistung = text(search.leistung);
  const art = text(search.art);
  if (leistung) s.leistung = leistung;
  if (search.reiter === "zuschlaege") s.reiter = "zuschlaege";
  if (art) s.art = art;
  if (search.drawer === "leistung" || search.drawer === "neue-leistung") s.drawer = search.drawer;
  return s;
}

export const START_ARTEN: readonly (readonly [BereichArt, string])[] = [
  ["geschoss", "Geschoss"],
  ["dach", "Dach"],
  ["aussen", "Außenbereich"],
  ["wintergarten", "Wintergarten"],
];

export const EINHEITEN = [
  ["stueck", "Stück"],
  ["m2", "m²"],
  ["meter", "Meter"],
  ["pauschale", "Pauschale"],
] as const;
export type Einheit = (typeof EINHEITEN)[number][0];

/** „Stück“, „m²“, „Meter“, „Pauschale“; Unbekanntes wie gespeichert */
export function einheitText(einheit: string): string {
  return EINHEITEN.find(([e]) => e === einheit)?.[1] ?? einheit;
}

/** Einheit im Satz „je …“ hinter Preis und Material: „je Stück“, „je m²“, „je Meter“, „pauschal“ */
export function jeEinheit(einheit: string): string {
  return einheit === "pauschale" ? "pauschal" : `je ${einheitText(einheit)}`;
}

/** Leistung in der Liste: Unterleistungen eingerückt direkt unter ihrer Hauptleistung (die Reihenfolge vom Server ist schon so) */
export type ListenEintrag = { leistung: LeistungMitArtikel; unter: boolean };

export function leistungsBaum(leistungen: readonly LeistungMitArtikel[]): ListenEintrag[] {
  const ids = new Set(leistungen.map((l) => l.id));
  const oben = leistungen.filter((l) => !l.hauptLeistungId || !ids.has(l.hauptLeistungId));
  return oben.flatMap((h) => [
    { leistung: h, unter: false },
    ...leistungen.filter((l) => l.hauptLeistungId === h.id).map((l) => ({ leistung: l, unter: true })),
  ]);
}

/** Steht die Leistung unter ihren Geschwistern (gleiche Hauptleistung oder oben) zuerst oder zuletzt? Dann geht es nicht weiter hoch/runter. */
export function geschwisterRand(leistungen: readonly LeistungMitArtikel[], leistung: LeistungMitArtikel): { erste: boolean; letzte: boolean } {
  const geschwister = leistungen.filter((l) => l.hauptLeistungId === leistung.hauptLeistungId);
  return { erste: geschwister[0]?.id === leistung.id, letzte: geschwister.at(-1)?.id === leistung.id };
}

/** Arbeitsanteil je Einheit (§ 35a): Preis − Material; null, solange eines der Felder ungültig ist */
export function arbeitCent(preisCent: number | null, materialCent: number | null): number | null {
  if (preisCent === null || materialCent === null) return null;
  return preisCent - materialCent;
}

/** Arten je Leistung nach der Suche (Name der Art oder der Leistung, ohne Groß/Klein und Umlaut-Unterschied); Leistungen ohne Treffer fallen weg */
export function artenFiltern(leistungen: readonly LeistungMitArtikel[], suche: string): { leistung: LeistungMitArtikel; arten: ArtMitNutzung[] }[] {
  return leistungen
    .map((leistung) => ({
      leistung,
      arten: passtSuche(leistung.name, suche) ? leistung.typen : leistung.typen.filter((t) => passtSuche(t.name, suche)),
    }))
    .filter((g) => g.arten.length > 0 || suche.trim() === "");
}

/** Warum sich die Leistung nicht löschen lässt; null = sie lässt sich löschen */
export function leistungLoeschenGrund(leistung: LeistungMitArtikel, alle: readonly LeistungMitArtikel[]): string | null {
  if (leistung.imAngebot) return "Sie steckt in einem Angebot. Du kannst sie ausblenden.";
  if (KUNDEN_LEISTUNGEN.some((k) => k.schluessel === leistung.schluessel)) return "Kunden können sie anfragen. Du kannst sie ausblenden.";
  if (alle.some((l) => l.hauptLeistungId === leistung.id)) return "Sie hat Unterleistungen.";
  return null;
}

/** Warum sich die Art nicht löschen lässt; null = sie lässt sich löschen */
export function artLoeschenGrund(art: ArtMitNutzung, leistung: LeistungMitArtikel): string | null {
  if (art.imAngebot) return "Sie steckt in einem Angebot. Du kannst sie ausblenden.";
  if (leistung.typen.length <= 1) return "Eine Leistung braucht mindestens eine Art.";
  return null;
}

/** Hauptleistungen zur Auswahl: nur eigenständige Leistungen (eine Ebene), nie die Leistung selbst */
export function hauptleistungOptionen(leistungen: readonly LeistungMitArtikel[], selbstId: string | null): [string, string][] {
  return leistungen.filter((l) => !l.hauptLeistungId && l.id !== selbstId).map((l) => [l.id, l.name]);
}

/** Fehlermeldung aus einer Server Function (EingabeFehler kommt wörtlich) */
export function fehlerText(e: unknown, sonst = "Das hat nicht geklappt."): string {
  return e instanceof Error && e.message ? e.message : sonst;
}
