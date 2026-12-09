// Portiert aus apps/web/src/lib/nav-rail.test.ts (Haben).
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  NAV_COLLAPSED_VALUE,
  NAV_KEY,
  NAV_SCRIPT,
  istAnfrageSeite,
  navEingeklapptFuer,
  readNavCollapsed,
  saveNavCollapsed,
  schalteNavUm,
  setzeNavPfad,
  subscribeNavCollapsed,
  uebernehmeNavZustand,
} from "./nav-rail.ts";

/** Führt das Inline-Skript mit nachgebautem Speicher aus und liefert data-nav */
function run(value: string | null, pathname = "/"): string | undefined {
  const dataset: Record<string, string> = {};
  const localStorage = { getItem: (key: string) => (key === NAV_KEY ? value : null) };
  new Function("document", "localStorage", "location", NAV_SCRIPT)({ documentElement: { dataset } }, localStorage, { pathname });
  return dataset.nav;
}

describe("NAV_SCRIPT", () => {
  it("lässt die Seitenleiste ohne gespeicherte Wahl ausgeklappt", () => {
    expect(run(null)).toBeUndefined();
    expect(run("ausgeklappt")).toBeUndefined();
    expect(run("<script>")).toBeUndefined();
  });

  it("setzt data-nav=collapsed sofort, wenn eingeklappt gespeichert ist", () => {
    expect(run(NAV_COLLAPSED_VALUE)).toBe("collapsed");
    expect(run("collapsed")).toBe("collapsed");
  });

  it("fängt fehlgeschlagenen Zugriff auf localStorage still ab", () => {
    const dataset: Record<string, string> = {};
    const localStorage = {
      getItem() {
        throw new Error("denied");
      },
    };
    expect(() => new Function("document", "localStorage", NAV_SCRIPT)({ documentElement: { dataset } }, localStorage)).not.toThrow();
    expect(dataset.nav).toBeUndefined();
  });
});

describe("nav-rail Zustand und Speicherung", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("speichert, liest und löscht den Einklapp-Zustand sicher", () => {
    const dataset: Record<string, string> = {};
    const store = new Map<string, string>();
    const target = new EventTarget();
    vi.stubGlobal("document", { documentElement: { dataset } });
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
    vi.stubGlobal("window", target);

    expect(readNavCollapsed()).toBe(false);
    const events: boolean[] = [];
    const stop = subscribeNavCollapsed(() => events.push(readNavCollapsed()));

    saveNavCollapsed(true);
    expect(dataset.nav).toBe("collapsed");
    expect(store.get(NAV_KEY)).toBe(NAV_COLLAPSED_VALUE);
    expect(readNavCollapsed()).toBe(true);

    saveNavCollapsed(false);
    expect(dataset.nav).toBeUndefined();
    expect(store.has(NAV_KEY)).toBe(false);
    expect(events).toEqual([true, false]);

    // Speicherfehler beim Schreiben wirft nicht
    vi.stubGlobal("localStorage", {
      setItem() {
        throw new Error("quota");
      },
      removeItem() {
        throw new Error("quota");
      },
    });
    expect(() => saveNavCollapsed(true)).not.toThrow();
    stop();
  });
});

describe("uebernehmeNavZustand (nach einer Navigation im Browser)", () => {
  it("übernimmt eingeklappt aus dem Speicher und klappt wieder aus", () => {
    const wurzel = { dataset: {} as DOMStringMap };
    expect(uebernehmeNavZustand({ getItem: () => NAV_COLLAPSED_VALUE }, wurzel)).toBe(true);
    expect(wurzel.dataset.nav).toBe("collapsed");
    expect(uebernehmeNavZustand({ getItem: () => NAV_COLLAPSED_VALUE }, wurzel)).toBe(false);
    expect(uebernehmeNavZustand({ getItem: () => null }, wurzel)).toBe(true);
    expect(wurzel.dataset.nav).toBeUndefined();
  });

  it("bleibt ausgeklappt, wenn der Speicher gesperrt ist", () => {
    const wurzel = { dataset: {} as DOMStringMap };
    const gesperrt = {
      getItem: () => {
        throw new Error("denied");
      },
    };
    expect(uebernehmeNavZustand(gesperrt, wurzel)).toBe(false);
    expect(wurzel.dataset.nav).toBeUndefined();
  });
});

const ID = "0b9f6c1e-3a52-4c1d-9d57-6f2d1f0a7b11";

