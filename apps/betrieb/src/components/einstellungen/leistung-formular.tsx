import { useRouter } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import type { HabenGrund } from "../../lib/haben-grund.ts";
import type { LeistungMitArtikel } from "../../server/einstellungen/leistungen.ts";
import { leistungSpeichernFn } from "../../server/functions/einstellungen.ts";
import type { HabenArtikel } from "../../server/haben/client.ts";
import { EuroFeld, Meldung, ZahlFeld } from "./felder.tsx";
import { PreisKarte } from "./PreisKarte.tsx";
import { EINHEIT_PLURAL } from "./zuschlag-format.ts";

export const LEISTUNG_FORM_ID = "leistung-form";

/** Unsichtbarer Zusatz im Namen des Felds, damit Screenreader die Einheit hören, die sichtbar im Feld steht */
const Zusatz = (props: { text: string }) => <span className="visually-hidden"> {props.text}</span>;

/**
 * Formular der Leistung: Karten „Preis aus Haben“ (ganze Breite) und „Grundangaben“. Gespeichert wird mit dem Knopf im Seitenkopf
 * (`form`-Attribut); das Ergebnis steht als Hinweis über den Karten. Das Formular ist `display: contents`, die Karten liegen im Raster der Seite.
 */
export function LeistungFormular(props: { leistung: LeistungMitArtikel; artikelListe: HabenArtikel[] | null; habenGrund: HabenGrund | null }) {
  const { leistung } = props;
  const router = useRouter();
  const [artikelId, setArtikelId] = useState(leistung.habenArtikelId ?? "");
  const [mindestpreis, setMindestpreis] = useState<number | null>(leistung.mindestpreisCent);
  const [minuten, setMinuten] = useState<number | null | undefined>(leistung.minutenJe10Einheiten);
  const [ruest, setRuest] = useState<number | null | undefined>(leistung.ruestzeitMinuten);
  const [erinnerung, setErinnerung] = useState<number | null | undefined>(leistung.erinnerungMonate);
  const [aktiv, setAktiv] = useState(leistung.aktiv);
  const [fehler, setFehler] = useState<string | null>(null);
  const [gespeichert, setGespeichert] = useState(false);
  const [busy, setBusy] = useState(false);

  const artikel = typeof leistung.artikel === "object" && leistung.artikel ? leistung.artikel : null;
  const artikelGrund = typeof leistung.artikel === "string" ? leistung.artikel : null;
  const gewaehlt = props.artikelListe?.find((a) => a.id === artikelId) ?? (artikel?.id === artikelId ? artikel : null);
  const nachTypen = leistung.eingabeEinheit === "typen";
  const einheit = EINHEIT_PLURAL[leistung.eingabeEinheit as keyof typeof EINHEIT_PLURAL] ?? leistung.eingabeEinheit;

  async function speichern(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setGespeichert(false);
    if (mindestpreis === null || minuten == null || ruest == null || erinnerung === undefined) return setFehler("Bitte die markierten Felder korrigieren.");
    setBusy(true);
    setFehler(null);
    try {
      await leistungSpeichernFn({
        data: {
          schluessel: leistung.schluessel,
          // Ohne Auswahlliste (Haben antwortet nicht) bleibt die Verknüpfung, wie sie ist
          eingabe: {
            ...(props.artikelListe ? { habenArtikelId: artikelId === "" ? null : artikelId } : {}),
            mindestpreisCent: mindestpreis,
            minutenJe10Einheiten: minuten,
            ruestzeitMinuten: ruest,
            erinnerungMonate: erinnerung,
            aktiv,
          },
        },
      });
      await router.invalidate();
      setGespeichert(true);
    } catch (e) {
      setFehler(e instanceof Error ? e.message : "Das Speichern hat nicht geklappt.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form id={LEISTUNG_FORM_ID} className="leistung-form" onSubmit={speichern} noValidate>
      {fehler || gespeichert ? (
        <div className="raster-voll">{fehler ? <Meldung art="fehler">{fehler}</Meldung> : <Meldung art="ok">Gespeichert.</Meldung>}</div>
      ) : null}
      <PreisKarte
        artikelListe={props.artikelListe}
        artikelId={artikelId}
        onArtikel={setArtikelId}
        gewaehlt={gewaehlt}
        habenGrund={props.habenGrund}
        artikelGrund={props.artikelListe ? artikelGrund : null}
        nachTypen={nachTypen}
      />
      <section className="card" aria-labelledby="grund-titel">
        <h2 id="grund-titel">Grundangaben</h2>
        <div className="feld-gitter">
          <EuroFeld
            label={
              <>
                Mindestpreis
                <Zusatz text="in Euro" />
              </>
            }
            cent={leistung.mindestpreisCent}
            onChange={setMindestpreis}
            einheit="€"
          />
          <ZahlFeld
            label={
              <>
                Erinnerung nach
                <Zusatz text="Monaten" />
              </>
            }
            wert={leistung.erinnerungMonate}
            onChange={setErinnerung}
            leerErlaubt
            einheit="Monate"
            hinweis="Leer lassen für keine Erinnerung"
          />
          {nachTypen ? null : (
            <ZahlFeld
              label={
                <>
                  Zeit je 10 {einheit}
                  <Zusatz text="in Minuten" />
                </>
              }
              wert={leistung.minutenJe10Einheiten}
              onChange={setMinuten}
              einheit="Min."
              hinweis="Zeitschätzung für Termine"
            />
          )}
          <ZahlFeld
            label={
              <>
                Rüstzeit
                <Zusatz text="in Minuten" />
              </>
            }
            wert={leistung.ruestzeitMinuten}
            onChange={setRuest}
            einheit="Min."
          />
        </div>
        <label className="feld feld-haken">
          <input type="checkbox" checked={aktiv} onChange={(e) => setAktiv(e.target.checked)} />
          Leistung aktiv
        </label>
        <p className="feld-hinweis">Ausgeschaltete Leistungen erscheinen nicht im Rechner. Eine Leistung wird nie gelöscht, nur ausgeschaltet.</p>
      </section>
    </form>
  );
}
