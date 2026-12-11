// Nachrichten eines Vorgangs: was der Kunde schickte, was der Betrieb ihm mailte und was der Inhaber im Gespräch festhielt.
// Reine Funktion über die Fakten der Seite; der Server sammelt, die Seite zeigt nur an.
import type { AnfrageDetail } from "../server/anfragen/detail.ts";
import { fotosText } from "./fotoseite.ts";

export type Nachricht = {
  id: string;
  richtung: "an_kunde" | "vom_kunden" | "notiz";
  kanal: string;
  text: string;
  /** Nebenzeile, etwa der Weg der Anfrage oder die Adresse der Mail */
  neben: string | null;
  am: Date;
  fehler: string | null;
};

const NOTIZ_KANAL: Record<string, string> = { telefon: "Telefon", persoenlich: "Persönlich", sonstiges: "Notiz" };
const ANFRAGE_WEG: Record<string, string> = { website: "Website", telefon: "Telefon" };
/** Mails an den Kunden mit ihrem Text in der Liste (nur diese erscheinen); neue_anfrage, fotos_da und kunde_meldung gehen an den Inhaber */
const MAIL_AN_KUNDE: Record<string, string> = {
  foto_link: "Link zum Hochladen der Fotos",
  angebot: "Angebot mit Link zur Annahme",
  annahme_bestaetigung: "Bestätigung der Annahme mit Nachweis",
  zusage_bestaetigung: "Bestätigung der Zusage mit Angebot",
  widerruf_eingang: "Eingangsbestätigung des Widerrufs",
  termin_neu: "Neuer Termin",
  termin_vorschlaege: "Terminvorschläge oder Bitte, neu zu wählen",
  storno: "Stornierung des Auftrags",
};

/** Kanal einer Gesprächsnotiz: „Telefon“, „Persönlich“, „Notiz“ */
export const notizKanal = (art: string) => NOTIZ_KANAL[art] ?? "Notiz";

/** Mails aus mail_versand, Eingänge des Kunden (Anfrage, Fotos abgeschickt) und Gesprächsnotizen, neueste zuerst */
export function nachrichtenListe(f: AnfrageDetail): Nachricht[] {
  const vomKunden = (id: string, text: string, neben: string | null, am: Date): Nachricht => ({
    id,
    richtung: "vom_kunden",
    kanal: "Vom Kunden",
    text,
    neben,
    am,
    fehler: null,
  });
  const liste: Nachricht[] = [vomKunden("anfrage", f.nachricht ?? "Anfrage ohne Nachricht", ANFRAGE_WEG[f.kanal] ?? f.kanal, f.erstelltAm)];
  const vomKundenAnzahl = f.eingang.fotos.alle - f.eingang.fotos.inhaber;
  if (f.link?.erledigtAm && vomKundenAnzahl > 0) {
    liste.push(vomKunden("fotos", `${fotosText(vomKundenAnzahl)} abgeschickt`, null, f.link.erledigtAm));
  }
  for (const m of f.mails.filter((x) => Object.hasOwn(MAIL_AN_KUNDE, x.art))) {
    liste.push({
      id: m.id,
      richtung: "an_kunde",
      kanal: "E-Mail an Kunde",
      text: MAIL_AN_KUNDE[m.art] ?? "",
      neben: `an ${m.an}`,
      am: m.erstelltAm,
      fehler: m.ok ? null : (m.fehler ?? "unbekannt"),
    });
  }
  for (const n of f.notizen) liste.push({ id: n.id, richtung: "notiz", kanal: notizKanal(n.art), text: n.text, neben: null, am: n.erstelltAm, fehler: null });
  return liste.sort((a, b) => b.am.getTime() - a.am.getTime());
}
