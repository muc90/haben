export type Anschrift = { strasse: string; plz: string; ort: string };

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

/** Kurzform eines Einsatzorts: „Bezeichnung · Straße, PLZ Ort“ */
export const objektKurz = (o: Anschrift & { bezeichnung?: string | null }) => [o.bezeichnung, `${o.strasse}, ${o.plz} ${o.ort}`].filter(Boolean).join(" · ");

/**
 * Zeile „Einsatzort“ und „Weiter zum Angebot“: „wie Rechnungsadresse“ gilt nur mit dem Kontakt aus Haben (nicht bei Haben-Fehler oder
 * fehlendem Kontakt), sonst ist der Einsatzort festzulegen. Ein schon gewählter Einsatzort reicht für „Weiter“ auch ohne Haben.
 */
export function einsatzortStand(
  seite: {
    habenKontaktId: string | null;
    objekt: (Anschrift & { bezeichnung?: string | null }) | null;
    kontakt: Partial<Anschrift> | null;
    habenFehler: string | null;
  },
  anfrage: { strasse: string | null; plz: string | null; ort: string },
): Anschrift & { wieRechnung: boolean; kannWeiter: boolean; text: string | null; leerText: string } {
  const rechnung = rechnungsAnschrift(seite.kontakt, anfrage);
  const ausHaben = seite.kontakt !== null && !seite.habenFehler;
  const wieRechnung = ausHaben && rechnung.vollstaendig;
  const o = seite.objekt;
  const text = o ? (ausHaben && gleicheAnschrift(o, rechnung) ? "wie Rechnungsadresse" : objektKurz(o)) : wieRechnung ? "wie Rechnungsadresse" : null;
  const leerText = ausHaben
    ? "Die Anschrift des Kunden ist unvollständig, bitte festlegen"
    : "Die Rechnungsanschrift aus Haben ist gerade nicht abrufbar, bitte festlegen";
  return {
    strasse: rechnung.strasse,
    plz: rechnung.plz,
    ort: rechnung.ort,
    wieRechnung,
    kannWeiter: !!seite.habenKontaktId && (!!o || wieRechnung),
    text,
    leerText,
  };
}
