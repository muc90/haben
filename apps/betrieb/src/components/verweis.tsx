import { Link } from "@tanstack/react-router";
import type { ComponentType, MouseEventHandler, ReactNode } from "react";

/** Link in Rahmen und Seiten: im Router ein `Link` (kein Neuladen), ohne Router (Test) ein einfaches `<a>` */
export type VerweisKomponente = ComponentType<{
  to: string;
  className?: string;
  "aria-label"?: string;
  "aria-current"?: "page";
  "data-status"?: string;
  onClick?: MouseEventHandler;
  children: ReactNode;
}>;

export const EinfacherVerweis: VerweisKomponente = ({ to, children, ...rest }) => (
  <a href={to} {...rest}>
    {children}
  </a>
);

/** Ein Ziel mit `?bereich=…` geht als Suchparameter an den Router, `#foto-link` als Sprungmarke; die Pfade stammen aus festen Listen der Seiten */
export const RouterVerweis: VerweisKomponente = ({ to, ...rest }) => {
  const [ohneMarke = "/", hash] = to.split("#");
  const [pfad = "/", query] = ohneMarke.split("?");
  return <Link to={pfad as "/"} search={query ? (Object.fromEntries(new URLSearchParams(query)) as never) : undefined} hash={hash} {...rest} />;
};
