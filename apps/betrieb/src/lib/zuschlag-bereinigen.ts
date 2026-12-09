/** Gespeicherte Zuschläge, die es in den aktuellen Regeln nicht mehr gibt, aus der Eingabe nehmen. Rein (läuft im Browser). */
import type { Eingabe, Regeln } from "./kalkulation.ts";

/**
 * Entfernt Zuschläge, deren ID es in den aktuellen Regeln nicht mehr gibt, und solche für einen Typ, den es nicht mehr gibt oder der
 * abgeschaltet ist. Sonst lehnt der Rechenkern jedes weitere Speichern ab. Der Name kommt aus dem Schnappschuss der Kalkulation.
 */
export function zuschlaegeBereinigen(eingabe: Eingabe, regeln: Regeln, schnappschuss: Regeln | null): { eingabe: Eingabe; hinweise: string[] } {
  const hinweise: string[] = [];
  const zuschlaege = eingabe.zuschlaege.filter((w) => {
    const z = regeln.zuschlaege.find((x) => x.id === w.id);
    if (!z) {
      const name = schnappschuss?.zuschlaege.find((x) => x.id === w.id)?.name;
      hinweise.push(name ? `Der Zuschlag „${name}“ gibt es nicht mehr und wurde entfernt.` : "Ein Zuschlag gibt es nicht mehr und wurde entfernt.");
      return false;
    }
    if (w.typ === undefined) return true;
    const typOk = regeln.leistung.eingabeEinheit === "typen" && regeln.typen.some((t) => t.schluessel === w.typ && t.aktiv);
    if (!typOk) hinweise.push(`Der Zuschlag „${z.name}“ galt für einen Typ, den es nicht mehr gibt, und wurde entfernt.`);
    return typOk;
  });
  return { eingabe: hinweise.length === 0 ? eingabe : { ...eingabe, zuschlaege }, hinweise };
}

/** Hinweis „Preise haben sich geändert“: nur nach dem Stand des Servers, damit er nach einem gescheiterten Neu-Rechnen bleibt */
export function regelHinweisZeigen(posten: readonly { server: { regelnGeaendert: boolean } | null }[], anfahrtGeaendert: boolean): boolean {
  return anfahrtGeaendert || posten.some((p) => p.server?.regelnGeaendert === true);
}

/** Leistungen, deren Eingabe beim Öffnen bereinigt wurde: gleich speichern, damit der gespeicherte Preis (der nach Haben geht) zur Anzeige passt */
export function bereinigteZumSpeichern(posten: readonly { leistung: { id: string }; hinweise?: readonly string[] }[]): string[] {
  return posten.filter((p) => (p.hinweise?.length ?? 0) > 0).map((p) => p.leistung.id);
}
