// Vorauswahl auf der Plantafel: `/plan?besichtigung=<anfrageId>` wählt diese Anfrage als Kandidaten für eine Besichtigung,
// damit „passt“ und „in der Nähe“ gleich zu sehen sind (Link „Einplanen“ auf der Seite der Anfrage).
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Die Anfrage-ID aus dem Parameter; alles andere (fehlt, keine UUID, kein Text) gilt als nicht gesetzt */
export const vorwahlAusParam = (p: unknown): string | undefined => (typeof p === "string" && UUID.test(p) ? p.toLowerCase() : undefined);

/** Schlüssel der Auswahl (wie `kandidatSchluessel`), wenn die Anfrage unter den Kandidaten ist; sonst null (unbekannt, schon eingeplant) */
export function vorwahlSchluessel(kandidaten: readonly { anfrageId: string }[], anfrageId: string | undefined): string | null {
  const k = anfrageId ? kandidaten.find((x) => x.anfrageId.toLowerCase() === anfrageId) : undefined;
  return k ? `kandidat:${k.anfrageId}` : null;
}
