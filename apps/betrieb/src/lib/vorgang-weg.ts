// Der Weg eines Vorgangs in acht Schritten, von der Anfrage bis zur bezahlten Rechnung. Reine Funktion über die Fakten der Seite:
// Welcher Schritt „jetzt“ dran ist, sagt der Eingang (`eingangStand`), damit Liste und Seite nie verschiedener Meinung sind.
import type { AnfrageDetail } from "../server/anfragen/detail.ts";
import { WEG_KURZ } from "./eingang-auftrag.ts";
import { standOhneWiedervorlage } from "./eingang-stand.ts";
import { terminText } from "./eingang-text.ts";
import { formatTagMonat } from "./datum.ts";
import { centZuEuro } from "./geld.ts";
import { fotosText } from "./fotoseite.ts";

export type WegSchluessel = "anfrage" | "fotos" | "angebot" | "annahme" | "termin" | "einsatz" | "rechnung" | "bezahlt";
export type WegSchritt = { schluessel: WegSchluessel; titel: string; stand: "fertig" | "jetzt" | "offen"; detail: string };

const SCHRITTE: { schluessel: WegSchluessel; titel: string }[] = [
  { schluessel: "anfrage", titel: "Anfrage" },
  { schluessel: "fotos", titel: "Fotos" },
  { schluessel: "angebot", titel: "Angebot" },
  { schluessel: "annahme", titel: "Annahme" },
  { schluessel: "termin", titel: "Termin" },
  { schluessel: "einsatz", titel: "Einsatz" },
  { schluessel: "rechnung", titel: "Rechnung" },
  { schluessel: "bezahlt", titel: "Bezahlt" },
];
const stelle = (k: WegSchluessel) => SCHRITTE.findIndex((s) => s.schluessel === k);
/** Wohin die Seite im Eingang führt (`schritt.ziel`) und welcher Schritt des Wegs das ist */
const ZIEL: Record<string, WegSchluessel> = {
  anfrage: "anfrage",
  "foto-link": "fotos",
  besichtigung: "fotos",
  angebot: "angebot",
  plantafel: "termin",
  // Versand, Annahme und Bestätigung stehen auf „Angebot in Haben“; Widerruf und Termine des Auftrags im Reiter Termine
  versand: "annahme",
  termine: "termin",
};

const LINK_TEXT = { offen: "Link verschickt", abgelaufen: "Link abgelaufen", gesperrt: "Link gesperrt" } as const;

/** Sind die Fotos geklärt: Der Kunde hat abgeschickt, der Inhaber hat welche, oder die Besichtigung steht */
function fotosFertig(f: AnfrageDetail): boolean {
  const e = f.eingang;
  return e.link.stand === "erledigt" || e.fotos.inhaber > 0 || (e.status === "besichtigung" && e.besichtigung !== null);
}

/** Der erste Schritt, der noch nicht erledigt ist, allein nach den Fakten; null, wenn ein Auftrag storniert ist */
function ersterOffener(f: AnfrageDetail): WegSchluessel | null {
  const { auftrag, angebot, versand } = f.eingang;
  if (auftrag) {
    if (auftrag.status === "storniert") return null;
    return { offen: "termin", eingeplant: "einsatz", erledigt: "rechnung" }[auftrag.status] as WegSchluessel;
  }
  // Angenommen, der Lauf legt den Auftrag gleich an
  if (versand?.annahme) return "termin";
  if (angebot?.status === "festgeschrieben") return "annahme";
  if (angebot || fotosFertig(f)) return "angebot";
  return "fotos";
}

/**
 * Der Schritt „jetzt“: wohin der Eingang führt, sonst der erste offene; null, wenn nichts mehr zu tun ist oder abgesagt wurde. Eine
 * fällige Wiedervorlage führt im Eingang auf die Anfrage selbst; der Weg übergeht sie und zeigt, wo die Arbeit steht.
 */
