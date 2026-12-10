// Kleine Rechnungen mit Zeitspannen [start, ende) in Minuten ab Mitternacht
export type Spanne = { start: number; ende: number };

export const laenge = (s: Spanne) => s.ende - s.start;

export const ueberlappt = (a: Spanne, b: Spanne) => a.start < b.ende && b.start < a.ende;

/** Teile von `fenster`, die von keiner der `belegt`-Spannen bedeckt sind, nach Zeit sortiert */
export function abziehen(fenster: Spanne, belegt: Spanne[]): Spanne[] {
  const reste: Spanne[] = [];
  let ab = fenster.start;
  for (const b of [...belegt].sort((x, y) => x.start - y.start)) {
    if (b.ende <= ab || laenge(b) <= 0) continue;
    if (b.start >= fenster.ende) break;
    if (b.start > ab) reste.push({ start: ab, ende: b.start });
    ab = Math.max(ab, b.ende);
  }
  if (ab < fenster.ende) reste.push({ start: ab, ende: fenster.ende });
  return reste;
}

/** Nimmt `minuten` vom Ende der Lücken weg (Puffer und Überlauf liegen am Ende der freien Zeit) */
export function hintenKuerzen(luecken: Spanne[], minuten: number): Spanne[] {
  const reste = luecken.map((l) => ({ ...l }));
  let rest = minuten;
  for (const l of [...reste].reverse()) {
    if (rest <= 0) break;
    const weg = Math.min(rest, laenge(l));
    l.ende -= weg;
    rest -= weg;
  }
  return reste.filter((l) => laenge(l) > 0);
}
