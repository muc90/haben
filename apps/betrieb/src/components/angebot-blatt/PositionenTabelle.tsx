import { Fragment, type ReactNode } from "react";
import { mengeText } from "../../lib/angebot-blatt.ts";
import { centZuEuro, euroZuCent } from "../../lib/geld.ts";
import { malZehntel } from "../../lib/kalkulation.ts";
import { kmVorschlagAnzeige, kmVorschlagText } from "../../lib/rechner/km-vorschlag.ts";
import type { Vorschau, VorschauZeile } from "../../lib/rechner/vorschau.ts";
import { zehntelText } from "../../lib/rechner-anzeige.ts";
import type { AngebotStand } from "../../server/angebote/stand.ts";
import { positionsTextSetzenFn, zeileSpeichernFn } from "../../server/functions/angebote.ts";
import { GruppenKopf, istUnterNr, MaterialZeile, nummerText, Zwischensumme, zwischensummeJeKalkulation } from "./Begleitzeilen.tsx";
import { KurzMenge, Zahlen } from "./PositionZahlen.tsx";
import { SpeicherHinweis } from "./SpeicherHinweis.tsx";
import type { useAnfahrtAmStand } from "../rechner/use-seite.ts";
import type { RechnerStand } from "../rechner/use-rechner-stand.ts";
import { useKmVorschlag } from "./use-blatt-daten.ts";
import { TextFeld } from "./TextFeld.tsx";
import { type Eintrag, type EintragBedienung, zeilenSchluessel } from "./use-eintraege.ts";

type Kalk = AngebotStand["kalkulationen"][number];
type Zeile = AngebotStand["zeilen"][number];
type Anfahrt = ReturnType<typeof useAnfahrtAmStand>;

/** Text unter der Position wie im PDF: Absätze und Zeilenumbrüche bleiben */
const Kundentext = ({ text }: { text: string }) => (text.trim() ? <p className="ab-kundentext">{text}</p> : null);

/** Griff ⠿ links neben der Nummer: ziehen oder mit Pfeil hoch/runter verschieben; öffnet die Position nicht */
function Griff({ ez, e, name }: { ez: EintragBedienung; e: Eintrag; name: string }) {
  return (
    <button
      type="button"
      className="ab-griff"
      draggable
      data-k={`griff-${e.id}`}
      aria-label={`${name} verschieben (Pfeil hoch oder runter)`}
      title="Ziehen zum Verschieben"
      onClick={(x) => x.stopPropagation()}
      onDragStart={(x) => ez.ziehen.start(x, e)}
      onDragEnd={ez.ziehen.ende}
      onKeyDown={(x) => {
        const richtung = x.key === "ArrowUp" ? "hoch" : x.key === "ArrowDown" ? "runter" : null;
        if (!richtung) return;
        x.preventDefault();
        void ez.taste(e, richtung);
      }}
    >
      ⠿
    </button>
  );
}

/** Rotes × im Blattrand: entfernt sofort, danach „Position entfernt · Rückgängig“ */
const Weg = ({ ez, e, name }: { ez: EintragBedienung; e: Eintrag; name: string }) => (
  <button
    type="button"
    className="ab-weg"
    aria-label={`${name} entfernen`}
    title="Position entfernen"
    onClick={(x) => {
      x.stopPropagation();
      void ez.entfernen(e);
    }}
  >
    ×
  </button>
);

/** Zeile als Ziel beim Ziehen (vor `vor`, null = ans Ende): blaue Linie darüber, die gezogene Zeile blass */
function ablage(ez: EintragBedienung | undefined, vor: Eintrag | null, gezogen?: Eintrag) {
  if (!ez) return { klasse: "", props: {} };
  const z = ez.ziehen;
  const blass = gezogen && z.blass?.art === gezogen.art && z.blass.id === gezogen.id;
  return {
    klasse: [z.linie === zeilenSchluessel(vor) ? "einfuegen" : "", blass ? "gezogen" : ""].filter(Boolean).join(" "),
    props: { onDragOver: (x: React.DragEvent) => z.ueber(x, vor), onDrop: (x: React.DragEvent) => z.ablegen(x, vor) },
  };
}

