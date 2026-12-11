// Reiter „Dokumente“: was der Kunde bekam, als Datei, wie sie abgelegt ist (nicht das PDF von heute aus Haben): Angebot und Anlage jedes
// Versands und der Nachweis jeder Annahme, auch früherer Angebote (ersetzt, storniert), je Angebotsnummer mit ihrem Stand. Die Links gehen
// über die Routen unter /dateien, nur mit Sitzung des Inhabers.
import { formatDatum } from "../../lib/datum.ts";
import { WEG_KURZ } from "../../lib/eingang-auftrag.ts";
import type { AngebotVersand } from "../../server/anfragen/detail-versaende.ts";
import type { VorgangAnfrage } from "./typen.ts";

export type Dokument = { href: string; text: string; neben: string | null };
export type DokumentGruppe = { versandId: string; nummer: string; stand: string; dokumente: Dokument[] };

/** Stand eines Angebots in Worten mit Datum: storniert, ersetzt, angenommen oder verschickt */
export function versandStandText(v: AngebotVersand): string {
  if (v.storno) return `storniert am ${formatDatum(v.storno.am)}${v.ersetzt ? ", ersetzt" : ""}`;
  if (v.ersetzt) return "ersetzt";
  if (v.annahme) return `angenommen am ${formatDatum(v.annahme.am)} (${WEG_KURZ[v.annahme.weg]})`;
  return `verschickt am ${formatDatum(v.verschicktAm)}`;
}

/** Die Dateien eines Versands, die es gibt: Angebot und Anlage wie verschickt, der Nachweis der Annahme, sobald er abliegt */
export function dokumenteDesVersands(v: AngebotVersand): Dokument[] {
  const liste: Dokument[] = [
    { href: `/dateien/versand/${v.versandId}/pdf`, text: "Angebot, wie verschickt (PDF)", neben: `vom ${formatDatum(v.verschicktAm)}` },
  ];
  if (v.anlage) liste.push({ href: `/dateien/versand/${v.versandId}/anlage`, text: "Anlage zum Angebot (PDF)", neben: null });
  if (v.annahme?.nachweis)
    liste.push({
      href: `/dateien/annahme/${v.annahme.id}/nachweis`,
      text: "Nachweis der Annahme (PDF)",
      neben: `angenommen am ${formatDatum(v.annahme.am)} (${WEG_KURZ[v.annahme.weg]})`,
    });
  return liste;
}

/** Je Angebot (jüngstes zuerst) seine Dokumente und sein Stand */
export function dokumenteVon(a: Pick<VorgangAnfrage, "versaende">): DokumentGruppe[] {
  return a.versaende.map((v) => ({ versandId: v.versandId, nummer: v.nummer, stand: versandStandText(v), dokumente: dokumenteDesVersands(v) }));
}

export function DokumenteReiter({ a }: { a: VorgangAnfrage }) {
  const gruppen = dokumenteVon(a);
  return (
    <section className="card vorgang-lesebreite" aria-labelledby="dokumente-titel">
      <h2 id="dokumente-titel">Dokumente</h2>
      {gruppen.length === 0 ? (
        <p className="vorgang-leer">Noch keine Dokumente. Das Angebot steht hier, sobald es verschickt ist, der Nachweis nach der Annahme.</p>
      ) : (
        gruppen.map((g) => (
          <div key={g.versandId} className="vorgang-dokumente-gruppe">
            <h3>
              {g.nummer} <span className="vorgang-neben">{g.stand}</span>
            </h3>
            <ul className="vorgang-dokumente">
              {g.dokumente.map((d) => (
                <li key={d.href}>
                  <a href={d.href} target="_blank" rel="noopener noreferrer">
                    {d.text}
                  </a>
                  {d.neben ? <span className="vorgang-neben">{d.neben}</span> : null}
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}
