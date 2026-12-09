import { afterEach, describe, expect, it } from "vitest";
import { type HabenArtikel, type HabenClient, setHabenClientForTests } from "../haben/client.ts";
import { HabenApiError } from "../haben/fehler.ts";
import { rechnerTestumgebung } from "./rechner-testumgebung.ts";

const ART = "00000000-0000-4000-8000-0000000000c1";
const WEG = "00000000-0000-4000-8000-0000000000c2";

const ARTIKEL: HabenArtikel = {
  id: ART,
  number: "A-1",
  description: "Fensterreinigung",
  detail: "Innen und außen",
  unit: "Psch.",
  unitPrice: 0,
  taxRate: 1900,
  priceIncludesTax: true,
  arbeitskosten: true,
};

/** Haben mit einem Artikel; `kaputt` = nicht erreichbar */
const haben = (kaputt = false) =>
  ({
    artikel: {
      lesen: async (id: string) => {
        if (kaputt) throw new HabenApiError(0, "nicht_erreichbar", "Haben ist nicht erreichbar");
        return id === ART ? ARTIKEL : null;
      },
    },
  }) as unknown as HabenClient;

describe.skipIf(!process.env.TEST_DATABASE_URL)("vorschauArtikel", () => {
  const u = rechnerTestumgebung();
  afterEach(() => setHabenClientForTests(null));

  it("je aktiver Leistung der Artikel aus Haben; ohne Verknüpfung oder in Haben gelöscht null", async () => {
    await u.sql`update innen.leistung set haben_artikel_id = null`;
    await u.sql`update innen.leistung set haben_artikel_id = ${ART} where schluessel = 'fenster'`;
    await u.sql`update innen.leistung set haben_artikel_id = ${WEG} where schluessel = 'solar'`;
    await u.sql`update innen.leistung set aktiv = false where schluessel = 'stein'`;
    setHabenClientForTests(haben());
    const { vorschauArtikel } = await import("./vorschau-artikel.ts");
    const v = await vorschauArtikel(u.db);
    expect(v.verfuegbar).toBe(true);
    expect(v.artikel[u.fenster]).toEqual(ARTIKEL);
    expect(v.artikel[u.solar]).toBeNull();
    expect(u.stein in v.artikel).toBe(false);
  });

  it("Haben nicht erreichbar: kein Fehler, verfuegbar false, verknüpfte Artikel fehlen", async () => {
    await u.sql`update innen.leistung set haben_artikel_id = ${ART} where schluessel = 'fenster'`;
    setHabenClientForTests(haben(true));
    const { vorschauArtikel } = await import("./vorschau-artikel.ts");
    const v = await vorschauArtikel(u.db);
    expect(v.verfuegbar).toBe(false);
    expect(u.fenster in v.artikel).toBe(false);
  });
});