/**
 * Leistung: Titel und Text wie an Haben (aus `vorschau`), ohne Zeile (keine Menge) mit dem Namen, ohne Nummer und Preise und dem leisen
 * Hinweis „angefragt, noch keine Menge“ (`angefragt`) bzw. „noch keine Menge“. Geschlossen öffnet ein Klick in die Zeile (oder auf den
 * Titel, mit der Tastatur) den Rechner; der Text ist direkt änderbar.
 */
function LeistungZeile(props: {
  k: Kalk;
  z: VorschauZeile | undefined;
  nr: string;
  r: RechnerStand;
  bearbeiten: boolean;
  offen: boolean;
  angefragt: boolean;
  onOeffnen: () => void;
  ez?: EintragBedienung;
}) {
  const { k, z, r, bearbeiten, offen, ez } = props;
  const e: Eintrag = { art: "leistung", id: k.id };
  const ziel = ablage(ez, e, e);
  const titel = z?.description ?? k.titel;
  const text = z?.detail ?? k.text ?? "";
  const klickbar = bearbeiten && !offen;
  const menge = z ? mengeText(z.quantity) : "";
  const klassen = [
    "ab-pos",
    istUnterNr(props.nr) ? "ab-pos-unter" : "",
    klickbar ? "zu-oeffnen" : "",
    offen ? "in-arbeit" : "",
    z ? "" : "ab-pos-leer",
    ziel.klasse,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <tr className={klassen} onClick={klickbar ? props.onOeffnen : undefined} title={klickbar ? "Klicken zum Bearbeiten" : undefined} {...ziel.props}>
      <td className="ab-pos-nr">
        {ez ? <Griff ez={ez} e={e} name={k.leistungName} /> : null}
        {props.nr}
      </td>
      <td className="ab-pos-beschr">
        {klickbar ? (
          <button
            type="button"
            className="ab-pos-titel"
            data-k={`pos-${k.id}`}
            onClick={(e) => {
              e.stopPropagation();
              props.onOeffnen();
            }}
          >
            {titel}
          </button>
        ) : (
          <div className="ab-pos-titel">{titel}</div>
        )}
        {bearbeiten ? (
          <TextFeld
            mehrzeilig
            klasse="ab-kundentext"
            wert={text}
            label={`Text zur Position ${k.leistungName}`}
            placeholder="Text zur Position (z. B. Umfang, Hinweise)"
            onSpeichern={(t) => {
              void r.ausfuehren(() => positionsTextSetzenFn({ data: { kalkulationId: k.id, text: t } }), {
                ansage: t.trim() ? "Text gespeichert" : "Text aus Haben gilt wieder",
              });
            }}
          />
        ) : (
          <Kundentext text={text} />
        )}
        {z?.hinweis ? <p className="ab-warn">{z.hinweis}</p> : null}
        {z ? null : <p className="ab-gedaempft">{props.angefragt ? "angefragt, noch keine Menge" : "noch keine Menge"}</p>}
        <KurzMenge menge={menge} einheit={z?.unit ?? ""} preisCent={z?.unitPrice ?? null} />
      </td>
      <Zahlen
        menge={menge}
        einheit={z?.unit ?? ""}
        preisCent={z?.unitPrice ?? null}
        gesamtCent={z?.betragCent ?? null}
        weg={ez ? <Weg ez={ez} e={e} name={k.leistungName} /> : null}
      />
    </tr>
  );
}

