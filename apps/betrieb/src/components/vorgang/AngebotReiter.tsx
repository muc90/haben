import { useEffect, useState } from "react";
import { formatDatum } from "../../lib/datum.ts";
import type { StatusAnzeige } from "../../lib/eingang-stand.ts";
import { euroText } from "../../lib/haben-angebot.ts";
import { type AngebotPosition, angebotBeimKunden, angebotPositionen, summeAnzeige, summenHinweis } from "../../lib/vorgang-angebot.ts";
import type { AngebotFassung } from "../../server/anfragen/detail-vorgang.ts";
import { angebotStandFn } from "../../server/functions/angebote.ts";
import { Status } from "../StatusAnzeige.tsx";
import { dokumenteDesVersands, versandStandText } from "./DokumenteReiter.tsx";
import type { VerweisKomponente } from "../verweis.tsx";
import type { VorgangAnfrage, VorgangSeite } from "./typen.ts";

type Props = { a: VorgangAnfrage; seite: Pick<VorgangSeite, "angebotKalkulieren">; busy: boolean; Verweis: VerweisKomponente };

const ANGEBOT_STATUS: Record<string, StatusAnzeige> = {
  entwurf: { wort: "Entwurf", ton: "neutral", entwurf: true },
  festgeschrieben: { wort: "Festgeschrieben", ton: "ok" },
  ersetzt: { wort: "Ersetzt", ton: "neutral" },
};
const statusVon = (status: string): StatusAnzeige => ANGEBOT_STATUS[status] ?? { wort: status, ton: "neutral" };

/** Stand beim Kunden als Punkt, Wort und Auskunft: noch nicht verschickt, verschickt am …, Mail kam nicht an, angenommen, storniert */
function versandStatus(a: VorgangAnfrage): { status: StatusAnzeige; detail?: string } {
  // Ob die Mail ankam, wissen nur die Fakten des Eingangs (eine Quelle für Eingang, Kopf und Reiter)
  const beim = angebotBeimKunden(a.eingang);
  if (beim && beim.art !== "verschickt") return beim;
  const v = a.angebot?.versand;
  if (!v) return { status: { wort: "Noch nicht verschickt", ton: "neutral" } };
  return { status: { wort: `Verschickt am ${formatDatum(v.am)}`, ton: "info" } };
}

/** Die Fassung, die `angebot` im Detail meint: der Entwurf, sonst die jüngste (wie `angebotStand`) */
const aktuelleFassung = (fassungen: AngebotFassung[]) => fassungen.find((f) => f.status === "entwurf") ?? fassungen[0];

/** Abgesagt: kein neues Angebot; sonst „Angebot kalkulieren“ als einfacher Knopf, der Hauptknopf steht im Kopf */
function OhneAngebot({ a, seite, busy }: Props) {
  const abgesagt = a.status === "abgesagt";
  const satz = abgesagt
    ? "Kein Angebot. Die Anfrage ist abgesagt."
    : a.fotoAnzahl > 0 || a.angaben.length > 0
      ? "Noch kein Angebot. Die Angaben des Kunden werden in den Rechner übernommen."
      : "Noch kein Angebot. Ohne Fotos rechnest du nach dem, was der Kunde schreibt, oder nach einer Besichtigung.";
  return (
    <section className="card vorgang-angebot" aria-labelledby="angebot-leer-titel">
      <h2 id="angebot-leer-titel">Angebot</h2>
      <p className="vorgang-leer">{satz}</p>
      {abgesagt ? null : (
        <div className="actions">
          <button type="button" className="btn" disabled={busy} onClick={seite.angebotKalkulieren}>
            Angebot kalkulieren
          </button>
        </div>
      )}
    </section>
  );
}

