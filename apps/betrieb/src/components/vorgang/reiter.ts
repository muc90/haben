// Reiter der Seite einer Anfrage; der gewählte steht in der Adresse (`?reiter=fotos`). Phase 6 und 7 hängen „termine“,
// „dokumente“ und „nachkalkulation“ an; bis dahin zeigt ein Lesezeichen auf sie die Übersicht.

export const REITER = ["uebersicht", "fotos", "angebot", "nachrichten", "verlauf"] as const;
export type ReiterId = (typeof REITER)[number];

export const REITER_TEXT: Record<ReiterId, string> = {
  uebersicht: "Übersicht",
  fotos: "Fotos",
  angebot: "Angebot",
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