/** Freie Zeile: Bezeichnung, Text, Preis und „optional“ direkt im Blatt; jede Änderung speichert die ganze Zeile */
function FreieZeile(props: { z: Zeile; nr: string; r: RechnerStand; bearbeiten: boolean; ez?: EintragBedienung }) {
  const { z, r, bearbeiten, ez } = props;
  const e: Eintrag = { art: "zeile", id: z.id };
  const ziel = ablage(ez, e, e);
  const optional = z.art === "optional";
  const menge = zehntelText(z.mengeZehntel);
  const speichern = (aenderung: Partial<{ art: "zusatz" | "optional"; bezeichnung: string; detail: string | null; preisCent: number }>) => {
    // Ältere Zeilen ohne eigenen Satz haben 19 %
    const steuersatz: 0 | 700 | 1900 = z.steuersatz === 700 || z.steuersatz === 0 ? z.steuersatz : 1900;
    const { id, bezeichnung, detail, mengeZehntel, einheit, preisCent, arbeitskosten } = z;
    const art = optional ? ("optional" as const) : ("zusatz" as const);
    const zeile = { id, art, bezeichnung, detail, mengeZehntel, einheit, preisCent, steuersatz, arbeitskosten, ...aenderung };
    void r.ausfuehren(() => zeileSpeichernFn({ data: { angebotId: r.stand.angebot.id, zeile } }), { ansage: `${zeile.bezeichnung} gespeichert` });
  };
  return (
    <tr className={["ab-pos", optional ? "ab-pos-optional" : "", ziel.klasse].filter(Boolean).join(" ")} {...ziel.props}>
      <td className="ab-pos-nr">
        {ez ? <Griff ez={ez} e={e} name={z.bezeichnung} /> : null}
        {props.nr}
      </td>
      <td className="ab-pos-beschr">
        <div className="ab-pos-titel">
          {bearbeiten ? (
            <TextFeld
              wert={z.bezeichnung}
              label="Bezeichnung"
              datenK={`zeile-${z.id}-name`}
              maxLength={200}
              onSpeichern={(t) => {
                if (t.trim() === "") return false;
                speichern({ bezeichnung: t.trim() });
              }}
            />
          ) : (
            z.bezeichnung
          )}
          {optional ? <span className="ab-opt">Optional</span> : null}
        </div>
        {bearbeiten ? (
          <TextFeld
            mehrzeilig
            klasse="ab-kundentext"
            wert={z.detail ?? ""}
            label={`Text zur Position ${z.bezeichnung}`}
            placeholder="Text zur Position"
            maxLength={1000}
            onSpeichern={(t) => speichern({ detail: t.trim() || null })}
          />
        ) : (
          <Kundentext text={z.detail ?? ""} />
        )}
        {bearbeiten ? (
          <div className="ab-pos-aktionen">
            <label>
              Preis{" "}
              <TextFeld
                klasse="ab-preis-feld"
                inputMode="decimal"
                wert={centZuEuro(z.preisCent)}
                label={`Preis ${z.bezeichnung} in Euro inkl. USt`}
                onSpeichern={(t) => {
                  const cent = euroZuCent(t);
                  if (cent === null) {
                    r.melden("zeilen", "Bitte einen Preis wie 45,00 eingeben.");
                    return false;
                  }
                  r.melden("zeilen", null);
                  if (cent !== z.preisCent) speichern({ preisCent: cent });
                }}
              />{" "}
              €
            </label>
            <label>
              <input type="checkbox" checked={optional} onChange={(e) => speichern({ art: e.target.checked ? "optional" : "zusatz" })} /> optional
            </label>
          </div>
        ) : null}
        <KurzMenge menge={menge} einheit={z.einheit} preisCent={z.preisCent} />
      </td>
      <Zahlen
        menge={menge}
        einheit={z.einheit}
        preisCent={z.preisCent}
        gesamtCent={malZehntel(z.mengeZehntel, z.preisCent)}
        optional={optional}
        weg={ez ? <Weg ez={ez} e={e} name={z.bezeichnung} /> : null}
      />
    </tr>
  );
}

