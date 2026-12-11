import { describe, expect, it, vi } from "vitest";

// env() merkt sich die Umgebung; der Teil wird je Test gesetzt
const aktuell = vi.hoisted(() => ({ teil: "innen" as "innen" | "kunde" }));
vi.mock("./env.ts", () => ({ env: () => ({ teil: aktuell.teil }) }));

import { mitSicherheitsHeadern, normalisiere, pfadErlaubt, teilMiddleware } from "./teil.ts";

const faelle: [teil: "innen" | "kunde", pfad: string, erlaubt: boolean][] = [
  ["kunde", "/k/abc", true],
  ["kunde", "/gesund", true],
  ["kunde", "/api/kunde/anfrage", true],
  ["kunde", "/", false],
  ["kunde", "/einstellungen", false],
  ["kunde", "/k/../einstellungen", false],
  ["kunde", "/k/%2e%2e/einstellungen", false],
  ["kunde", "/%6b/abc", true],
  ["kunde", "/K/abc", false],
  ["kunde", "//k/abc", true],
  ["kunde", "/api/kunde/../innen", false],
  ["kunde", "/_serverFn/irgendwas", false],
  ["innen", "/einstellungen", true],
  ["innen", "/k/abc", false],
  ["innen", "/api/kunde/anfrage", false],
  // Zusätzlich: Mehrdeutiges wird abgewiesen, der Router findet Seiten auch in anderer Schreibweise
  ["kunde", "/k/%2fabc", false],
  ["kunde", "/k/%5cabc", false],
  ["kunde", "/k/%00", false],
  ["kunde", "/k/%zz", false],
  ["kunde", "/k/%252e%252e/einstellungen", false],
  ["kunde", "/assets/app.js", true],
  ["kunde", "/assetsx", false],
  ["kunde", "/kunde", false],
  ["innen", "/K/abc", false],
  ["innen", "/API/Kunde/x", false],
  ["innen", "/%6b/abc", false],
  ["innen", "/kalender", true],
  ["innen", "/_serverFn/abc", true],
  // Fotos der Anfragen liefert nur der Innenteil aus (mit Sitzung des Inhabers), nie der Kundenteil
  ["innen", "/dateien/fotos/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", true],
  ["innen", "/dateien/anfragen/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/fotos", true],
  ["innen", "/dateien/angebote/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/pdf", true],
  ["kunde", "/dateien/angebote/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/pdf", false],
  ["kunde", "/dateien/fotos/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", false],
  ["kunde", "/dateien/anfragen/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/fotos", false],
  ["kunde", "/k/../dateien/fotos/x", false],
  // Annahmeseite: Seite und Schnittstelle nur im Kundenteil
  ["kunde", "/k/a/abc", true],
  ["kunde", "/api/kunde/angebot/abc", true],
  ["kunde", "/api/kunde/angebot/abc/annehmen", true],
  ["kunde", "/api/kunde/angebot/abc/pdf", true],
  ["kunde", "/api/kunde/angebot/abc/anlage", true],
  ["kunde", "/api/kunde/angebot/abc/meldung", true],
  ["kunde", "/api/kunde/angebot/abc/termin", true],
  ["kunde", "/api/kunde/angebot/abc/nachweis", true],
  ["innen", "/api/kunde/angebot/abc/nachweis", false],
  ["innen", "/k/a/abc", false],
  ["innen", "/api/kunde/angebot/abc/meldung", false],
  ["innen", "/api/kunde/angebot/abc/termin", false],
  ["innen", "/api/kunde/angebot/abc", false],
  ["innen", "/api/kunde/angebot/abc/annehmen", false],
  ["innen", "/api/kunde/angebot/abc/pdf", false],
  ["innen", "/api/kunde/angebot/abc/anlage", false],
];

describe("pfadErlaubt", () => {
  it.each(faelle)("%s %s -> %s", (teil, pfad, erlaubt) => {
    expect(pfadErlaubt(teil, pfad)).toBe(erlaubt);
  });

  it("normalisiert wie der Router", () => {
    expect(normalisiere("/%6b//abc/./x/../y")).toBe("/k/abc/y");
    expect(normalisiere("/../..")).toBe("/");
  });
});

describe("teilMiddleware", () => {
  const rufe = async (teil: "innen" | "kunde", pfad: string) => {
    aktuell.teil = teil;
    const next = vi.fn(async () => ({ response: new Response("ok") }));
    const server = (teilMiddleware as unknown as { options: { server: (a: unknown) => Promise<Response | { response: Response }> } }).options.server;
    const request = new Request(`http://localhost${pfad}`);
    const result = await server({ request, pathname: new URL(request.url).pathname, next, context: {} });
    return { response: result instanceof Response ? result : result.response, next };
  };

  it("antwortet im Kundenteil auf /einstellungen mit 404 und ruft nichts weiter auf", async () => {
    const { response, next } = await rufe("kunde", "/einstellungen");
    expect(response.status).toBe(404);
    expect(await response.text()).toBe("Nicht gefunden");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(next).not.toHaveBeenCalled();
  });

  it("sperrt im Innenteil die Pfade des Kundenteils", async () => {
    expect((await rufe("innen", "/k/x")).response.status).toBe(404);
  });

  it("lässt erlaubte Pfade durch und setzt Sicherheits-Header", async () => {
    const { response, next } = await rufe("kunde", "/k/abc");
    expect(next).toHaveBeenCalled();
    expect(response.status).toBe(200);
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("sendet im Innenteil frame-ancestors 'self' und Referrer-Policy same-origin", async () => {
    const { response } = await rufe("innen", "/anmelden");
    expect(response.headers.get("content-security-policy")).toBe("frame-ancestors 'self'");
    expect(response.headers.get("x-frame-options")).toBeNull();
    expect(response.headers.get("referrer-policy")).toBe("same-origin");
    expect(response.headers.get("x-robots-tag")).toBeNull();
  });

  it("sperrt im Kundenteil jede Einbettung und die Suchmaschinen", async () => {
    for (const pfad of ["/k/abc", "/gesund", "/einstellungen"]) {
      const { response } = await rufe("kunde", pfad);
      expect(response.headers.get("content-security-policy")).toBe("frame-ancestors 'none'");
      expect(response.headers.get("x-frame-options")).toBe("DENY");
      expect(response.headers.get("x-robots-tag")).toBe("noindex");
      expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    }
  });

  it("lässt eine vorhandene CSP unverändert", () => {
    const antwort = new Response("x", { headers: { "Content-Security-Policy": "default-src 'none'" } });
    expect(mitSicherheitsHeadern(antwort, "/k/x", "innen").headers.get("content-security-policy")).toBe("default-src 'none'");
  });

  it("setzt für /assets/ kein no-store", async () => {
    const { response } = await rufe("kunde", "/assets/a.js");
    expect(response.headers.get("cache-control")).toBeNull();
  });
});
