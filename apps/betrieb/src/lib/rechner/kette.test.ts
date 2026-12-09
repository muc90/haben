import { describe, expect, it } from "vitest";
import { kette } from "./kette";

const warte = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("kette", () => {
  it("Aufträge laufen nacheinander, auch wenn einer scheitert", async () => {
    const k = kette();
    const log: string[] = [];
    const a = k.einreihen(async () => {
      await warte(20);
      log.push("a");
    });
    const b = k.einreihen(async () => {
      log.push("b");
      throw new Error("x");
    });
    const c = k.einreihen(async () => log.push("c"));
    await Promise.allSettled([a, b, c]);
    expect(log).toEqual(["a", "b", "c"]);
    await expect(b).rejects.toThrow("x");
  });

  it("leer() wartet auf alles, was bis dahin eingereiht ist, und auf das, was währenddessen dazukommt; Fehler brechen es nicht ab", async () => {
    const k = kette();
    const log: string[] = [];
    void k.einreihen(async () => {
      await warte(20);
      log.push("1");
      void k.einreihen(async () => {
        await warte(10);
        log.push("2");
      });
    });
    void k
      .einreihen(async () => {
        throw new Error("weg");
      })
      .catch(() => undefined);
    await k.leer();
    expect(log).toEqual(["1", "2"]);
    await expect(kette().leer()).resolves.toBe(true);
  });

  it("leer() meldet, ob seitdem etwas scheiterte (Fehler oder Ergebnis false); was vorher scheiterte, zählt nicht mehr", async () => {
    const k = kette();
    void k.einreihen(async () => {
      await warte(10);
      return false;
    });
    await expect(k.leer()).resolves.toBe(false);
    await expect(k.leer()).resolves.toBe(true);
    void k
      .einreihen(async () => {
        throw new Error("weg");
      })
      .catch(() => undefined);
    void k.einreihen(async () => true);
    await expect(k.leer()).resolves.toBe(false);
    void k.einreihen(async () => "ok");
    await expect(k.leer()).resolves.toBe(true);
  });
});
