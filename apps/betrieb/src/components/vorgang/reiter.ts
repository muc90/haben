// Reiter der Seite einer Anfrage; der gewählte steht in der Adresse (`?reiter=fotos`). Phase 7 hängt „nachkalkulation“ an; bis dahin
// zeigt ein Lesezeichen darauf die Übersicht.

export const REITER = ["uebersicht", "fotos", "angebot", "termine", "dokumente", "nachrichten", "verlauf"] as const;
export type ReiterId = (typeof REITER)[number];

export const REITER_TEXT: Record<ReiterId, string> = {
  uebersicht: "Übersicht",
  fotos: "Fotos",
  angebot: "Angebot",
  termine: "Termine",
  dokumente: "Dokumente",
  nachrichten: "Nachrichten",
  verlauf: "Verlauf",
};

/** Wert aus der Adresse; Unbekanntes und Fehlendes ergeben die Übersicht */
export function reiterAus(wert: unknown): ReiterId {
  return REITER.find((r) => r === wert) ?? "uebersicht";
}

/** Tastatur in der Reiterleiste (WAI-ARIA APG, Tabs): ←/→ im Kreis, Pos1 und Ende an die Ränder; sonst null */
export function reiterNachTaste(aktiv: ReiterId, taste: string): ReiterId | null {
  const i = REITER.indexOf(aktiv);
  const n = REITER.length;
  const ziel = { ArrowRight: (i + 1) % n, ArrowLeft: (i - 1 + n) % n, Home: 0, End: n - 1 }[taste];
  return ziel === undefined ? null : (REITER[ziel] ?? null);
}

/** Wohin eine Taste in der Reiterleiste führt: der Reiter und die Navigation dorthin */
export type TastenNavigation = {
  ziel: ReiterId;
  optionen: { to: "."; search: { reiter?: ReiterId }; replace: true; resetScroll: false };
};

/**
 * ←/→, Pos1 und Ende wechseln den Reiter und ersetzen dabei den Eintrag im Verlauf: „Zurück“ springt nicht durch jeden Tastendruck.
 * Ein Klick auf einen Reiter legt dagegen einen Eintrag an. Die Seite bleibt, wo sie ist. Andere Tasten: null.
 */
export function tastenNavigation(aktiv: ReiterId, taste: string): TastenNavigation | null {
  const ziel = reiterNachTaste(aktiv, taste);
  if (!ziel) return null;
  return { ziel, optionen: { to: ".", search: ziel === "uebersicht" ? {} : { reiter: ziel }, replace: true, resetScroll: false } };
}
