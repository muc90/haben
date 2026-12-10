// openrouteservice (Karten von OpenStreetMap): Geokodierung und Fahrstrecke (Spec §6).
// Nur auf dem Server. Der Schlüssel steht nie in einer Meldung oder im Log (`ohneSchluessel`); jeder Fehler wird hier
// zu `null`/`undefined`, der Aufrufer rechnet dann mit der Schätzung. Nach einem Ausfall (kein Netz, Zeitlimit, 429, 401/403,
// 5xx) ruht openrouteservice für den ganzen Prozess 5 Min. (`orsPausiert`): Seiten bleiben schnell, das Kontingent geschont.

export type OrsOptionen = {
  /** Ohne Schlüssel gibt es keine Aufrufe */
  apiKey?: string;
  fetch?: typeof fetch;
  /** Zeitlimit je Aufruf in Millisekunden (Vorgabe 3 s) */
  timeoutMs?: number;
  /** Uhr für die Ausfall-Sicherung (Vorgabe `Date.now`; Tests) */
  jetzt?: () => number;
};

export type Koordinate = { lat: number; lon: number; genauigkeit: "adresse" | "ort" };
export type Strecke = { meter: number; sekunden: number };

const BASIS = "https://api.heigit.org";
export const ORS_ZEITLIMIT_MS = 3000;
/** So lange ruht openrouteservice nach einem Ausfall */
export const ORS_PAUSE_MS = 5 * 60_000;

let pauseBis = 0;
const uhr = (o: OrsOptionen) => (o.jetzt ? o.jetzt() : Date.now());
/** Ruht openrouteservice nach einem Ausfall gerade? Dann wird geschätzt, ohne zu fragen. */
export const orsPausiert = (o: OrsOptionen): boolean => pauseBis > uhr(o);
/** Nur für Tests */
export const orsPauseLeeren = () => {
  pauseBis = 0;
};
/** Ausfall des Dienstes (nicht: „kein Weg“/„falsche Anfrage“ für ein einzelnes Paar) */
const dienstGestoert = (status: number) => status === 429 || status === 401 || status === 403 || status >= 500;

/** Entfernt den Schlüssel aus jedem Text, der in eine Meldung oder ins Log gehen könnte */
export function ohneSchluessel(text: string, apiKey: string | undefined): string {
  return apiKey ? text.split(apiKey).join("***") : text;
}

function melden(o: OrsOptionen, was: string, grund: unknown): void {
  const text = grund instanceof Error ? grund.message : String(grund);
  console.warn(`openrouteservice: ${was} fehlgeschlagen (${ohneSchluessel(text, o.apiKey)}), es wird geschätzt`);
}

async function aufrufen(o: OrsOptionen, url: string, init: RequestInit): Promise<unknown> {
  const f = o.fetch ?? fetch;
  let antwort: Response;
  try {
    antwort = await f(url, { ...init, signal: AbortSignal.timeout(o.timeoutMs ?? ORS_ZEITLIMIT_MS) });
  } catch (error) {
    pauseBis = uhr(o) + ORS_PAUSE_MS;
    throw error;
  }
  if (!antwort.ok) {
    if (dienstGestoert(antwort.status)) pauseBis = uhr(o) + ORS_PAUSE_MS;
    throw new Error(`Status ${antwort.status}`);
  }
  return antwort.json();
}

const zahl = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/**
 * Koordinaten zu einem Text (nur Deutschland); Treffer auf Hausnummer-Ebene gelten als „adresse“, alles Gröbere als „ort“.
 * `null`: kein Treffer (oder kein Schlüssel/Text), `undefined`: der Aufruf ist gescheitert.
 */
export async function orsGeokodieren(o: OrsOptionen, text: string): Promise<Koordinate | null | undefined> {
  if (!o.apiKey || !text.trim()) return null;
  if (orsPausiert(o)) return undefined;
  try {
    const url = `${BASIS}/pelias/v1/search?${new URLSearchParams({ api_key: o.apiKey, text, "boundary.country": "DE", size: "1" })}`;
    const json = (await aufrufen(o, url, { headers: { Accept: "application/json" } })) as {
      features?: { geometry?: { coordinates?: unknown[] }; properties?: { layer?: string } }[];
    };
    const treffer = json.features?.[0];
    const [lon, lat] = treffer?.geometry?.coordinates ?? [];
    if (!treffer || !zahl(lon) || !zahl(lat)) return null;
    return { lat, lon, genauigkeit: treffer.properties?.layer === "address" ? "adresse" : "ort" };
  } catch (error) {
    melden(o, "Geokodierung", error);
    return undefined;
  }
}

/** Fahrstrecke mit dem Auto in Metern und Sekunden; `null`: keine Route im Ergebnis, `undefined`: Aufruf gescheitert (oder Pause) */
export async function orsFahren(
  o: OrsOptionen,
  von: { lat: number; lon: number },
  nach: { lat: number; lon: number },
): Promise<Strecke | null | undefined> {
  if (!o.apiKey) return null;
  if (orsPausiert(o)) return undefined;
  try {
    const json = (await aufrufen(o, `${BASIS}/openrouteservice/v2/directions/driving-car`, {
      method: "POST",
      headers: { Authorization: o.apiKey, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        coordinates: [
          [von.lon, von.lat],
          [nach.lon, nach.lat],
        ],
      }),
    })) as { routes?: { summary?: { distance?: unknown; duration?: unknown } }[] };
    const { distance, duration } = json.routes?.[0]?.summary ?? {};
    if (!zahl(distance) || !zahl(duration)) return null;
    return { meter: Math.round(distance), sekunden: Math.round(duration) };
  } catch (error) {
    melden(o, "Fahrstrecke", error);
    return undefined;
  }
}
