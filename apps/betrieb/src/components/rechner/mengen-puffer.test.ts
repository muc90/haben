import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AngebotStand } from "../../server/angebote/stand.ts";
import { rechnerAktionen } from "./aktionen.ts";
import { type Einreihen, RUHE_MS, mengenPuffer } from "./mengen-puffer.ts";
import type { RechnerStand } from "./use-rechner-stand.ts";

// Die Server Function hält nur fest, was gespeichert würde
const gesendet = vi.hoisted(() => [] as unknown[]);
vi.mock("../../server/functions/angebote.ts", () => ({
  positionAendernFn: async (x: { data: { aenderung: unknown } }) => {
    gesendet.push(x.data.aenderung);
  },
}));
vi.mock("../../server/functions/einstellungen.ts", () => ({}));

const P = { id: "p1", bereichId: "b1", leistung: "stein", art: "flaeche", mengeZehntel: 300, mass: null } as AngebotStand["positionen"][number];

/** Rechnerstand mit echtem Puffer und einer Kette, die jede Arbeit der Reihe nach ausführt (wie `useRechnerStand`) */
function aufbau() {
  let kette = Promise.resolve();
  const einreihen: Einreihen = (arbeit, nachher) => {
    const lauf = kette.then(async () => {
      const wert = await arbeit();
      nachher?.danach?.(wert);
      return true;
    });
    kette = lauf.then(() => undefined);
    return lauf;
  };
  const anzeige = { mengen: new Map() as ReadonlyMap<string, number> };
  const puffer = mengenPuffer(einreihen, (m) => {
    anzeige.mengen = m;
  });
  const r = {
    stand: { positionen: [P], bereiche: [], bausteine: [], hoehen: {} },
    mengeSetzen: puffer.setzen,
    mengeVerwerfen: puffer.verwerfen,
    ausfuehren: (arbeit: () => Promise<unknown>) => {
      puffer.alleSpeichern();
      return einreihen(arbeit);
    },
    vorab: () => {},
  } as unknown as RechnerStand;
  return { a: rechnerAktionen(r, () => {}), anzeige, kette: () => kette };
}

describe("Ausstehende Menge und getipptes Maß", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    gesendet.length = 0;
  });
  afterEach(() => vi.useRealTimers());

  it("+ und gleich danach ein Maß: am Ende gilt das Maß, die ausstehende Menge geht nicht mehr hinaus", async () => {
    const { a, anzeige, kette } = aufbau();
    a.menge(P, 400);
    expect(anzeige.mengen.get("p1")).toBe(400);
    a.mass(P, 500, "10 × 5 m");
    expect(anzeige.mengen.has("p1")).toBe(false);
    await vi.advanceTimersByTimeAsync(RUHE_MS * 2);
    await kette();
    expect(gesendet).toEqual([{ mengeZehntel: 500, mass: "10 × 5 m" }]);
  });

  it("ohne Maß speichert die ausstehende Menge nach der Ruhezeit", async () => {
    const { a, anzeige, kette } = aufbau();
    a.menge(P, 400);
    await vi.advanceTimersByTimeAsync(RUHE_MS);
    await kette();
    expect(gesendet).toEqual([{ mengeZehntel: 400 }]);
    expect(anzeige.mengen.has("p1")).toBe(false);
  });
});
