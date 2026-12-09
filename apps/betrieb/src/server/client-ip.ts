import { createClientIp } from "@speicherstadt/auth-security/client-ip";

/**
 * Wie in Haben (apps/web/src/server/client-ip.ts): Loopback und private Netze gelten als Proxy, aber nur einer. So zählt nur der
 * letzte Eintrag in X-Forwarded-For, den der Proxy geschrieben hat; wer die App direkt erreicht, kann keine Adresse vorgeben.
 */
const STANDARD_PROXYS = ["127.0.0.0/8", "::1", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "fc00::/7"];

/** Header, in dem handleAuth Better Auth die ermittelte Adresse übergibt; ein mitgeschickter Wert wird immer ersetzt */
export const CLIENT_IP_HEADER = "x-betrieb-client-ip";

const ermitteln = createClientIp({ trustedProxies: STANDARD_PROXYS, maxProxies: 1 });

/** Direkte Gegenstelle aus node:http (Nitro hängt sie an runtime.node.req); ohne sie kam die Anfrage aus dem Prozess selbst */
function gegenstelle(request: Request): string {
  const node = (request as { runtime?: { node?: { req?: { socket?: { remoteAddress?: string } } } } }).runtime?.node;
  return node ? (node.req?.socket?.remoteAddress ?? "") : "127.0.0.1";
}

/** Die ermittelte Adresse des Clients; null, wenn keine zu bestimmen ist */
export function clientIpVon(request: Request): string | null {
  return ermitteln(request.headers, gegenstelle(request)) || null;
}

/** Kopie der Anfrage mit der ermittelten Adresse in CLIENT_IP_HEADER, ohne einen mitgeschickten Wert */
export function mitClientIp(request: Request): Request {
  const headers = new Headers(request.headers);
  headers.delete(CLIENT_IP_HEADER);
  const ip = clientIpVon(request);
  if (ip) headers.set(CLIENT_IP_HEADER, ip);
  // Nicht new Request(request, { headers }): Bun übernimmt bei leeren Headers wieder die der alten Anfrage
  return new Request(request.url, { method: request.method, headers, body: request.body, signal: request.signal, duplex: "half" } as RequestInit);
}
