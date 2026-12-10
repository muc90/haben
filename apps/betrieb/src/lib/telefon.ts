/**
 * Vergleichsschlüssel einer Telefonnummer: nur Ziffern, „+49“ und „0049“ werden zur führenden 0.
 * „+49 160 4471208“, „0160/4471208“ und „0160 4471208“ ergeben denselben Schlüssel. Unter 6 Ziffern gilt die Nummer als unbrauchbar (null).
 */
export function telefonSchluessel(nummer: string | null): string | null {
  if (!nummer) return null;
  // „+49 (0)160“: die eingeklammerte 0 nach der Landesvorwahl entfällt
  const ziffern = nummer.replace(/^(\s*(?:\+|00)49\s*)\(0\)/, "$1").replace(/\D/g, "");
  const national =
    nummer.trim().startsWith("+") && ziffern.startsWith("49") ? `0${ziffern.slice(2)}` : ziffern.startsWith("0049") ? `0${ziffern.slice(4)}` : ziffern;
  return national.length < 6 ? null : national;
}
