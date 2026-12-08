import { env } from "../env";
import type { components } from "../../../haben-api/api";
import { HabenApiError, type HabenIssue } from "./fehler";

/** Artikel, wie ihn Betrieb braucht; die Felder stammen aus dem Schema `Article` in api.d.ts */
export type HabenArtikel = Pick<
  components["schemas"]["Article"],
  "id" | "number" | "description" | "detail" | "unit" | "unitPrice" | "taxRate" | "priceIncludesTax" | "arbeitskosten"
>;

export type PruefErgebnis = { ok: true } | { ok: false; grund: "nicht_erreichbar" | "token_ungueltig" | "rechte_fehlen" | "unbekannt"; meldung: string };

export type HabenClient = {
  pruefen(): Promise<PruefErgebnis>;
  artikel: {
    /** Alle aktiven Artikel, über alle Seiten */
    liste(): Promise<HabenArtikel[]>;
    /** `null`, wenn es den Artikel nicht gibt */
    lesen(id: string): Promise<HabenArtikel | null>;
  };
};

export type HabenClientOptionen = { baseUrl: string; token: string; fetch?: typeof fetch; timeoutMs?: number };

const SEITE = 200;
const STANDARD_ZEITLIMIT_MS = 10_000;

type FehlerKoerper = { error?: { code?: unknown; message?: unknown; issues?: unknown } };

function issuesAus(wert: unknown): HabenIssue[] {
  if (!Array.isArray(wert)) return [];
  return wert.flatMap((eintrag) => {
    if (typeof eintrag !== "object" || eintrag === null) return [];
    const { path, message } = eintrag as Record<string, unknown>;
    return [{ path: typeof path === "string" ? path : "", message: typeof message === "string" ? message : "" }];
  });
}

export function createHabenClient(opts: HabenClientOptionen): HabenClient {
  const basis = `${opts.baseUrl.replace(/\/+$/, "")}/api/v1`;
  const holen = opts.fetch ?? fetch;
  const zeitlimit = opts.timeoutMs ?? STANDARD_ZEITLIMIT_MS;

  /** Das Token darf in keiner Meldung auftauchen, auch nicht, wenn Haben oder ein Proxy es zurückspiegelt */
  const ohneToken = (text: string): string => (opts.token === "" ? text : text.split(opts.token).join("***"));

  /** Antwort samt Textkörper; das Zeitlimit gilt, bis der Körper gelesen ist */
  async function anfrage(pfad: string): Promise<{ status: number; ok: boolean; text: string }> {
    const abbruch = new AbortController();
    const abgebrochen = new Promise<never>((_, abgelehnt) => abbruch.signal.addEventListener("abort", () => abgelehnt(new Error("abgebrochen"))));
    abgebrochen.catch(() => {});
    const timer = setTimeout(() => abbruch.abort(), zeitlimit);
    try {
      const antwort = await Promise.race([
        holen(`${basis}${pfad}`, { headers: { authorization: `Bearer ${opts.token}`, accept: "application/json" }, signal: abbruch.signal }),
        abgebrochen,
      ]);
      const text = await Promise.race([antwort.text(), abgebrochen]);
      return { status: antwort.status, ok: antwort.ok, text };
    } catch (error) {
      const grund = abbruch.signal.aborted ? `Zeitüberschreitung nach ${zeitlimit} ms` : error instanceof Error ? error.message : "unbekannter Fehler";
      throw new HabenApiError(0, "nicht_erreichbar", ohneToken(`Haben ist nicht erreichbar (${grund})`));
    } finally {
      clearTimeout(timer);
    }
  }

  function parsen(status: number, text: string): unknown {
    try {
      return JSON.parse(text);
    } catch {
      throw new HabenApiError(status, "ungueltige_antwort", `Haben hat keine gültige JSON-Antwort geliefert (Status ${status})`);
    }
  }

  function fehlerAus(status: number, text: string): HabenApiError {
    let koerper: FehlerKoerper | null = null;
    try {
      koerper = JSON.parse(text) as FehlerKoerper | null;
    } catch {
      // Kein JSON (etwa die Seite eines Proxys): nur der Status zählt
    }
    const fehler = koerper?.error;
    const code = typeof fehler?.code === "string" ? fehler.code : "unbekannt";
    const meldung = typeof fehler?.message === "string" ? fehler.message : `Haben antwortete mit Status ${status}`;
    return new HabenApiError(status, code, ohneToken(meldung), issuesAus(fehler?.issues));
  }

  async function lesenJson<T>(pfad: string, erlaubt404 = false): Promise<T | null> {
    const antwort = await anfrage(pfad);
    if (antwort.status === 404 && erlaubt404) return null;
    if (!antwort.ok) throw fehlerAus(antwort.status, antwort.text);
    return parsen(antwort.status, antwort.text) as T;
  }

  return {
    async pruefen() {
      try {
        await lesenJson<unknown>("/artikel?limit=1");
        return { ok: true };
      } catch (error) {
        if (!(error instanceof HabenApiError)) throw error;
        const meldung = error.message;
        if (error.code === "nicht_erreichbar") return { ok: false, grund: "nicht_erreichbar", meldung };
        if (error.status === 401) return { ok: false, grund: "token_ungueltig", meldung };
        if (error.status === 403) return { ok: false, grund: "rechte_fehlen", meldung };
        return { ok: false, grund: "unbekannt", meldung };
      }
    },
    artikel: {
      async liste() {
        // Der Versatz folgt der Zahl der erhaltenen Einträge: Liefert Haben weniger als angefragt, fehlt nichts
        const alle: HabenArtikel[] = [];
        for (let offset = 0; ; offset = alle.length) {
          const seite = await lesenJson<components["schemas"]["ArticleList"]>(`/artikel?limit=${SEITE}&offset=${offset}`);
          if (!seite) break;
          alle.push(...seite.data);
          if (seite.data.length === 0 || alle.length >= seite.total) break;
        }
        return alle;
      },
      async lesen(id) {
        return lesenJson<HabenArtikel>(`/artikel/${encodeURIComponent(id)}`, true);
      },
    },
  };
}

let testClient: HabenClient | null = null;

/** Testnaht: ersetzt den Client von `habenClient()`; `null` stellt den echten wieder her */
export function setHabenClientForTests(client: HabenClient | null): void {
  testClient = client;
}

let gemerkt: HabenClient | undefined;

/** Client des Innenteils aus der Umgebung; im Kundenteil gibt es kein Token und damit keinen Client */
export function habenClient(): HabenClient {
  if (testClient) return testClient;
  const umgebung = env();
  if (umgebung.teil !== "innen") throw new Error("Der Kundenteil hat keinen Zugang zu Haben; der Haben-Client gibt es nur im Innenteil");
  gemerkt ??= createHabenClient({ baseUrl: umgebung.habenApiUrl, token: umgebung.habenApiToken });
  return gemerkt;
}
