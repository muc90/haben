/**
 * Vergleichsschlüssel einer Telefonnummer: nur Ziffern, „+49“ und „0049“ werden zur führenden 0.
 * „+49 160 4471208“, „0160/4471208“ und „0160 4471208“ ergeben denselben Schlüssel. Unter 6 Ziffern gilt die Nummer als unbrauchbar (null).
 */
export function telefonSchluessel(nummer: string | null): string | null {
  const national = nationaleZiffern(nummer);
  return national.length < 6 ? null : national;
}

/** Wie `telefonSchluessel`, aber schon ab 3 Ziffern: für die Suche, wenn erst „+49 160“ getippt ist. Nie als Schlüssel für Doppelte nutzen. */
export function telefonSuchSchluessel(eingabe: string | null): string | null {
  const national = nationaleZiffern(eingabe);
  return national.length < 3 ? null : national;
}

function nationaleZiffern(nummer: string | null): string {
  if (!nummer) return "";
  // „+49 (0)160“: die eingeklammerte 0 nach der Landesvorwahl entfällt
  const ziffern = nummer.replace(/^(\s*(?:\+|00)49\s*)\(0\)/, "$1").replace(/\D/g, "");
  return nummer.trim().startsWith("+") && ziffern.startsWith("49") ? `0${ziffern.slice(2)}` : ziffern.startsWith("0049") ? `0${ziffern.slice(4)}` : ziffern;
}