describe("Leiste auf Anfrage-Seiten", () => {
  it("erkennt Anfrage-Seiten und alles darunter, nicht /anfragen/neu", () => {
    expect(istAnfrageSeite(`/anfragen/${ID}`)).toBe(true);
    expect(istAnfrageSeite(`/anfragen/${ID}/angebot`)).toBe(true);
    expect(istAnfrageSeite(`/anfragen/${ID}/kunde/objekt`)).toBe(true);
    for (const pfad of ["/", "/anfragen", "/anfragen/", "/anfragen/neu", "/anfragen/neu/x", "/anfragen/abc", `/x/anfragen/${ID}`, `/anfragen/${ID}x`]) {
      expect(istAnfrageSeite(pfad), pfad).toBe(false);
    }
  });

  it("navEingeklapptFuer: Anfrage klappt ein, vorübergehende Wahl gilt dort, sonst die Vorliebe", () => {
    expect(navEingeklapptFuer(`/anfragen/${ID}`, false, null)).toBe(true);
    expect(navEingeklapptFuer(`/anfragen/${ID}`, true, null)).toBe(true);
    expect(navEingeklapptFuer(`/anfragen/${ID}/angebot`, true, false)).toBe(false);
    expect(navEingeklapptFuer("/", false, null)).toBe(false);
    expect(navEingeklapptFuer("/", true, null)).toBe(true);
    expect(navEingeklapptFuer("/anfragen/neu", false, null)).toBe(false);
    expect(navEingeklapptFuer("/", false, true)).toBe(false);
  });

  it("NAV_SCRIPT setzt data-nav auf Anfrage-Seiten schon beim ersten Zeichnen, sonst nur nach Vorliebe", () => {
    expect(run(null, `/anfragen/${ID}`)).toBe("collapsed");
    expect(run(null, `/anfragen/${ID}/angebot`)).toBe("collapsed");
    expect(run(null, "/anfragen/neu")).toBeUndefined();
    expect(run(null, "/")).toBeUndefined();
    expect(run(NAV_COLLAPSED_VALUE, "/")).toBe("collapsed");
  });

  it("NAV_SCRIPT läuft pro Dokument nur einmal (der Router führt Head-Skripte bei jeder Navigation erneut aus)", () => {
    const dataset: Record<string, string> = {};
    const speicher = { getItem: () => null };
    const ausfuehren = (pathname: string) =>
      new Function("document", "localStorage", "location", NAV_SCRIPT)({ documentElement: { dataset } }, speicher, { pathname });
    ausfuehren("/");
    expect(dataset.nav).toBeUndefined();
    ausfuehren(`/anfragen/${ID}`);
    expect(dataset.nav).toBeUndefined();
  });

  describe("Ablauf im Browser", () => {
    afterEach(() => {
      setzeNavPfad("/");
      vi.unstubAllGlobals();
    });

    it("klappt ein, lässt die Vorliebe unberührt, merkt sich die vorübergehende Wahl und stellt die Vorliebe wieder her", () => {
      const dataset: Record<string, string> = {};
      const store = new Map<string, string>();
      vi.stubGlobal("document", { documentElement: { dataset } });
      vi.stubGlobal("localStorage", {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
      });
      vi.stubGlobal("window", new EventTarget());

      setzeNavPfad("/");
      expect(readNavCollapsed()).toBe(false);
      setzeNavPfad(`/anfragen/${ID}`);
      expect(readNavCollapsed()).toBe(true);
      expect(store.has(NAV_KEY)).toBe(false);

      schalteNavUm(); // aufklappen, nur vorübergehend
      expect(readNavCollapsed()).toBe(false);
      expect(store.has(NAV_KEY)).toBe(false);
      setzeNavPfad(`/anfragen/${ID}/angebot`); // andere Anfrage-Seite: bleibt offen
      expect(readNavCollapsed()).toBe(false);
      uebernehmeNavZustand();
      expect(readNavCollapsed()).toBe(false);

      setzeNavPfad("/"); // verlassen: Vorliebe (ausgeklappt)
      expect(readNavCollapsed()).toBe(false);
      setzeNavPfad(`/anfragen/${ID}`); // wieder betreten: wieder eingeklappt
      expect(readNavCollapsed()).toBe(true);

      setzeNavPfad("/");
      schalteNavUm(); // außerhalb der Anfrage: gespeichert
      expect(store.get(NAV_KEY)).toBe(NAV_COLLAPSED_VALUE);
      setzeNavPfad(`/anfragen/${ID}`);
      schalteNavUm(); // aufklappen, Vorliebe bleibt eingeklappt
      expect(readNavCollapsed()).toBe(false);
      expect(store.get(NAV_KEY)).toBe(NAV_COLLAPSED_VALUE);
      setzeNavPfad("/");
      expect(readNavCollapsed()).toBe(true);
    });
  });
});
