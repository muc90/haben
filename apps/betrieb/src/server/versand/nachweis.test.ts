import { describe, expect, it, vi } from "vitest";
import { SOFORT_TEXT } from "../../lib/annahme.ts";
import { pngBombe, pngDataUrl, pngIccpBombe } from "../../lib/png-testdaten.ts";
import { type NachweisDaten, nachweisEingaben, nachweisPdf, unterschriftBild } from "./nachweis.ts";

/** Ein Pixel als PNG */
const PNG_1X1 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const SHA = "a3f1c2".padEnd(64, "0");

const daten = (teil: Partial<NachweisDaten> = {}): NachweisDaten => ({
  nummer: "AN-2027-0001",
  name: "Maria Huber",
  // 14:05 Uhr in Deutschland
  angenommenAm: new Date("2027-01-04T13:05:00Z"),
  weg: "online",
  ip: "203.0.113.7",
  sofortBeginnen: false,
  optionen: [{ nr: 3, text: "Dachrinne leeren", detail: null, bruttoCent: 2800, optional: true, arbeitskosten: false }],
  summeCent: 34900,
  termin: { datum: "2027-01-19", block: "vormittag" },
  pdfSha256: SHA,
  unterschrift: PNG_1X1,
  ...teil,
});

const text = (bytes: Uint8Array) => Buffer.from(bytes).toString("latin1");

