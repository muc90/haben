import { createServerFn } from "@tanstack/react-start";
import { env } from "../env.ts";
import { inhaberMiddleware } from "../middleware.ts";

/** Adresse von Haben im Browser für den Link „Zu Haben“ (HABEN_OEFFENTLICHE_URL); leer, wenn nicht gesetzt (nur Innenteil, nur angemeldet) */
export const habenLink = createServerFn({ method: "GET" })
  .middleware([inhaberMiddleware])
  .handler(async () => {
    const e = env();
    return e.teil === "innen" ? (e.habenOeffentlicheUrl ?? "") : "";
  });
