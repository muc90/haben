// Sprungleiste am Handy (Entwurf phase-6-eingang.html): eine Leiste mit drei Feldern, bleibt unter der Kopfleiste stehen.
// Am Desktop blendet das Stylesheet sie aus.
export type SprungZiel = "zutun" | "wartet" | "angenommen";

const FELDER: { id: SprungZiel; text: string }[] = [
  { id: "zutun", text: "Zu tun" },
  { id: "wartet", text: "Wartet" },
  { id: "angenommen", text: "Angenommen" },
];

export function SprungLeiste(props: { anzahl: Record<SprungZiel, number>; onSprung: (ziel: SprungZiel) => void }) {
  return (
    <nav className="sprung" aria-label="Springen zu">
      <div className="sprung-leiste">
        {FELDER.map((f) => (
          <a
            key={f.id}
            href={`#g-${f.id}`}
            onClick={(e) => {
              e.preventDefault();
              props.onSprung(f.id);
            }}
          >
            {f.text} <b>{props.anzahl[f.id]}</b>
          </a>
        ))}
      </div>
    </nav>
  );
}
