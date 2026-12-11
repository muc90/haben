import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { versandDateiAntwort } from "./datei-antwort.ts";
import { DATEIEN, JETZT, NUMMER, testAngebot, versandTestumgebung } from "./versand-testumgebung.ts";
import { angebotVersenden } from "./versenden.ts";

const anfrage = new Request("http://localhost/dateien/versand/x/pdf");
const angemeldet = async () => ({ userId: "u" });

describe.skipIf(!process.env.TEST_DATABASE_URL)("Dateien eines Versands", () => {
  const u = versandTestumgebung();

  async function verschickt() {
    const { angebotId } = await testAngebot(u);
    await angebotVersenden(
      u.db,
      { angebotId, kundenart: "privat", termine: [], termineSpaeter: true, wunsch: null },
      { sendMail: async () => undefined },
      JETZT,
    );
    const [v] = await u.sql`select id, pdf_datei, anlage_datei from kunde.versand where angebot_id = ${angebotId}`;
    return v as { id: string; pdf_datei: string; anlage_datei: string };
  }

  it("liefert, was der Kunde bekam: die abgelegte Datei, nicht das PDF von heute aus Haben", async () => {
    const v = await verschickt();
    const pdf = await versandDateiAntwort(anfrage, v.id, "angebot", { db: u.db, sitzung: angemeldet });
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get("Content-Disposition")).toBe(`inline; filename="Angebot-${NUMMER}.pdf"`);
    expect(Buffer.from(await pdf.arrayBuffer()).equals(await readFile(join(DATEIEN, v.pdf_datei)))).toBe(true);
    const anlage = await versandDateiAntwort(anfrage, v.id, "anlage", { db: u.db, sitzung: angemeldet });
    expect(anlage.headers.get("Content-Disposition")).toBe(`inline; filename="Anlage-${NUMMER}.pdf"`);
    expect(Buffer.from(await anlage.arrayBuffer()).equals(await readFile(join(DATEIEN, v.anlage_datei)))).toBe(true);
    expect(u.haben.aufrufe.filter((a) => a === "pdf")).toHaveLength(1);
  });

  it("ohne Sitzung 401, unbekannter Versand 404", async () => {
    const v = await verschickt();
    expect((await versandDateiAntwort(anfrage, v.id, "angebot", { db: u.db, sitzung: async () => null })).status).toBe(401);
    expect((await versandDateiAntwort(anfrage, crypto.randomUUID(), "angebot", { db: u.db, sitzung: angemeldet })).status).toBe(404);
  });
});
