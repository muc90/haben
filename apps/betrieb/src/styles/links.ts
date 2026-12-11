import { THEME_SCRIPT } from "../lib/theme.ts";
import innenCss from "./innen.css?url";
import annahmeCss from "./annahme.css?url";
import kundeCss from "./kunde.css?url";

/** Stylesheets je Teil: Die Rahmen und Seiten des Innenteils laden nur innen.css, die des Kundenteils nur kunde.css */
export const innenLinks = [{ rel: "stylesheet", href: innenCss }];
export const kundeLinks = [{ rel: "stylesheet", href: kundeCss }];
/** Annahmeseite (/k/a/…): dazu ihre eigenen Regeln */
export const annahmeLinks = [...kundeLinks, { rel: "stylesheet", href: annahmeCss }];

/** Modus (hell, dunkel, System) vor dem ersten Zeichnen; nur im Innenteil, nie im Kundenteil oder in __root */
export const innenScripts = [{ children: THEME_SCRIPT }];
