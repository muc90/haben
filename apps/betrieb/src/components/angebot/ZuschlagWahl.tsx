import { Auswahl } from "../Auswahl.tsx";
import { Icon } from "../Icon.tsx";
import { EINHEIT_PLURAL, GRUPPEN, wertText } from "../einstellungen/zuschlag-format.ts";
import type { Eingabe, Regeln } from "../../lib/kalkulation.ts";
import { MengeFeld } from "./MengeFeld.tsx";

type Wahl = Eingabe["zuschlaege"][number];

/** Einheit der Teilmenge: bei Typen die des gewählten Typs, sonst die der Leistung */
function teilEinheit(regeln: Regeln, typ: string | undefined): string {
  if (regeln.leistung.eingabeEinheit !== "typen") return EINHEIT_PLURAL[regeln.leistung.eingabeEinheit];
  const t = regeln.typen.find((x) => x.schluessel === typ);
  return t?.einheit === "m2" ? "m²" : t ? "Stück" : "Einheiten";
}

/** Teilmenge eines Zuschlags: bei Typen erst der Typ, dann „nur für … Stück / m²“ */
function Teilmenge(props: { regeln: Regeln; eingabe: Eingabe; wahl: Wahl; name: string; onChange: (w: Wahl) => void }) {
  const { regeln, wahl } = props;
  const typen = regeln.typen.filter((t) => t.aktiv && (props.eingabe.mengen[t.schluessel] ?? 0) > 0);
  const neu = (typ: string | undefined, mengeZehntel: number | undefined): Wahl => ({
    id: wahl.id,
    ...(typ ? { typ } : {}),
    ...(mengeZehntel !== undefined ? { mengeZehntel } : {}),
  });
  return (
    <div className="teilmenge">
      {regeln.leistung.eingabeEinheit === "typen" ? (
        <Auswahl
          label={`${props.name} gilt für`}
          value={wahl.typ ?? ""}
          optionen={[["", "alle Typen"], ...typen.map((t) => [t.schluessel, t.name] as const)]}
          onChange={(typ) => props.onChange(neu(typ || undefined, wahl.mengeZehntel))}
        />
      ) : null}
      <MengeFeld
        label={
          <>
            Nur für<span className="visually-hidden"> ({props.name})</span>
          </>
        }
        einheit={teilEinheit(regeln, wahl.typ)}
        zehntel={wahl.mengeZehntel}
        hint="leer = ganze Menge"
        onChange={(z) => props.onChange(neu(wahl.typ, z))}
      />
    </div>
  );
}

/**
 * Zuschläge je Gruppe (Höhe, Verschmutzung, Erschwernis, Erstreinigung) als Auswahl. Ein gewählter Zuschlag gilt für die ganze Menge;
 * „Nur für einen Teil“ öffnet die Teilmenge (bei Fenstern auch einen einzelnen Typ). Gruppen ohne Zuschläge fehlen.
 */
export function ZuschlagWahl(props: {
  regeln: Regeln;
  eingabe: Eingabe;
  onChange: (zuschlaege: Wahl[]) => void;
  teilOffen: Set<string>;
  onTeilOffen: (id: string) => void;
}) {
  const { regeln, eingabe } = props;
  const gruppen = GRUPPEN.filter(([g]) => regeln.zuschlaege.some((z) => z.gruppe === g));
  if (gruppen.length === 0) return null;
  const einheit = EINHEIT_PLURAL[regeln.leistung.eingabeEinheit];
  const gruppeVon = (id: string) => regeln.zuschlaege.find((z) => z.id === id)?.gruppe;

  const ersetzen = (gruppe: string, neu: Wahl | null) =>
    props.onChange([...eingabe.zuschlaege.filter((w) => gruppeVon(w.id) !== gruppe), ...(neu ? [neu] : [])]);

  return (
    <div className="zuschlag-wahl">
      {gruppen.map(([gruppe, titel]) => {
        const wahl = eingabe.zuschlaege.find((w) => gruppeVon(w.id) === gruppe);
        const z = wahl ? regeln.zuschlaege.find((x) => x.id === wahl.id) : undefined;
        const teil = wahl && (props.teilOffen.has(wahl.id) || wahl.mengeZehntel !== undefined || wahl.typ !== undefined);
        return (
          <div key={gruppe} className="zuschlag-wahl-gruppe">
            <Auswahl
              label={titel}
              value={wahl?.id ?? ""}
              optionen={[
                ["", "kein Zuschlag"],
                ...regeln.zuschlaege.filter((x) => x.gruppe === gruppe).map((x) => [x.id, `${x.name} (${wertText(x, einheit)})`] as const),
              ]}
              onChange={(id) => ersetzen(gruppe, id ? { id } : null)}
            />
            {wahl && z && z.art !== "cent_fest" ? (
              teil ? (
                <Teilmenge regeln={regeln} eingabe={eingabe} wahl={wahl} name={z.name} onChange={(w) => ersetzen(gruppe, w)} />
              ) : (
                <button type="button" className="btn btn-ghost btn-sm zuschlag-teil-knopf" onClick={() => props.onTeilOffen(wahl.id)}>
                  <Icon name="plus" size={16} />
                  Nur für einen Teil<span className="visually-hidden"> ({z.name})</span>
                </button>
              )
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
