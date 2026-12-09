/** Body bis höchstens `limit` Bytes, auch ohne Content-Length; null, sobald er größer ist (Rest wird nicht gelesen) */
export async function readBodyLimited(request: Request, limit: number): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/**
 * /api/auth ist ohne Anmeldung erreichbar, und Better Auth liest den Body jeder POST-Route vollständig.
 * Anmeldung, Einrichtung und Passkeys senden wenige KB; mehr wird nicht gelesen, auch ohne Content-Length (chunked).
 */
export const AUTH_BODY_LIMIT = 64 * 1024;

/** Der Body begrenzt gelesen und neu verpackt; null, wenn er größer als AUTH_BODY_LIMIT ist */
export async function limitAuthBody(request: Request): Promise<Request | null> {
  if (request.method === "GET" || request.method === "HEAD" || !request.body) return request;
  if (Number(request.headers.get("content-length") ?? 0) > AUTH_BODY_LIMIT) return null;
  const bytes = await readBodyLimited(request, AUTH_BODY_LIMIT);
  if (!bytes) return null;
  return new Request(request.url, { method: request.method, headers: request.headers, body: bytes, signal: request.signal });
}

export type Zeitlimits = { stillstandMs: number; gesamtMs: number };

/**
 * Wie readBodyLimited, aber mit Zeitgrenzen gegen tröpfelnde Uploads: "zeit", wenn `stillstandMs` lang kein Stück kommt oder der
 * ganze Body länger als `gesamtMs` dauert; "zu_gross" über `limit`. In beiden Fällen wird der Strom abgebrochen.
 */
export async function readBodyZeitlich(request: Request, limit: number, z: Zeitlimits): Promise<Uint8Array<ArrayBuffer> | "zu_gross" | "zeit"> {
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const ende = Date.now() + z.gesamtMs;
  const chunks: Uint8Array[] = [];
  let size = 0;
  const abbrechen = () => {
    // Nicht abwarten: Ein hängender Strom soll den Aufrufer nicht festhalten
    reader.cancel().catch(() => {});
  };
  for (;;) {
    const frist = Math.min(z.stillstandMs, ende - Date.now());
    if (frist <= 0) {
      abbrechen();
      return "zeit";
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const zeitum = new Promise<"zeit">((r) => {
      timer = setTimeout(() => r("zeit"), frist);
    });
    const stueck = await Promise.race([reader.read(), zeitum]).finally(() => clearTimeout(timer));
    if (stueck === "zeit") {
      abbrechen();
      return "zeit";
    }
    if (stueck.done) break;
    size += stueck.value.byteLength;
    if (size > limit) {
      abbrechen();
      return "zu_gross";
    }
    chunks.push(stueck.value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}
