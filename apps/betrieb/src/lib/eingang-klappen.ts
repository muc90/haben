// Welche Gruppen des Eingangs am Handy zugeklappt sind; nur im Browser gemerkt, ein Fehler im Speicher schadet nie.
export type KlappZustand = Record<"wartet" | "angenommen", boolean>;

const SCHLUESSEL = "betrieb.eingang.zu";
const VORGABE: KlappZustand = { wartet: true, angenommen: true };

/** Gespeicherter Zustand; ohne Speicher, bei kaputtem JSON oder falschem Typ gilt je Gruppe die Vorgabe „zu“ */
export function klappZustandLesen(): KlappZustand {
  try {
    const roh: unknown = JSON.parse(globalThis.localStorage?.getItem(SCHLUESSEL) ?? "null");
    if (typeof roh !== "object" || roh === null || Array.isArray(roh)) return { ...VORGABE };
    const { wartet, angenommen } = roh as Record<string, unknown>;
    return {
      wartet: typeof wartet === "boolean" ? wartet : VORGABE.wartet,
      angenommen: typeof angenommen === "boolean" ? angenommen : VORGABE.angenommen,
    };
  } catch {
    return { ...VORGABE };
  }
}

export function klappZustandSchreiben(z: KlappZustand): void {
  try {
    globalThis.localStorage?.setItem(SCHLUESSEL, JSON.stringify({ wartet: z.wartet, angenommen: z.angenommen }));
  } catch {
    // Speicher gesperrt oder voll: der Zustand gilt dann nur bis zum Neuladen
  }
}
