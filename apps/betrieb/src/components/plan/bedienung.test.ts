import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ACHSE_STANDARD } from "../../lib/plan/achse.ts";
import type { MenuePunkt } from "./Menue.tsx";
import { ganzerTag, kartenPunkte, markierPunkte, mittagPunkte, tagPunkte } from "./menue-punkte.ts";
import { EINTRAEGE, stand } from "./plan-teststand.ts";
import { BedienKontext, type Bedienung, type Vorschau } from "./use-bedienung.ts";
import { Zeitachse } from "./Zeitachse.tsx";

vi.mock("../../server/functions/plan.ts", () => ({}));
// Base UI nutzt im Test echtes React, die Seite rendert mit TanStack Redact (im Vite-Build ist React überall Redact).
// Für das Markup reicht ein geschlossenes Menü: der Auslöser als Knopf, der Inhalt erst beim Öffnen.
vi.mock("@base-ui/react/menu", async () => {
  const { createElement: h } = await import("react");
  const durch = (p: { children?: unknown }) => p.children ?? null;
  const zu = () => null;
  const Trigger = ({ children, ...rest }: { children?: unknown }) => h("button", { type: "button", "aria-haspopup": "menu", ...rest }, children as never);
  return { Menu: { Root: durch, Trigger, Portal: zu, Positioner: zu, Popup: zu } };
});

/** Bedienung ohne Server: zählt nur, was aufgerufen würde */
function bedienung(o: { vorschau?: Vorschau | null; bereich?: Bedienung["bereich"] } = {}) {
  const s = stand();
  const B = {
    plan: { stand: s, gezogen: null, ausfuehren: vi.fn(async () => true), schritt: vi.fn(), gewaehlt: null, busy: false, meldung: null },
    stand: s,
    achse: ACHSE_STANDARD,
    vorschau: o.vorschau ?? null,
    ziehen: { start: vi.fn(), ende: vi.fn(), ueberTag: vi.fn(), ablegenTag: vi.fn(), ueberLinks: vi.fn(), ablegenLinks: vi.fn(), verlassen: vi.fn() },
    dialog: null,
    setDialog: vi.fn(),
    loeschen: vi.fn(),
    markierStart: vi.fn(),
    bereich: o.bereich ?? null,
    markierAnker: null,
    markierungZu: vi.fn(),
  };
  return B as unknown as Bedienung;
}

function tafel(B: Bedienung) {
  const s = B.stand;
  return renderToStaticMarkup(
    createElement(
      BedienKontext.Provider,
      { value: B },
      createElement(Zeitachse, {
        stand: s,
        heute: "2026-12-14",
        hinweise: new Map(),
        eintragVon: new Map(s.eintraege.map((e) => [e.id, e])),
        bedienung: { gewaehlt: null, schritt: () => {} },
      }),
    ),
  );
}

const texte = (p: MenuePunkt[]) => p.flatMap((x) => (x.art === "punkt" ? [`${String(x.text)}${x.aus ? " (aus)" : ""}${x.gefahr ? " (rot)" : ""}`] : []));

