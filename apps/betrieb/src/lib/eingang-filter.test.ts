import { describe, expect, it } from "vitest";
import type { EingangZeile } from "../server/anfragen/eingang.ts";
import { type EingangStand, eingangStand } from "./eingang-stand.ts";
import { FAKTENLAGEN, fakten } from "./eingang-faktenlagen.ts";
import { gruppieren, passtZurSuche, zaehlerText } from "./eingang-filter.ts";

const stand = (gruppe: EingangStand["gruppe"], kundeWartet = false): EingangStand => ({
  kennung: "neu",
  rang: 9,
  gruppe,
  kundeWartet,
  status: { wort: "Neu", ton: "info" },
  detail: "",
  schritt: null,
  zuletzt: new Date("2026-12-08T10:00:00Z"),
  beginn: null,
});
const zeile = (z: Partial<EingangZeile>): EingangZeile => ({
  id: "1",
  name: "Maria Huber",
  ort: "Gmund",
  leistungen: ["fenster"],
  kanaele: ["website"],
  eingangAm: new Date("2026-12-08T10:00:00Z"),
  telefon: "+49 160 4471208",
  email: "M.Huber@example.de",
  gelesen: true,
  zusammenfuehrbar: true,
  stand: stand("zutun"),
  ...z,
});

describe("passtZurSuche", () => {
  const z = zeile({});

  it("lässt ohne Suche alles durch", () => {
    expect(passtZurSuche(z, "")).toBe(true);
    expect(passtZurSuche(z, "   ")).toBe(true);
  });

  it("findet Teiltext in Name, Ort und E-Mail ohne Groß- und Kleinschreibung", () => {
    expect(passtZurSuche(z, "huber")).toBe(true);
    expect(passtZurSuche(z, "GMU")).toBe(true);
    expect(passtZurSuche(z, "m.huber@exa")).toBe(true);
    expect(passtZurSuche(z, "Lechner")).toBe(false);
  });

  it("findet Leistungen über Kurz- und vollen Namen", () => {
    const solar = zeile({ leistungen: ["solar", "dachrinne"] });
    expect(passtZurSuche(solar, "solar")).toBe(true);
    expect(passtZurSuche(solar, "Dachrinnenrein")).toBe(true);
    expect(passtZurSuche(solar, "wintergarten")).toBe(false);
  });

  it("findet die Nummer, wie immer sie geschrieben ist, auch mit Leerzeichen in der Suche", () => {
    expect(passtZurSuche(z, "0160 4471208")).toBe(true);
    expect(passtZurSuche(z, "0160/447")).toBe(true);
    expect(passtZurSuche(z, "+49 160")).toBe(true);
    expect(passtZurSuche(zeile({ telefon: "0160 4471208" }), "+49 160 4471208")).toBe(true);
    expect(passtZurSuche(z, "0171 552")).toBe(false);
  });

  it("vergleicht Nummern erst ab drei Ziffern und nie ohne Telefon", () => {
    expect(passtZurSuche(z, "16")).toBe(false);
    expect(passtZurSuche(zeile({ telefon: null }), "0160")).toBe(false);
  });
});

describe("zaehlerText", () => {
  it("zählt offene und archivierte Anfragen, mit und ohne Filter", () => {
    expect(zaehlerText(18, 18, false, false)).toBe("18 Anfragen");
    expect(zaehlerText(1, 1, false, false)).toBe("1 Anfrage");
    expect(zaehlerText(2, 18, false, true)).toBe("2 von 18 Anfragen");
    expect(zaehlerText(1, 1, true, false)).toBe("1 archivierte Anfrage");
    expect(zaehlerText(3, 3, true, false)).toBe("3 archivierte Anfragen");
    expect(zaehlerText(1, 2, true, true)).toBe("1 von 2 archivierten Anfragen");
  });

  it("schweigt ohne Anfragen", () => {
    expect(zaehlerText(0, 0, false, false)).toBe("");
    expect(zaehlerText(0, 0, true, true)).toBe("");
  });
});

describe("gruppieren", () => {
  it("teilt „Zu tun“ nach „Kunde wartet“ und behält die Reihenfolge", () => {
    const zeilen = [
      zeile({ id: "a", stand: stand("zutun", true) }),
      zeile({ id: "b", stand: stand("zutun") }),
      zeile({ id: "c", stand: stand("wartet") }),
      zeile({ id: "d", stand: stand("angenommen") }),
      zeile({ id: "e", stand: stand("zutun", true) }),
      zeile({ id: "f", stand: stand("aus") }),
    ];
    const g = gruppieren(zeilen);
    const ids = (l: EingangZeile[]) => l.map((z) => z.id);
    expect(ids(g.zutun.kundeWartet)).toEqual(["a", "e"]);
    expect(ids(g.zutun.alsNaechstes)).toEqual(["b"]);
    expect(ids(g.wartet)).toEqual(["c"]);
    expect(ids(g.angenommen)).toEqual(["d"]);
  });

  it("„Zu tun“ zählt fällige Wiedervorlagen mit, künftige nicht", () => {
    const jetzt = new Date("2026-12-10T09:00:00Z");
    const linkOffen = { link: { stand: "offen" as const, gueltigBis: new Date("2026-12-20T10:00:00Z") } };
    const zeilen = [
      zeile({ id: "faellig", stand: eingangStand(fakten({ ...linkOffen, wiedervorlage: "2026-12-10" }), jetzt) }),
      zeile({ id: "ueberfaellig", stand: eingangStand(fakten({ ...linkOffen, wiedervorlage: "2026-12-01" }), jetzt) }),
      zeile({ id: "spaeter", stand: eingangStand(fakten({ ...linkOffen, wiedervorlage: "2026-12-11" }), jetzt) }),
    ];
    const g = gruppieren(zeilen);
    expect(g.zutun.alsNaechstes.map((z) => z.id)).toEqual(["faellig", "ueberfaellig"]);
    expect(g.wartet.map((z) => z.id)).toEqual(["spaeter"]);
  });

  it("„Kunde wartet auf Antwort“ hat Widerruf und Terminwünsche, „Wartet“ verschickte Angebote und Vorschläge; Storniertes fällt weg", () => {
    const jetzt = new Date("2026-12-10T09:00:00Z");
    const zeilen = FAKTENLAGEN.map((l) => zeile({ id: l.name, stand: eingangStand(l.fakten, jetzt) }));
    const g = gruppieren(zeilen);
    const ids = (l: EingangZeile[]) => l.map((z) => z.id);
    for (const name of ["Widerruf offen", "Termin passt nicht", "Neue Termine", "Termin ausgefallen", "gewählter Termin war belegt"]) {
      expect(ids(g.zutun.kundeWartet), name).toContain(name);
    }
    for (const name of ["Angebot abgelaufen", "Versand gescheitert", "angenommen ohne Adresse für die Bestätigung", "Auftrag storniert, Haben lehnt ab"]) {
      expect(ids(g.zutun.alsNaechstes), name).toContain(name);
    }
    for (const name of [
      "Angebot verschickt",
      "Angebot läuft ab",
      "angenommen, neue Vorschläge verschickt",
      "eben angenommen, der Lauf legt den Auftrag gleich an",
    ]) {
      expect(ids(g.wartet), name).toContain(name);
    }
    const alle = [...ids(g.zutun.kundeWartet), ...ids(g.zutun.alsNaechstes), ...ids(g.wartet), ...ids(g.angenommen)];
    expect(alle).not.toContain("Auftrag storniert");
    expect(alle).not.toContain("angenommen und eingeplant");
  });
});
