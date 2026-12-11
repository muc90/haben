// Fakten eines Vorgangs für die Tests von Weg, Nachrichten und Verlauf; nur in Tests benutzt
import type { AnfrageDetail } from "../server/anfragen/detail.ts";

export const tag = (t: string) => new Date(`${t}T10:00:00Z`);

/** Eine neue Anfrage vom 1. Dezember, gelesen, ohne Link, Fotos, Angebot und Auftrag; `teil` überschreibt */
export function vorgangFakten(teil: Partial<AnfrageDetail> = {}): AnfrageDetail {
  return {
    id: "a1",
    kanal: "website",
    status: "offen",
    name: "Maria Huber",
    email: "maria@example.org",
    telefon: null,
    strasse: null,
    plz: null,
    ort: "Hausham",
    leistungen: ["fenster"],
    wunschzeitraum: null,
    nachricht: null,
    notiz: null,
    habenKontaktId: null,
    erstelltAm: tag("2026-12-01"),
    gelesenAm: tag("2026-12-01"),
    angaben: [],
    hinweise: null,
    fotoSchritte: [],
    fotoAnzahl: 0,
    link: null,
    mails: [],
    notizen: [],
    wiedervorlageAm: null,
    eingang: {
      status: "offen",
      gelesen: true,
      erstelltAm: tag("2026-12-01"),
      link: { stand: "kein", gueltigBis: null },
      fotos: { alle: 0, inhaber: 0, zuletzt: null },
      angebot: null,
      auftrag: null,
      besichtigung: null,
      telefon: null,
      doppeltVon: null,
    },
    objekt: null,
    frueher: [],
    angebote: [],
    angebot: null,
    besichtigung: null,
    ...teil,
  };
}

/** `eingang` mit überschriebenen Fakten, die Felder der Seite (status, link, angebot …) folgen nicht automatisch */
export function mitEingang(teil: Partial<AnfrageDetail["eingang"]>, rest: Partial<AnfrageDetail> = {}): AnfrageDetail {
  const basis = vorgangFakten();
  return vorgangFakten({ status: teil.status ?? basis.status, eingang: { ...basis.eingang, ...teil }, ...rest });
}
