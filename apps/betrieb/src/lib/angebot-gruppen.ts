/**
 * Unterleistungen im Angebot (Spec 7): Eine Leistung mit Hauptleistung (Fugen füllen, Imprägnierung → Steinreinigung) steht direkt unter
 * ihrer Hauptleistung, sobald diese auch im Angebot ist; in Haben bilden sie eine Gruppe mit Überschrift und Zwischensumme. Rein, damit
 * Server (Reihenfolge, Stand) und Browser (Verschieben vorab) gleich ordnen und das Blatt so nummeriert wie Haben.
 */

/** Was die Gruppierung von einer Kalkulation braucht */
export type GruppenKalk = { id: string; leistungId: string; hauptLeistungId: string | null };

/**
 * Unterleistung → Hauptleistung als Kalkulations-IDs, nur wenn die Hauptleistung auch im Angebot ist. Eine Hauptleistung, die selbst
 * Unterleistung wäre, gibt es nach den Einstellungen nicht; sie bildet hier keine Gruppe (keine Ketten).
 */
export function hauptJeKalkulation(kalks: readonly GruppenKalk[]): Map<string, string> {
  const kalkVonLeistung = new Map(kalks.map((k) => [k.leistungId, k]));
  const haupt = new Map<string, string>();
  for (const k of kalks) {
    const h = k.hauptLeistungId ? kalkVonLeistung.get(k.hauptLeistungId) : undefined;
    if (h && h.id !== k.id && !h.hauptLeistungId) haupt.set(k.id, h.id);
  }
  return haupt;
}

/**
 * Reihe mit jeder Unterleistung direkt hinter ihrer Hauptleistung (und hinter früheren Unterleistungen derselben), in der Folge, in der
 * sie in `reihe` stehen. Alles andere behält seine Folge. So wandern Unterleistungen mit, wenn die Hauptleistung verschoben wird, und eine
 * Unterleistung, die woandershin gezogen wurde, kommt in ihre Gruppe zurück; nur innerhalb der Gruppe lässt sie sich umstellen.
 */
export function gruppiert<E>(reihe: readonly E[], kalkulationId: (e: E) => string | null, haupt: ReadonlyMap<string, string>): E[] {
  const hauptVon = (e: E) => {
    const id = kalkulationId(e);
    return id === null ? undefined : haupt.get(id);
  };
  const vorhanden = new Set(reihe.map(kalkulationId));
  const unter = (e: E) => {
    const h = hauptVon(e);
    return h !== undefined && vorhanden.has(h);
  };
  return reihe.flatMap((e) => {
    if (unter(e)) return [];
    const id = kalkulationId(e);
    return id === null ? [e] : [e, ...reihe.filter((u) => unter(u) && hauptVon(u) === id)];
  });
}

/**
 * Letztes Mitglied jeder Gruppe in `kalkulationIds` (Reihenfolge des Angebots): Kalkulation → ihre Hauptleistung (Kalkulations-ID). Dort
 * schließt das Blatt die Gruppe mit der Zwischensumme, auch wenn dieses Mitglied (eine leere Unterleistung beim Bearbeiten) nicht an Haben
 * geht; die Zeile mit `subtotalAfter` wäre sonst darüber.
 */
export function gruppenEnden(kalkulationIds: readonly string[], haupt: ReadonlyMap<string, string>): Map<string, string> {
  const enden = new Map<string, string>();
  const kopf = new Set(haupt.values());
  for (const id of kalkulationIds) {
    const h = haupt.get(id) ?? (kopf.has(id) ? id : undefined);
    if (h === undefined || !kalkulationIds.includes(h)) continue;
    for (const [k, v] of enden) if (v === h) enden.delete(k);
    enden.set(id, h);
  }
  return enden;
}

/**
 * Darf der Eintrag an Stelle `von` vor den Eintrag an Stelle `vor` (null = ans Ende)? `reihe` ist schon gruppiert. Eine Unterleistung nur
 * innerhalb ihrer Gruppe: vor eine Unterleistung derselben Hauptleistung oder direkt hinter die letzte. Woandershin abgelegt bleibt sie,
 * wo sie war. Alles andere darf überallhin.
 */
export function zielErlaubt<E>(
  reihe: readonly E[],
  von: number,
  vor: number | null,
  kalkulationId: (e: E) => string | null,
  haupt: ReadonlyMap<string, string>,
): boolean {
  const eintrag = reihe[von];
  const id = eintrag === undefined ? null : kalkulationId(eintrag);
  const h = id === null ? undefined : haupt.get(id);
  const kopf = h === undefined ? -1 : reihe.findIndex((x) => kalkulationId(x) === h);
  if (kopf === -1) return true;
  let ende = kopf + 1;
  while (ende < reihe.length && haupt.get(kalkulationId(reihe[ende] as E) ?? "") === h) ende++;
  const ziel = vor ?? reihe.length;
  return ziel > kopf && ziel <= ende;
}

/** Was die Nummern einer Zeile in Haben bestimmt */
type Gliederung = { heading?: string | undefined; subtotalAfter?: boolean | undefined };

/** Hat das Angebot eine Gruppe? Dann nummeriert Haben gegliedert (`gliederung` am Entwurf) */
export const istGegliedert = (zeilen: readonly Gliederung[]) => zeilen.some((z) => Boolean(z.heading?.trim()));

/**
 * Positionsnummern wie in Haben (`positionNumbers` in packages/core/src/positionsgruppen.ts, gegliedert): Eine Überschrift beginnt eine
 * Gruppe, die Zeile mit Zwischensumme schließt sie. Die Gruppe zählt oben mit („2.“), ihre Zeilen heißen 2.1, 2.2, danach geht es mit 3
 * weiter. Ohne Überschrift einfach 1, 2, 3, wie Haben ohne Gliederung. Gruppe = Nummer ohne Punkt am Ende („2“).
 */
export function positionsNummern(zeilen: readonly Gliederung[]): string[] {
  let oben = 0;
  let inGruppe = 0;
  let offen = false;
  return zeilen.map((z) => {
    if (z.heading?.trim()) {
      offen = true;
      oben++;
      inGruppe = 0;
    }
    const nr = offen ? `${oben}.${++inGruppe}` : String(++oben);
    if (z.subtotalAfter) offen = false;
    return nr;
  });
}
