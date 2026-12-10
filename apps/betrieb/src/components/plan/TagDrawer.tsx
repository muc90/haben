// Ein Tag der Zeitleiste im Drawer (Wunsch des Inhabers, Doppelklick auf den Tag): derselbe Drawer wie die Details (Base UI,
// rechts; unter 900 px ein Blatt von unten). Darin die Woche mit nur diesem Tag: Zeitachse 7–18 Uhr, Spalte mit allen
// Rechtecken nach Uhrzeit (Zeitachse/TagSpalte, kein eigener Zeichner). Wählen, ⋯, Details, Ziehen und Markieren laufen
// über die Bedienung der Tafel wie in der Woche. „Woche öffnen“ springt in die Woche dieses Tages.
import { Drawer } from "@base-ui/react/drawer";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useRef } from "react";
import { planSuche } from "../../lib/plan/ansicht.ts";
import type { TagHinweise } from "../../lib/plan/hinweise.ts";
import { montagVon, tagLang } from "../../lib/plan/woche.ts";
import type { EintragAnzeige, PlanStand } from "../../server/plan/stand.ts";
import { Icon } from "../Icon.tsx";
import { useBlatt } from "./use-blatt.ts";
import type { KartenBedienung } from "./Eintrag.tsx";
import { merkeFokusTag, sichtbar } from "./fokus.ts";
import { Zeitachse } from "./Zeitachse.tsx";

type Props = {
  /** Gezeigter Tag; null = zu */
  datum: string | null;
  stand: PlanStand;
  heute: string;
  hinweise: Map<string, TagHinweise>;
  eintragVon: Map<string, EintragAnzeige>;
  bedienung: KartenBedienung;
  zu: () => void;
  /** Die Details, solange der Tag offen ist: als verschachtelter Drawer (Esc schließt nur den obersten, Fokus zurück zur Karte) */
  children?: ReactNode;
};

/** Der Stand mit nur diesem Tag (die Zeitleiste hat 56 Tage geladen; keine neue Anfrage) */
export function tagStand(stand: PlanStand, datum: string): PlanStand | null {
  const tag = stand.tage.find((t) => t.datum === datum);
  return tag ? { ...stand, von: datum, bis: datum, tage: [tag] } : null;
}

/** Fokus nach dem Schließen: zurück auf den Tag der Zeitleiste, sonst wohin Base UI ihn gibt */
const zelleVon = (datum: string) => sichtbar(`.zl-tag[data-datum="${CSS.escape(datum)}"]`);

export function TagDrawer(props: Props) {
  const blatt = useBlatt();
  const { children, ...ohneKinder } = props;
  // Beim Schließen bleibt der Inhalt stehen, bis der Drawer hinausgefahren ist (auch wenn danach die Woche geladen ist)
  const zuletzt = useRef<{ datum: string; stand: PlanStand } | null>(null);
  const jetzt = props.datum ? tagStand(props.stand, props.datum) : null;
  if (props.datum && jetzt) zuletzt.current = { datum: props.datum, stand: jetzt };
  const z = zuletzt.current;
  return (
    <Drawer.Root open={props.datum !== null && jetzt !== null} onOpenChange={(offen) => !offen && props.zu()} swipeDirection={blatt ? "down" : "right"}>
      <Drawer.Portal>
        <Drawer.Backdrop className="pt-drawer-hinten" />
        <Drawer.Viewport className="pt-drawer-bahn">
          <Drawer.Popup className="pt-drawer pt-tag-drawer" finalFocus={() => (z ? zelleVon(z.datum) : null) ?? true}>
            {z ? <TagInhalt {...ohneKinder} datum={z.datum} stand={z.stand} /> : null}
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
      {children}
    </Drawer.Root>
  );
}

function TagInhalt(props: Omit<Props, "children"> & { datum: string }) {
  const d = props.datum;
  return (
    <>
      <div className="sheet-griff" aria-hidden="true" />
      <div className="drawer-kopf">
        <div>
          <Drawer.Title className="drawer-titel">{tagLang(d)}</Drawer.Title>
          <Drawer.Description className="visually-hidden">Ablauf des Tages nach Uhrzeit</Drawer.Description>
        </div>
        <div className="drawer-knoepfe">
          <Link
            to="/plan"
            search={planSuche({ montag: montagVon(d), heuteMontag: montagVon(props.heute), ansicht: "woche", tag: d })}
            className="btn btn-sm"
            onClick={(ev) => {
              if (ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
              merkeFokusTag(d);
              props.zu();
            }}
          >
            Woche öffnen
          </Link>
          <Drawer.Close className="btn btn-ghost btn-icon" aria-label="Tag schließen">
            <Icon name="close" />
          </Drawer.Close>
        </div>
      </div>
      <div className="drawer-rumpf">
        {/* .pt-seite: die Regeln der Tafel (Karten, Raster) gelten auch hier im Portal */}
        <div className="pt-seite pt-tag-tafel">
          <Zeitachse stand={props.stand} heute={props.heute} hinweise={props.hinweise} eintragVon={props.eintragVon} bedienung={props.bedienung} />
        </div>
      </div>
    </>
  );
}
