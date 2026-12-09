export type Anschrift = { strasse: string; plz: string; ort: string };

/** Welche Adresse der Einsatzort bekommt: ohne Haken die sichtbare Anschrift des Kunden, nie ein versteckt bearbeiteter Wert */
export function einsatzAdresse(abweichend: boolean, eingabe: Anschrift, kunde: Anschrift): Anschrift {
  return abweichend ? { strasse: eingabe.strasse, plz: eingabe.plz, ort: eingabe.ort } : { ...kunde };
}