function aktuell(f: AnfrageDetail, zeit: Date): WegSchluessel | null {
  const stand = standOhneWiedervorlage(f.eingang, zeit);
  // Ein stornierter Auftrag hat keinen nächsten Schritt mehr, auch wenn Haben die Absage noch nicht angenommen hat
  if (stand.gruppe === "archiv" || f.eingang.auftrag?.status === "storniert") return null;
  const schritt = stand.schritt;
  if (schritt?.art !== "seite") return ersterOffener(f);
  // „Angebot öffnen“ gehört zu einem festgeschriebenen Angebot: Es wartet auf die Annahme
  if (schritt.ziel === "angebot" && f.eingang.angebot?.status === "festgeschrieben") return "annahme";
  return ZIEL[schritt.ziel] ?? ersterOffener(f);
}

/** Wie die Fotos geklärt sind; ist der Schritt übersprungen (Angebot ohne Fotos), sagt er das, statt still abgehakt zu sein */
function fotosDetail(f: AnfrageDetail, stand: WegSchritt["stand"]): string {
  const e = f.eingang;
  if (e.fotos.alle > 0 && fotosFertig(f)) return `${fotosText(e.fotos.alle)}${e.fotos.zuletzt ? `, ${formatTagMonat(e.fotos.zuletzt)}` : ""}`;
  if (e.besichtigung && fotosFertig(f)) return `Besichtigung am ${formatTagMonat(e.besichtigung.datum)}`;
  if (stand === "fertig" && e.fotos.alle === 0) return "ohne Fotos";
  return stand === "jetzt" && e.link.stand in LINK_TEXT ? LINK_TEXT[e.link.stand as keyof typeof LINK_TEXT] : "";
}

function angebotDetail(f: AnfrageDetail, fertig: boolean, jetzt: boolean): string {
  const a = f.eingang.angebot;
  if (fertig && a?.status === "festgeschrieben") {
    // Nach der Annahme die angenommene Summe (mit den gewählten Optionen)
    const cent = f.angebot?.angenommenCent ?? f.angebot?.summeCent ?? a.bruttoCent;
    return [cent != null && `${centZuEuro(cent)} €`, formatTagMonat(a.festgeschriebenAm ?? a.geaendertAm)].filter(Boolean).join(", ");
  }
  if (a?.status === "entwurf") return "in Arbeit";
  return jetzt ? "kalkulieren" : "";
}

/** Annahme: angenommen (Tag, Weg), sonst verschickt oder gescheitert */
function annahmeDetail(f: AnfrageDetail): string {
  const v = f.eingang.versand;
  if (!v) return "";
  if (v.annahme) return `angenommen am ${formatTagMonat(v.annahme.am)}, ${WEG_KURZ[v.annahme.weg]}`;
  return v.gescheitert ? "Versand gescheitert" : `verschickt am ${formatTagMonat(v.verschicktAm)}`;
}

/** Termin: storniert, sonst der Termin der Plantafel */
function terminDetail(f: AnfrageDetail): string {
  const t = f.eingang.auftrag;
  if (t?.storno) return `storniert am ${formatTagMonat(t.storno.am)}`;
  return t?.termin && t.status !== "storniert" ? terminText(t.termin) : "";
}

const DETAIL: Partial<Record<WegSchluessel, (f: AnfrageDetail) => string>> = {
  anfrage: (f) => formatTagMonat(f.erstelltAm),
  annahme: annahmeDetail,
  termin: terminDetail,
};

/** Immer acht Schritte in dieser Reihenfolge; genau einer ist „jetzt“, außer die Anfrage ist abgesagt oder erledigt (dann keiner) */
export function vorgangWeg(f: AnfrageDetail, zeit: Date): WegSchritt[] {
  const jetzt = aktuell(f, zeit);
  // Ohne „jetzt“ (abgesagt, erledigt) gilt als fertig, was vor dem ersten offenen Schritt liegt
  const grenze = stelle(jetzt ?? ersterOffener(f) ?? "termin");
  const abgeschlossen = f.eingang.status === "erledigt";
  return SCHRITTE.map(({ schluessel, titel }, i) => {
    const stand = schluessel === jetzt ? "jetzt" : i < grenze || (abgeschlossen && i <= stelle("einsatz")) ? "fertig" : "offen";
    const detail =
      schluessel === "fotos"
        ? fotosDetail(f, stand)
        : schluessel === "angebot"
          ? angebotDetail(f, stand === "fertig", stand === "jetzt")
          : (DETAIL[schluessel]?.(f) ?? "");
    return { schluessel, titel, stand, detail };
  });
}
