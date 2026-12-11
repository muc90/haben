// Die PDFs eines Versands, wie der Kunde sie bekam (abgelegt unter BETRIEB_DATEIEN), für den Inhaber: nicht das PDF von heute aus Haben.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { PdfFehler } from "../angebote/festschreiben.ts";
import { type PdfAbhaengigkeiten, pdfAntwort } from "../angebote/pdf-antwort.ts";
import { versand } from "../db/schema-versand.ts";
import { env } from "../env.ts";
import { VERSAND_PFAD, versandDatei } from "./ablage.ts";

/** GET-Antwort mit dem abgelegten Angebot bzw. der Anlage; nur mit Sitzung des Inhabers */
export function versandDateiAntwort(
  request: Request,
  versandId: string,
  art: "angebot" | "anlage",
  a: Pick<PdfAbhaengigkeiten, "db" | "sitzung">,
): Promise<Response> {
  return pdfAntwort(request, versandId, a, async () => {
    const [v] = await a.db
      .select({ pdf: versand.pdfDatei, anlage: versand.anlageDatei, inhalt: versand.inhalt })
      .from(versand)
      .where(eq(versand.id, versandId));
    // Der Pfad folgt aus der ID (wie versenden.ts ihn anlegt); ein anderer in der Datenbank wird nicht gelesen
    const datei = art === "angebot" ? v?.pdf : v?.anlage;
    if (!v || !datei || !VERSAND_PFAD.test(datei) || datei !== versandDatei(versandId, art)) throw new PdfFehler("Diesen Versand gibt es nicht", 404);
    try {
      const bytes = new Uint8Array(await readFile(join(env().dateien, datei)));
      return { name: v.inhalt.nummer, bytes, praefix: art === "angebot" ? "Angebot" : "Anlage" };
    } catch {
      throw new PdfFehler("Die Datei des Versands fehlt", 404);
    }
  });
}
