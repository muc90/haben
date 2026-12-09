import { useEffect, useState } from "react";
import type { KundeHinweis as Hinweis } from "../../server/angebote/kunde.ts";
import type { HabenKontakt } from "../../server/haben/client.ts";
import { kundeHinweisFn, kundeVormerkenFn } from "../../server/functions/anfragen.ts";

export const kundeText = (k: Pick<HabenKontakt, "name" | "kundennummer">) => (k.kundennummer ? `${k.name} (${k.kundennummer})` : k.name);

const GRUND = { email: "gleiche E-Mail", name: "gleicher Name" } as const;

const weitereText = (n: number, ohneBesten: boolean) =>
  `${n === 1 ? "1 weiterer Treffer" : `${n} weitere Treffer`}${ohneBesten ? " in Haben" : ""}, beim Angebot wählbar`;

/**
 * Hinweis unter dem Kontakt: „Passt zu Kunde … in Haben · übernehmen“ (E-Mail vor Name, dazu „weitere Treffer“), ein vorgemerkter
 * Kunde mit „lösen“ oder der Kunde, der schon im Angebot steht. Lädt nach dem Anzeigen, damit die Seite nie auf Haben wartet;
 * antwortet Haben nicht, steht nur ein leiser Satz da. In Haben wird nichts angelegt.
 */
export function KundeHinweis(props: {
  anfrageId: string;
  busy: boolean;
  run: (arbeit: () => Promise<unknown>) => Promise<boolean>;
  onGeaendert: () => Promise<unknown>;
}) {
  const [hinweis, setHinweis] = useState<Hinweis | null>(null);
  useEffect(() => {
    let aktuell = true;
    kundeHinweisFn({ data: props.anfrageId })
      .then((h) => aktuell && setHinweis(h))
      .catch(() => aktuell && setHinweis({ art: "fehler", text: "" }));
    return () => {
      aktuell = false;
    };
  }, [props.anfrageId]);

  const vormerken = (habenKontaktId: string | null) =>
    void props.run(async () => {
      await kundeVormerkenFn({ data: { id: props.anfrageId, habenKontaktId } });
      setHinweis(await kundeHinweisFn({ data: props.anfrageId }));
      await props.onGeaendert();
    });

  if (!hinweis) return null;
  if (hinweis.art === "fehler") return <p className="small muted kunde-hinweis-leise">Haben antwortet gerade nicht. Passende Kunden siehst du später hier.</p>;
  if (hinweis.art === "angebot" || hinweis.art === "vorgemerkt") {
    const name = hinweis.kontakt ? kundeText(hinweis.kontakt) : null;
    return (
      <div className="treffer" role="status">
        <span>
          {hinweis.art === "angebot" ? "Kunde im Angebot: " : "Verknüpft mit Kunde "}
          {name ? <b>{name}</b> : "aus Haben"}
          {name ? " in Haben" : null}
        </span>
        {hinweis.art === "vorgemerkt" ? (
          <button type="button" className="link-knopf" disabled={props.busy} onClick={() => vormerken(null)}>
            lösen
          </button>
        ) : null}
      </div>
    );
  }
  const { bester, grund, weitere } = hinweis;
  if (!bester) return weitere > 0 ? <p className="small muted kunde-hinweis-leise">{weitereText(weitere, true)}</p> : null;
  return (
    <div className="treffer" role="status">
      <span>
        Passt zu Kunde <b>{kundeText(bester)}</b> in Haben
        {grund ? <span className="small"> · {GRUND[grund]}</span> : null}
        {weitere > 0 ? <span className="small treffer-weitere">{weitereText(weitere, false)}</span> : null}
      </span>
      <button type="button" className="btn btn-sm" disabled={props.busy} aria-label={`${kundeText(bester)} übernehmen`} onClick={() => vormerken(bester.id)}>
        übernehmen
      </button>
    </div>
  );
}
