import { inspect } from "node:util";
import { afterEach, describe, expect, it, type MockInstance, vi } from "vitest";
import type { Db } from "../db/index.ts";
import { mitSicherheitsHeadern } from "../teil.ts";

const ADRESSE = "maria@example.org";
const HERKUNFT = "https://www.tectovia.de";
const TOKEN = "a".repeat(43);

/** Wie ein Fehler von Drizzle: Abfrage und Parameter stehen in der Meldung, der Fehler von Postgres in `cause` */
function datenbankFehler(): Error {
  const ursache = Object.assign(new Error(`duplicate key value (email)=(${ADRESSE})`), { code: "23505", constraint_name: "anfrage_pkey" });
  return new Error(`Failed query: insert into "kunde"."anfrage" ... params: Maria Huber,${ADRESSE}`, { cause: ursache });
}

/** Jede Abfrage scheitert */
const kaputteDb = new Proxy(
  {},
  {
    get: () => () => {
      throw datenbankFehler();
    },
  },
) as unknown as Db;

const gueltig = { name: "Maria Huber", email: ADRESSE, ort: "Hausham", leistungen: ["fenster"], turnstile: "ok", website: "" };

describe("Unerwartete Fehler im Kundenteil", () => {
  let log: MockInstance<(...args: unknown[]) => void>;
  afterEach(() => {
    log?.mockRestore();
  });

  /** 500 mit allgemeiner Meldung und Fehler-ID, im Log nur Metadaten; über die Middleware mit den Sicherheits-Kopfzeilen */
  async function pruefen(r: Response, pfad: string) {
    expect(r.status).toBe(500);
    const body = (await r.clone().json()) as { meldung: string };
    expect(body.meldung).toMatch(/Sie/);
    expect(body.meldung).toMatch(/Fehler-ID [0-9a-f]{8}/);
    expect(body.meldung).not.toContain(ADRESSE);
    expect(log).toHaveBeenCalledTimes(1);
    const geloggt = log.mock.calls.map((c: unknown[]) => inspect(c, { depth: 10 })).join("\n");
    expect(geloggt).not.toContain(ADRESSE);
    expect(geloggt).not.toContain("Maria");
    expect(geloggt).toContain("23505");
    expect(geloggt).toContain(body.meldung.match(/Fehler-ID ([0-9a-f]{8})/)?.[1]);
    const mitKopf = mitSicherheitsHeadern(r, pfad, "kunde");
    expect(mitKopf.headers.get("x-frame-options")).toBe("DENY");
    expect(mitKopf.headers.get("cache-control")).toBe("private, no-store");
  }

  it("Formular: 500 statt eines geworfenen Fehlers, mit CORS-Kopf", async () => {
    log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { formularAntwort } = await import("./anfrage-eingang.ts");
    const request = new Request("http://kunde.test/api/kunde/anfrage", { method: "POST", headers: { origin: HERKUNFT }, body: JSON.stringify(gueltig) });
    const r = await formularAntwort(request, {
      erlaubteHerkunft: HERKUNFT,
      ip: "198.51.100.9",
      db: kaputteDb,
      turnstile: async () => true,
      begrenzer: { erlaubt: () => true },
    });
    expect(r.headers.get("access-control-allow-origin")).toBe(HERKUNFT);
    await pruefen(r, "/api/kunde/anfrage");
  });

  it("Foto-Schnittstelle und Stand für die Seite: 500 statt eines geworfenen Fehlers", async () => {
    const antwort = await import("./foto-antwort.ts");
    const a = { umgebung: { db: kaputteDb, dateien: "/tmp/betrieb-fehler-test" }, ip: "198.51.100.9" };
    const BASIS = `http://kunde.test/api/kunde/fotos/${TOKEN}`;
    const aufrufe: [string, () => Promise<Response>][] = [
      ["stand", () => antwort.standAntwort(TOKEN, a)],
      ["seite", () => antwort.standFuerSeite(new Request(`http://kunde.test/k/f/${TOKEN}`), TOKEN, { umgebung: a.umgebung })],
      ["angaben", () => antwort.angabenAntwort(new Request(`${BASIS}/angaben`, { method: "POST", body: "{}" }), TOKEN, a)],
      ["foto", () => antwort.hochladenAntwort(new Request(`${BASIS}/foto?schritt=hausseiten`, { method: "POST", body: "x" }), TOKEN, a)],
      ["loeschen", () => antwort.loeschenAntwort(TOKEN, crypto.randomUUID(), a)],
      ["bild", () => antwort.bildAntwort(TOKEN, crypto.randomUUID(), a)],
      ["abschicken", () => antwort.abschickenAntwort(TOKEN, a)],
    ];
    for (const [name, aufruf] of aufrufe) {
      log = vi.spyOn(console, "error").mockImplementation(() => {});
      const r = await aufruf().catch((error: unknown) => {
        throw new Error(`${name} hat geworfen: ${String(error)}`);
      });
      await pruefen(r, `/api/kunde/fotos/${TOKEN}`);
      log.mockRestore();
    }
  });
});
