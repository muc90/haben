import { STATUS_TEXT } from "../../lib/anfrage-seite.ts";
import { formatDatum } from "../../lib/datum.ts";
import { leistungenKurz } from "../../lib/katalog.ts";
import { objektKurz } from "../../lib/objekt-adresse.ts";
import type { VerweisKomponente } from "../verweis.tsx";
import { Kontakt } from "../anfragen/Kontakt.tsx";
import { KundeHinweis } from "../anfragen/KundeHinweis.tsx";
import { Notiz } from "../anfragen/Notiz.tsx";
import { ObjektHinweise } from "./ObjektHinweise.tsx";
import type { ReiterInhaltProps, VorgangAnfrage } from "./typen.ts";

/**
 * Objekt: Mit Objekt (gewählt beim Angebot) Einsatzort und das Feld für die Hinweise. Davor der Ort aus der Anfrage und die Hinweise,
 * die der Kunde auf der Foto-Seite geschrieben hat.
 */
function Objekt({ a, seite }: Pick<ReiterInhaltProps, "a" | "seite">) {
  const o = a.objekt;
  const ort = o ? objektKurz(o) : [a.strasse, [a.plz, a.ort].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return (
    <section className="anfrage-teil" aria-labelledby="objekt-titel">
      <h2 id="objekt-titel">Objekt</h2>
      <dl className="anfrage-fakten">
        <dt>Einsatzort</dt>
        <dd>{ort}</dd>
        {!o && a.hinweise ? (
          <>
            <dt>Hinweise</dt>
            <dd className="vorformatiert">{a.hinweise}</dd>
          </>
        ) : null}
      </dl>
      {o ? (
        <ObjektHinweise key={o.id} hinweise={o.hinweise} onSpeichern={(text) => seite.hinweiseSpeichern(o.id, text)} />
      ) : (
        <p className="small muted">Das Objekt legst du beim Angebot fest.</p>
      )}
    </section>
  );
}

/** Andere Anfragen desselben Kunden in Haben; ohne Kunden in Haben lässt sich das nicht sagen */
function Frueher({ a, Verweis }: { a: VorgangAnfrage; Verweis: VerweisKomponente }) {
  return (
    <section className="anfrage-teil" aria-labelledby="frueher-titel">
      <h2 id="frueher-titel">Früher beim Kunden</h2>
      {a.frueher.length === 0 ? (
        <p className="small muted">{a.habenKontaktId ? "Keine früheren Anfragen." : "Erst mit einem Kunden in Haben erkennbar."}</p>
      ) : (
        <ul className="vorgang-frueher">
          {a.frueher.map((f) => (
            <li key={f.anfrageId}>
              <Verweis to={`/anfragen/${f.anfrageId}`}>{`${formatDatum(f.am)} · ${leistungenKurz(f.leistungen)}`}</Verweis>
              {STATUS_TEXT[f.status] ? <span className="muted"> · {STATUS_TEXT[f.status]}</span> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * Linke Spalte der Übersicht (Entwurf `.rail.links`): eine Karte mit Kontakt (samt passendem Kunden in Haben), Objekt, früheren
 * Anfragen und der Notiz, getrennt durch Linien statt Karten in der Karte.
 */
export function KundeUndObjekt(props: ReiterInhaltProps) {
  const { a, seite, busy, run } = props;
  return (
    <aside className="card vorgang-karte vorgang-links" aria-label="Kunde und Objekt">
      <Kontakt anfrage={a}>
        <KundeHinweis anfrageId={a.id} busy={busy} run={run} onGeaendert={seite.kundeGeaendert} />
      </Kontakt>
      <Objekt a={a} seite={seite} />
      <Frueher a={a} Verweis={props.SeitenVerweis} />
      <Notiz notiz={a.notiz} busy={busy} onSpeichern={seite.notizSpeichern} />
    </aside>
  );
}
