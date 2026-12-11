import { and, asc, eq } from "drizzle-orm";
import { EBENEN } from "../../lib/katalog.ts";
import { einheitKurz } from "../../lib/rechner/ansicht.ts";
import { leistungsort } from "../../lib/angebot-blatt.ts";
import { PdfFehler } from "../angebote/festschreiben.ts";
import { uuid } from "../angebote/eingabe.ts";
import type { Db } from "../db/index.ts";
import { anfrage, angebot, angebotBereich, angebotPosition, leistung, leistungTyp, objekt } from "../db/schema.ts";
import { pruefe } from "../einstellungen/schema.ts";
import { pdfBauen } from "../pdf/typst.ts";
import VORLAGE from "./anlage.typ?raw";

const angebotsId = uuid("Die Angebots-ID ist ungültig");

/** Die Anlage zum Angebot: je Leistung die Bereiche mit ihren Positionen, Mengen und Maße fertig formatiert, ohne jeden Betrag */
export type AnlageDaten = {
  nummer: string | null;
  name: string;
  einsatzort: string;
  leistungen: {
    titel: string;
    gesamt: string;
    bereiche: { name: string; ebene: string | null; notiz: string | null; positionen: { text: string; menge: string; mass: string | null }[] }[];
  }[];
};

/** Menge in Zehnteln mit Einheit: „56 m²“, „2,5 Stk“ */
const mengeText = (zehntel: number, einheit: string | null) =>
  [String(zehntel / 10).replace(".", ","), einheit && einheitKurz(einheit)].filter(Boolean).join(" ");

/** Summen je Einheit in der Reihenfolge des ersten Auftretens: „56 m² · 3 Stk“ */
function gesamtText(positionen: { zehntel: number; einheit: string | null }[]): string {
  const summen = new Map<string | null, number>();
  for (const p of positionen) summen.set(p.einheit, (summen.get(p.einheit) ?? 0) + p.zehntel);
  return [...summen].map(([einheit, zehntel]) => mengeText(zehntel, einheit)).join(" · ");
}

/** Geschosskürzel („EG“), außer der Bereich heißt schon so wie die Ebene („Erdgeschoss“) */
function ebeneText(ebene: string | null, name: string): string | null {
  const e = EBENEN.find((x) => x.schluessel === ebene);
  return e && e.name !== name ? e.kurz : null;
}

type BereichSammlung = AnlageDaten["leistungen"][number]["bereiche"][number] & { id: string };
type LeistungSammlung = { id: string; titel: string; bereiche: BereichSammlung[]; einheiten: { zehntel: number; einheit: string | null }[] };

/** Nur Positionen mit Menge; Bereiche und Leistungen ohne solche Positionen fehlen. Reihenfolge wie im Rechner. */
export async function anlageDaten(db: Db, angebotId: string): Promise<AnlageDaten> {
  pruefe(angebotsId, angebotId);
  const [kopf] = await db
    .select({ nummer: angebot.habenNummer, name: anfrage.name, objekt })
    .from(angebot)
    .innerJoin(anfrage, eq(anfrage.id, angebot.anfrageId))
    .leftJoin(objekt, eq(objekt.id, angebot.objektId))
    .where(eq(angebot.id, angebotId));
  if (!kopf) throw new PdfFehler("Das Angebot gibt es nicht", 404);
  const zeilen = await db
    .select({
      leistungId: leistung.id,
      titel: leistung.name,
      bereichId: angebotBereich.id,
      bereich: angebotBereich.name,
      ebene: angebotBereich.ebene,
      notiz: angebotBereich.notiz,
      art: angebotPosition.art,
      artName: leistungTyp.name,
      einheit: leistungTyp.einheit,
      zehntel: angebotPosition.mengeZehntel,
      mass: angebotPosition.mass,
    })
    .from(angebotPosition)
    .innerJoin(angebotBereich, eq(angebotBereich.id, angebotPosition.bereichId))
    .innerJoin(leistung, eq(leistung.id, angebotPosition.leistungId))
    .leftJoin(leistungTyp, and(eq(leistungTyp.leistungId, angebotPosition.leistungId), eq(leistungTyp.schluessel, angebotPosition.art)))
    .where(eq(angebotBereich.angebotId, angebotId))
    .orderBy(asc(leistung.reihenfolge), asc(angebotBereich.reihenfolge), asc(angebotBereich.id), asc(angebotPosition.reihenfolge));
  const leistungen: LeistungSammlung[] = [];
  for (const z of zeilen) {
    if (z.zehntel <= 0) continue;
    let l = leistungen.find((x) => x.id === z.leistungId);
    if (!l) {
      l = { id: z.leistungId, titel: z.titel, bereiche: [], einheiten: [] };
      leistungen.push(l);
    }
    let b = l.bereiche.find((x) => x.id === z.bereichId);
    if (!b) {
      b = { id: z.bereichId, name: z.bereich, ebene: ebeneText(z.ebene, z.bereich), notiz: z.notiz?.trim() || null, positionen: [] };
      l.bereiche.push(b);
    }
    b.positionen.push({ text: z.artName ?? "Menge", menge: mengeText(z.zehntel, z.einheit), mass: z.mass });
    l.einheiten.push({ zehntel: z.zehntel, einheit: z.einheit });
  }
  return {
    nummer: kopf.nummer,
    name: kopf.name,
    einsatzort: leistungsort(kopf.objekt),
    leistungen: leistungen.map((l) => ({
      titel: l.titel,
      gesamt: gesamtText(l.einheiten),
      bereiche: l.bereiche.map(({ name, ebene, notiz, positionen }) => ({ name, ebene, notiz, positionen })),
    })),
  };
}

/** Die Anlage als PDF (A4); Kopf mit Angebotsnummer oder „Entwurf“, je Leistung eine Tabelle */
export async function anlagePdf(db: Db, angebotId: string): Promise<Uint8Array> {
  return (await anlageMitNummer(db, angebotId)).bytes;
}

/** Die Anlage mit der Nummer des Angebots (null im Entwurf) für den Dateinamen */
export async function anlageMitNummer(db: Db, angebotId: string): Promise<{ nummer: string | null; bytes: Uint8Array }> {
  const daten = await anlageDaten(db, angebotId);
  return { nummer: daten.nummer, bytes: await pdfBauen(VORLAGE, daten) };
}
