import { describe, expect, it } from "vitest";
import { drossel, VOLL } from "./drossel.ts";

/** Langsame Verarbeitung, die erst auf Zuruf fertig wird */
function langsam() {
  const offen: (() => void)[] = [];
  let laufend = 0;
  let hoechstens = 0;
  const arbeit = () =>
    new Promise<string>((fertig) => {
      laufend += 1;
      hoechstens = Math.max(hoechstens, laufend);
      offen.push(() => {
        laufend -= 1;
        fertig("ok");
      });
    });
  return { arbeit, offen, hoechstens: () => hoechstens };
}

const warten = () => new Promise((r) => setTimeout(r, 0));

describe("drossel", () => {
  it("lässt höchstens `gleichzeitig` Aufgaben laufen und den Rest warten", async () => {
    const d = drossel({ gleichzeitig: 2, maxWartend: 8 });
    const l = langsam();
    const alle = Array.from({ length: 5 }, () => d.ausfuehren(l.arbeit));
    await warten();
    expect(l.offen).toHaveLength(2);
    while (l.offen.length > 0) {
      l.offen.shift()?.();
      await warten();
    }
    expect(await Promise.all(alle)).toEqual(["ok", "ok", "ok", "ok", "ok"]);
    expect(l.hoechstens()).toBe(2);
  });

  it("lehnt ab, sobald mehr als maxWartend warten, und nimmt danach wieder an", async () => {
    const d = drossel({ gleichzeitig: 1, maxWartend: 2 });
    const l = langsam();
    const angenommen = [d.ausfuehren(l.arbeit), d.ausfuehren(l.arbeit), d.ausfuehren(l.arbeit)];
    expect(await d.ausfuehren(l.arbeit)).toBe(VOLL);
    await warten();
    while (l.offen.length > 0) {
      l.offen.shift()?.();
      await warten();
    }
    expect(await Promise.all(angenommen)).toEqual(["ok", "ok", "ok"]);
    const wieder = d.ausfuehren(l.arbeit);
    await warten();
    l.offen.shift()?.();
    expect(await wieder).toBe("ok");
  });

  it("gibt den Platz auch frei, wenn die Aufgabe wirft", async () => {
    const d = drossel({ gleichzeitig: 1, maxWartend: 0 });
    await expect(d.ausfuehren(async () => Promise.reject(new Error("kaputt")))).rejects.toThrow("kaputt");
    expect(await d.ausfuehren(async () => "ok")).toBe("ok");
  });
});
