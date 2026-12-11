import { env } from "../env";
import type { components } from "../../../haben-api/api";
import { HabenApiError, type HabenIssue } from "./fehler";
import { grundAus } from "./grund.ts";

/** Artikel, wie ihn Betrieb braucht; die Felder stammen aus dem Schema `Article` in api.d.ts */
export type HabenArtikel = Pick<
  components["schemas"]["Article"],
  "id" | "number" | "description" | "detail" | "unit" | "unitPrice" | "taxRate" | "priceIncludesTax" | "arbeitskosten"
>;

/** Neuer Artikel für Haben; die Felder stammen aus `ArticleCreate` in api.d.ts (englische Texte und Notiz nimmt Haben leer) */
export type HabenArtikelNeu = Pick<
  components["schemas"]["ArticleCreate"],
  "number" | "description" | "detail" | "unit" | "unitPrice" | "taxRate" | "priceIncludesTax" | "arbeitskosten"
>;

/** Kontakt, wie ihn Betrieb braucht; die Felder stammen aus dem Schema `Contact` in api.d.ts */
export type HabenKontakt = Pick<
  components["schemas"]["Contact"],
  "id" | "kundennummer" | "name" | "strasse" | "plz" | "ort" | "email" | "telefon" | "archived" | "url"
>;

/** Felder für einen neuen Kunden; Haben legt ihn mit `isCustomer: true` an */
export type HabenKontaktNeu = { name: string; strasse: string; plz: string; ort: string; email?: string; telefon?: string };

type Q = components["schemas"];

/** Position eines Angebots für Haben; was fehlt, nimmt Haben mit seiner Vorgabe (keine Überschrift, keine Zwischensumme, normale Position) */
export type HabenZeile = Pick<Q["QuoteLineInput"], "description" | "detail" | "quantity" | "unit" | "unitPrice" | "taxRate" | "arbeitskosten"> &
  Partial<Pick<Q["QuoteLineInput"], "heading" | "subtotalAfter">> & {
    kind?: "optional";
  };

/** Neuer Angebotsentwurf; die Felder stammen aus `QuoteDraftCreate` in api.d.ts */
export type HabenAngebotNeu = Pick<
  Q["QuoteDraftCreate"],
  "contactId" | "priceMode" | "deliveryAddress" | "validUntil" | "intro" | "note" | "externalSource" | "externalId"
> & {
  lines: HabenZeile[];
};

/** Änderung eines Entwurfs; `lines` ersetzt alle Positionen (`QuoteDraftPatch`) */
export type HabenAngebotAenderung = Pick<Q["QuoteDraftPatch"], "contactId" | "priceMode" | "deliveryAddress" | "validUntil" | "intro" | "note"> & {
  lines?: HabenZeile[];
};

/** Angebot, wie Haben es liefert (`Quote`) */
export type HabenAngebot = Q["Quote"];

export type PruefErgebnis = { ok: true } | { ok: false; grund: "nicht_erreichbar" | "token_ungueltig" | "rechte_fehlen" | "unbekannt"; meldung: string };