describe("Woche mit Bedienung", () => {
  const html = tafel(bedienung());

  it("Einsatz und Besichtigung sind ziehbar und haben ⋯; Fahrten nicht", () => {
    expect(html.match(/<li class="karte (einsatz|besichtigung)[^"]*"[^>]*draggable="true"/g)).toHaveLength(3);
    expect(html).toContain('aria-label="Aktionen für Hofer, Hausham"');
    expect(html).not.toMatch(/class="fahrt-karte[^>]*draggable/);
  });

  it("Mittagspause und Tageskopf haben ⋯, freie Kästchen sind Knöpfe, Spalten kennen ihr Datum", () => {
    expect(html).toContain('aria-label="Aktionen für die Mittagspause am Montag, 14. Dezember"');
    expect(html).toContain('aria-label="Aktionen für Montag, 14. Dezember"');
    expect(html).toMatch(/<button type="button" class="frei"/);
    expect(html).toContain('data-datum="2026-12-15"');
  });

  it("zeigt beim Ziehen die Ablagestelle und tönt den Block", () => {
    const mit = tafel(bedienung({ vorschau: { art: "tag", datum: "2026-12-14", block: "vormittag", linieMinute: 590 } }));
    // 590 Min. = 9:50 → (590 − 420) × 1,2 = 204 px, Linie 2 px darüber
    expect(mit).toContain('class="ablage-linie" style="top:202px;"');
    expect(mit.match(/class="fenster drop-hier"/g)).toHaveLength(1);
  });

  it("zeigt den markierten Bereich in jeder Spalte", () => {
    const b = { tage: ["2026-12-15", "2026-12-16"], startMinuten: 540, endeMinuten: 600, block: "vormittag" as const, einTag: false };
    const mit = tafel(bedienung({ bereich: b }));
    expect(mit.match(/class="markierung" style="top:144px;height:72px;"/g)).toHaveLength(2);
  });
});

describe("Menüs", () => {
  const B = bedienung();
  const [hofer, rieder] = EINTRAEGE;

  it("⋯ am Einsatz: Verschieben, Reihenfolge (am Rand aus), Zurück, ganzer Tag, teilen, Dauer, Details – kein Löschen", () => {
    if (!hofer) throw new Error("Testdaten");
    expect(texte(kartenPunkte(B, hofer))).toEqual([
      "Verschieben nach …",
      "Nach oben (aus)",
      "Nach unten",
      "Zurück zu „Noch einzuplanen“",
      "Über den ganzen Tag",
      "Einsatz teilen …",
      "Dauer ändern …",
      "Details",
    ]);
    if (!rieder) throw new Error("Testdaten");
    expect(texte(kartenPunkte(B, rieder))).toContain("Nach unten (aus)");
    expect(texte(kartenPunkte(B, rieder))).toContain("Zurück zu „Besichtigung nötig“");
  });

  it("⋯ an Blockiert mit Uhrzeit: früher/später und Löschen in Rot", () => {
    const e = { ...(hofer as NonNullable<typeof hofer>), id: "b1", art: "blockiert" as const, startMinuten: 600, dauerMinuten: 45, titel: "Arzt" };
    expect(texte(kartenPunkte(B, e))).toEqual(["15 Min. früher", "15 Min. später", "Dauer ändern …", "Details", "Löschen (rot)"]);
  });

  it("⋯ an der Mittagspause: verschieben, Dauer zur Wahl, ersetzen (nur mit offenen Aufträgen), löschen", () => {
    const p = mittagPunkte(B, "2026-12-14", { art: "mittagspause", eintragId: "mittag", start: 720, ende: 780, block: null }, "mittag:2026-12-14");
    expect(texte(p)).toEqual(["15 Min. früher", "15 Min. später", "Durch Termin ersetzen … (aus)", "Details", "Löschen (rot)"]);
    const dauer = p.find((x) => x.art === "wahl");
    expect(dauer?.art === "wahl" && [dauer.wert, dauer.optionen.map((o) => o.wert)]).toEqual(["60", ["30", "45", "60", "90"]]);
  });

  it("⋯ im Tageskopf: offener Tag mit Blöcken für Kunden, gesperrter Tag nur Abwesenheit entfernen", () => {
    const mo = B.stand.tage[0];
    const don = B.stand.tage[3];
    if (!mo || !don) throw new Error("Testdaten");
    expect(texte(tagPunkte(B, mo))).toEqual(["Tag fällt aus (Regen) …", "Ganzen Tag blockieren …", "Abwesenheit eintragen …"]);
    expect(tagPunkte(B, mo).filter((x) => x.art === "wahl")).toHaveLength(2);
    expect(texte(tagPunkte(B, don))).toEqual(["Tag fällt aus (Regen) … (aus)", "Ganzen Tag blockieren … (aus)", "Urlaub entfernen (Do 17.12. bis Do 17.12.)"]);
    expect(tagPunkte(B, don).some((x) => x.art === "wahl")).toBe(false);
  });

  it("nach dem Markieren: „Tag fällt aus“ nur für einen Tag", () => {
    const mehr = { tage: ["2026-12-15", "2026-12-16"], startMinuten: 540, endeMinuten: 600, block: "vormittag" as const, einTag: false };
    expect(texte(markierPunkte(B, mehr))).toEqual(["Blockiert eintragen …", "Abwesenheit eintragen …", "Tag fällt aus (Regen) … (aus)"]);
    expect(texte(markierPunkte(B, ganzerTag(B, "2026-12-15")))).toContain("Tag fällt aus (Regen) …");
  });
});
