// Portiert aus apps/web/src/components/NoticeBanner.tsx (Haben); statt useRevealWhen ein schlichtes scrollIntoView
import { useEffect, useRef } from "react";
import type { Meldung } from "../lib/use-aktion.ts";

/** Ergebnis einer Aktion als Statusmeldung auf der Seite; Fehler als Alarm, alles andere als Status. Rollt ins Bild, wenn sie erscheint. */
export function MeldungBanner({ meldung }: { meldung: Meldung }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (meldung) ref.current?.scrollIntoView({ block: "nearest" });
  }, [meldung]);
  if (!meldung) return null;
  return (
    <div
      ref={ref}
      className={`banner banner-${meldung.ton}`}
      role={meldung.ton === "danger" ? "alert" : "status"}
      style={{ overflowWrap: "anywhere", whiteSpace: "pre-line" }}
    >
      {meldung.text}
    </div>
  );
}
