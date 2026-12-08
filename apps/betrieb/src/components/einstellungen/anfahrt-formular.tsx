import { useRouter } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import type { Anfahrt } from "../../server/einstellungen/anfahrt.ts";
import { anfahrtSpeichernFn } from "../../server/functions/einstellungen.ts";
import { EuroFeld, Meldung, ZahlFeld } from "./felder.tsx";

export function AnfahrtFormular(props: { anfahrt: Anfahrt }) {
  const router = useRouter();
  const [km, setKm] = useState<number | null | undefined>(props.anfahrt.inklusiveKm);
  const [pauschale, setPauschale] = useState<number | null>(props.anfahrt.pauschaleCent);
  const [jeKm, setJeKm] = useState<number | null>(props.anfahrt.centJeKmDarueber);
  const [startort, setStartort] = useState(props.anfahrt.startort);
  const [fehler, setFehler] = useState<string | null>(null);
  const [gespeichert, setGespeichert] = useState(false);

  async function speichern(event: FormEvent) {
    event.preventDefault();
    setGespeichert(false);
    if (km == null || pauschale === null || jeKm === null) return setFehler("Bitte die markierten Felder korrigieren.");
    setFehler(null);
    try {
      await anfahrtSpeichernFn({ data: { inklusiveKm: km, pauschaleCent: pauschale, centJeKmDarueber: jeKm, startort } });
      await router.invalidate();
      setGespeichert(true);
    } catch (e) {
      setFehler(e instanceof Error ? e.message : "Das Speichern hat nicht geklappt.");
    }
  }

  return (
    <form className="raster-form" onSubmit={speichern} aria-label="Anfahrt">
      <label className="feld">
        Startort
        <input value={startort} onChange={(e) => setStartort(e.target.value)} maxLength={120} required />
      </label>
      <ZahlFeld label="Inklusive Kilometer" wert={props.anfahrt.inklusiveKm} onChange={setKm} />
      <EuroFeld
        label="Pauschale in Euro"
        cent={props.anfahrt.pauschaleCent}
        onChange={setPauschale}
        hinweis="Gilt, sobald die Strecke über die inklusiven Kilometer hinausgeht"
      />
      <EuroFeld label="Euro je Kilometer darüber" cent={props.anfahrt.centJeKmDarueber} onChange={setJeKm} />
      <div className="raster-voll">
        {fehler ? <Meldung art="fehler">{fehler}</Meldung> : null}
        {gespeichert ? <Meldung art="ok">Gespeichert.</Meldung> : null}
      </div>
      <button type="submit" className="btn btn-primary raster-voll">
        Speichern
      </button>
    </form>
  );
}
