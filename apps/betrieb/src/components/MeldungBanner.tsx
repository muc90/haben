// Portiert aus apps/web/src/components/NoticeBanner.tsx (Haben); statt useRevealWhen ein schlichtes scrollIntoView
import { useEffect, useRef } from "react";
import type { Meldung } from "../lib/use-aktion.ts";
import { Icon } from "./Icon.tsx";

/**
 * Ergebnis einer Aktion als Statusmeldung auf der Seite; Fehler als Alarm, alles andere als Status. Rollt ins Bild, wenn sie erscheint
 * (außer mit `rollen` = false). Mit `aktion` ein Knopf rechts (etwa „Rückgängig“, `k` als `data-k` für den Fokus), mit `onSchliessen`
 * ein ×.
 */
export function MeldungBanner(props: {
  meldung: Meldung;
  aktion?: { text: string; onClick: () => void; k?: string };
  onSchliessen?: () => void;
  rollen?: boolean;
  klasse?: string;
}) {
  const { meldung, aktion, onSchliessen } = props;
  const rollen = props.rollen ?? true;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (meldung && rollen) ref.current?.scrollIntoView({ block: "nearest" });
  }, [meldung, rollen]);
  if (!meldung) return null;
  const knoepfe = aktion || onSchliessen;
  return (
    <div
      ref={ref}
      className={["banner", `banner-${meldung.ton}`, knoepfe ? "banner-aktion" : "", props.klasse ?? ""].filter(Boolean).join(" ")}
      role={meldung.ton === "danger" ? "alert" : "status"}
      style={{ overflowWrap: "anywhere", whiteSpace: "pre-line" }}
    >
      {knoepfe ? <span>{meldung.text}</span> : meldung.text}
      {knoepfe ? (
        <span className="banner-knoepfe">
          {aktion ? (
            <button type="button" className="btn btn-sm" data-k={aktion.k} onClick={aktion.onClick}>
              {aktion.text}
            </button>
          ) : null}
          {onSchliessen ? (
            <button type="button" className="btn btn-sm btn-ghost btn-icon" aria-label="Hinweis schließen" title="Schließen" onClick={onSchliessen}>
              <Icon name="close" size={16} />
            </button>
          ) : null}
        </span>
      ) : null}
    </div>
  );
}