/** Entfernung ab Hausham im Blatt, mit dem Vorschlag aus der Fahrstrecke; gespeichert 600 ms nach der letzten Eingabe */
function KmFeld({ anf, angebotId }: { anf: Anfahrt; angebotId: string }) {
  const vorschlag = useKmVorschlag(angebotId);
  const anzeige = kmVorschlagAnzeige(vorschlag?.km ?? null, anf.km);
  const falsch = anf.km === "ungueltig";
  return (
    <div className="ab-km">
      <span className="ab-kundentext">
        <input
          className="ab-feld ab-km-feld"
          inputMode="numeric"
          autoComplete="off"
          value={anf.text}
          aria-label="Anfahrt ab Hausham in km"
          aria-invalid={falsch || undefined}
          onChange={(e) => anf.aendern(e.target.value)}
        />{" "}
        km
      </span>
      {falsch ? <span className="ab-warn">Bitte eine ganze Zahl von 0 bis 2000 eingeben</span> : null}
      {anf.text.trim() === "" ? <span className="ab-gedaempft">Ohne Entfernung keine Anfahrt im Angebot.</span> : null}
      <SpeicherHinweis status={anf.status} />
      {anzeige === "vorschlagen" && vorschlag ? (
        <span className="ab-gedaempft">
          {kmVorschlagText(vorschlag.km, vorschlag.geschaetzt)} ·{" "}
          <button type="button" className="link-knopf" onClick={() => anf.aendern(String(vorschlag.km))}>
            übernehmen
          </button>
        </span>
      ) : null}
    </div>
  );
}

/** Anfahrt: immer zuletzt, „<km> km“; beim Bearbeiten auch ohne Entfernung da, damit sie sich eintragen lässt */
function AnfahrtZeile(props: { z: VorschauZeile | undefined; nr: string; r: RechnerStand; anf: Anfahrt; bearbeiten: boolean; ez?: EintragBedienung }) {
  const { z, bearbeiten } = props;
  // Kein Griff, kein ×; Ablegen hier heißt „ans Ende“, also davor
  const ziel = ablage(props.ez, null);
  if (!z && !bearbeiten) return null;
  return (
    <tr className={["ab-pos ab-pos-anfahrt", ziel.klasse].filter(Boolean).join(" ")} {...ziel.props}>
      <td className="ab-pos-nr">{z ? props.nr : ""}</td>
      <td className="ab-pos-beschr">
        <div className="ab-pos-titel">Anfahrt{bearbeiten ? <span className="ab-anfahrt-hinweis">steht immer zuletzt</span> : null}</div>
        {bearbeiten ? <KmFeld anf={props.anf} angebotId={props.r.stand.angebot.id} /> : <Kundentext text={z?.detail ?? ""} />}
        {z ? <KurzMenge menge={mengeText(z.quantity)} einheit={z.unit} preisCent={z.unitPrice} /> : null}
      </td>
      <Zahlen menge={z ? mengeText(z.quantity) : ""} einheit={z?.unit ?? ""} preisCent={z?.unitPrice ?? null} gesamtCent={z?.betragCent ?? null} />
    </tr>
  );
}

/**
 * Positionen des Blatts in Angebotsreihenfolge (`stand.eintraege`), die Anfahrt zuletzt. Nummern wie in Haben (`vorschau`): nur Zeilen,
 * die an Haben gehen, auch die Materialzeile; eine Gruppe (Hauptleistung mit Unterleistungen) mit Kopf „2.“, Zeilen 2.1, 2.2 … und
 * Zwischensumme. Ist `offenId` (Kalkulation) gesetzt, steht unter dieser Position (nach ihrer Materialzeile) `kinder`: ihr Rechner. Beim
 * Bearbeiten hat jeder Eintrag den Griff ⠿ und das rote × (`ez`), die Anfahrt nicht. Mit `bearbeiten` = false (wie PDF, festgeschrieben)
 * sind alle Felder Text, keine Zeile lässt sich öffnen, verschieben oder entfernen.
 */
