/** Texte rund um Anfragen; ohne Server-Importe, damit Browser und Server sie nutzen können */

/** Kanäle, über die der Inhaber selbst eine Anfrage anlegt; „website“ kommt nur über das Formular der Website */
export const KANAELE = ["telefon", "whatsapp", "email", "manuell"] as const;
export type Kanal = (typeof KANAELE)[number];

export const KANAL_TEXT: Record<string, string> = {
  website: "Website",
  telefon: "Telefon",
  whatsapp: "WhatsApp",
  email: "E-Mail",
  manuell: "Manuell",
};

/** „1 neue Anfrage“, „3 neue Anfragen“, „keine neuen Anfragen“ */
export function neueAnfragenText(anzahl: number): string {
  if (anzahl === 0) return "keine neuen Anfragen";
  return anzahl === 1 ? "1 neue Anfrage" : `${anzahl} neue Anfragen`;
}

/** Eine abgesagte Anfrage bekommt keinen Foto-Link (Entscheidung des Inhabers vom 11.12.2026); „Wieder öffnen“ gibt ihn frei */
export const FOTO_LINK_ABGESAGT = "Die Anfrage ist abgesagt. Öffne sie wieder, um einen Foto-Link zu senden.";
