import { useRouter } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { basispunkteZuProzent, centZuEuro, euroZuCent, prozentZuBasispunkte } from "../../lib/geld.ts";
import type { Zuschlag } from "../../server/einstellungen/leistungen.ts";
import { zuschlagLoeschenFn, zuschlagSpeichernFn, zuschlagVerschiebenFn } from "../../server/functions/einstellungen.ts";
import { abbrechen, bestaetigen, fragen, keineRueckfrage } from "../../lib/rueckfrage.ts";
import { Auswahl } from "../Auswahl.tsx";
import { ConfirmDialog } from "../ConfirmDialog.tsx";
import { Meldung } from "./felder.tsx";

const GRUPPEN = [
  ["hoehe", "Höhe"],
  ["verschmutzung", "Verschmutzung"],
  ["erschwernis", "Erschwernis"],
  ["erstreinigung", "Erstreinigung"],
] as const;
const ARTEN = [
  ["prozent", "Prozent vom Preis"],
  ["cent_je_einheit", "Euro je Einheit"],
  ["cent_fest", "Euro fest"],
] as const;

export function wertText(z: Pick<Zuschlag, "art" | "wert">): string {
  return z.art === "prozent" ? `${basispunkteZuProzent(z.wert)} %` : z.art === "cent_fest" ? `${centZuEuro(z.wert)} €` : `${centZuEuro(z.wert)} € je Einheit`;
}

/** Zuschläge einer Leistung, nach Gruppen: hinzufügen, ändern, löschen, sortieren */
export function Zuschlaege(props: { schluessel: string; zuschlaege: Zuschlag[] }) {
  const router = useRouter();
  const [fehler, setFehler] = useState<string | null>(null);
  const [bearbeite, setBearbeite] = useState<string | "neu" | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [frage, setFrage] = useState(keineRueckfrage<Zuschlag>());

  async function ausfuehren(aktion: () => Promise<unknown>, erfolg?: string) {
    setFehler(null);
    setStatus(null);
    try {
      await aktion();
      if (erfolg) setStatus(erfolg);
      await router.invalidate();
      return true;
    } catch (e) {
      setFehler(e instanceof Error ? e.message : "Das hat nicht geklappt.");
      return false;
    }
  }

  async function speichern(event: FormEvent<HTMLFormElement>, id: string | undefined) {
    event.preventDefault();
    const daten = new FormData(event.currentTarget);
    const art = String(daten.get("art")) as "prozent" | "cent_je_einheit" | "cent_fest";
    const roh = String(daten.get("wert") ?? "");
    const wert = art === "prozent" ? prozentZuBasispunkte(roh) : euroZuCent(roh);
    if (wert === null) return setFehler(art === "prozent" ? "Bitte einen Prozentwert wie 20 oder 12,5 eingeben" : "Bitte einen Betrag wie 4,50 eingeben");
    const gruppe = String(daten.get("gruppe")) as (typeof GRUPPEN)[number][0];
    const ok = await ausfuehren(
      () => zuschlagSpeichernFn({ data: { schluessel: props.schluessel, eingabe: { id, gruppe, name: String(daten.get("name") ?? ""), art, wert } } }),
      "Zuschlag gespeichert.",
    );
    if (ok) setBearbeite(null);
  }

  return (
    <section className="stack" aria-labelledby="zuschlaege-titel">
      <h2 id="zuschlaege-titel">Zuschläge</h2>
      {fehler ? <Meldung art="fehler">{fehler}</Meldung> : null}
      {status ? <Meldung art="ok">{status}</Meldung> : null}
      {GRUPPEN.map(([gruppe, titel]) => {
        const liste = props.zuschlaege.filter((z) => z.gruppe === gruppe);
        return (
          <div key={gruppe} className="stack">
            <h3>{titel}</h3>
            {liste.length === 0 ? <p className="muted">Keine Zuschläge.</p> : null}
            <ul className="liste">
              {liste.map((z, index) => (
                <li key={z.id}>
                  {bearbeite === z.id ? (
                    <ZuschlagFormular zuschlag={z} onSubmit={(e) => speichern(e, z.id)} onAbbrechen={() => setBearbeite(null)} />
                  ) : (
                    <>
                      <span>
                        {z.name}: {wertText(z)}
                      </span>
                      <span className="aktionen">
                        <button
                          type="button"
                          className="btn"
                          disabled={index === 0}
                          aria-label={`${z.name} nach oben`}
                          onClick={() => ausfuehren(() => zuschlagVerschiebenFn({ data: { id: z.id, richtung: "hoch" } }))}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className="btn"
                          disabled={index === liste.length - 1}
                          aria-label={`${z.name} nach unten`}
                          onClick={() => ausfuehren(() => zuschlagVerschiebenFn({ data: { id: z.id, richtung: "runter" } }))}
                        >
                          ↓
                        </button>
                        <button type="button" className="btn" onClick={() => setBearbeite(z.id)}>
                          Ändern
                        </button>
                        <button type="button" className="btn" onClick={() => setFrage(fragen(z))}>
                          Entfernen
                        </button>
                      </span>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {bearbeite === "neu" ? (
        <ZuschlagFormular onSubmit={(e) => speichern(e, undefined)} onAbbrechen={() => setBearbeite(null)} />
      ) : (
        <button type="button" className="btn" onClick={() => setBearbeite("neu")}>
          Zuschlag hinzufügen
        </button>
      )}
      <ConfirmDialog
        open={frage.objekt !== null}
        title={`Zuschlag „${frage.objekt?.name ?? ""}“ entfernen?`}
        confirmLabel="Entfernen"
        danger
        onClose={() => setFrage(abbrechen)}
        onConfirm={() => setFrage(bestaetigen(frage, (z) => void ausfuehren(() => zuschlagLoeschenFn({ data: z.id }), "Zuschlag entfernt.")))}
      >
        <p>Der Zuschlag fällt aus künftigen Preisberechnungen weg. Bereits erstellte Angebote ändern sich nicht.</p>
      </ConfirmDialog>
    </section>
  );
}

function ZuschlagFormular(props: { zuschlag?: Zuschlag; onSubmit: (e: FormEvent<HTMLFormElement>) => void; onAbbrechen: () => void }) {
  const z = props.zuschlag;
  const [art, setArt] = useState<string>(z?.art ?? "prozent");
  return (
    <form className="stack" onSubmit={props.onSubmit}>
      <Auswahl label="Gruppe" name="gruppe" defaultValue={z?.gruppe ?? "hoehe"} optionen={GRUPPEN} />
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
        <button type="submit" className="btn btn-primary">
          Speichern
        </button>
        <button type="button" className="btn" onClick={props.onAbbrechen}>
          Abbrechen
        </button>
      </span>
    </form>
  );
}