describe("Nachweis der Annahme", () => {
  it("nachweisEingaben: Name, Nummer, Weg, Zeitpunkt deutsch, SHA-256, Widerrufswahl im Wortlaut der Seite, Optionen, Festpreis, Termin", () => {
    const e = nachweisEingaben(daten());
    expect(e.name).toBe("Maria Huber");
    expect(e.nummer).toBe("AN-2027-0001");
    expect(e.weg).toBe("online über den persönlichen Link");
    expect(e.angenommenAm).toBe("4. Januar 2027 um 14:05 Uhr");
    expect(e.sha256).toBe(SHA);
    expect(e.ip).toBe("203.0.113.7");
    expect(e.widerruf).toContain("Nicht verlangt");
    expect(e.widerruf).not.toContain(SOFORT_TEXT);
    expect(e.optionen).toBe("Pos. 3 Dachrinne leeren (28,00 €)");
    expect(e.festpreis).toBe("349,00 €");
    expect(e.termin).toBe("Dienstag, 19. Januar 2027, vormittags");
  });

  it("nachweisEingaben: nach Ablauf zum alten Preis angenommen und Link zu „Ihr Auftrag“ (gedruckt, ohne Mail)", () => {
    const nach = nachweisEingaben(daten({ weg: "telefon", gueltigBis: "2027-01-03", link: "https://kunde.example.org/k/a/abc" }));
    expect(nach.ablauf).toBe("Angebot gültig bis 03.01.2027 · angenommen nach Ablauf mit Zustimmung des Betriebs");
    expect(nach.link).toBe("https://kunde.example.org/k/a/abc");
    const vor = nachweisEingaben(daten({ gueltigBis: "2027-02-01" }));
    expect(vor.ablauf).toBe("");
    expect(vor.link).toBe("");
  });

  it("nachweisEingaben: Zusage von Hand nennt den Weg und dass der Betrieb sie eingetragen hat", () => {
    expect(nachweisEingaben(daten({ weg: "telefon", ip: null })).weg).toBe("Zusage am Telefon, vom Betrieb eingetragen");
    expect(nachweisEingaben(daten({ weg: "email" })).weg).toContain("per E-Mail");
    expect(nachweisEingaben(daten({ weg: "persoenlich" })).weg).toContain("persönlich");
  });

  it("nachweisEingaben: sofort verlangt mit dem bestätigten Satz; Firmenkunde ohne Zeile; ohne Termin, IP und Optionen", () => {
    expect(nachweisEingaben(daten({ sofortBeginnen: true })).widerruf).toContain(SOFORT_TEXT);
    const firma = nachweisEingaben(daten({ sofortBeginnen: null, termin: null, ip: null, optionen: [] }));
    expect(firma.widerruf).toBe("");
    expect(firma.termin).toBe("Termin folgt");
    expect(firma.ip).toBe("");
    expect(firma.optionen).toBe("keine");
  });

  it("unterschriftBild: nur PNG als Data-URL mit gültigem Kopf", () => {
    expect(unterschriftBild(PNG_1X1)?.subarray(0, 4)).toEqual(new Uint8Array([0x89, 0x50, 0x4e, 0x47]));
    expect(unterschriftBild(null)).toBeNull();
    expect(unterschriftBild("data:image/png;base64,AAAA")).toBeNull();
    expect(unterschriftBild("data:image/svg+xml;base64,PHN2Zz4=")).toBeNull();
    expect(unterschriftBild("kein bild")).toBeNull();
  });

  it("nachweisPdf: ein PDF über 5 KB mit dem Bild der Unterschrift", async () => {
    const pdf = await nachweisPdf(daten());
    expect(text(pdf.subarray(0, 4))).toBe("%PDF");
    expect(pdf.byteLength).toBeGreaterThan(5 * 1024);
    expect(text(pdf)).toMatch(/\/Subtype\s*\/Image/);
  }, 30_000);

  it("nachweisPdf: eine gespeicherte Dekompressionsbombe kommt nicht in Typst: Nachweis ohne Bild, kaum zusätzlicher Speicher", async () => {
    const bombe = await pngBombe();
    expect(unterschriftBild(bombe)).toBeNull();
    const warnung = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const vorher = process.memoryUsage().rss;
      const pdf = await nachweisPdf(daten({ unterschrift: bombe }));
      expect(process.memoryUsage().rss - vorher).toBeLessThan(300 * 1024 * 1024);
      expect(text(pdf.subarray(0, 4))).toBe("%PDF");
      expect(text(pdf)).not.toMatch(/\/Subtype\s*\/Image/);
    } finally {
      warnung.mockRestore();
    }
  }, 60_000);

  it("nachweisPdf: eine gespeicherte iCCP-Bombe (Farbprofil aus gepackten Nullen) kommt nicht in Typst", async () => {
    const bombe = pngIccpBombe();
    expect(unterschriftBild(bombe)).toBeNull();
    const warnung = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const vorher = process.memoryUsage().rss;
      const pdf = await nachweisPdf(daten({ unterschrift: bombe }));
      expect(process.memoryUsage().rss - vorher).toBeLessThan(300 * 1024 * 1024);
      expect(text(pdf)).not.toMatch(/\/Subtype\s*\/Image/);
    } finally {
      warnung.mockRestore();
    }
  }, 60_000);

  it("nachweisPdf: kaputte Unterschrift → PDF ohne Bild und eine Warnung ohne Inhalt der Unterschrift", async () => {
    const warnung = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      // Abschnitte wie erlaubt, aber die Bilddaten in IDAT sind Unsinn: die Prüfung lässt es durch, Typst kann es nicht lesen
      const echt = Buffer.from(pngDataUrl().slice("data:image/png;base64,".length), "base64");
      Buffer.from("kaputt".repeat(4)).copy(echt, 41);
      const kaputt = `data:image/png;base64,${echt.toString("base64")}`;
      for (const unterschrift of [kaputt, "data:image/png;base64,%%%"]) {
        warnung.mockClear();
        const pdf = await nachweisPdf(daten({ unterschrift }));
        expect(text(pdf.subarray(0, 4))).toBe("%PDF");
        expect(text(pdf)).not.toMatch(/\/Subtype\s*\/Image/);
        expect(warnung).toHaveBeenCalledTimes(1);
        expect(JSON.stringify(warnung.mock.calls)).not.toContain(unterschrift.slice(22, 40));
      }
    } finally {
      warnung.mockRestore();
    }
  }, 30_000);
});
