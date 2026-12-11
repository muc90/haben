/** Positionen des Angebots für den Reiter „Angebot“ der Anfrage und sein Stand beim Kunden: rein, ohne Server-Importe, läuft im Browser */
import { positionsNummern } from "./angebot-gruppen.ts";
import { type ZeilenStand, geordnet, hatMaterialZeile, materialZeileCent } from "./angebot-zeilen.ts";
import { euroText, zeilenBetrag } from "./haben-angebot.ts";
import { STORNO_GRUND_TEXT } from "./auftrag-stand.ts";
import { formatDatum } from "./datum.ts";
import { WEG_KURZ } from "./eingang-auftrag.ts";
import type { EingangFakten, StatusAnzeige } from "./eingang-stand.ts";

/** Was `angebotPositionen` aus dem Stand braucht; `angebotStand` liefert mehr */
export type PositionenStand = ZeilenStand;

export type AngebotPosition = {
  /** Nummer wie in Haben: gegliedert „1.1“, sonst „1“ */
  nr: string;
  /** Überschrift der Gruppe über dieser Position (Hauptleistung), sonst null */
  gruppe: string | null;
  text: string;
  /** Eigener Text unter der Position; null = keiner (der Text des Haben-Artikels steht erst in Haben) */
  detail: string | null;
  betragCent: number;
  /** Zählt nicht zur Summe */
  optional: boolean;
};

type Zeile = Omit<AngebotPosition, "nr"> & { subtotalAfter?: boolean; heading?: string };

const titelMit = (bezeichnung: string, menge: string | null) => (menge ? `${bezeichnung}, ${menge}` : bezeichnung);
const leerZuNull = (text: string | null) => (text?.trim() ? text.trim() : null);

/**
 * Dieselben Zeilen wie an Haben (`angebotZeilen`), nur ohne die Haben-Artikel: Titel aus dem Namen der Leistung und der Menge, Material
 * als eigene Zeile, Unterleistungen gegliedert unter ihrer Hauptleistung, freie Zeilen, zuletzt die Anfahrt. So stimmen Nummern und
 * Beträge mit dem Angebot in Haben überein; die Bezeichnung kann dort die des Artikels sein.
 */
export function angebotPositionen(stand: PositionenStand): AngebotPosition[] {
  const zeilen = geordnet(stand).flatMap((e): Zeile[] => {
    if (e.art === "zeile") {
      const z = e.z;
      return [
        {
          gruppe: null,
          text: z.bezeichnung,
          detail: leerZuNull(z.detail),
          betragCent: zeilenBetrag(z.mengeZehntel * 100, z.preisCent),
          optional: z.art === "optional",
        },
      ];
    }
    const k = e.k;
    const kopf = e.gruppe === "kopf";
    const material = materialZeileCent(k);
    const geteilt = hatMaterialZeile(k);
    const arbeit: Zeile = {
      gruppe: kopf ? k.leistungName : null,
      text: titelMit(kopf ? k.gruppenName : k.leistungName, k.menge),
      detail: leerZuNull(k.text),
      betragCent: geteilt ? k.wirksamCent - material : k.wirksamCent,
      optional: false,
      ...(kopf ? { heading: k.leistungName } : {}),
    };
    const teile = geteilt
      ? [arbeit, { gruppe: null, text: `Material: ${k.materialArten.join(", ")}`, detail: null, betragCent: material, optional: false }]
      : [arbeit];
    return e.gruppe === "ende" ? teile.map((t, i) => (i === teile.length - 1 ? { ...t, subtotalAfter: true } : t)) : teile;
  });
  const mitAnfahrt: Zeile[] =
    stand.anfahrt && stand.anfahrt.betragCent > 0
      ? [...zeilen, { gruppe: null, text: "Anfahrt", detail: `${stand.anfahrt.km} km`, betragCent: stand.anfahrt.betragCent, optional: false }]
      : zeilen;
  const nummern = positionsNummern(mitAnfahrt);
  return mitAnfahrt.map(({ subtotalAfter: _s, heading: _h, ...z }, i) => ({ nr: nummern[i] ?? String(i + 1), ...z }));
}

export const ABWEICHENDE_SUMME = "Die Positionen stammen aus der Kalkulation in Betrieb; verbindlich ist die Summe aus Haben.";

/**
 * Ab dem Festschreiben gilt die Summe aus Haben, die Zeilen rechnet Betrieb nach. Ergeben die Zeilen (ohne optionale) etwas anderes,
 * sagt ein leiser Satz unter der Tabelle, was gilt; sonst null.
 */
export function summenHinweis(positionen: readonly AngebotPosition[], summeCent: number, status: string): string | null {
  if (status !== "festgeschrieben") return null;
  const zeilen = positionen.filter((p) => !p.optional).reduce((s, p) => s + p.betragCent, 0);
  return zeilen === summeCent ? null : ABWEICHENDE_SUMME;
}

/** Wo das festgeschriebene Angebot beim Kunden steht: storniert, angenommen oder verschickt, als Status mit Auskunft (Tag, Weg, Grund) */
export function angebotBeimKunden(
  e: EingangFakten,
): { art: "storniert" | "angenommen" | "gescheitert" | "verschickt"; status: StatusAnzeige; detail: string; satz: string } | null {
  const s = e.auftrag?.storno;
  if (e.auftrag?.status === "storniert") {
    const detail = `am ${formatDatum(s?.am ?? e.auftrag.erstelltAm)}${s?.grund ? ` (${STORNO_GRUND_TEXT[s.grund]})` : ""}`;
    return { art: "storniert", status: { wort: "Storniert", ton: "danger" }, detail, satz: `storniert ${detail}` };
  }
  const v = e.versand;
  if (v?.annahme) {
    const detail = `am ${formatDatum(v.annahme.am)} (${WEG_KURZ[v.annahme.weg]})`;
    return { art: "angenommen", status: { wort: "Angenommen", ton: "ok" }, detail, satz: `angenommen ${detail}` };
  }
  if (!v) return null;
  const detail = `am ${formatDatum(v.verschicktAm)}`;
  if (v.gescheitert)
    return { art: "gescheitert", status: { wort: "Versand gescheitert", ton: "danger" }, detail, satz: `verschickt ${detail}, Mail kam nicht an` };
  return { art: "verschickt", status: { wort: "Verschickt", ton: "info" }, detail, satz: `verschickt ${detail}` };
}

/**
 * Die Summe für Übersicht und Reiter Angebot: nach einer Annahme mit gewählten Optionen die angenommene, sonst die des Angebots
 * (`angenommen`: die Zahl dazu, sonst null)
 */
export function summeAnzeige(a: { summeCent: number; angenommenCent?: number | null }): { text: string; angenommen: number | null } {
  const mehr = a.angenommenCent != null && a.angenommenCent !== a.summeCent ? a.angenommenCent : null;
  return mehr !== null
    ? { text: `${euroText(mehr)} inkl. USt und gewählter Optionen`, angenommen: mehr }
    : { text: `${euroText(a.summeCent)} inkl. USt`, angenommen: null };
}
