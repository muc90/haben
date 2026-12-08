import { useEffect, useRef } from "react";
import { dankeName, datumKurz, type FotoStand, fotosText } from "../../lib/fotoseite.ts";
import { KundeRahmen } from "../KundeRahmen.tsx";

/** Nach dem Abschicken und bei jedem Aufruf eines erledigten Links: Dank mit Leistungen, Zahl der Fotos und Datum */
export function Danke(props: { stand: FotoStand; erledigtAm: string; fotoZahl: number; geradeAbgeschickt: boolean }) {
  const { stand, fotoZahl } = props;
  const ueberschrift = useRef<HTMLHeadingElement>(null);
  const name = dankeName(stand.anrede);
  const leistungen = stand.schritte.filter((s) => stand.leistungen.includes(s.schluessel)).map((s) => s.kurz);
  const was = fotoZahl === 1 ? "Ihr Foto und Ihre Angaben" : `Ihre ${fotosText(fotoZahl)} und Angaben`;

  useEffect(() => {
    // Gerade abgeschickt: Blick und Fokus an den Anfang, damit der Dank nicht unter dem Knopf verborgen bleibt
    if (!props.geradeAbgeschickt) return;
    window.scrollTo({ top: 0 });
    ueberschrift.current?.focus();
  }, [props.geradeAbgeschickt]);

  return (
    <KundeRahmen titel="Fotos für Ihren Festpreis" breit>
      <div className="danke">
        <h2 ref={ueberschrift} tabIndex={-1}>
          {name ? `Vielen Dank, ${name}!` : "Vielen Dank!"}
        </h2>
        <p>Ich habe {was} bekommen und melde mich mit Ihrem Festpreis per E-Mail.</p>
        <p className="meta">
          {[leistungen.join(", "), fotosText(fotoZahl), props.erledigtAm ? `abgeschickt am ${datumKurz(props.erledigtAm)}` : ""].filter(Boolean).join(" · ")}
        </p>
      </div>
    </KundeRahmen>
  );
}
