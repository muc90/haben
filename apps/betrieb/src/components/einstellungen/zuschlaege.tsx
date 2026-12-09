import { useRouter } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { euroZuCent, prozentZuBasispunkte } from "../../lib/geld.ts";
import { abbrechen, bestaetigen, fragen, keineRueckfrage } from "../../lib/rueckfrage.ts";
import type { Zuschlag } from "../../server/einstellungen/leistungen.ts";
import { zuschlagLoeschenFn, zuschlagSpeichernFn, zuschlagVerschiebenFn } from "../../server/functions/einstellungen.ts";
import { ConfirmDialog } from "../ConfirmDialog.tsx";
import { Meldung } from "./felder.tsx";
import { gruppenZeigen } from "./zuschlag-format.ts";
import { Gruppe, ZuschlagZeile } from "./zuschlag-zeilen.tsx";
import { ZuschlagFormular } from "./zuschlag-formular.tsx";

type Bearbeite = { art: "neu"; gruppe: string } | { art: "aendern"; id: string } | null;

/** Karte „Zuschläge“ einer Leistung, nach Gruppen: hinzufügen, ändern, sortieren, entfernen (mit Rückfrage) */
export function Zuschlaege(props: { schluessel: string; zuschlaege: Zuschlag[]; einheit: string }) {
  const router = useRouter();
  const [fehler, setFehler] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [bearbeite, setBearbeite] = useState<Bearbeite>(null);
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
    const wert = art === "prozent" ? prozentZuBasispunkte(String(daten.get("wert") ?? "")) : euroZuCent(String(daten.get("wert") ?? ""));
    if (wert === null) return setFehler(art === "prozent" ? "Bitte einen Prozentwert wie 20 oder 12,5 eingeben" : "Bitte einen Betrag wie 4,50 eingeben");
    const gruppe = String(daten.get("gruppe")) as "hoehe" | "verschmutzung" | "erschwernis" | "erstreinigung";
    const ok = await ausfuehren(
      () => zuschlagSpeichernFn({ data: { schluessel: props.schluessel, eingabe: { id, gruppe, name: String(daten.get("name") ?? ""), art, wert } } }),
      "Zuschlag gespeichert.",
    );
    if (ok) setBearbeite(null);
  }

  return (
    <section className="card" aria-labelledby="zuschlaege-titel">
      <h2 id="zuschlaege-titel">Zuschläge</h2>
      {fehler ? <Meldung art="fehler">{fehler}</Meldung> : null}
      {status ? <Meldung art="ok">{status}</Meldung> : null}
      {gruppenZeigen(props.zuschlaege).map(({ id: gruppe, titel, veraltet }) => {
        const liste = props.zuschlaege.filter((z) => z.gruppe === gruppe);
        const formular =
          bearbeite?.art === "neu" && bearbeite.gruppe === gruppe ? (
            <ZuschlagFormular gruppe={gruppe} onSubmit={(e) => speichern(e, undefined)} onAbbrechen={() => setBearbeite(null)} />
          ) : null;
        const zeilen = liste.map((z, index) =>
          bearbeite?.art === "aendern" && bearbeite.id === z.id ? (
            <li key={z.id} className="zuschlag-zeile zuschlag-zeile-offen">
              <ZuschlagFormular gruppe={gruppe} zuschlag={z} onSubmit={(e) => speichern(e, z.id)} onAbbrechen={() => setBearbeite(null)} />
            </li>
          ) : (
            <ZuschlagZeile
              key={z.id}
              z={z}
              einheit={props.einheit}
              erste={index === 0}
              letzte={index === liste.length - 1}
              onAendern={() => setBearbeite({ art: "aendern", id: z.id })}
              onVerschieben={(richtung) => void ausfuehren(() => zuschlagVerschiebenFn({ data: { id: z.id, richtung } }))}
              onEntfernen={() => setFrage(fragen(z))}
            />
          ),
        );
        return (
          <Gruppe
            key={gruppe}
            gruppe={gruppe}
            titel={titel}
            zeilen={zeilen}
            leer={liste.length === 0}
            veraltet={veraltet}
            formular={formular}
            onNeu={() => setBearbeite({ art: "neu", gruppe })}
          />
        );
      })}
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
