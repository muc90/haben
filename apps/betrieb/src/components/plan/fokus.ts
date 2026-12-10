// Fokus nach Menü, Dialog und Drawer: Am Desktop und am Handy stehen Woche und Tagesliste beide im Markup (CSS blendet eine
// aus). Ziel ist deshalb immer das erste sichtbare Element, nie eines in der ausgeblendeten Darstellung.

/** Erstes Element zum Selektor, das gerade gezeichnet wird */
export function sichtbar(selektor: string): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>(selektor)) if (el.getClientRects().length) return el;
  return null;
}

/** Karte bzw. Zeile mit diesem Schlüssel (Tafel, Liste, „Noch einzuplanen“) */
export const karteMit = (schluessel: string) => sichtbar(`[data-schluessel="${CSS.escape(schluessel)}"]`);

/** Das ⋯ eines Tages: im Tageskopf der Woche bzw. 2 Wochen, am Handy im Kopf der Tagesliste */
export function kopfMenue(datum: string | undefined): HTMLElement | null {
  if (!datum) return null;
  const d = CSS.escape(datum);
  return sichtbar(`.tag-kopf[data-datum="${d}"] .btn-mini, .h-tagkopf[data-datum="${d}"] .h-tagmenue`);
}

/** Tag, der nach dem Wechsel aus der Zeitleiste in die Woche den Fokus bekommt (einmal; Klick merkt, die Woche nimmt) */
let fokusTag: string | null = null;
export const merkeFokusTag = (datum: string) => {
  fokusTag = datum;
};
export function nimmFokusTag(): string | null {
  const d = fokusTag;
  fokusTag = null;
  return d;
}
