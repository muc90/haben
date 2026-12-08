/** Warum Haben nicht antwortet; auch im Browser nutzbar (kein Servercode) */
export type HabenGrund = "nicht_erreichbar" | "token_ungueltig" | "rechte_fehlen" | "unbekannt";

/** Verständliche Meldung je Grund, statt der technischen Antwort von Haben */
export function habenMeldung(grund: HabenGrund): string {
  switch (grund) {
    case "nicht_erreichbar":
      return "Haben ist gerade nicht erreichbar.";
    case "token_ungueltig":
      return "Der API-Schlüssel für Haben ist ungültig. Bitte in Haben einen neuen anlegen und in Betrieb eintragen.";
    case "rechte_fehlen":
      return "Dem API-Schlüssel für Haben fehlen Rechte. Bitte in Haben einen Schlüssel mit Lesezugriff auf Artikel anlegen und in Betrieb eintragen.";
    case "unbekannt":
      return "Haben hat einen unerwarteten Fehler gemeldet.";
  }
}
