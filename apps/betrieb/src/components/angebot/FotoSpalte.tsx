import type { AnfrageDetail } from "../../server/anfragen/detail.ts";
import { Angaben } from "../anfragen/Angaben.tsx";
import { FotoGalerie } from "../anfragen/FotoGalerie.tsx";

const nichts = () => {};

/** Fotos nach Schritt aus der Anfrage, klein, mit der Bildansicht; darunter die Angaben des Kunden. Nur ansehen, kein Hochladen. */
export function FotoSpalte({ anfrage }: { anfrage: AnfrageDetail }) {
  return (
    <div className="foto-spalte">
      <FotoGalerie anfrageId={anfrage.id} gruppen={anfrage.fotoSchritte} hochladen={false} gesperrt nurAnsehen onHochgeladen={nichts} onGeloescht={nichts} />
      <Angaben angaben={anfrage.angaben} hinweise={anfrage.hinweise} />
    </div>
  );
}
