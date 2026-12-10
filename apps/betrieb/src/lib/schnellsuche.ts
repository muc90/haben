// Inhalt und Tasten der Schnellsuche, nach apps/web/src/lib/befehlspalette.ts und lib/aktionen.ts (Haben), vereinfacht
import type { IconName } from "../components/Icon.tsx";
import type { StatusAnzeige } from "./eingang-stand.ts";
import type { SuchTreffer } from "../server/anfragen/suche.ts";
import { eingangsDatum } from "./datum.ts";
import { leistungenKurz } from "./katalog.ts";
import { type Taste, passtTaste } from "./tastatur.ts";

/** Strg+K, am Mac ⌘+K (PALETTE_KUERZEL in Haben); `/` öffnet zusätzlich außerhalb von Feldern */
export const SUCHE_KUERZEL: readonly Taste[] = ["mod", "K"];
export const SUCHE_ALT_KUERZEL: readonly Taste[] = ["/"];

/** Die Seiten der Navigation; Kunden kommen dazu, sobald es die Seite gibt */
export const SEITEN: readonly { titel: string; kontext: string; to: string; icon: IconName }[] = [
  { titel: "Eingang", kontext: "Anfragen und Rückmeldungen", to: "/eingang", icon: "mail" },
  { titel: "Plantafel", kontext: "Woche, 2 Wochen, Zeitleiste", to: "/plan", icon: "calendar" },
  { titel: "Stammdaten", kontext: "Leistungen, Arten, Preise", to: "/stammdaten", icon: "article" },
  { titel: "Einstellungen", kontext: "Höhe, Planung, Anfahrt", to: "/einstellungen", icon: "settings" },
  { titel: "Start", kontext: "Übersicht", to: "/", icon: "overview" },
];

/** Formulare, die man direkt öffnen kann; der Kontext nennt den Menüpunkt, zu dem sie gehören */
export const AKTIONEN: readonly { titel: string; kontext: string; to: string }[] = [{ titel: "Neue Anfrage", kontext: "Eingang", to: "/anfragen/neu" }];

type Druck = { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey?: boolean };

/** Felder einzeln lesen: Ein KeyboardEvent hat sie als Getter am Prototyp, `{ ...e }` übernähme keins davon */
const alsTaste = (e: Druck) => ({ key: e.key, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey, shiftKey: e.shiftKey ?? false });

/**
 * Ob ein Tastendruck die Schnellsuche öffnet: Strg/⌘+K überall, `/` nur außerhalb von Feldern (dort tippt es), nie über einem anderen
 * Dialog. `/` liegt auf deutschen Tastaturen auf Umschalt+7, deshalb zählt Umschalt dort nicht.
 */
export function oeffnetSchnellsuche(e: Druck, imFeld: boolean, dialogOffen: boolean): boolean {
  if (dialogOffen) return false;
  if (passtTaste(alsTaste(e), SUCHE_KUERZEL)) return true;
  return e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !imFeld;
}

/** Offen schließen Esc und noch einmal Strg/⌘+K; `/` tippt im Suchfeld */
export function schliesstSchnellsuche(e: Druck): boolean {
  return e.key === "Escape" || passtTaste(alsTaste(e), SUCHE_KUERZEL);
}

export type SuchEintrag = {
  id: string;
  art: "anfrage" | "seite" | "aktion";
  titel: string;
  kontext: string;
  icon: IconName;
  to: string;
  status?: { status: StatusAnzeige; detail: string };
};
export type SuchAbschnitt = { id: string; titel: string; eintraege: SuchEintrag[]; alle?: string };

const passt = (eintrag: { titel: string; kontext: string }, suche: string) => `${eintrag.titel} ${eintrag.kontext}`.toLowerCase().includes(suche.toLowerCase());

/** „Bonn · Fenster, Solar · Eingang Mo 23.11.“, archivierte mit „ · archiviert“ */
export function trefferKontext(t: SuchTreffer, jetzt: Date): string {
  const teile = [t.ort, leistungenKurz(t.leistungen), `Eingang ${eingangsDatum(t.eingangAm, jetzt)}`, t.archiviert ? "archiviert" : ""];
  return teile.filter(Boolean).join(" · ");
}

/** Wohin „Alle anzeigen“ führt: der gefilterte Eingang, das Archiv, wenn alle Treffer archiviert sind */
function alleAnzeigen(treffer: SuchTreffer[], suche: string): string {
  const parameter = new URLSearchParams({ suche });
  if (treffer.every((t) => t.archiviert)) parameter.set("archiv", "true");
  return `/eingang?${parameter.toString()}`;
}

/** Gruppen der Schnellsuche: Anfragen (ohne Suche „Zuletzt“), Seiten, Aktionen; leere Gruppen fallen weg */
export function abschnitteBauen(treffer: SuchTreffer[], suche: string, jetzt: Date): SuchAbschnitt[] {
  const text = suche.trim();
  const anfragen: SuchEintrag[] = treffer.map((t) => ({
    id: `anfrage-${t.id}`,
    art: "anfrage",
    titel: t.name,
    kontext: trefferKontext(t, jetzt),
    icon: "mail",
    to: `/anfragen/${t.id}`,
    status: { status: t.status, detail: t.detail },
  }));
  const seiten: SuchEintrag[] = SEITEN.filter((s) => !text || passt(s, text)).map((s) => ({ id: `seite-${s.to}`, art: "seite", ...s }));
  const aktionen: SuchEintrag[] = AKTIONEN.filter((a) => !text || passt(a, text)).map((a) => ({ id: `aktion-${a.to}`, art: "aktion", icon: "plus", ...a }));
  const abschnitte: SuchAbschnitt[] = [
    text
      ? { id: "anfragen", titel: "Anfragen", eintraege: anfragen, alle: alleAnzeigen(treffer, text) }
      : { id: "anfragen", titel: "Zuletzt", eintraege: anfragen },
    { id: "seiten", titel: "Seiten", eintraege: seiten },
    { id: "aktionen", titel: "Aktionen", eintraege: aktionen },
  ];
  return abschnitte.filter((a) => a.eintraege.length > 0);
}

/** Was der Bildschirmleser nach jeder Änderung hört */
export function statusText(laedt: boolean, anzahl: number): string {
  if (anzahl === 0) return laedt ? "Suche läuft …" : "Keine Treffer.";
  return anzahl === 1 ? "1 Treffer" : `${anzahl} Treffer`;
}
