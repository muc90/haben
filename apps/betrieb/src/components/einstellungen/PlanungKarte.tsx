import { useRouter } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import type { PlanungEingabe } from "../../server/einstellungen/planung.ts";
import { planungSpeichernFn } from "../../server/functions/einstellungen.ts";
import { planungWiderspruch } from "../../lib/plan/planung.ts";
import { uhrzeitLesen, uhrzeitText } from "../../lib/uhrzeit.ts";
import { Auswahl } from "../Auswahl.tsx";
import { UhrzeitFeld } from "../UhrzeitFeld.tsx";
import { Meldung, MitEinheit } from "./felder.tsx";

/** Minuten nach Mitternacht als „08:00“ für das Uhrzeit-Feld */
export const minutenZuUhrzeit = uhrzeitText;

/** „08:00“ (auch „8“, „830“, „8.30“) zu Minuten nach Mitternacht; null, wenn das Feld leer oder keine Uhrzeit ist */
export const uhrzeitZuMinuten = (text: string): number | null => uhrzeitLesen(text);

type ZeitFeld = "vormittagAb" | "nachmittagAb" | "mittagAb";
type DauerFeld = "blockMinuten" | "abbauMinuten" | "pufferMinuten" | "mittagMinuten" | "besichtigungMinuten";

const ZEITEN: readonly { feld: ZeitFeld; name: string }[] = [
  { feld: "vormittagAb", name: "Vormittag ab" },
  { feld: "nachmittagAb", name: "Nachmittag ab" },
  { feld: "mittagAb", name: "Mittagspause ab" },
];
const DAUERN: readonly { feld: DauerFeld; name: string; min: number; max: number }[] = [
  { feld: "blockMinuten", name: "Länge eines Blocks", min: 30, max: 720 },
  { feld: "abbauMinuten", name: "Abbau nach dem Einsatz", min: 0, max: 240 },
  { feld: "pufferMinuten", name: "Puffer zwischen Terminen", min: 0, max: 240 },
  { feld: "mittagMinuten", name: "Mittagspause", min: 0, max: 240 },
  { feld: "besichtigungMinuten", name: "Besichtigung", min: 5, max: 240 },
];

const dauerGueltig = (text: string, min: number, max: number) => /^\d+$/.test(text.trim()) && Number(text) >= min && Number(text) <= max;

/** Karte „Planung“: Blöcke, Pausen und Puffer der Plantafel; Desktop als Raster, Handy untereinander (wie die Höhe) */
export function PlanungKarte(props: { planung: PlanungEingabe }) {
  const router = useRouter();
  const p = props.planung;
  const [zeiten, setZeiten] = useState<Record<ZeitFeld, string>>({
    vormittagAb: minutenZuUhrzeit(p.vormittagAb),
    nachmittagAb: minutenZuUhrzeit(p.nachmittagAb),
    mittagAb: minutenZuUhrzeit(p.mittagAb),
  });
  const [dauern, setDauern] = useState<Record<DauerFeld, string>>(
    Object.fromEntries(DAUERN.map((d) => [d.feld, String(p[d.feld])])) as Record<DauerFeld, string>,
  );
  const [zeitGiltFuer, setZeitGiltFuer] = useState(p.zeitGiltFuer);
  const [mittagAn, setMittagAn] = useState(p.mittagAn);
  const [fehler, setFehler] = useState<string | null>(null);
  const [gespeichert, setGespeichert] = useState(false);

  const geaendert = () => setGespeichert(false);

  async function speichern(event: FormEvent) {
    event.preventDefault();
    setGespeichert(false);
    const alleZeiten = ZEITEN.map((z) => uhrzeitZuMinuten(zeiten[z.feld]));
    const alleDauern = DAUERN.map((d) => dauerGueltig(dauern[d.feld], d.min, d.max));
    if (alleZeiten.includes(null) || alleDauern.includes(false)) return setFehler("Bitte die markierten Felder korrigieren.");
    setFehler(null);
    const eingabe: PlanungEingabe = {
      ...(Object.fromEntries(ZEITEN.map((z) => [z.feld, uhrzeitZuMinuten(zeiten[z.feld])])) as Record<ZeitFeld, number>),
      ...(Object.fromEntries(DAUERN.map((d) => [d.feld, Number(dauern[d.feld])])) as Record<DauerFeld, number>),
      zeitGiltFuer,
      mittagAn,
    };
    const widerspruch = planungWiderspruch(eingabe);
    if (widerspruch) return setFehler(widerspruch);
    try {
      await planungSpeichernFn({ data: eingabe });
      await router.invalidate();
      setGespeichert(true);
    } catch (e) {
      setFehler(e instanceof Error ? e.message : "Das Speichern hat nicht geklappt.");
    }
  }

  return (
    <section className="card" aria-labelledby="planung-titel">
      <h2 id="planung-titel">Planung</h2>
      <p className="muted">
        So teilt die Plantafel den Tag ein: ein Vormittags- und ein Nachmittagsblock, dazwischen die Mittagspause. Zeiten sind Uhrzeiten, Dauern Minuten.
      </p>
      <form className="raster-form" onSubmit={speichern} aria-label="Planung">
        {ZEITEN.map((z) => {
          const ungueltig = uhrzeitZuMinuten(zeiten[z.feld]) === null;
          return (
            <label key={z.feld} className="feld">
              {z.name}
              <UhrzeitFeld
                name={z.feld}
                value={zeiten[z.feld]}
                aria-invalid={ungueltig}
                onChange={(text) => {
                  geaendert();
                  setZeiten({ ...zeiten, [z.feld]: text });
                }}
              />
              {ungueltig ? <small role="alert">Bitte eine Uhrzeit wie 8:00 eingeben</small> : null}
            </label>
          );
        })}
        {DAUERN.map((d) => {
          const ungueltig = !dauerGueltig(dauern[d.feld], d.min, d.max);
          return (
            <label key={d.feld} className="feld">
              {d.name}
              <MitEinheit einheit="Min.">
                <input
                  name={d.feld}
                  inputMode="numeric"
                  value={dauern[d.feld]}
                  aria-invalid={ungueltig}
                  onChange={(e) => {
                    geaendert();
                    setDauern({ ...dauern, [d.feld]: e.target.value });
                  }}
                />
              </MitEinheit>
              {ungueltig ? <small role="alert">{`Bitte eine ganze Zahl von ${d.min} bis ${d.max} eingeben`}</small> : null}
            </label>
          );
        })}
        <Auswahl
          label="Die Uhrzeit eines Termins gilt für"
          name="zeitGiltFuer"
          value={zeitGiltFuer}
          optionen={[
            ["ankunft", "die Ankunft beim Kunden"],
            ["abfahrt", "die Abfahrt von zu Hause"],
          ]}
          onChange={(wert) => {
            geaendert();
            setZeitGiltFuer(wert as PlanungEingabe["zeitGiltFuer"]);
          }}
        />
        <label className="feld feld-haken">
          <input
            type="checkbox"
            name="mittagAn"
            checked={mittagAn}
            onChange={(e) => {
              geaendert();
              setMittagAn(e.target.checked);
            }}
          />
          Mittagspause einplanen
        </label>
        <div className="raster-voll">
          {fehler ? <Meldung art="fehler">{fehler}</Meldung> : null}
          {gespeichert ? <Meldung art="ok">Gespeichert.</Meldung> : null}
        </div>
        <button type="submit" className="btn btn-primary raster-voll">
          Speichern
        </button>
      </form>
    </section>
  );
}
