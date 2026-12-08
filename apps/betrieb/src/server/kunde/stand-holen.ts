/**
 * Stand der Foto-Seite für das Rendern auf dem Server: über die eigene Adresse des Kundenteils, wie der Browser auch. Die Adresse
 * des Kunden geht als X-Forwarded-For mit; der Aufruf kommt über Loopback, das als ein Proxy gilt (client-ip.ts). So zählen
 * Fehlversuche je Kunde und nicht für alle zusammen auf der Adresse des Servers.
 */
import { getRequest } from "@tanstack/react-start/server";
import { clientIpVon } from "../client-ip.ts";
import { env } from "../env.ts";

export async function standVomServer(token: string): Promise<Response> {
  const ip = clientIpVon(getRequest());
  return fetch(`${env().authUrl}/api/kunde/fotos/${encodeURIComponent(token)}`, { headers: ip ? { "X-Forwarded-For": ip } : {}, cache: "no-store" });
}