/** Positionen nach dem Stand in Betrieb; lädt nach dem Anzeigen, die Summe kommt aus dem Detail (ab dem Festschreiben die aus Haben) */
function Positionen({ anfrageId, summeCent, status }: { anfrageId: string; summeCent: number; status: string }) {
  const [positionen, setPositionen] = useState<AngebotPosition[] | "fehler" | null>(null);
  useEffect(() => {
    let aktuell = true;
    angebotStandFn({ data: anfrageId })
      .then((stand) => aktuell && setPositionen(stand ? angebotPositionen(stand) : []))
      .catch(() => aktuell && setPositionen("fehler"));
    return () => {
      aktuell = false;
    };
  }, [anfrageId]);

  if (positionen === null) return <p className="small muted">Positionen werden geladen …</p>;
  if (positionen === "fehler") return <p className="small muted">Die Positionen lassen sich gerade nicht laden. Lade die Seite neu.</p>;
  const hinweis = summenHinweis(positionen, summeCent, status);
  return (
    <>
      <table className="vorgang-positionen">
        <thead>
          <tr>
            <th scope="col">Pos.</th>
            <th scope="col">Leistung</th>
            <th scope="col" className="num">
              Betrag
            </th>
          </tr>
        </thead>
        <tbody>
          {positionen.map((p) => (
            <tr key={p.nr} className={p.optional ? "optional" : undefined}>
              <td className="num">{p.nr}</td>
              <td>
                {p.gruppe ? <span className="vorgang-positionen-gruppe">{p.gruppe}</span> : null}
                {p.text}
                {p.detail || p.optional ? (
                  <span className="small muted vorgang-positionen-detail">
                    {[p.optional && "optional, nicht in der Summe", p.detail].filter(Boolean).join(" · ")}
                  </span>
                ) : null}
              </td>
              <td className="num">{euroText(p.betragCent)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td />
            <td>Summe inkl. USt</td>
            <td className="num">{euroText(summeCent)}</td>
          </tr>
        </tfoot>
      </table>
      {hinweis ? <p className="small muted">{hinweis}</p> : null}
    </>
  );
}

/**
 * Reiter „Angebot“: das aktuelle Angebot mit Status, Positionen und Summe, festgeschrieben dazu der Stand des Versands, Links in den
 * Rechner und zum Angebot in Haben; darunter die früheren Fassungen mit den Dateien ihres Versands. Ohne Angebot der leere Zustand mit „Angebot kalkulieren“ (bei „abgesagt“ ohne Knopf).
 */
export function AngebotReiter(props: Props) {
  const { a, Verweis } = props;
  const angebot = a.angebot;
  if (!angebot) return <OhneAngebot {...props} />;
  const aktuell = aktuelleFassung(a.angebote);
  const frueher = a.angebote.filter((f) => f.id !== aktuell?.id);
  return (
    <div className="vorgang-spalte vorgang-angebot">
      <section className="card" aria-labelledby="angebot-aktuell-titel">
        <div className="vorgang-karte-kopf">
          <h2 id="angebot-aktuell-titel">{angebot.nummer ?? "Angebot"}</h2>
          <Status status={statusVon(angebot.status)} />
        </div>
        {/* Neu laden, wenn sich Stand oder Summe ändern: Dann gelten die geladenen Positionen nicht mehr */}
        <Positionen key={`${angebot.status}-${angebot.summeCent}`} anfrageId={a.id} summeCent={angebot.summeCent} status={angebot.status} />
        {summeAnzeige(angebot).angenommen !== null ? (
          <p>
            <strong>Angenommen mit den gewählten Optionen: {euroText(summeAnzeige(angebot).angenommen as number)}</strong>
          </p>
        ) : null}
        {angebot.warnung ? (
          <div className="banner banner-warn" role="status">
            {angebot.warnung}
          </div>
        ) : null}
        {angebot.status === "festgeschrieben" ? (
          <div className="vorgang-verweise">
            <Status {...versandStatus(a)} />
            <Verweis to={`/anfragen/${a.id}/angebot/haben`}>{angebot.versand ? "Versand ansehen" : "Zum Versenden"}</Verweis>
          </div>
        ) : null}
        <div className="vorgang-verweise">
          <Verweis to={`/anfragen/${a.id}/angebot`}>{angebot.status === "entwurf" ? "Im Rechner öffnen" : "Kalkulation ansehen"}</Verweis>
          <Verweis to={`/anfragen/${a.id}/angebot/haben`}>In Haben ansehen</Verweis>
        </div>
      </section>
      {frueher.length > 0 ? (
        <section className="card" aria-labelledby="angebot-frueher-titel">
          <h2 id="angebot-frueher-titel">Frühere Fassungen</h2>
          <ul className="vorgang-fassungen">
            {frueher.map((f) => {
              // Der Versand dieser Fassung: Stand beim Kunden und die Dateien, wie er sie bekam (auch der Nachweis einer Annahme)
              const v = a.versaende.find((x) => x.angebotId === f.id);
              return (
                <li key={f.id}>
                  <span>
                    {[f.nummer, `vom ${formatDatum(f.erstelltAm)}`].filter(Boolean).join(" ")}
                    <span className="muted"> · {euroText(f.summeCent)}</span>
                    {v ? <span className="muted"> · {versandStandText(v)}</span> : null}
                  </span>
                  <Status status={statusVon(f.status)} />
                  {v ? (
                    <ul className="vorgang-fassung-dateien" aria-label={`Dokumente zu ${v.nummer}`}>
                      {dokumenteDesVersands(v).map((d) => (
                        <li key={d.href}>
                          <a href={d.href} target="_blank" rel="noopener noreferrer">
                            {d.text}
                          </a>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
