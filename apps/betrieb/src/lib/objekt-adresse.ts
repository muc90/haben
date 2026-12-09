export type Anschrift = { strasse: string; plz: string; ort: string };

/** Welche Adresse der Einsatzort bekommt: ohne Haken die sichtbare Anschrift des Kunden, nie ein versteckt bearbeiteter Wert */
export function einsatzAdresse(abweichend: boolean, eingabe: Anschrift, kunde: Anschrift): Anschrift {
  return abweichend ? { strasse: eingabe.strasse, plz: eingabe.plz, ort: eingabe.ort } : { ...kunde };
}

/** Rechnungsanschrift für „Einsatzort: wie Rechnungsadresse“: aus Haben, fehlt dort etwas, aus der Anfrage */
export function rechnungsAnschrift(
  kontakt: Partial<Anschrift> | null,
  anfrage: { strasse: string | null; plz: string | null; ort: string },
): Anschrift & { vollstaendig: boolean } {
  const a = { strasse: kontakt?.strasse || anfrage.strasse || "", plz: kontakt?.plz || anfrage.plz || "", ort: kontakt?.ort || anfrage.ort };
  return { ...a, vollstaendig: !!(a.strasse.trim() && a.plz.trim() && a.ort.trim()) };
}

/** Der Einsatzort ist die Rechnungsanschrift (ohne eigene Bezeichnung) */
export const gleicheAnschrift = (o: Anschrift & { bezeichnung?: string | null }, r: Anschrift) =>
  !o.bezeichnung && o.strasse === r.strasse && o.plz === r.plz && o.ort === r.ort;

/** Hinweise der Anfrage für einen neuen Einsatzort (dort höchstens 1000 Zeichen) */
export const objektHinweise = (hinweise: string | null) => (hinweise ? hinweise.slice(0, 1000) : undefined);
