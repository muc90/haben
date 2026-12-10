// Ein Menü für alles auf der Tafel (Entwurf: #popup, .menue-punkt): ⋯ an Karten, Mittagspause und Tageskopf, „Eintragen ▾“
// und das Menü nach dem Markieren. Base UI (@base-ui/react/menu) bringt Tastatur (↑/↓, Pos1/Ende, Esc), Fokus zurück an den
// Auslöser und Schließen bei Klick daneben. Ohne Auslöser öffnet es an einem Punkt (Mauszeiger nach dem Markieren).
import { Menu } from "@base-ui/react/menu";
import { type ReactNode, useRef } from "react";
import { Icon } from "../Icon.tsx";

export type MenuePunkt =
  | { art: "punkt"; text: ReactNode; onWahl: () => void; aus?: boolean; gefahr?: boolean }
  | { art: "titel"; text: string }
  | { art: "trenn" }
  | { art: "wahl"; titel: string; wert: string; optionen: readonly { wert: string; text: string }[]; onWahl: (wert: string) => void };

/** Kurzformen für die Listen der Menüs */
export const punkt = (text: ReactNode, onWahl: () => void, extra: { aus?: boolean; gefahr?: boolean } = {}): MenuePunkt => ({
  art: "punkt",
  text,
  onWahl,
  ...extra,
});
export const titel = (text: string): MenuePunkt => ({ art: "titel", text });
export const TRENN: MenuePunkt = { art: "trenn" };

/** Die Punkte entstehen erst, wenn das Menü offen ist (viele Karten, wenige offene Menüs) */
function Punkte({ punkte }: { punkte: () => readonly MenuePunkt[] }) {
  return punkte().map((p, i) => {
    // Schlüssel nach Art und Stelle: in derselben Liste nie doppelt
    const k = `${p.art}-${i}`;
    if (p.art === "titel")
      return (
        <div key={k} className="menue-titel" role="presentation">
          {p.text}
        </div>
      );
    if (p.art === "trenn") return <Menu.Separator key={k} className="menue-trenn" />;
    if (p.art === "wahl")
      return (
        <Menu.Group key={k}>
          <Menu.GroupLabel className="menue-titel">{p.titel}</Menu.GroupLabel>
          <Menu.RadioGroup value={p.wert} onValueChange={(w: string) => p.onWahl(w)}>
            {p.optionen.map((o) => (
              <Menu.RadioItem key={`o-${o.wert}`} value={o.wert} className="pt-punkt" closeOnClick>
                {o.text}
                <Menu.RadioItemIndicator className="pt-punkt-haken">
                  <Icon name="check" size={14} />
                </Menu.RadioItemIndicator>
              </Menu.RadioItem>
            ))}
          </Menu.RadioGroup>
        </Menu.Group>
      );
    return (
      <Menu.Item key={k} className={`pt-punkt${p.gefahr ? " gefahr" : ""}`} disabled={p.aus} onClick={p.onWahl}>
        {p.text}
      </Menu.Item>
    );
  });
}

function Inhalt(props: { label: string; punkte: () => readonly MenuePunkt[]; anker?: { x: number; y: number } | null; fokus?: () => HTMLElement | null }) {
  const anker = props.anker;
  const virtuell = anker ? { getBoundingClientRect: () => DOMRect.fromRect({ x: anker.x, y: anker.y, width: 0, height: 0 }) } : undefined;
  return (
    <Menu.Portal>
      <Menu.Positioner className="pt-menue-lage" sideOffset={4} align={anker ? "start" : "end"} anchor={virtuell} collisionPadding={8}>
        <Menu.Popup className="pt-menue" aria-label={props.label} finalFocus={props.fokus ? () => props.fokus?.() ?? true : undefined}>
          <Punkte punkte={props.punkte} />
        </Menu.Popup>
      </Menu.Positioner>
    </Menu.Portal>
  );
}

/** ⋯-Knopf mit Menü; `klasse` für die Lage (Karte, Tageskopf), `inhalt` statt der drei Punkte („Eintragen ▾“) */
export function MenueKnopf(props: { label: string; punkte: () => readonly MenuePunkt[]; klasse?: string; inhalt?: ReactNode }) {
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger className={props.klasse ?? "btn-mini"} aria-label={props.inhalt ? undefined : props.label}>
        {props.inhalt ?? <Icon name="more" size={16} />}
      </Menu.Trigger>
      <Inhalt label={props.label} punkte={props.punkte} />
    </Menu.Root>
  );
}

/**
 * Menü an einem Punkt des Bildschirms (nach dem Markieren), von außen geöffnet und geschlossen. Ohne Auslöser geht der
 * Fokus beim Schließen an `fokus` (das ⋯ des Tages). Die Punkte bleiben beim Ausblenden stehen.
 */
export function PunktMenue(props: {
  label: string;
  punkte: () => readonly MenuePunkt[];
  anker: { x: number; y: number } | null;
  zu: () => void;
  fokus: () => HTMLElement | null;
}) {
  const zuletzt = useRef<{ punkte: readonly MenuePunkt[]; anker: { x: number; y: number } } | null>(null);
  if (props.anker) zuletzt.current = { punkte: props.punkte(), anker: props.anker };
  // Den Fokus-Ort merken, solange der markierte Bereich noch da ist
  const ziel = useRef<HTMLElement | null>(null);
  if (props.anker) ziel.current = props.fokus();
  return (
    <Menu.Root open={props.anker !== null} onOpenChange={(offen) => !offen && props.zu()} modal={false}>
      <Inhalt
        label={props.label}
        punkte={() => zuletzt.current?.punkte ?? []}
        anker={props.anker ?? zuletzt.current?.anker ?? null}
        fokus={() => ziel.current}
      />
    </Menu.Root>
  );
}