export function PositionenTabelle(props: {
  r: RechnerStand;
  v: Vorschau;
  anf: Anfahrt;
  /** Schlüssel der angefragten Leistungen */
  angefragt: readonly string[];
  bearbeiten: boolean;
  offenId: string | null;
  onOeffnen: (kalkulationId: string) => void;
  kinder: ReactNode;
  ez: EintragBedienung;
}) {
  const { r, v, bearbeiten } = props;
  const ez = bearbeiten ? props.ez : undefined;
  const { stand } = r;
  const zwischensumme = zwischensummeJeKalkulation(stand, v, bearbeiten);
  const zeilen = stand.eintraege.map((e) => {
    if (e.art === "zeile") {
      const z = stand.zeilen.find((x) => x.id === e.zeileId);
      const nr = nummerText(v.zeilen.find((x) => x.zeileId === e.zeileId)?.nr);
      return z ? <FreieZeile key={z.id} {...{ z, nr, r, bearbeiten, ez }} /> : null;
    }
    const k = stand.kalkulationen.find((x) => x.id === e.kalkulationId);
    if (!k) return null;
    const z = v.zeilen.find((x) => x.quelle === "leistung" && x.leistungId === k.leistungId);
    const material = v.zeilen.find((x) => x.quelle === "material" && x.leistungId === k.leistungId);
    // Leere Leistungen gehen nicht an Haben: im Blatt nur beim Bearbeiten
    if (!z && !bearbeiten) return null;
    const offen = bearbeiten && props.offenId === k.id;
    const angefragt = props.angefragt.includes(k.leistungSchluessel);
    const summe = zwischensumme.get(k.id);
    // Mit Schlüssel: beim Verschieben zieht React die Zeilen um, statt sie neu zu bauen
    return (
      <Fragment key={k.id}>
        {z?.heading ? <GruppenKopf titel={z.heading} nr={z.nr} /> : null}
        <LeistungZeile {...{ k, z, r, ez, bearbeiten, offen, angefragt }} nr={nummerText(z?.nr)} onOeffnen={() => props.onOeffnen(k.id)} />
        {material ? (
          <MaterialZeile z={material} nr={nummerText(material.nr)} klickbar={bearbeiten && !offen} offen={offen} onOeffnen={() => props.onOeffnen(k.id)} />
        ) : null}
        {offen ? (
          <tr className="ab-rechner-zeile in-arbeit">
            <td colSpan={6}>{props.kinder}</td>
          </tr>
        ) : null}
        {summe === undefined ? null : <Zwischensumme cent={summe.cent} titel={summe.titel} />}
      </Fragment>
    );
  });
  const anfahrt = v.zeilen.find((x) => x.quelle === "anfahrt");
  return (
    <table className="ab-tabelle" onDragLeave={ez?.ziehen.verlassen}>
      <thead>
        <tr>
          <th className="ab-pos-nr">Pos.</th>
          <th>Beschreibung</th>
          <th className="num ab-c-menge">Menge</th>
          <th className="ab-c-einh">Einh.</th>
          <th className="num ab-c-ep">Preis</th>
          <th className="num ab-c-ges">Gesamt</th>
        </tr>
      </thead>
      <tbody>
        {zeilen}
        {stand.eintraege.length === 0 && !anfahrt ? (
          <tr>
            <td />
            <td colSpan={5} className="ab-gedaempft">
              Noch keine Position. Leistungen kommen über die Bausteine rechts dazu.
            </td>
          </tr>
        ) : null}
        <AnfahrtZeile z={anfahrt} nr={nummerText(anfahrt?.nr)} r={r} anf={props.anf} bearbeiten={bearbeiten} ez={ez} />
      </tbody>
    </table>
  );
}
