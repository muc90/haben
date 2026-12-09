// Einfache Aktionen im Drawer, ohne Ziehen: Dauer setzen oder zurücksetzen, über den ganzen Tag, Einsatz teilen, zurück nach
// links, löschen (nie bei einem Einsatz). Jede Aktion ruft den Server und zeigt danach dessen Stand.
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { dauerSetzenFn, ganzerTagFn, mittagspauseFn, teilenFn, zurueckFn } from "../../server/functions/plan.ts";
import { ZahlFeld } from "../einstellungen/felder.tsx";
import type { Gewaehlt } from "./plan-daten.ts";

export type Ausfuehren = (arbeit: () => Promise<unknown>) => Promise<boolean>;

function DauerForm(props: { start: number; ruecksetzbar: boolean; busy: boolean; setzen: (m: number | null) => void; label?: string }) {
  const [wert, setWert] = useState<number | null | undefined>(props.start);
  const gueltig = typeof wert === "number" && wert >= 5;
  return (
    <form
      className="pt-form"
      onSubmit={(ev) => {
        ev.preventDefault();
        if (gueltig) props.setzen(wert);
      }}
    >
      <ZahlFeld label={props.label ?? "Dauer"} wert={props.start} onChange={setWert} einheit="Min." hinweis="Mindestens 5 Minuten" />
      <div className="actions">
        <button type="submit" className="btn btn-sm" disabled={props.busy || !gueltig || wert === props.start}>
          Dauer setzen
        </button>
        {props.ruecksetzbar ? (
          <button type="button" className="btn btn-sm btn-ghost" disabled={props.busy} onClick={() => props.setzen(null)}>
            Wie berechnet
          </button>
        ) : null}
      </div>
    </form>
  );
}

function TeilenForm(props: { dauer: number; busy: boolean; teilen: (erster: number) => void }) {
  const vorschlag = Math.max(5, Math.round(props.dauer / 2 / 5) * 5);
  const [wert, setWert] = useState<number | null | undefined>(vorschlag);
  const gueltig = typeof wert === "number" && wert >= 5 && wert <= props.dauer - 5;
  return (
    <form
      className="pt-form"
      onSubmit={(ev) => {
        ev.preventDefault();
        if (gueltig) props.teilen(wert);
      }}
    >
      <ZahlFeld label="Erster Teil" wert={vorschlag} onChange={setWert} einheit="Min." hinweis={`Der zweite Teil bekommt den Rest von ${props.dauer} Min.`} />
      <button type="submit" className="btn btn-sm" disabled={props.busy || !gueltig}>
        Einsatz teilen
      </button>
    </form>
  );
}

/** „Verschieben nach …“ bzw. „Einplanen in …“: Ziel wählen ohne Ziehen */
function ZielKnopf(props: { g: Gewaehlt; busy: boolean; verschieben?: (g: Gewaehlt) => void }) {
  const v = props.verschieben;
  if (!v) return null;
  return (
    <button type="button" className="btn btn-primary" disabled={props.busy} onClick={() => v(props.g)}>
      {props.g.art === "eintrag" ? "Verschieben nach …" : "Einplanen in …"}
    </button>
  );
}

export function DetailAktionen(props: {
  g: Gewaehlt;
  busy: boolean;
  ausfuehren: Ausfuehren;
  loeschen: (g: Gewaehlt) => void;
  verschieben?: (g: Gewaehlt) => void;
}) {
  const { g, busy, ausfuehren } = props;
  if (g.art === "auftrag" || g.art === "kandidat") {
    const anfrageId = g.art === "auftrag" ? g.a.anfrageId : g.k.anfrageId;
    return (
      <section className="actions">
        <ZielKnopf g={g} busy={busy} verschieben={props.verschieben} />
        <Link to="/anfragen/$id" params={{ id: anfrageId }} className="link klein">
          Zur Anfrage
        </Link>
      </section>
    );
  }
  if (g.art === "mittag") {
    const dauer = g.segment.ende - g.segment.start;
    return (
      <section className="pt-aktionen">
        <DauerForm
          key={`dauer-${dauer}`}
          start={dauer}
          ruecksetzbar={false}
          busy={busy}
          setzen={(m) => m !== null && void ausfuehren(() => mittagspauseFn({ data: { datum: g.datum, aktion: { dauerMinuten: m } } }))}
        />
        <div className="actions">
          <button type="button" className="btn btn-danger" disabled={busy} onClick={() => props.loeschen(g)}>
            Mittagspause löschen
          </button>
        </div>
      </section>
    );
  }
  const e = g.e;
  const setzen = (m: number | null) => void ausfuehren(() => dauerSetzenFn({ data: { eintragId: e.id, minuten: m } }));
  return (
    <section className="pt-aktionen">
      <DauerForm
        key={`dauer-${e.dauerMinuten}`}
        start={e.dauerMinuten}
        ruecksetzbar={e.art !== "blockiert" && e.dauerVonHand}
        busy={busy}
        setzen={setzen}
        label={e.art === "einsatz" ? "Dauer ohne Abbau" : "Dauer"}
      />
      {e.art === "einsatz" ? (
        <div className="actions">
          <button
            type="button"
            className="btn btn-sm"
            aria-pressed={e.ganzerTag}
            disabled={busy}
            onClick={() => void ausfuehren(() => ganzerTagFn({ data: { eintragId: e.id, an: !e.ganzerTag } }))}
          >
            {e.ganzerTag ? "Nur im Block" : "Über den ganzen Tag"}
          </button>
        </div>
      ) : null}
      {e.art === "einsatz" && !e.teil && e.dauerMinuten >= 10 ? (
        <TeilenForm
          key={`teilen-${e.dauerMinuten}`}
          dauer={e.dauerMinuten}
          busy={busy}
          teilen={(m) => void ausfuehren(() => teilenFn({ data: { eintragId: e.id, ersterTeilMinuten: m } }))}
        />
      ) : null}
      <div className="actions">
        {e.art === "blockiert" ? (
          <button type="button" className="btn btn-danger" disabled={busy} onClick={() => props.loeschen(g)}>
            Löschen
          </button>
        ) : (
          <ZielKnopf g={g} busy={busy} verschieben={props.verschieben} />
        )}
        {e.art === "blockiert" ? null : (
          <button type="button" className="btn" disabled={busy} onClick={() => void ausfuehren(() => zurueckFn({ data: { eintragId: e.id } }))}>
            {e.art === "einsatz" ? "Zurück zu „Noch einzuplanen“" : "Zurück zu „Besichtigung nötig“"}
          </button>
        )}
        {e.anfrageId ? (
          <Link to="/anfragen/$id" params={{ id: e.anfrageId }} className="link klein">
            Zur Anfrage
          </Link>
        ) : null}
      </div>
    </section>
  );
}
