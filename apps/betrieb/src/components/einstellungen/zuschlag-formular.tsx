import { type FormEvent, useState } from "react";
import { basispunkteZuProzent, centZuEuro } from "../../lib/geld.ts";
import type { Zuschlag } from "../../server/einstellungen/leistungen.ts";
import { Auswahl } from "../Auswahl.tsx";
import { ARTEN, GRUPPEN } from "./zuschlag-format.ts";

/** Zuschlag anlegen oder ändern; die Gruppe steht fest (der Formular steht in der Gruppe), „Art“ und Wert wechseln die Beschriftung */
export function ZuschlagFormular(props: { gruppe: string; zuschlag?: Zuschlag; onSubmit: (e: FormEvent<HTMLFormElement>) => void; onAbbrechen: () => void }) {
  const z = props.zuschlag;
  const [art, setArt] = useState<string>(z?.art ?? "prozent");
  const gruppeName = GRUPPEN.find(([id]) => id === props.gruppe)?.[1] ?? (props.gruppe === "hoehe" ? "Höhe" : props.gruppe);
  return (
    <form className="zuschlag-formular" onSubmit={props.onSubmit} aria-label={z ? `${z.name} ändern` : `Zuschlag zu ${gruppeName} hinzufügen`}>
      <input type="hidden" name="gruppe" value={props.gruppe} />
      <label className="feld">
        Name
        <input name="name" required maxLength={60} defaultValue={z?.name ?? ""} placeholder="z. B. 2. OG" />
      </label>
      <Auswahl label="Art" name="art" value={art} onChange={setArt} optionen={ARTEN} />
      <label className="feld">
        {art === "prozent" ? "Wert in Prozent (0 bis 500)" : "Wert in Euro"}
        <input name="wert" required inputMode="decimal" defaultValue={z ? (z.art === "prozent" ? basispunkteZuProzent(z.wert) : centZuEuro(z.wert)) : ""} />
      </label>
      <span className="aktionen">
        <button type="button" className="btn" onClick={props.onAbbrechen}>
          Abbrechen
        </button>
        <button type="submit" className="btn btn-primary">
          Speichern
        </button>
      </span>
    </form>
  );
}
