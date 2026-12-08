import innenCss from "./innen.css?url";
import kundeCss from "./kunde.css?url";

/** Stylesheets je Teil: Die Rahmen und Seiten des Innenteils laden nur innen.css, die des Kundenteils nur kunde.css */
export const innenLinks = [{ rel: "stylesheet", href: innenCss }];
export const kundeLinks = [{ rel: "stylesheet", href: kundeCss }];
