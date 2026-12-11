import { createFileRoute } from "@tanstack/react-router";
import { createIsomorphicFn } from "@tanstack/react-start";
import { AnnahmeSeite } from "../../../components/annahme/AnnahmeSeite.tsx";
import { AuftragSeite } from "../../../components/annahme/AuftragSeite.tsx";
import { Auskunft, LinkUngueltig } from "../../../components/annahme/Auskunft.tsx";
import { KundeFehler } from "../../../components/Fehlerseite.tsx";
import { KundeRahmen } from "../../../components/KundeRahmen.tsx";
import type { AngebotSeitenStand } from "../../../lib/annahme.ts";
import { angebotAdresse } from "../../../lib/annahme-api.ts";
import { angebotStandVomServer } from "../../../server/kunde/angebot-umgebung.ts";
import { annahmeLinks } from "../../../styles/links.ts";

type Geladen = { art: "stand"; stand: AngebotSeitenStand } | { art: "ungueltig"; telefon: string | null } | { art: "fehler"; meldung: string };

/** Auf dem Server direkt, im Browser relativ; nie über Server Functions (im Kundenteil gesperrt) */
const standAbrufen = createIsomorphicFn()
  .server((token: string) => angebotStandVomServer(token))
  .client((token: string) => fetch(angebotAdresse(token), { cache: "no-store" }));

async function standLaden(token: string): Promise<Geladen> {
  const res = await standAbrufen(token);
  const daten = (await res.json().catch(() => null)) as (AngebotSeitenStand & { meldung?: string }) | null;
  // Auch ein ungültiger Link bekommt die Nummer des Betriebs (BETRIEB_TELEFON), wenn eine eingestellt ist
  if (res.status === 404) return { art: "ungueltig", telefon: typeof daten?.telefon === "string" ? daten.telefon : null };
  if (res.ok && daten) return { art: "stand", stand: daten };
  // 429 nach zu vielen ungültigen Aufrufen, 500 mit Fehler-ID: die Meldung des Servers; alles andere landet auf der Fehlerseite
  if ((res.status === 429 || res.status === 500) && typeof daten?.meldung === "string") return { art: "fehler", meldung: daten.meldung };
  throw new Error(`Stand der Annahmeseite: HTTP ${res.status}`);
}

/** Annahmeseite für Kunden: der Link aus der Mail mit dem Angebot. Nach der Annahme zeigt dieselbe Adresse „Ihr Auftrag“. */
export const Route = createFileRoute("/k/a/$token")({
  head: () => ({ meta: [{ title: "Ihr Angebot · Tectovia" }, { name: "robots", content: "noindex" }], links: annahmeLinks }),
  loader: ({ params }) => standLaden(params.token),
  // Der Stand ändert sich mit jeder Annahme; nie aus dem Zwischenspeicher des Routers
  staleTime: 0,
  gcTime: 0,
  component: AngebotRoute,
  errorComponent: KundeFehler,
});

function AngebotRoute() {
  const geladen = Route.useLoaderData();
  const { token } = Route.useParams();
  if (geladen.art === "ungueltig") return <LinkUngueltig telefon={geladen.telefon} />;
  if (geladen.art === "fehler") {
    return (
      <KundeRahmen titel="Das hat leider nicht geklappt">
        <p>{geladen.meldung}</p>
      </KundeRahmen>
    );
  }
  const { stand } = geladen;
  if (stand.stand === "offen") return <AnnahmeSeite token={token} stand={stand} />;
  if (stand.stand === "angenommen") return <AuftragSeite token={token} stand={stand} />;
  return <Auskunft stand={stand} token={token} />;
}
