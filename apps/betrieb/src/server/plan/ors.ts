// openrouteservice (Karten von OpenStreetMap): Geokodierung und Fahrstrecke (Spec §6).
// Nur auf dem Server. Der Schlüssel steht nie in einer Meldung oder im Log (`ohneSchluessel`); jeder Fehler wird hier
// zu `null`, der Aufrufer rechnet dann mit der Schätzung.

export type OrsOptionen = {
  /** Ohne Schlüssel gibt es keine Aufrufe */
  apiKey?: string;
  fetch?: typeof fetch;
  /** Zeitlimit je Aufruf in Millisekunden (Vorgabe 8 s) */
  timeoutMs?: number;
};

export type Koordinate = { lat: number; lon: number; genauigkeit: "adresse" | "ort" };
export type Strecke = { meter: number; sekunden: number };

const BASIS = "https://api.heigit.org";
export const ORS_ZEITLIMIT_MS = 8000;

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
  const antwort = await f(url, { ...init, signal: AbortSignal.timeout(o.timeoutMs ?? ORS_ZEITLIMIT_MS) });
  if (!antwort.ok) throw new Error(`Status ${antwort.status}`);
  return antwort.json();
}

const zahl = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/**
 * Koordinaten zu einem Text (nur Deutschland); Treffer auf Hausnummer-Ebene gelten als „adresse“, alles Gröbere als „ort“.
 * `null`: kein Treffer (oder kein Schlüssel/Text), `undefined`: der Aufruf ist gescheitert.
 */
export async function orsGeokodieren(o: OrsOptionen, text: string): Promise<Koordinate | null | undefined> {
  if (!o.apiKey || !text.trim()) return null;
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

/** Fahrstrecke mit dem Auto in Metern und Sekunden */
export async function orsFahren(o: OrsOptionen, von: { lat: number; lon: number }, nach: { lat: number; lon: number }): Promise<Strecke | null> {
  if (!o.apiKey) return null;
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
    return null;
  }
}
