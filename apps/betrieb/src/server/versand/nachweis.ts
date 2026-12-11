// Nachweis der Annahme als PDF (eine Seite A4): nur die Fakten der Annahme, keine Zusagen zum Recht. Die Texte entstehen hier,
// die Vorlage nachweis.typ setzt sie nur; Eingaben des Kunden (Name) gehen als Daten hinein, nie als Typst-Markup.
import { createHash } from "node:crypto";
import { SOFORT_TEXT, type Termin, type VersandZeile } from "../../lib/annahme.ts";
import { datumLang } from "../../lib/annahme-anzeige.ts";
import { euroText } from "../../lib/haben-angebot.ts";
import { formatDatum } from "../../lib/datum.ts";
import { heute, wochentag } from "../../lib/plan/datum.ts";
import { pngKopfPasst } from "../../lib/unterschrift.ts";
import { zeitpunktLang } from "../mail/texte.ts";
import { pdfBauen } from "../pdf/typst.ts";
import VORLAGE from "./nachweis.typ?raw";

export type AnnahmeWeg = "online" | "telefon" | "email" | "persoenlich";

/** `optionen`: die gewählten optionalen Zeilen; `summeCent` der Festpreis mit ihnen; `unterschrift` PNG als Data-URL */
export type NachweisDaten = {
  nummer: string;
  name: string;
  angenommenAm: Date;
  weg: AnnahmeWeg;
  ip: string | null;
  /** Null bei Firmenkunden: dann keine Zeile zum Widerruf */
  sofortBeginnen: boolean | null;
  optionen: VersandZeile[];
  summeCent: number;
  termin: Termin | null;
  pdfSha256: string;
  unterschrift: string | null;
  /** Gültig bis („2027-02-01“); liegt die Annahme danach, sagt der Nachweis, dass der Betrieb zugestimmt hat */
  gueltigBis?: string;
  /** Adresse der Seite „Ihr Auftrag“ (Zusage von Hand eines Privatkunden), sonst null */
  link?: string | null;
};

/** „Angebot gültig bis … · angenommen nach Ablauf …“, wenn der Tag der Annahme (in Deutschland) nach `gueltigBis` liegt; sonst leer */
function ablaufText(d: NachweisDaten): string {
  if (!d.gueltigBis || heute(d.angenommenAm) <= d.gueltigBis) return "";
  return `Angebot gültig bis ${formatDatum(d.gueltigBis)} · angenommen nach Ablauf mit Zustimmung des Betriebs`;
}

/** Online nimmt der Kunde selbst an; die anderen Wege trägt der Betrieb ein (Zusage von Hand, ohne Unterschrift und IP) */
const WEG: Record<AnnahmeWeg, string> = {
  online: "online über den persönlichen Link",
  telefon: "Zusage am Telefon, vom Betrieb eingetragen",
  email: "Zusage per E-Mail, vom Betrieb eingetragen",
  persoenlich: "Zusage persönlich, vom Betrieb eingetragen",
};
const WOCHENTAG = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
const DATA_URL = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/;

/** „Dienstag, 19. Januar 2027, vormittags“ (ohne geschütztes Leerzeichen: Typst bricht ohnehin nur zwischen Wörtern) */
const terminText = (t: Termin) => `${WOCHENTAG[wochentag(t.datum)]}, ${datumLang(t.datum).replace(" ", " ")}, ${t.block}s`;

function widerrufText(sofort: boolean | null): string {
  if (sofort === null) return "";
  return sofort
    ? `Verlangt, mit diesem bestätigten Satz: „${SOFORT_TEXT}“`
    : "Nicht verlangt: Die Arbeiten beginnen frühestens nach Ablauf der Widerrufsfrist von 14 Tagen.";
}

/** Die Texte des Nachweises, fertig formatiert; leer, wo eine Zeile entfällt (IP, Widerruf beim Firmenkunden) */
export function nachweisEingaben(d: NachweisDaten): Record<string, string> {
  return {
    nummer: d.nummer,
    name: d.name,
    angenommenAm: zeitpunktLang(d.angenommenAm),
    weg: WEG[d.weg],
    ip: d.ip ?? "",
    widerruf: widerrufText(d.sofortBeginnen),
    optionen: d.optionen.length ? d.optionen.map((z) => `Pos. ${z.nr} ${z.text} (${euroText(z.bruttoCent)})`).join("; ") : "keine",
    festpreis: euroText(d.summeCent),
    termin: d.termin ? terminText(d.termin) : "Termin folgt",
    sha256: d.pdfSha256,
    ablauf: ablaufText(d),
    link: d.link ?? "",
  };
}

/**
 * Bytes der Unterschrift, wenn sie ein PNG als Data-URL ist und ihr Kopf passt (`pngKopfPasst`: höchstens 2000 × 1000 Pixel, RGBA mit
 * 8 Bit); sonst null. Prüft auch gespeicherte Zeilen, bevor Bytes an Typst gehen: eine Dekompressionsbombe sprengte sonst den Speicher.
 */
export function unterschriftBild(dataUrl: string | null): Uint8Array | null {
  const treffer = dataUrl ? DATA_URL.exec(dataUrl) : null;
  if (!treffer?.[1]) return null;
  const bytes = new Uint8Array(Buffer.from(treffer[1], "base64"));
  return pngKopfPasst(bytes) ? bytes : null;
}

/** Bild als Datei für Typst: Der Name hängt vom Inhalt ab (Typst merkt sich gelesene Dateien) */
const bildName = (bytes: Uint8Array) => `unterschrift-${createHash("sha256").update(bytes).digest("hex").slice(0, 16)}.png`;

/**
 * Der Nachweis als PDF. Eine Unterschrift, die kein lesbares PNG ist, darf den Nachweis nicht verhindern: Dann entsteht er ohne
 * Bild, mit einer Warnung im Protokoll (ohne den Inhalt der Unterschrift).
 */
export async function nachweisPdf(d: NachweisDaten): Promise<Uint8Array> {
  const zeilen = nachweisEingaben(d);
  const ohneBild = () => pdfBauen(VORLAGE, { ...zeilen, unterschrift: null });
  if (!d.unterschrift) return ohneBild();
  const bild = unterschriftBild(d.unterschrift);
  if (!bild) {
    console.warn("Nachweis: Unterschrift ist kein passendes PNG, Nachweis ohne Bild", { laenge: d.unterschrift.length });
    return ohneBild();
  }
  const name = bildName(bild);
  try {
    return await pdfBauen(VORLAGE, { ...zeilen, unterschrift: `/${name}` }, { [name]: bild });
  } catch {
    console.warn("Nachweis: Unterschrift nicht lesbar, Nachweis ohne Bild", { laenge: d.unterschrift.length });
    return ohneBild();
  }
}
