// Reiter „Dokumente“: was der Kunde bekam, als Datei, wie sie abgelegt ist (nicht das PDF von heute aus Haben): Angebot und Anlage des
// Versands, der Nachweis der Annahme. Die Links gehen über die Routen unter /dateien, nur mit Sitzung des Inhabers.
import { formatDatum } from "../../lib/datum.ts";
import type { VorgangAnfrage } from "./typen.ts";

type Dokument = { href: string; text: string; neben: string | null };

/** Die Dokumente: zum Auftrag (auch nach einem neuen Angebot) und zum Versand des aktuellen Angebots, jedes einmal */
export function dokumenteVon(a: VorgangAnfrage): Dokument[] {
  const liste: Dokument[] = [];
  const versaende = new Map<string, { anlage: boolean; nummer: string | null; am: Date | null }>();
  if (a.auftrag) versaende.set(a.auftrag.versandId, { anlage: a.auftrag.anlage, nummer: a.auftrag.nummer, am: null });
  const v = a.angebot?.versand;
  if (v && !versaende.has(v.id)) versaende.set(v.id, { anlage: v.anlage, nummer: a.angebot?.nummer ?? null, am: v.am });
  for (const [id, x] of versaende) {
    const neben = [x.nummer, x.am ? `verschickt am ${formatDatum(x.am)}` : null].filter(Boolean).join(" · ") || null;
    liste.push({ href: `/dateien/versand/${id}/pdf`, text: "Angebot, wie verschickt (PDF)", neben });
    if (x.anlage) liste.push({ href: `/dateien/versand/${id}/anlage`, text: "Anlage zum Angebot (PDF)", neben: x.nummer });
  }
  const k = a.auftrag;
  if (k?.nachweis)
    liste.push({ href: `/dateien/annahme/${k.annahmeId}/nachweis`, text: "Nachweis der Annahme (PDF)", neben: `angenommen am ${formatDatum(k.angenommenAm)}` });
  return liste;
}

export function DokumenteReiter({ a }: { a: VorgangAnfrage }) {
  const liste = dokumenteVon(a);
  return (
    <section className="card vorgang-lesebreite" aria-labelledby="dokumente-titel">
      <h2 id="dokumente-titel">Dokumente</h2>
      {liste.length === 0 ? (
        <p className="vorgang-leer">Noch keine Dokumente. Das Angebot steht hier, sobald es verschickt ist, der Nachweis nach der Annahme.</p>
      ) : (
        <ul className="vorgang-dokumente">
          {liste.map((d) => (
            <li key={d.href}>
              <a href={d.href} target="_blank" rel="noopener noreferrer">
                {d.text}
              </a>
              {d.neben ? <span className="vorgang-neben">{d.neben}</span> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
