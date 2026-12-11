// Zustand von „Ihr Auftrag“: der Stand (nach jeder Meldung neu vom Server), welcher Dialog offen ist, Senden und Fehler. Die Regeln
// stehen in lib/annahme.ts, die Aufrufe in lib/annahme-api.ts.
import { useState } from "react";
import { type AngebotSeitenStand, type AuftragKunde, auftragNeu, type MeldungEingabe, nachMeldung, type Termin } from "../../lib/annahme.ts";
import { meldungSchicken, standHolen, terminSchicken } from "../../lib/annahme-api.ts";
import { terminKurz } from "../../lib/annahme-anzeige.ts";

export type Dialog = "passt" | "keiner" | "widerruf" | "frueher" | null;

export function useAuftrag(token: string, start: AngebotSeitenStand) {
  const [stand, setStand] = useState(start);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [sendet, setSendet] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const [vergeben, setVergeben] = useState<string | null>(null);
  const annahme = stand.annahme;
  const auftrag: AuftragKunde = stand.auftrag ?? auftragNeu(stand.art, annahme?.angenommenAm ?? new Date().toISOString());

  const oeffnen = (d: Dialog) => {
    setFehler(null);
    setDialog(d);
  };

  /** Neu vom Server; geht das nicht, `lokal` auf den bisherigen Stand */
  async function neuLaden(lokal: (a: AuftragKunde) => AuftragKunde) {
    const neu = await standHolen(token);
    if (neu?.auftrag) setStand(neu);
    else setStand((alt) => ({ ...alt, auftrag: lokal(alt.auftrag ?? auftrag) }));
  }

  async function melden(e: MeldungEingabe) {
    if (sendet) return;
    setSendet(true);
    setFehler(null);
    const r = await meldungSchicken(token, e);
    if (r.ok) {
      // Der Eingang laut Server, nie die Uhr des Browsers
      const am = r.erstelltAm;
      await neuLaden((a) => nachMeldung(a, e.art, am));
      setDialog(null);
    } else setFehler(r.meldung);
    setSendet(false);
  }

  async function waehlen(t: Termin) {
    if (sendet) return;
    setSendet(true);
    setFehler(null);
    setVergeben(null);
    const r = await terminSchicken(token, t);
    if (r.ok) await neuLaden((a) => ({ ...a, gewaehlt: t, neueTermine: [] }));
    else if (r.status === 409 && r.termine) {
      const offen = r.termine;
      setStand((alt) => ({ ...alt, auftrag: { ...(alt.auftrag ?? auftrag), neueTermine: offen } }));
      setVergeben(
        offen.length > 0
          ? `${terminKurz(t)} ${t.block}s wurde gerade vergeben. Bitte wählen Sie einen anderen Termin.`
          : "Die Termine sind inzwischen alle vergeben. Ich melde mich mit weiteren bei Ihnen.",
      );
    } else setFehler(r.meldung);
    setSendet(false);
  }

  return { stand, auftrag, dialog, sendet, fehler, vergeben, oeffnen, zu: () => setDialog(null), melden, waehlen };
}

export type AuftragZustand = ReturnType<typeof useAuftrag>;
