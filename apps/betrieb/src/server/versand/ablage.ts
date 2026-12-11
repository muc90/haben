// Wo versenden.ts die PDFs eines Versands ablegt und wie sie heißen. Ohne Haben und ohne Sitzung: Innen- und Kundenteil nutzen es.

/** Nur Pfade, wie versenden.ts sie anlegt (aus der Versand-ID, relativ zu BETRIEB_DATEIEN) */
export const VERSAND_PFAD = /^angebote\/[0-9a-f-]{36}(-anlage)?\.pdf$/;

/**
 * „Angebot-AN-2026-001.pdf“: Dateiname für Anhang und Anzeige. Nur Buchstaben, Ziffern und Bindestrich; alles andere wird zu einem
 * Bindestrich (kein Anführungszeichen, kein Zeilenumbruch im Header)
 */
export const dateiname = (nummer: string, praefix = "Angebot") =>
  `${praefix}-${nummer.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "ohne-Nummer"}.pdf`;
