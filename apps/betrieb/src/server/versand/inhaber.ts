// Mails an den Inhaber zu einer Annahme: „Angebot angenommen“ gleich nach dem Anlegen des Auftrags (unabhängig von der Bestätigung an
// den Kunden) und „Eine Annahme hängt“. Jede genau einmal: Sie tragen eine Kennung ins Mailprotokoll (lauf-stand.ts `kennung`), und
// vor dem Senden wird unter der Sperre der Annahme geprüft, ob es zu dieser Kennung schon eine erfolgreiche Zeile gibt.
import { summeMitOptionen } from "../../lib/annahme.ts";
import { adresseInnen } from "../anfragen/hintergrund.ts";
import type { Db } from "../db/index.ts";
import { annahmeInhaberBetreff, annahmeInhaberText, haengtBetreff, haengtText } from "../mail/texte.ts";
import { type MailTransport, mailSenden } from "../mail/versand.ts";
import type { Tx } from "../plan/sperre.ts";
import { kontextLaden, PRUEFSUMME_FALSCH, sofortText, terminLage, VORBEREITUNG_FEHLT } from "./bestaetigung.ts";
import { type AnnahmeStand, type InhaberMail, kennung } from "./lauf-stand.ts";

async function angenommenText(tx: Tx, s: AnnahmeStand, belegt: boolean | undefined) {
  const a = s.annahme;
  const k = await kontextLaden(tx, a);
  const termin = await terminLage(tx, a, k, belegt);
  return {
    betreff: annahmeInhaberBetreff(k.inhalt.nummer),
    text: annahmeInhaberText({
      name: a.name,
      nummer: k.inhalt.nummer,
      angenommenAm: a.angenommenAm,
      weg: a.weg,
      summeCent: summeMitOptionen(k.inhalt, a.optionen),
      optionen: k.inhalt.zeilen.filter((z) => z.optional && a.optionen.includes(z.nr)).map((z) => z.text),
      termin: termin.inhaber,
      sofort: sofortText(a, k),
      ohneAdresse: s.adresse === "",
      beendet: k.beendet,
      adresseInnen: adresseInnen(s.anfrageId),
    }),
  };
}

async function haengtMail(tx: Tx, s: AnnahmeStand, schritt: "auftrag" | "bestaetigung") {
  const k = await kontextLaden(tx, s.annahme);
  const letzter = schritt === "bestaetigung" ? s.bestaetigung.letzterGrund : null;
  const grund = letzter === PRUEFSUMME_FALSCH ? "pruefsumme" : letzter === VORBEREITUNG_FEHLT ? "vorbereitung" : null;
  return {
    betreff: haengtBetreff(k.inhalt.nummer),
    text: haengtText({ nummer: k.inhalt.nummer, name: s.annahme.name, schritt, grund, adresseInnen: adresseInnen(s.anfrageId) }),
  };
}

/**
 * Schickt die Mail `was` an den Inhaber (`an`); ob sie dran ist, hat der Aufrufer unter der Sperre entschieden (lauf-regeln.ts). Ein
 * Fehlschlag steht mit der Kennung im Protokoll und wird mit Abstand wiederholt. `belegt`: Ergebnis von Schritt 1 im selben Aufruf.
 */
export async function inhaberMailSenden(
  db: Db,
  tx: Tx,
  s: AnnahmeStand,
  m: { was: InhaberMail; an: string; belegt?: boolean },
  transport?: MailTransport,
): Promise<void> {
  const inhalt =
    m.was === "angenommen" ? await angenommenText(tx, s, m.belegt) : await haengtMail(tx, s, m.was === "haengt:auftrag" ? "auftrag" : "bestaetigung");
  await mailSenden(db, { anfrageId: s.anfrageId, art: "kunde_meldung", an: m.an, kennung: kennung(s.annahme.id, m.was), ...inhalt }, transport);
}
