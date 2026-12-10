import { KANAL_TEXT } from "../../lib/anfrage.ts";
import { eingangsDatum, formatDatumZeit } from "../../lib/datum.ts";
import type { EingangGruppe } from "../../lib/eingang-stand.ts";
import { leistungenKurz } from "../../lib/katalog.ts";
import type { EingangDaten, EingangZeile } from "../../server/anfragen/eingang.ts";
import { EinfacherVerweis, type VerweisKomponente } from "../verweis.tsx";

const GRUPPEN: { schluessel: EingangGruppe; titel: string }[] = [
  { schluessel: "zutun", titel: "Zu tun" },
  { schluessel: "wartet", titel: "Wartet" },
  { schluessel: "angenommen", titel: "Angenommen, noch einzuplanen" },
];

/** Vorläufige Zeile (Task 4 ersetzt die Liste): Name, Ort, Leistungen, Kanal, Eingang und Status */
function Zeile(props: { zeile: EingangZeile; jetzt: Date; Verweis: VerweisKomponente }) {
  const { zeile: z, Verweis } = props;
  return (
    <Verweis to={`/anfragen/${z.id}`} className={z.gelesen ? "table-row eingang-cols" : "table-row eingang-cols ungelesen"}>
      <div className="eingang-name">
        <span className="row-title">{z.name}</span>
        {z.gelesen ? null : <span className="visually-hidden"> (ungelesen)</span>}
      </div>
      <div className="eingang-ort">{z.ort}</div>
      <div className="eingang-leistungen muted">{leistungenKurz(z.leistungen)}</div>
      <div className="eingang-kanal muted">{z.kanaele.map((k) => KANAL_TEXT[k] ?? k).join(", ")}</div>
      <div className="eingang-datum muted">
        <time dateTime={new Date(z.eingangAm).toISOString()} title={formatDatumZeit(z.eingangAm)}>
          {eingangsDatum(z.eingangAm, props.jetzt)}
        </time>
      </div>
      <div className="eingang-fotos">{z.stand.status.wort}</div>
    </Verweis>
  );
}

/** Die drei Gruppen des Eingangs je als Karte mit Überschrift und Anzahl; mit `archiv` folgt das Archiv. Leere Gruppen fehlen. */
export function EingangListe(props: { eingang: EingangDaten; archiv?: boolean; jetzt?: Date; verweis?: VerweisKomponente }) {
  const Verweis = props.verweis ?? EinfacherVerweis;
  const jetzt = props.jetzt ?? new Date();
  const gruppen = [
    ...GRUPPEN.map((g) => ({ ...g, zeilen: props.eingang.offen.filter((z) => z.stand.gruppe === g.schluessel) })),
    ...(props.archiv ? [{ schluessel: "archiv" as const, titel: "Archiv", zeilen: props.eingang.archiv }] : []),
  ].filter((g) => g.zeilen.length > 0);
  return (
    <>
      {gruppen.map((gruppe) => {
        const id = `gruppe-${gruppe.schluessel}`;
        return (
          <section key={gruppe.schluessel} className="card eingang-gruppe" aria-labelledby={id}>
            <h2 id={id} className="eingang-titel">
              {gruppe.titel} <span className="eingang-anzahl">{gruppe.zeilen.length}</span>
            </h2>
            <div className="table">
              <div className="table-row head eingang-cols">
                <div>Name</div>
                <div>Ort</div>
                <div>Leistungen</div>
                <div>Kanal</div>
                <div>Eingang</div>
                <div>Status</div>
              </div>
              {gruppe.zeilen.map((zeile) => (
                <Zeile key={zeile.id} zeile={zeile} jetzt={jetzt} Verweis={Verweis} />
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}