export type HabenClient = {
  pruefen(): Promise<PruefErgebnis>;
  artikel: {
    /** Alle aktiven Artikel, über alle Seiten */
    liste(): Promise<HabenArtikel[]>;
    /** `null`, wenn es den Artikel nicht gibt */
    lesen(id: string): Promise<HabenArtikel | null>;
    /** Legt einen Artikel an (Recht `artikel:schreiben`); jeder Aufruf legt einen neuen an, Haben prüft die Nummer nicht auf Doppel */
    anlegen(daten: HabenArtikelNeu): Promise<HabenArtikel>;
  };
  kontakte: {
    /** Sucht in Name, E-Mail und Kundennummer (ohne archivierte); höchstens 10 Treffer. Leere Suche: keine Treffer, ohne Aufruf */
    suchen(q: string): Promise<HabenKontakt[]>;
    /** `null`, wenn es den Kontakt nicht gibt */
    lesen(id: string): Promise<HabenKontakt | null>;
    anlegen(daten: HabenKontaktNeu): Promise<HabenKontakt>;
  };
  angebote: {
    /**
     * Legt einen Entwurf an. Mit externalSource und externalId beantwortet Haben eine Wiederholung mit dem vorhandenen Angebot
     * (Status 200 statt 201, kein Konflikt): dann ist `vorhanden` true.
     */
    anlegen(daten: HabenAngebotNeu): Promise<{ angebot: HabenAngebot; vorhanden: boolean }>;
    /** Nur solange Entwurf; 404, wenn es ihn in Haben nicht mehr gibt */
    aendern(id: string, daten: HabenAngebotAenderung): Promise<HabenAngebot>;
    /** `null`, wenn es das Angebot nicht gibt */
    lesen(id: string): Promise<HabenAngebot | null>;
    /** Nur Entwürfe; gibt es ihn schon nicht mehr, ist das kein Fehler */
    loeschen(id: string): Promise<void>;
    /** Fork-Endpunkt (nur Quelle „betrieb“); 422 mit `issues`, wenn der Entwurf nicht bereit ist; idempotent */
    festschreiben(id: string): Promise<HabenAngebot>;
    /** PDF eines festgeschriebenen Angebots */
    pdf(id: string): Promise<Uint8Array>;
    /** Fork-Endpunkt (nur Quelle „betrieb“): PDF eines Entwurfs, „ENTWURF“ statt Nummer; Haben speichert nichts */
    vorschau(id: string): Promise<Uint8Array>;
    /** Fork-Endpunkt (nur Entwürfe der Quelle „betrieb“): gegliederte Nummern (2. / 2.1) an oder aus; die Positionen bleiben */
    gliederung(id: string, gegliedert: boolean): Promise<HabenAngebot>;
    /**
     * Fork-Endpunkt (Recht `angebote:antwort`): Antwort des Kunden mit den gewählten optionalen Positionen (Nummern wie im Angebot);
     * dieselbe Antwort noch einmal ändert nichts. 409, wenn das Angebot Entwurf oder schon abgerechnet ist.
     */
    antwort(id: string, d: HabenAntwort): Promise<HabenAngebot>;
  };
};

/** Antwort des Kunden (`TectoviaQuoteDecision`); null nimmt sie zurück, `choices` nur mit „angenommen“ */
export type HabenAntwort = Q["TectoviaQuoteDecision"];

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

