// Filter über der Eingangsliste: Die Daten kommen einmal vom Server, gesucht wird im Browser.
import type { EingangZeile } from "../server/anfragen/eingang.ts";
import { KUNDEN_LEISTUNGEN } from "./katalog.ts";
import { telefonSuchSchluessel } from "./telefon.ts";

/** Kurz- und voller Name der Leistungen einer Anfrage („Solar“, „Solarreinigung“) */
function leistungsNamen(schluessel: readonly string[]): string[] {
  return KUNDEN_LEISTUNGEN.filter((l) => schluessel.includes(l.schluessel)).flatMap((l) => [l.kurz, l.name]);
}

/** Teiltext in Name, Ort, E-Mail und Leistungen (ohne Groß/klein); Telefon über die nationalen Ziffern ab 3 Ziffern, wie immer geschrieben */
export function passtZurSuche(z: EingangZeile, suche: string): boolean {
  const text = suche.trim().toLowerCase();
  if (!text) return true;
  if ([z.name, z.ort, z.email ?? "", ...leistungsNamen(z.leistungen)].some((feld) => feld.toLowerCase().includes(text))) return true;
  const nummer = telefonSuchSchluessel(text);
  const eigene = telefonSuchSchluessel(z.telefon);
  return !!nummer && !!eigene && eigene.includes(nummer);
}

/** „18 Anfragen“, „2 von 18 Anfragen“, „1 archivierte Anfrage“, „1 von 2 archivierten Anfragen“; ohne Anfragen leer */
export function zaehlerText(treffer: number, gesamt: number, archiv: boolean, gefiltert: boolean): string {
  if (gesamt === 0) return "";
  const wort = gesamt === 1 ? "Anfrage" : "Anfragen";
  if (gefiltert) return `${treffer} von ${gesamt} ${archiv ? "archivierten " : ""}${wort}`;
  return `${gesamt} ${archiv ? "archivierte " : ""}${wort}`;
}

export type EingangGruppen = {
  zutun: { kundeWartet: EingangZeile[]; alsNaechstes: EingangZeile[] };
  wartet: EingangZeile[];
  angenommen: EingangZeile[];
};

/** Offene Zeilen in die drei Gruppen; die Reihenfolge des Servers bleibt. Archiv und eingeplante Aufträge fallen weg. */
export function gruppieren(zeilen: EingangZeile[]): EingangGruppen {
  const g: EingangGruppen = { zutun: { kundeWartet: [], alsNaechstes: [] }, wartet: [], angenommen: [] };
  for (const z of zeilen) {
    if (z.stand.gruppe === "zutun") (z.stand.kundeWartet ? g.zutun.kundeWartet : g.zutun.alsNaechstes).push(z);
    else if (z.stand.gruppe === "wartet") g.wartet.push(z);
    else if (z.stand.gruppe === "angenommen") g.angenommen.push(z);
  }
  return g;
}
