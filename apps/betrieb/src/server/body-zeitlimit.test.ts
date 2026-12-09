import { describe, expect, it } from "vitest";
import { readBodyZeitlich } from "./body-limit.ts";

const anfrage = (body: ReadableStream<Uint8Array>) => new Request("http://x/upload", { method: "POST", body, duplex: "half" } as RequestInit);

/** Schickt `vorher` Stücke im Abstand von `abstandMs` und danach (wenn `endlos`) weiter, ohne Ende */
function tropfen({ abstandMs, stuecke, endlos }: { abstandMs: number; stuecke: number; endlos: boolean }) {
  let abgebrochen = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  const strom = new ReadableStream<Uint8Array>({
    start(c) {
      let n = 0;
      timer = setInterval(() => {
        if (abgebrochen) return;
        if (n < stuecke || endlos) c.enqueue(new Uint8Array(10));
        n += 1;
        if (n === stuecke && !endlos) {
          clearInterval(timer);
          c.close();
        }
      }, abstandMs);
    },
    cancel() {
      abgebrochen = true;
      clearInterval(timer);
    },
  });
  return { strom, abgebrochen: () => abgebrochen };
}

describe("readBodyZeitlich", () => {
  it("liest einen vollständigen Body", async () => {
    const t = tropfen({ abstandMs: 5, stuecke: 3, endlos: false });
    const bytes = await readBodyZeitlich(anfrage(t.strom), 1000, { stillstandMs: 200, gesamtMs: 1000 });
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect((bytes as Uint8Array).byteLength).toBe(30);
  });

  it("bricht ab, wenn zu lange kein Stück kommt, und beendet den Strom", async () => {
    // Ein Strom, der nach dem ersten Stück einfach stehen bleibt
    let abgebrochen = false;
    const steht = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new Uint8Array(10));
      },
      cancel() {
        abgebrochen = true;
      },
    });
    const start = Date.now();
    expect(await readBodyZeitlich(anfrage(steht), 1000, { stillstandMs: 50, gesamtMs: 5000 })).toBe("zeit");
    expect(Date.now() - start).toBeLessThan(1000);
    expect(abgebrochen).toBe(true);
  });

  it("bricht nach der Gesamtzeit ab, auch wenn ständig Stücke tröpfeln", async () => {
    const t = tropfen({ abstandMs: 5, stuecke: 0, endlos: true });
    const start = Date.now();
    expect(await readBodyZeitlich(anfrage(t.strom), 1_000_000, { stillstandMs: 100, gesamtMs: 120 })).toBe("zeit");
    expect(Date.now() - start).toBeLessThan(1000);
    expect(t.abgebrochen()).toBe(true);
  });

  it("meldet zu groß und bricht dabei ab", async () => {
    const t = tropfen({ abstandMs: 2, stuecke: 0, endlos: true });
    expect(await readBodyZeitlich(anfrage(t.strom), 25, { stillstandMs: 200, gesamtMs: 2000 })).toBe("zu_gross");
    expect(t.abgebrochen()).toBe(true);
  });
});