/** Fehler aus einer Antwort von Haben: Code, Meldung (ohne Token) und Hinweise, soweit sie im Körper stehen */
function fehlerAusAntwort(status: number, text: string, ohneToken: (t: string) => string): HabenApiError {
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

export function createHabenClient(opts: HabenClientOptionen): HabenClient {
  const basis = `${opts.baseUrl.replace(/\/+$/, "")}/api/v1`;
  const holen = opts.fetch ?? fetch;
  const zeitlimit = opts.timeoutMs ?? STANDARD_ZEITLIMIT_MS;

  /** Das Token darf in keiner Meldung auftauchen, auch nicht, wenn Haben oder ein Proxy es zurückspiegelt */
  const ohneToken = (text: string): string => (opts.token === "" ? text : text.split(opts.token).join("***"));

  /**
   * Antwort samt Körper; das Zeitlimit gilt, bis der Körper gelesen ist. Mit `binaer` kommt ein erfolgreicher Körper als Bytes
   * (`bytes`), ein Fehlerkörper weiter als Text für die Meldung.
   */
  async function anfrage(
    pfad: string,
    methode = "GET",
    koerper?: unknown,
    binaer = false,
  ): Promise<{ status: number; ok: boolean; text: string; bytes: Uint8Array | null }> {
    const abbruch = new AbortController();
    const abgebrochen = new Promise<never>((_, abgelehnt) => abbruch.signal.addEventListener("abort", () => abgelehnt(new Error("abgebrochen"))));
    abgebrochen.catch(() => {});
    const timer = setTimeout(() => abbruch.abort(), zeitlimit);
    try {
      const antwort = await Promise.race([
        holen(`${basis}${pfad}`, {
          method: methode,
          headers: {
            authorization: `Bearer ${opts.token}`,
            accept: binaer ? "application/pdf" : "application/json",
            ...(koerper === undefined ? {} : { "content-type": "application/json" }),
          },
          ...(koerper === undefined ? {} : { body: JSON.stringify(koerper) }),
          signal: abbruch.signal,
        }),
        abgebrochen,
      ]);
      if (binaer && antwort.ok) {
        const puffer = await Promise.race([antwort.arrayBuffer(), abgebrochen]);
        return { status: antwort.status, ok: true, text: "", bytes: new Uint8Array(puffer) };
      }
      const text = await Promise.race([antwort.text(), abgebrochen]);
      return { status: antwort.status, ok: antwort.ok, text, bytes: null };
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

  const fehlerAus = (status: number, text: string) => fehlerAusAntwort(status, text, ohneToken);

  async function lesenJson<T>(pfad: string, erlaubt404 = false): Promise<T | null> {
    const antwort = await anfrage(pfad);
    if (antwort.status === 404 && erlaubt404) return null;
    if (!antwort.ok) throw fehlerAus(antwort.status, antwort.text);
    return parsen(antwort.status, antwort.text) as T;
  }

  /** POST/PATCH mit JSON-Körper; Fehler wie beim Lesen */
  async function senden<T>(methode: "POST" | "PATCH", pfad: string, koerper: unknown): Promise<T> {
    const antwort = await anfrage(pfad, methode, koerper);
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
        return { ok: false, grund: grundAus(error), meldung: error.message };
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
      async anlegen(daten) {
        return senden<HabenArtikel>("POST", "/artikel", daten);
      },
    },
    kontakte: {
      async suchen(q) {
        const text = q.trim();
        if (text === "") return [];
        const seite = await lesenJson<components["schemas"]["ContactList"]>(`/kontakte?q=${encodeURIComponent(text.slice(0, 200))}&limit=10`);
        return seite?.data ?? [];
      },
      async lesen(id) {
        return lesenJson<HabenKontakt>(`/kontakte/${encodeURIComponent(id)}`, true);
      },
      async anlegen(daten) {
        return senden<HabenKontakt>("POST", "/kontakte", { ...daten, isCustomer: true });
      },
    },
    angebote: angeboteNamensraum({ anfrage, parsen, fehlerAus, lesenJson, senden }),
  };
}

/** Was der Namensraum `angebote` vom Client braucht (Zeitlimit und Token-Schutz stecken in `anfrage`) */
type Werkzeug = {
  anfrage(
    pfad: string,
    methode?: string,
    koerper?: unknown,
    binaer?: boolean,
  ): Promise<{ status: number; ok: boolean; text: string; bytes: Uint8Array | null }>;
  parsen(status: number, text: string): unknown;
  fehlerAus(status: number, text: string): HabenApiError;
  lesenJson<T>(pfad: string, erlaubt404?: boolean): Promise<T | null>;
  senden<T>(methode: "POST" | "PATCH", pfad: string, koerper: unknown): Promise<T>;
};

function angeboteNamensraum({ anfrage, parsen, fehlerAus, lesenJson, senden }: Werkzeug): HabenClient["angebote"] {
  const angebotPfad = (id: string) => `/angebote/${encodeURIComponent(id)}`;
  const pdfLesen = async (pfad: string) => {
    const antwort = await anfrage(pfad, "GET", undefined, true);
    if (!antwort.ok || !antwort.bytes) throw fehlerAus(antwort.status, antwort.text);
    return antwort.bytes;
  };
  return {
    async anlegen(daten) {
      const antwort = await anfrage("/angebote", "POST", daten);
      if (!antwort.ok) throw fehlerAus(antwort.status, antwort.text);
      return { angebot: parsen(antwort.status, antwort.text) as HabenAngebot, vorhanden: antwort.status === 200 };
    },
    async aendern(id, daten) {
      return senden<HabenAngebot>("PATCH", angebotPfad(id), daten);
    },
    async lesen(id) {
      return lesenJson<HabenAngebot>(angebotPfad(id), true);
    },
    async loeschen(id) {
      const antwort = await anfrage(angebotPfad(id), "DELETE");
      if (!antwort.ok && antwort.status !== 404) throw fehlerAus(antwort.status, antwort.text);
    },
    async festschreiben(id) {
      return senden<HabenAngebot>("POST", `${angebotPfad(id)}/festschreiben`, {});
    },
    async pdf(id) {
      return pdfLesen(`${angebotPfad(id)}/pdf`);
    },
    async vorschau(id) {
      return pdfLesen(`${angebotPfad(id)}/vorschau`);
    },
    async gliederung(id, gegliedert) {
      return senden<HabenAngebot>("POST", `${angebotPfad(id)}/gliederung`, { gegliedert } satisfies Q["TectoviaQuoteOutline"]);
    },
    async antwort(id, d) {
      return senden<HabenAngebot>("POST", `${angebotPfad(id)}/antwort`, d);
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
