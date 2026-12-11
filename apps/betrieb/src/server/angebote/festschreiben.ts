import { and, asc, eq, isNull } from "drizzle-orm";
import type { Db } from "../db/index.ts";
import { angebot, angebotBereich, angebotPosition, angebotZeile, annahme, kalkulation, versand } from "../db/schema.ts";
import { EingabeFehler, pruefe } from "../einstellungen/schema.ts";
import { type HabenAngebot, habenClient } from "../haben/client.ts";
import { uuid } from "./eingabe.ts";
import { entwurfInHaben } from "./entwurf.ts";
import { habenFehlerText } from "./kunde.ts";
import { gruppenEinfrieren } from "./reihenfolge.ts";

const RECHT = "API: Angebote festschreiben";
const angebotsId = uuid("Die Angebots-ID ist ungültig");

async function ausHaben<T>(arbeit: () => Promise<T>): Promise<T> {
  try {
    return await arbeit();
  } catch (error) {
    throw error instanceof EingabeFehler ? error : new EingabeFehler(habenFehlerText(error, RECHT));
  }
}

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const GEAENDERT = "Das Angebot wurde gerade geändert. Bitte prüfe es und schreibe es noch einmal fest.";

/**
 * Nummer, Datum (Zeitpunkt des Festschreibens laut Haben), gültig bis und Brutto aus Haben; setzt den Status. Die Zeile muss gesperrt
 * sein. Haben ist verbindlich: Der Status wird immer übernommen, auch wenn Habens Brutto nicht zur Rechnung in Betrieb passt (etwa nach
 * einer Wiederholung, wenn Betrieb inzwischen geändert wurde, oder wenn in Haben festgeschrieben wurde). Den Unterschied zeigt
 * `massgeblicheSumme` überall, wo Betrieb die Summe zeigt, als Warnung; maßgeblich ist das Brutto aus Haben. Die Gruppen (Hauptleistung
 * und Unterleistungen) werden eingefroren, damit das Angebot in Betrieb weiter so aussieht wie in Haben.
 */
async function uebernehmen(tx: Tx, angebotId: string, q: HabenAngebot): Promise<void> {
  if (!q.number) throw new EingabeFehler("Haben hat keine Angebotsnummer geliefert. Versuch es bitte noch einmal.");
  await tx
    .update(angebot)
    .set({
      status: "festgeschrieben",
      habenNummer: q.number,
      gueltigBis: q.validUntil,
      festgeschriebenAm: q.lockedAt ? new Date(q.lockedAt) : new Date(),
      habenBruttoCent: q.gross,
    })
    .where(eq(angebot.id, angebotId));
  await gruppenEinfrieren(tx, angebotId);
}

/** Schon in Haben festgeschrieben (Wiederholung nach einem Abbruch, oder in Haben selbst): übernimmt Nummer, Zeitpunkt und Brutto aus Haben, nur solange Betrieb noch Entwurf ist */
async function festgeschriebenSpeichern(db: Db, angebotId: string, q: HabenAngebot): Promise<void> {
  await db.transaction(async (tx) => {
    const [a] = await tx.select({ status: angebot.status }).from(angebot).where(eq(angebot.id, angebotId)).for("update");
    if (a?.status !== "entwurf") return;
    await uebernehmen(tx, angebotId, q);
  });
}

/**
 * Schreibt das Angebot in Haben fest (vergibt die Nummer) und übernimmt Nummer, Datum und gültig bis. Zuerst bekommt Haben den
 * letzten Stand (`entwurfInHaben`), dann folgt der Fork-Endpunkt, der wiederholbar ist. Bei einem Fehler (422 mit Hinweisen, Netz) bleibt
 * der Status `entwurf`; ein neuer Klick ist sicher. Hat Haben schon festgeschrieben, Betrieb aber nicht mehr speichern können, wird
 * Nummer, Zeitpunkt (lockedAt) und Brutto ohne weiteren Aufruf übernommen; passt das Brutto nicht zu Betrieb, gilt Haben (mit Warnung).
 * Ändert sich Betrieb zwischen dem Abgleich und dem Festschreiben, bleibt es Entwurf und der Inhaber bekommt eine Meldung. Ein schon
 * festgeschriebenes Angebot bleibt, wie es ist.
 */
