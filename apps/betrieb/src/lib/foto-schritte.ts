/** Schritte der Foto-Seite im Kundenteil. Ohne Server-Importe, damit Server und Browser dieselbe Liste nutzen. */
import { FENSTERTYPEN, type LeistungSchluessel } from "./katalog.ts";

export type AngabeEinheit = "stueck" | "m2" | "meter" | "text";

export type FotoAngabe = { schluessel: string; name: string; hinweis?: string; einheit: AngabeEinheit };

export type FotoSchritt = {
  schluessel: string;
  titel: string;
  /** Kurzer Name für die Fortschrittsliste */
  kurz: string;
  text: string;
  /** Hinweis über den Fotos des Schritts, z. B. „Ein Foto je Fensterart, aus der Nähe“ */
  fotoHinweis?: string;
  angaben: FotoAngabe[];
  pflicht: boolean;
  /** false: nur Angaben, keine Fotos (Zugang und Hinweise) */
  fotos: boolean;
};

const LEISTUNGS_SCHRITTE: readonly { leistung: LeistungSchluessel; schritt: Omit<FotoSchritt, "angaben" | "pflicht" | "fotos">; angabe?: FotoAngabe }[] = [
  {
    leistung: "fenster",
    schritt: {
      schluessel: "fenster",
      titel: "Ihre Fenster",
      kurz: "Fenster",
      text: "Wie viele gibt es von jeder Art? Ungefähr genügt, ich sehe es auf den Fotos nach.",
      fotoHinweis: "Ein Foto je Fensterart, aus der Nähe",
    },
  },
  {
    leistung: "wintergarten",
    schritt: {
      schluessel: "wintergarten",
      titel: "Ihr Wintergarten",
      kurz: "Wintergarten",
      text: "Ein Foto von außen, auf dem das Glasdach zu sehen ist. Wie groß ist die Glasfläche ungefähr?",
    },
    angabe: { schluessel: "wintergarten.flaeche", name: "Glasfläche", einheit: "m2" },
  },
  {
    leistung: "solar",
    schritt: {
      schluessel: "solar",
      titel: "Ihre Solaranlage",
      kurz: "Solaranlage",
      text: "Ein Foto vom Dach mit den Modulen, wenn möglich vom Garten oder der Straße aus. Wie viele Module sind es ungefähr?",
    },
    angabe: { schluessel: "solar.module", name: "Anzahl Module", einheit: "stueck" },
  },
  {
    leistung: "stein",
    schritt: {
      schluessel: "stein",
      titel: "Ihre Steinflächen",
      kurz: "Steinflächen",
      text: "Ein Foto von jeder Fläche, die gereinigt werden soll, etwa Terrasse, Einfahrt oder Wege. Wie groß sind sie zusammen ungefähr?",
    },
    angabe: { schluessel: "stein.flaeche", name: "Fläche", einheit: "m2" },
  },
  {
    leistung: "dachrinne",
    schritt: {
      schluessel: "dachrinne",
      titel: "Ihre Dachrinnen",
      kurz: "Dachrinnen",
      text: "Ein Foto, auf dem die Dachrinne und die Höhe des Hauses zu sehen sind. Wie lang sind die Rinnen zusammen ungefähr?",
    },
    angabe: { schluessel: "dachrinne.laenge", name: "Länge", einheit: "meter" },
  },
];

const HAUSSEITEN: FotoSchritt = {
  schluessel: "hausseiten",
  titel: "Jede Hausseite einmal",
  kurz: "Jede Hausseite",
  text: "Ein Foto pro Seite, auf dem alle Fenster und Glasflächen zu sehen sind.",
  angaben: [],
  pflicht: true,
  fotos: true,
};

const SCHWER_ERREICHBAR: FotoSchritt = {
  schluessel: "schwer_erreichbar",
  titel: "Schwer erreichbare Stellen",
  kurz: "Schwer erreichbar",
  text: "Hohe Fenster, Glasdächer oder Stellen hinter Pflanzen. Dann sage ich Ihnen vorher, was ich sicher erreiche.",
  angaben: [],
  pflicht: false,
  fotos: true,
};

const HINWEISE: FotoSchritt = {
  schluessel: "hinweise",
  titel: "Zugang und Hinweise",
  kurz: "Zugang und Hinweise",
  text: "Zum Beispiel: Tor hinten links, Hund im Garten, Wasserhahn an der Garage, Parken in der Einfahrt",
  angaben: [{ schluessel: "hinweise", name: "Was sollte ich vor Ort wissen?", einheit: "text" }],
  pflicht: false,
  fotos: false,
};

function fensterAngaben(fenstertypen?: string[]): FotoAngabe[] {
  const typen = fenstertypen ? FENSTERTYPEN.filter((t) => fenstertypen.includes(t.schluessel)) : FENSTERTYPEN;
  return typen.map((t) => ({ schluessel: `fenster.${t.schluessel}`, name: t.name, ...(t.hinweis ? { hinweis: t.hinweis } : {}), einheit: t.einheit }));
}

/** Schritte in fester Reihenfolge: Hausseiten, je Leistung einer, schwer erreichbare Stellen, Hinweise */
export function schritteFuer(leistungen: LeistungSchluessel[], fenstertypen?: string[]): FotoSchritt[] {
  const mitte = LEISTUNGS_SCHRITTE.filter((l) => leistungen.includes(l.leistung)).map(
    ({ leistung, schritt, angabe }): FotoSchritt => ({
      ...schritt,
      angaben: leistung === "fenster" ? fensterAngaben(fenstertypen) : angabe ? [angabe] : [],
      pflicht: false,
      fotos: true,
    }),
  );
  return [HAUSSEITEN, ...mitte, SCHWER_ERREICHBAR, HINWEISE];
}

/** Die Angabe mit diesem Schlüssel, wenn einer der Schritte sie hat */
export function angabeFuer(schritte: FotoSchritt[], schluessel: string): FotoAngabe | undefined {
  for (const s of schritte) {
    const a = s.angaben.find((x) => x.schluessel === schluessel);
    if (a) return a;
  }
  return undefined;
}
