import { useId } from "react";
import {
  type AngebotSeitenStand,
  type AnnahmeKunde,
  type AuftragKunde,
  einsatzOrt,
  FRUEHER_BEGINNEN_KNOPF,
  frueherMoeglich,
  fruehesterTermin,
  type Termin,
} from "../../lib/annahme.ts";
import { ankunftSatz, datumLang, terminLang, zeitpunktText } from "../../lib/annahme-anzeige.ts";
import { deutscherTag } from "../../lib/datum.ts";
import { KundeRahmen } from "../KundeRahmen.tsx";
import { AuftragSeitenteil, WiderrufFenster } from "./AuftragTeile.tsx";
import { FrueherBeginnen } from "./FrueherBeginnen.tsx";
import { NeueTermine } from "./NeueTermine.tsx";
import { TerminPasstNicht } from "./TerminPasstNicht.tsx";
import { type AuftragZustand, useAuftrag } from "./useAuftrag.ts";

const WEG: Record<NonNullable<AnnahmeKunde["weg"]>, string> = { online: "", telefon: " telefonisch", email: " per E-Mail", persoenlich: " persönlich" };
const tagVon = (iso: string) => deutscherTag(new Date(iso));

/**
 * Was die Karte zeigt. Gilt nur, was der Innenteil in den Versand spiegelt (`geplant`/`offen`); vor Schritt 1 (bis zu einer Minute)
 * und solange ein neu gewählter Termin eingetragen wird, der gewählte als „Ihr gewählter Termin“.
 */
type Anzeige = { titel: string; termin: Termin | null; gewaehlt: boolean };
export function terminAnzeige(auftrag: AuftragKunde, annahme: AnnahmeKunde): Anzeige {
  if (auftrag.gewaehlt) return { titel: "Ihr gewählter Termin", termin: auftrag.gewaehlt, gewaehlt: true };
  if (auftrag.terminStand === null && annahme.termin) return { titel: "Ihr gewählter Termin", termin: annahme.termin, gewaehlt: true };
  return { titel: "Ihr Termin", termin: auftrag.terminStand === "geplant" ? auftrag.geplant : null, gewaehlt: false };
}

/** Hinweis „Lieber früher?“ mit dem Knopf, oder die Auskunft, dass die Bitte eingegangen ist; nur Privatkunden ohne „Sofort beginnen“ */
function Frueher(props: { z: AuftragZustand; annahme: AnnahmeKunde }) {
  const { z, annahme } = props;
  const { auftrag } = z;
  if (auftrag.widerrufOffen || z.stand.art !== "privat" || annahme.sofortBeginnen !== false) return null;
  if (auftrag.frueherVerlangt) {
    return (
      <div className="hinweis" role="status">
        <p>Ihre Bitte, früher zu beginnen, ist am {zeitpunktText(auftrag.frueherVerlangt)} eingegangen.</p>
      </div>
    );
  }
  if (!frueherMoeglich({ art: z.stand.art, sofortBeginnen: annahme.sofortBeginnen, auftrag, heute: z.stand.heute })) return null;
  return (
    <div className="hinweis">
      <p>
        <strong>Lieber früher?</strong> Wegen Ihres Widerrufsrechts beginnen wir frühestens am {datumLang(fruehesterTermin(tagVon(annahme.angenommenAm)))}. Wenn
        Sie es wünschen, kommen wir auch davor.
      </p>
      <p>
        <button type="button" className="btn btn-leise btn-klein" onClick={() => z.oeffnen("frueher")}>
          {FRUEHER_BEGINNEN_KNOPF}
        </button>
      </p>
    </div>
  );
}

/** Der leise Link „passt nicht“, oder nach der Meldung die Auskunft; nur mit Termin und ohne Widerruf */
function PasstNicht(props: { z: AuftragZustand }) {
  const { auftrag } = props.z;
  if (auftrag.terminPasstNicht) {
    return (
      <p className="meta passt-nicht" role="status">
        Sie haben mir am {zeitpunktText(auftrag.terminPasstNicht)} geschrieben, dass der Termin nicht passt. Ich melde mich bei Ihnen.
      </p>
    );
  }
  return (
    <p className="meta passt-nicht">
      Kommt Ihnen später etwas dazwischen?{" "}
      <button type="button" className="textlink" onClick={() => props.z.oeffnen("passt")}>
        Bescheid geben, dass der Termin nicht passt
      </button>
    </p>
  );
}