export async function festschreiben(db: Db, angebotId: string): Promise<void> {
  pruefe(angebotsId, angebotId);
  const [kopf] = await db.select().from(angebot).where(eq(angebot.id, angebotId));
  if (!kopf) throw new EingabeFehler("Das Angebot gibt es nicht");
  if (kopf.status === "festgeschrieben") return;
  if (kopf.status !== "entwurf") throw new EingabeFehler("Das Angebot wurde ersetzt und lässt sich nicht festschreiben");
  // Stand von Betrieb, den Haben festschreiben soll; jede Änderung (Rechner, Kunde, Einsatzort) setzt geaendert_am neu
  const stand0 = kopf.geaendertAm.getTime();
  const habenId = kopf.habenAngebotId;
  if (habenId) {
    const schon = await ausHaben(() => habenClient().angebote.lesen(habenId));
    if (schon && schon.status === "final") return festgeschriebenSpeichern(db, angebotId, schon);
  }
  const stand = await entwurfInHaben(db, angebotId);
  if (stand.status === "final") return festgeschriebenSpeichern(db, angebotId, stand);
  // Die Zeile bleibt gesperrt, bis Haben festgeschrieben hat und Betrieb gespeichert ist: Änderungen warten und werden danach abgelehnt.
  // Hat sich Betrieb seit dem Stand geändert, den Haben bekommen hat, wird nicht festgeschrieben.
  await db.transaction(async (tx) => {
    const [a] = await tx.select({ status: angebot.status, geaendertAm: angebot.geaendertAm }).from(angebot).where(eq(angebot.id, angebotId)).for("update");
    if (a?.status !== "entwurf") return;
    if (a.geaendertAm.getTime() !== stand0) throw new EingabeFehler(GEAENDERT);
    const fest = await ausHaben(() => habenClient().angebote.festschreiben(stand.id));
    await uebernehmen(tx, angebotId, fest);
  });
}

/** Fehler für die PDF-Route mit dem passenden Status */
export class PdfFehler extends EingabeFehler {
  readonly status: 404 | 409 | 502;
  constructor(meldung: string, status: 404 | 409 | 502) {
    super(meldung);
    this.status = status;
  }
}

/** Das PDF aus Haben, nur für ein festgeschriebenes Angebot; mit der Angebotsnummer für den Dateinamen */
export async function angebotPdf(db: Db, angebotId: string): Promise<{ nummer: string; bytes: Uint8Array }> {
  pruefe(angebotsId, angebotId);
  const [kopf] = await db.select().from(angebot).where(eq(angebot.id, angebotId));
  if (!kopf) throw new PdfFehler("Das Angebot gibt es nicht", 404);
  if (kopf.status === "ersetzt") throw new PdfFehler("Das Angebot wurde ersetzt. Das PDF steht in Haben.", 409);
  if (kopf.status !== "festgeschrieben") throw new PdfFehler("Das Angebot ist noch nicht festgeschrieben", 409);
  const habenId = kopf.habenAngebotId;
  if (!habenId || !kopf.habenNummer) throw new PdfFehler("Das Angebot ist noch nicht festgeschrieben", 409);
  try {
    return { nummer: kopf.habenNummer, bytes: await habenClient().angebote.pdf(habenId) };
  } catch (error) {
    throw new PdfFehler(habenFehlerText(error, "Angebote lesen"), 502);
  }
}

/**
 * Ein angenommenes Angebot wird nicht still ersetzt: erst der Storno des Auftrags. Die Zeile des Versands wird vorher gesperrt (FOR NO
 * KEY UPDATE, wie das Beenden danach): Eine Annahme, die gerade eingeht, ist dann entweder schon da oder wartet am Trigger und sieht
 * danach „ersetzt“.
 */
async function nichtAngenommen(tx: Tx, angebotId: string): Promise<void> {
  const [v] = await tx.select({ id: versand.id, beendet: versand.beendet }).from(versand).where(eq(versand.angebotId, angebotId)).for("no key update");
  if (!v || v.beendet === "storniert") return;
  const [a] = await tx.select({ id: annahme.id }).from(annahme).where(eq(annahme.versandId, v.id));
  if (a) throw new EingabeFehler("Das Angebot ist angenommen. Storniere zuerst den Auftrag.");
}

/**
 * Neuer Entwurf aus einem festgeschriebenen Angebot: Kalkulationen (mit Eingabe, Regeln und Überschreiben), Bereiche mit Positionen, Zeilen, Kilometer,
 * Anfahrtsregel, Kunde und Einsatzort werden kopiert. Das alte Angebot wird `ersetzt` und zeigt auf das neue, sein Versand ebenso
 * (der Link bleibt, damit die Seite des Kunden „ersetzt“ sagen kann). In Haben ändert sich nichts. Die alte Zeile ist gesperrt; ein zweiter Klick wartet und findet dann `ersetzt`.
 */
