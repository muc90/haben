// Zustand der Annahmeseite: Terminwahl mit Haken (useTerminwahl), dazu Auswahl, Name, Fehler und das Senden. Die Regeln selbst
// stehen in lib/annahme*.ts.
import { useCallback, useRef, useState } from "react";
import { type AngebotSeitenStand, auftragNeu, NAME_FEHLT, type Termin } from "../../lib/annahme.ts";
import { annahmeSenden, standHolen } from "../../lib/annahme-api.ts";
import { terminKurz, terminText } from "../../lib/annahme-anzeige.ts";
import { gesperrtAngetippt, hakenGeaendert, type Wahl } from "../../lib/annahme-wahl.ts";
import type { UnterschriftGriff } from "./Unterschrift.tsx";

export type Fehler = { termin?: string; sign?: string; name?: string; senden?: string };
type FehlerSetzen = (f: Partial<Fehler>) => void;

const zeigen = (el: Element | null | undefined) => el?.scrollIntoView({ behavior: "smooth", block: "center" });

/** Termine, Haken „Sofort beginnen“, gemerkter gesperrter Termin und die Meldung „gerade vergeben“ */
function useTerminwahl(stand: AngebotSeitenStand, setze: FehlerSetzen) {
  const [sofort, setSofort] = useState(false);
  const [wahl, setWahl] = useState<Wahl>({ termin: null, gemerkt: null });
  const [termine, setTermine] = useState<Termin[]>(stand.termine);
  const [vergeben, setVergeben] = useState<string | null>(null);
  const [zeigSofort, setZeigSofort] = useState(false);
  const sofortKasten = useRef<HTMLLabelElement>(null);
  const regeln = { art: stand.art, fruehester: stand.fruehester };

  const haken = (an: boolean) => {
    const neu = hakenGeaendert(wahl, an, regeln);
    setSofort(an);
    setWahl({ termin: neu.termin, gemerkt: neu.gemerkt });
    setze({ termin: neu.meldung ?? undefined });
  };
  const waehlen = (t: Termin) => {
    setWahl({ termin: t, gemerkt: null });
    setze({ termin: undefined });
    setVergeben(null);
  };
  const gesperrt = (t: Termin) => {
    const g = gesperrtAngetippt(t);
    setWahl((w) => ({ ...w, gemerkt: g.gemerkt }));
    setze({ termin: g.meldung });
    setZeigSofort(true);
    window.setTimeout(() => setZeigSofort(false), 900);
    sofortKasten.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };
  /** Der gewählte Termin ist weg (409): neue Liste, Auswahl leer, und die Seite sagt, welcher */
  const weg = (offen: Termin[]) => {
    const t = wahl.termin;
    setTermine(offen);
    setWahl({ termin: null, gemerkt: null });
    setVergeben(offen.length > 0 && t ? `${terminKurz(t)} ${t.block}s wurde gerade vergeben. Bitte wählen Sie einen anderen Termin.` : null);
  };
  return { sofort, wahl, termine, vergeben, zeigSofort, sofortKasten, haken, waehlen, gesperrt, weg };
}

export function useAnnahme(token: string, stand: AngebotSeitenStand) {
  const [optionen, setOptionen] = useState<number[]>([]);
  const [name, setNameRoh] = useState(stand.inhalt.name);
  const [fehler, setFehler] = useState<Fehler>({});
  const [sendet, setSendet] = useState(false);
  /** Der Stand nach der Annahme: gleich nach dem Senden aus dem Eingegebenen, nach einer verlorenen Antwort neu vom Server */
  const [angenommen, setAngenommen] = useState<AngebotSeitenStand | null>(null);
  const unterschrift = useRef<UnterschriftGriff>(null);
  const wann = useRef<HTMLElement>(null);
  const nameFeld = useRef<HTMLInputElement>(null);
  const setze = useCallback((f: Partial<Fehler>) => setFehler((alt) => ({ ...alt, ...f })), []);
  const t = useTerminwahl(stand, setze);

  const option = (nr: number, an: boolean) => setOptionen((alt) => (an ? [...alt.filter((x) => x !== nr), nr] : alt.filter((x) => x !== nr)));
  const setName = (wert: string) => {
    setNameRoh(wert);
    setze({ name: undefined });
  };
  const gezeichnet = useCallback((ja: boolean) => ja && setze({ sign: undefined }), [setze]);

  /** Was fehlt, nennt die Seite und springt dorthin, statt den Knopf zu sperren */
  function fehlt(): boolean {
    const neu: Fehler = {
      termin: !stand.termineSpaeter && !t.wahl.termin ? "Bitte wählen Sie einen Termin." : undefined,
      sign: unterschrift.current?.leer() !== false ? "Bitte unterschreiben Sie hier." : undefined,
      name: name.trim() ? undefined : NAME_FEHLT,
    };
    setFehler(neu);
    if (neu.termin) zeigen(wann.current);
    else if (neu.sign) unterschrift.current?.zeigen();
    else if (neu.name) {
      zeigen(nameFeld.current);
      nameFeld.current?.focus({ preventScroll: true });
    }
    return Boolean(neu.termin || neu.sign || neu.name);
  }

  async function senden() {
    if (sendet || fehlt()) return;
    const bild = unterschrift.current?.dataUrl() ?? null;
    if (!bild) {
      setze({ sign: "Die Unterschrift ist zu groß geworden. Bitte unterschreiben Sie noch einmal." });
      return unterschrift.current?.zeigen();
    }
    setSendet(true);
    const sofortBeginnen = stand.art === "privat" ? t.sofort : null;
    const eingabe = { name: name.trim(), unterschrift: bild, sofortBeginnen, optionen: [...optionen].sort((a, b) => a - b), termin: t.wahl.termin };
    const r = await annahmeSenden(token, eingabe);
    if (r.ok) {
      const annahme = {
        name: eingabe.name,
        angenommenAm: r.angenommenAm,
        weg: "online" as const,
        sofortBeginnen,
        termin: eingabe.termin,
        optionen: eingabe.optionen,
      };
      setAngenommen({ ...stand, stand: "angenommen", annahme, auftrag: auftragNeu(stand.art, r.angenommenAm) });
      window.scrollTo({ top: 0 });
      return;
    }
    // Termin vergeben: alles Eingegebene bleibt, nur der Termin fällt weg
    if (r.status === 409 && r.termine) {
      setSendet(false);
      t.weg(r.termine);
      return zeigen(wann.current);
    }
    // Schon angenommen, etwa weil die Antwort auf den ersten Versuch verloren ging: „Ihr Auftrag“ statt eines Fehlers
    const neu = r.status === 409 ? await standHolen(token) : null;
    setSendet(false);
    if (neu?.stand === "angenommen" && neu.annahme) {
      setAngenommen(neu);
      window.scrollTo({ top: 0 });
      return;
    }
    setze({ senden: r.meldung });
  }

  const terminAnzeige = stand.termineSpaeter
    ? { text: "folgt nach der Annahme", offen: false }
    : t.wahl.termin
      ? { text: terminText(t.wahl.termin, stand.inhalt.zeiten), offen: false }
      : { text: "bitte oben wählen", offen: true };

  return {
    ...t,
    optionen,
    name,
    fehler,
    sendet,
    angenommen,
    alleWeg: !stand.termineSpaeter && t.termine.length === 0,
    terminAnzeige,
    refs: { unterschrift, wann, nameFeld, sofortKasten: t.sofortKasten },
    option,
    setName,
    gezeichnet,
    senden,
  };
}
