import type { AnfrageDetail } from "../../server/anfragen/detail.ts";

type KontaktDaten = Pick<AnfrageDetail, "telefon" | "email" | "strasse" | "plz" | "ort">;

/**
 * Kontakt des Kunden: Telefon und E-Mail als Links (Desktop). Am Handy stehen darüber zwei große Knöpfe „Anrufen“ und „E-Mail
 * schreiben“; die Zeilen bleiben, damit Nummer und Adresse lesbar sind.
 */
export function Kontakt({ anfrage: a }: { anfrage: KontaktDaten }) {
  const ortZeile = [a.plz, a.ort].filter(Boolean).join(" ");
  return (
    <section className="card anfrage-kontakt" aria-labelledby="kontakt-titel">
      <h2 id="kontakt-titel">Kontakt</h2>
      {a.telefon || a.email ? (
        <div className="kontakt-knoepfe">
          {a.telefon ? (
            <a className="btn btn-primary" href={`tel:${a.telefon.replace(/[^\d+]/g, "")}`}>
              Anrufen
            </a>
          ) : null}
          {a.email ? (
            <a className="btn" href={`mailto:${a.email}`}>
              E-Mail schreiben
            </a>
          ) : null}
        </div>
      ) : null}
      <dl className="kontakt-liste">
        {a.telefon ? (
          <div>
            <dt>Telefon</dt>
            <dd>
              <a href={`tel:${a.telefon.replace(/[^\d+]/g, "")}`}>{a.telefon}</a>
            </dd>
          </div>
        ) : null}
        {a.email ? (
          <div>
            <dt>E-Mail</dt>
            <dd>
              <a href={`mailto:${a.email}`}>{a.email}</a>
            </dd>
          </div>
        ) : null}
        <div>
          <dt>Adresse</dt>
          <dd>
            {a.strasse ? (
              <>
                {a.strasse}
                <br />
              </>
            ) : null}
            {ortZeile}
          </dd>
        </div>
      </dl>
    </section>
  );
}
