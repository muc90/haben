import { createCsrfMiddleware, createStart } from "@tanstack/react-start";
import { csrfOptions } from "./server/csrf.ts";
import { teilMiddleware } from "./server/teil.ts";

// Der Teil-Wächter bleibt zuerst: Der Kundenteil beantwortet nur seine Pfade, bevor irgendetwas anderes läuft
export const startInstance = createStart(() => ({
  requestMiddleware: [teilMiddleware, createCsrfMiddleware(csrfOptions)],
}));
