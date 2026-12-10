import { type FormEvent, useEffect, useRef, useState } from "react";
import { KANAELE, KANAL_TEXT, type Kanal } from "../../lib/anfrage.ts";
import { KUNDEN_LEISTUNGEN, type KundenLeistung } from "../../lib/katalog.ts";
import type { AnfrageEingabe } from "../../server/anfragen/anfragen.ts";
import type { HabenKontakt } from "../../server/haben/client.ts";
import { Meldung } from "../einstellungen/felder.tsx";
import { Field } from "../Field.tsx";
import { Segmented } from "../Segmented.tsx";
import { KundeAusHaben } from "./KundeAusHaben.tsx";

export const ANFRAGE_FORM_ID = "anfrage-neu";

const KANAL_OPTIONEN = KANAELE.map((value) => ({ value, label: KANAL_TEXT[value] ?? value }));

/**
 * Die Felder gehören zum Kunden, nicht zum Inhaber: Das Ausfüllen aus dem Browser setzte sonst dessen eigene Anschrift ein.
 * `inputmode` und `type` holen trotzdem die passende Tastatur.
 */
const OHNE_AUTOFILL = { autoComplete: "off" } as const;

/** Liest das Formular; leere Felder schickt der Server als „nicht angegeben“ weg */
function eingabeAus(form: HTMLFormElement, kanal: Kanal): AnfrageEingabe {
  const daten = new FormData(form);
  const text = (name: string) => String(daten.get(name) ?? "");
  return {
    kanal,
    name: text("name"),
    telefon: text("telefon"),
    email: text("email"),
    strasse: text("strasse"),
    plz: text("plz"),
    ort: text("ort"),
    leistungen: daten.getAll("leistungen").map(String) as KundenLeistung[],
    wunschzeitraum: text("wunschzeitraum"),
    nachricht: text("nachricht"),
    habenKontaktId: text("habenKontaktId"),
  };
}

/**
 * Neue Anfrage nach einem Anruf oder einer Nachricht: links Kontakt, rechts die Anfrage (ab 900 px nebeneinander, darunter
 * eine Spalte mit dem Kanal zuerst). „Anlegen“ steht im Seitenkopf und am Handy in der Leiste unten (`form`-Attribut).
 * Ein Fehler steht als Hinweis über den Karten und wird ins Bild geholt.
 */
export function AnfrageFormular(props: { onAnlegen: (eingabe: AnfrageEingabe) => Promise<void>; busy: boolean; fehler: string | null }) {
  const [kanal, setKanal] = useState<Kanal>("telefon");
  const [kunde, setKunde] = useState<HabenKontakt | null>(null);
  // Neu gewählter Kunde: Die Kontaktfelder bauen sich mit seinen Daten neu auf (ungesteuerte Felder, `key`)
  const k = kunde ?? undefined;
  const felder = kunde?.id ?? "leer";
  const meldung = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (props.fehler) meldung.current?.scrollIntoView({ block: "nearest" });
  }, [props.fehler]);

  function absenden(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (props.busy) return;
    void props.onAnlegen(eingabeAus(event.currentTarget, kanal));
  }

  return (
    <form id={ANFRAGE_FORM_ID} className="anfrage-form" onSubmit={absenden} noValidate aria-label="Neue Anfrage">
      {props.fehler ? (
        <div ref={meldung} className="anfrage-meldung">
          <Meldung art="fehler">{props.fehler}</Meldung>
        </div>
      ) : null}
      {/* Gesperrt, solange angelegt wird, damit nichts doppelt ankommt (wie ContactForm in Haben) */}
      <fieldset className="fieldset-plain anfrage-raster" disabled={props.busy}>
        <section className="card" aria-labelledby="anfrage-kontakt">
          <h2 id="anfrage-kontakt">Kontakt</h2>
          <div className="feld">
            <span className="feld-name" aria-hidden="true">
              Kanal
            </span>
            <Segmented label="Kanal" options={KANAL_OPTIONEN} value={kanal} onChange={setKanal} />
          </div>
          <KundeAusHaben kunde={kunde} onWahl={setKunde} />
          <div key={felder} className="stack-felder">
            <Field label="Name">
              {(c) => <input {...c} name="name" type="text" autoCapitalize="words" required defaultValue={k?.name} {...OHNE_AUTOFILL} />}
            </Field>
            <div className="feld-gitter">
              <Field label="Telefon" hint="Telefon oder E-Mail">
                {(c) => <input {...c} name="telefon" type="tel" inputMode="tel" defaultValue={k?.telefon || undefined} {...OHNE_AUTOFILL} />}
              </Field>
              <Field label="E-Mail">
                {(c) => (
                  <input
                    {...c}
                    name="email"
                    type="email"
                    inputMode="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    defaultValue={k?.email || undefined}
                    {...OHNE_AUTOFILL}
                  />
                )}
              </Field>
            </div>
            <Field label="Straße und Hausnummer">
              {(c) => <input {...c} name="strasse" type="text" defaultValue={k?.strasse || undefined} {...OHNE_AUTOFILL} />}
            </Field>
            <div className="feld-gitter anfrage-ort">
              <Field label="PLZ">
                {(c) => <input {...c} name="plz" type="text" inputMode="numeric" maxLength={5} defaultValue={k?.plz || undefined} {...OHNE_AUTOFILL} />}
              </Field>
              <Field label="Ort">
                {(c) => <input {...c} name="ort" type="text" autoCapitalize="words" required defaultValue={k?.ort || undefined} {...OHNE_AUTOFILL} />}
              </Field>
            </div>
          </div>
        </section>
        <section className="card" aria-labelledby="anfrage-wunsch">
          <h2 id="anfrage-wunsch">Anfrage</h2>
          <fieldset className="fieldset-plain">
            <legend className="feld-name">Leistungen</legend>
            <div className="anfrage-leistungen">
              {KUNDEN_LEISTUNGEN.map((l) => (
                <label key={l.schluessel} className="checkbox">
                  <input type="checkbox" name="leistungen" value={l.schluessel} />
                  {l.name}
                </label>
              ))}
            </div>
          </fieldset>
          <Field label="Wunschzeitraum" hint="z. B. „im März“ oder „vor Ostern“">
            {(c) => <input {...c} name="wunschzeitraum" type="text" {...OHNE_AUTOFILL} />}
          </Field>
          <Field label="Nachricht">{(c) => <textarea {...c} name="nachricht" rows={5} className="autogrow" maxLength={2000} />}</Field>
        </section>
      </fieldset>
    </form>
  );
}
