import { createFileRoute } from "@tanstack/react-router";
import { createIsomorphicFn } from "@tanstack/react-start";
import { useState } from "react";
import { KundeFehler } from "../../../components/Fehlerseite.tsx";
import { Danke } from "../../../components/fotoseite/Danke.tsx";
import { FotoSeite } from "../../../components/fotoseite/FotoSeite.tsx";
import { KundeRahmen } from "../../../components/KundeRahmen.tsx";
import { UngueltigerLink } from "../../../components/UngueltigerLink.tsx";
import type { FotoStand } from "../../../lib/fotoseite.ts";
import { standVomServer } from "../../../server/kunde/stand-holen.ts";
import { kundeLinks } from "../../../styles/links.ts";

type Geladen = { art: "stand"; stand: FotoStand } | { art: "ungueltig" } | { art: "fehler"; meldung: string };

/** Auf dem Server über die eigene Adresse des Kundenteils, im Browser relativ; nie über Server Functions (im Kundenteil gesperrt) */
const standAbrufen = createIsomorphicFn()
  .server((token: string) => standVomServer(token))
  .client((token: string) => fetch(`/api/kunde/fotos/${encodeURIComponent(token)}`, { cache: "no-store" }));

async function standLaden(token: string): Promise<Geladen> {
  const res = await standAbrufen(token);
  if (res.status === 404) return { art: "ungueltig" };
  const daten = (await res.json().catch(() => null)) as (FotoStand & { meldung?: string }) | null;
  if (res.ok && daten) return { art: "stand", stand: daten };
  // 429 nach zu vielen ungültigen Aufrufen, 500 mit Fehler-ID: die Meldung des Servers; alles andere landet auf der Fehlerseite
  if ((res.status === 429 || res.status === 500) && typeof daten?.meldung === "string") return { art: "fehler", meldung: daten.meldung };
  throw new Error(`Stand der Foto-Seite: HTTP ${res.status}`);
}

/** Foto-Seite für Kunden: der persönliche Link aus der E-Mail. Nach dem Abschicken zeigt dieselbe Adresse nur noch den Dank. */
export const Route = createFileRoute("/k/f/$token")({
  head: () => ({ meta: [{ title: "Fotos für Ihren Festpreis · Tectovia" }, { name: "robots", content: "noindex" }], links: kundeLinks }),
  loader: ({ params }) => standLaden(params.token),
  // Der Stand gehört dem Kunden und ändert sich mit jeder Eingabe; nie aus dem Zwischenspeicher des Routers
  staleTime: 0,
  gcTime: 0,
  component: FotoRoute,
  errorComponent: KundeFehler,
});

function FotoRoute() {
  const geladen = Route.useLoaderData();
  const { token } = Route.useParams();
  const [abgeschickt, setAbgeschickt] = useState<{ erledigtAm: string; fotoZahl: number } | null>(null);

  if (geladen.art === "ungueltig") return <UngueltigerLink />;
  if (geladen.art === "fehler") {
    return (
      <KundeRahmen titel="Das hat leider nicht geklappt">
        <p>{geladen.meldung}</p>
      </KundeRahmen>
    );
  }
  const { stand } = geladen;
  if (abgeschickt || stand.erledigtAm) {
    return (
      <Danke
        stand={stand}
        erledigtAm={abgeschickt?.erledigtAm ?? stand.erledigtAm ?? ""}
        fotoZahl={abgeschickt?.fotoZahl ?? stand.fotos.length}
        geradeAbgeschickt={abgeschickt !== null}
      />
    );
  }
  return <FotoSeite token={token} stand={stand} onAbgeschickt={(erledigtAm, fotoZahl) => setAbgeschickt({ erledigtAm, fotoZahl })} />;
}