/** „Ihr Termin“: groß mit Zeitspanne und Ort, oder „Termin folgt“; dazu „früher“ und der leise Link „passt nicht“ */
function TerminKarte(props: { z: AuftragZustand; annahme: AnnahmeKunde }) {
  const { z, annahme } = props;
  const { auftrag } = z;
  const { inhalt } = z.stand;
  const titelId = useId();
  const a = terminAnzeige(auftrag, annahme);
  const ort = einsatzOrt(inhalt);
  // Ein offener Widerruf liegt beim Inhaber: kein „Termin folgt“, ein geplanter Termin steht nur noch als „bisher“ da (ob er bleibt,
  // entscheidet der Inhaber; die Seite verspricht kein Storno)
  if (auftrag.widerrufOffen)
    return (
      <section className="karte auftrag-termin" aria-labelledby={titelId}>
        <h2 id={titelId} className="karte-titel">
          {a.titel}
        </h2>
        <p className="termin-widerruf">Ihr Widerruf ist eingegangen. Ich melde mich bei Ihnen.</p>
        {a.termin ? <p className="meta">Bisher geplant: {terminLang(a.termin)}</p> : null}
      </section>
    );
  return (
    <section className="karte auftrag-termin" aria-labelledby={titelId}>
      <h2 id={titelId} className="karte-titel">
        {a.titel}
      </h2>
      {z.vergeben ? (
        <div className="hinweis warn" role="alert">
          {z.vergeben}
        </div>
      ) : null}
      <p className="termin-gross">{a.termin ? terminLang(a.termin) : "Termin folgt"}</p>
      <p className="meta">
        {[a.termin ? ankunftSatz(a.termin.block, inhalt.zeiten) : "Ich melde mich mit einem Termin bei Ihnen.", ort].filter(Boolean).join(" · ")}
      </p>
      {a.gewaehlt ? <p className="klein">Die Bestätigung folgt in Kürze.</p> : null}
      {a.termin && !a.gewaehlt && !auftrag.widerrufOffen ? <p className="klein">Ändert sich der Termin, sage ich Ihnen Bescheid.</p> : null}
      <Frueher z={z} annahme={annahme} />
      {a.termin && !auftrag.widerrufOffen ? <PasstNicht z={z} /> : null}
    </section>
  );
}

/** Die Dialoge, nur die, deren Knopf die Seite gerade zeigen kann */
function Dialoge(props: { z: AuftragZustand; annahme: AnnahmeKunde }) {
  const { z, annahme } = props;
  const { auftrag, stand } = z;
  const termin = terminAnzeige(auftrag, annahme).termin;
  const frueher = frueherMoeglich({ art: stand.art, sofortBeginnen: annahme.sofortBeginnen, auftrag, heute: stand.heute });
  const gemeinsam = { sendet: z.sendet, fehler: z.fehler, onZu: z.zu };
  return (
    <>
      {termin && !auftrag.widerrufOffen && !auftrag.terminPasstNicht ? (
        <TerminPasstNicht
          {...gemeinsam}
          offen={z.dialog === "passt"}
          art="termin_passt_nicht"
          onSenden={(text) => void z.melden({ art: "termin_passt_nicht", text })}
        />
      ) : null}
      <WiderrufFenster z={z} annahme={annahme} />
      {frueher ? (
        <FrueherBeginnen
          {...gemeinsam}
          offen={z.dialog === "frueher"}
          name={annahme.name}
          geprueft={stand.inhalt.rechtstexte.geprueft}
          onSenden={(name) => void z.melden({ art: "sofort_beginnen", name, bestaetigt: true })}
        />
      ) : null}
    </>
  );
}

/**
 * „Ihr Auftrag“ nach der Annahme (abgenommener Entwurf, k-auftrag/k-telefon): Dank, der geltende Termin groß mit der Zeitspanne des
 * Blocks und dem Ort (keine Ankunftszeit, keine Dauer), „früher beginnen“ für Privatkunden ohne „Sofort“, der leise Link „passt nicht“,
 * die Unterlagen und der Widerruf. Mit neuen Vorschlägen des Betriebs zeigt dieselbe Adresse „Neuer Termin“ (mit Unterlagen und
 * Widerruf darunter). `gerade`: eben angenommen; die Bestätigung wird dann angesagt.
 */
export function AuftragSeite(props: { token: string; stand: AngebotSeitenStand; gerade?: boolean }) {
  const { token } = props;
  const z = useAuftrag(token, props.stand);
  const { inhalt, annahme } = z.stand;
  if (!annahme) return null;
  const { auftrag } = z;
  if (auftrag.neueTermine.length > 0 && !auftrag.gewaehlt && !auftrag.widerrufOffen) return <NeueTermine z={z} annahme={annahme} token={token} />;
  return (
    <KundeRahmen titel="Ihr Auftrag" klasse="annahme auftrag">
      <div className="auftrag-raster">
        <p className="lead auftrag-dank" role={props.gerade ? "status" : undefined}>
          Vielen Dank, {annahme.name}. Sie haben das Angebot {inhalt.nummer} am {datumLang(tagVon(annahme.angenommenAm))}
          {WEG[annahme.weg ?? "online"]} angenommen.
        </p>
        <TerminKarte z={z} annahme={annahme} />
        <AuftragSeitenteil z={z} annahme={annahme} token={token} />
      </div>
      <Dialoge z={z} annahme={annahme} />
    </KundeRahmen>
  );
}