export async function neuesAngebotDaraus(db: Db, angebotId: string): Promise<{ angebotId: string }> {
  pruefe(angebotsId, angebotId);
  return db.transaction(async (tx) => {
    const [alt] = await tx.select().from(angebot).where(eq(angebot.id, angebotId)).for("update");
    if (!alt) throw new EingabeFehler("Das Angebot gibt es nicht");
    if (alt.status !== "festgeschrieben") throw new EingabeFehler("Nur ein festgeschriebenes Angebot lässt sich ersetzen");
    await nichtAngenommen(tx, angebotId);
    const [neu] = await tx
      .insert(angebot)
      .values({ anfrageId: alt.anfrageId, habenKontaktId: alt.habenKontaktId, objektId: alt.objektId, km: alt.km, anfahrtRegel: alt.anfahrtRegel })
      .returning({ id: angebot.id });
    if (!neu) throw new Error("Das neue Angebot wurde nicht angelegt");
    const neueIds = await bereicheKopieren(tx, angebotId, neu.id);
    const kalks = await tx.select().from(kalkulation).where(eq(kalkulation.angebotId, angebotId));
    // Ergebnis bleibt der Schnappschuss (nicht neu rechnen), zeigt aber auf die kopierten Positionen
    if (kalks.length > 0)
      await tx.insert(kalkulation).values(
        kalks.map(({ id: _id, ...k }) => ({
          ...k,
          angebotId: neu.id,
          ergebnis: ergebnisUmschreiben(k.ergebnis, neueIds),
          // Der neue Entwurf folgt den heutigen Einstellungen
          festHauptLeistungId: null,
        })),
      );
    const zeilen = await tx
      .select()
      .from(angebotZeile)
      .where(eq(angebotZeile.angebotId, angebotId))
      .orderBy(asc(angebotZeile.reihenfolge), asc(angebotZeile.id));
    if (zeilen.length > 0) await tx.insert(angebotZeile).values(zeilen.map(({ id: _id, ...z }) => ({ ...z, angebotId: neu.id })));
    await tx.update(angebot).set({ status: "ersetzt", ersetztDurch: neu.id }).where(eq(angebot.id, angebotId));
    await tx
      .update(versand)
      .set({ beendet: "ersetzt" })
      .where(and(eq(versand.angebotId, angebotId), isNull(versand.beendet)));
    return { angebotId: neu.id };
  });
}

/** Ergebnis einer Kalkulation mit den IDs der kopierten Positionen (alt → neu); unbekannte IDs bleiben */
export function ergebnisUmschreiben(ergebnis: unknown, neueIds: ReadonlyMap<string, string>): unknown {
  if (typeof ergebnis !== "object" || ergebnis === null || !("positionen" in ergebnis) || !Array.isArray(ergebnis.positionen)) return ergebnis;
  const positionen = ergebnis.positionen.map((p: unknown) =>
    typeof p === "object" && p !== null && "positionId" in p && typeof p.positionId === "string"
      ? { ...p, positionId: neueIds.get(p.positionId) ?? p.positionId }
      : p,
  );
  return { ...ergebnis, positionen };
}

/** Bereiche mit ihren Positionen in ein anderes Angebot kopieren (neue IDs); liefert alte → neue Positions-ID */
async function bereicheKopieren(tx: Tx, vonId: string, nachId: string): Promise<Map<string, string>> {
  const neueIds = new Map<string, string>();
  const bereiche = await tx.select().from(angebotBereich).where(eq(angebotBereich.angebotId, vonId));
  for (const { id, ...b } of bereiche) {
    const [neu] = await tx
      .insert(angebotBereich)
      .values({ ...b, angebotId: nachId })
      .returning({ id: angebotBereich.id });
    if (!neu) throw new Error("Der Bereich wurde nicht kopiert");
    const positionen = await tx.select().from(angebotPosition).where(eq(angebotPosition.bereichId, id));
    for (const { id: altId, ...p } of positionen) {
      const [kopie] = await tx
        .insert(angebotPosition)
        .values({ ...p, bereichId: neu.id })
        .returning({ id: angebotPosition.id });
      if (!kopie) throw new Error("Die Position wurde nicht kopiert");
      neueIds.set(altId, kopie.id);
    }
  }
  return neueIds;
}
