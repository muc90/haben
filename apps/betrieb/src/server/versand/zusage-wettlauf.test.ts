import { describe, expect, it } from "vitest";
import type { Db } from "../db/index.ts";
import { versand } from "../db/schema-versand.ts";
import { annehmen, SCHON_ANGENOMMEN } from "../kunde/angebot.ts";
import { angebotTestumgebung, UNTERSCHRIFT, versandMitLink } from "../kunde/angebot-testumgebung.ts";
import { JETZT } from "./versand-testumgebung.ts";
import { zusageEintragen } from "./zusage.ts";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Die Datenbank, deren Transaktionen vor dem ersten Ändern von `kunde.versand` auf `vor` warten (einmal): So steht die Zusage des
 * Inhabers mitten in ihrer Transaktion, während die Kundin online annimmt.
 */
function haltVorVersand(db: Db, vor: () => Promise<void>): Db {
  let gehalten = false;
  const halt = async () => {
    if (gehalten) return;
    gehalten = true;
    await vor();
  };
  const mitHalt = (tx: Tx): Tx =>
    new Proxy(tx, {
      get(ziel, name) {
        const wert = Reflect.get(ziel, name);
        if (name !== "update") return typeof wert === "function" ? wert.bind(ziel) : wert;
        return (tabelle: Parameters<Tx["update"]>[0]) => {
          if (tabelle !== versand) return ziel.update(tabelle);
          return {
            set: (werte: Record<string, unknown>) => ({
              where: async (bedingung: Parameters<ReturnType<ReturnType<Tx["update"]>["set"]>["where"]>[0]) => {
                await halt();
                return ziel.update(versand).set(werte).where(bedingung);
              },
            }),
          };
        };
      },
    });
  return new Proxy(db, {
    get(ziel, name, empfaenger) {
      if (name !== "transaction") return Reflect.get(ziel, name, empfaenger);
      return (arbeit: (tx: Tx) => Promise<unknown>) => ziel.transaction((tx) => arbeit(mitHalt(tx)));
    },
  });
}

describe.skipIf(!process.env.TEST_DATABASE_URL)("Zusage von Hand und Annahme online zugleich", { timeout: 30_000 }, () => {
  const u = angebotTestumgebung();

  /** Wartet, bis eine Sitzung auf eine Sperre wartet (höchstens 5 Sekunden) */
  async function bisJemandWartet(): Promise<void> {
    for (let i = 0; i < 100; i += 1) {
      const [z] = await u.sql<{ n: number }[]>`select count(*)::int as n from pg_locks where not granted`;
      if ((z?.n ?? 0) > 0) return;
      await new Promise((r) => setTimeout(r, 50));
    }
  }

  it("die Kundin bekommt 409 „bereits angenommen“, keine Verklemmung; die Zusage steht", async () => {
    const { versandId, token } = await versandMitLink(u, { art: "firma", termine: [], termineSpaeter: true, dateien: true });
    const [a] = await u.sql`select angebot_id from kunde.versand where id = ${versandId}`;
    let online: Promise<unknown> = Promise.resolve();
    const db = haltVorVersand(u.db, async () => {
      const eingabe = { name: "Maria Huber", unterschrift: UNTERSCHRIFT, sofortBeginnen: null, optionen: [], termin: null };
      online = annehmen(u.kunde, token, eingabe, "203.0.113.7", "2027-01-04");
      await bisJemandWartet();
    });
    const zusage = zusageEintragen(
      db,
      { angebotId: a?.angebot_id, weg: "telefon", kundenart: "firma", optionen: [], termin: null },
      { sendMail: async () => {} },
      JETZT,
    );
    await expect(zusage).resolves.toMatchObject({ bestaetigung: expect.any(String) });
    await expect(online).resolves.toEqual({ ok: false, status: 409, meldung: SCHON_ANGENOMMEN });
    expect(await u.sql`select weg from kunde.annahme where versand_id = ${versandId}`).toEqual([{ weg: "telefon" }]);
  });
});
