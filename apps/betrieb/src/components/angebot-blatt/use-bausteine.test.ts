import { describe, expect, it, vi } from "vitest";
import type { Kachel } from "../../lib/rechner/bausteine.ts";
import type { RechnerAktionen } from "../rechner/aktionen.ts";
import type { Nachher, RechnerStand } from "../rechner/use-rechner-stand.ts";

const server = vi.hoisted(() => ({
  leistungHinzufuegenFn: vi.fn(async () => ({ kalkulationId: "k-neu", bereichId: "b-neu" })),
  bausteinEinfuegenFn: vi.fn(async () => ({ positionId: "p-neu" })),
  bereichAnlegenFn: vi.fn(async () => ({ id: "b-start" })),
}));
vi.mock("../../server/functions/angebote.ts", () => server);

const { bausteinEinsetzen } = await import("./use-bausteine.ts");

const kachel = (leistung: string, art: string): Kachel => ({
  schluessel: `${leistung}:${art}`,
  leistung: leistung as Kachel["leistung"],
  art,
  name: art,
  preisCent: 800,
  einheit: "stueck",
  favorit: false,
});

/** Fenster (EG, 1. OG) und Solar (Dach) im Angebot; Stein nicht; `extra` ändert den Stand */
function aufbau(extra: { bereiche?: object[]; kalkulationen?: object[] } = {}) {
  const stand = {
    angebot: { id: "a1" },
    bereiche: extra.bereiche ?? [
      { id: "eg", leistung: "fenster", reihenfolge: 0 },
      { id: "og", leistung: "fenster", reihenfolge: 1 },
      { id: "dach", leistung: "solar", reihenfolge: 0 },
    ],
    kalkulationen: extra.kalkulationen ?? [
      { id: "k-fenster", leistungSchluessel: "fenster", regeln: { leistung: { startArt: "geschoss" } } },
      { id: "k-solar", leistungSchluessel: "solar", regeln: { leistung: { startArt: "dach" } } },
    ],
    bausteine: [
      { gruppe: "Fensterreinigung", leistung: "fenster", leistungId: "l-fenster", startArt: "geschoss", kacheln: [] },
      { gruppe: "Solarreinigung", leistung: "solar", leistungId: "l-solar", startArt: "aussen", kacheln: [] },
      { gruppe: "Steinreinigung", leistung: "stein", leistungId: "l-stein", startArt: "aussen", kacheln: [] },
      { gruppe: "Fugen füllen", leistung: "fugen", leistungId: "l-fugen", hauptLeistungId: "l-stein", startArt: "aussen", kacheln: [] },
    ],
  };
  const laeufe: Promise<unknown>[] = [];
  const r = {
    stand,
    ausfuehren: <T>(arbeit: () => Promise<T>, nachher?: Nachher<T>) => {
      const lauf = arbeit().then((w) => nachher?.danach?.(w));
      laeufe.push(lauf);
      return lauf.then(() => true);
    },
  } as unknown as RechnerStand;
  const a = { einfuegen: vi.fn() } as unknown as RechnerAktionen & { einfuegen: ReturnType<typeof vi.fn> };
  const h = { setZiel: vi.fn(), oeffnen: vi.fn() };
  server.leistungHinzufuegenFn.mockClear();
  server.bausteinEinfuegenFn.mockClear();
  server.bereichAnlegenFn.mockClear();
  return { einsetzen: bausteinEinsetzen(r, a, h), a, h, fertig: () => Promise.all(laeufe) };
}

describe("bausteinEinsetzen", () => {
  it("angetippt mit Ziel derselben Leistung: in den Ziel-Bereich, die offene Position bleibt", () => {
    const { einsetzen, a, h } = aufbau();
    einsetzen(kachel("fenster", "normal"), "og");
    expect(a.einfuegen).toHaveBeenCalledWith(expect.objectContaining({ art: "normal" }), "og");
    expect(h.oeffnen).not.toHaveBeenCalled();
  });

  it("auf einem Bereich einer anderen Leistung abgelegt: wie Antippen in den ersten Bereich der eigenen Leistung, deren Position offen", () => {
    const { einsetzen, a, h } = aufbau();
    einsetzen(kachel("solar", "modul"), "og");
    expect(a.einfuegen).toHaveBeenCalledWith(expect.objectContaining({ leistung: "solar" }), "dach");
    expect(h.oeffnen).toHaveBeenCalledWith("k-solar", "dach");
  });

  it("Leistung nicht im Angebot: anlegen, Kachel in ihren Bereich, danach ist ihre Position offen und der Bereich Ziel", async () => {
    const { einsetzen, a, h, fertig } = aufbau();
    einsetzen(kachel("stein", "flaeche"), "eg");
    await fertig();
    expect(a.einfuegen).not.toHaveBeenCalled();
    expect(server.leistungHinzufuegenFn).toHaveBeenCalledWith({ data: { angebotId: "a1", leistungId: "l-stein" } });
    expect(server.bausteinEinfuegenFn).toHaveBeenCalledWith({ data: { angebotId: "a1", bereichId: "b-neu", baustein: { leistung: "stein", art: "flaeche" } } });
    expect(h.setZiel).toHaveBeenCalledWith("b-neu");
    expect(h.oeffnen).toHaveBeenCalledWith("k-neu", "b-neu");
  });

  it("Unterleistung ohne ihre Hauptleistung im Angebot: nur die Unterleistung kommt dazu (der Server stellt sie unter eine vorhandene Hauptleistung)", async () => {
    const { einsetzen, h, fertig } = aufbau();
    einsetzen(kachel("fugen", "fugen"), "eg");
    await fertig();
    expect(server.leistungHinzufuegenFn).toHaveBeenCalledTimes(1);
    expect(server.leistungHinzufuegenFn).toHaveBeenCalledWith({ data: { angebotId: "a1", leistungId: "l-fugen" } });
    expect(h.oeffnen).toHaveBeenCalledWith("k-neu", "b-neu");
  });

  it("Bereich ohne Kalkulation (aus früherer Arbeit): auch dann über leistungHinzufuegen, damit die Position aufgeht", async () => {
    const { einsetzen, a, h, fertig } = aufbau({
      bereiche: [
        { id: "eg", leistung: "fenster", reihenfolge: 0 },
        { id: "hof", leistung: "stein", reihenfolge: 0 },
      ],
    });
    einsetzen(kachel("stein", "flaeche"), "eg");
    await fertig();
    expect(a.einfuegen).not.toHaveBeenCalled();
    expect(server.leistungHinzufuegenFn).toHaveBeenCalledTimes(1);
    expect(h.oeffnen).toHaveBeenCalledWith("k-neu", "b-neu");
  });

  it("Leistung im Angebot, aber ohne Bereich: ihr Startbereich aus den aktuellen Einstellungen wird angelegt, die Kachel landet darin, die Position ist offen", async () => {
    // Im Schnappschuss steht noch „dach“, in den Stammdaten ist der Startbereich inzwischen der Außenbereich
    const { einsetzen, h, fertig } = aufbau({ bereiche: [{ id: "eg", leistung: "fenster", reihenfolge: 0 }] });
    einsetzen(kachel("solar", "modul"), "eg");
    await fertig();
    expect(server.bereichAnlegenFn).toHaveBeenCalledWith({ data: { angebotId: "a1", bereich: { leistungId: "l-solar", name: "Außenbereich" } } });
    expect(server.bausteinEinfuegenFn).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ bereichId: "b-start" }) }));
    expect(h.oeffnen).toHaveBeenCalledWith("k-solar", "b-start");
  });
});
