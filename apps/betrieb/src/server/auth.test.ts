import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { BetriebTestDb } from "./db/test-db.ts";

// Server Functions laufen hier ohne TanStack Start: Kopfzeilen der Anfrage und Status der Antwort kommen aus diesem Objekt
const start = vi.hoisted(() => ({ anfrage: new Headers(), status: 200 }));
vi.mock("@tanstack/react-start/server", () => ({
  getRequestHeaders: () => start.anfrage,
  setResponseStatus: (status: number) => {
    start.status = status;
  },
  setCookie: () => {},
}));

const CODE = "TEST-CODE-0042";
const BASIS = "http://localhost:3100";
const konto = (email: string) => ({ name: "Inhaber", email, password: "ein-sehr-langes-passwort" });

let nummer = 0;
/** POST an /api/auth/<pfad>; jede Anfrage von einer eigenen Adresse, damit das Rate-Limit die Tests nicht ausbremst */
function anfrage(pfad: string, body: unknown, headers: Record<string, string> = {}): Request {
  nummer++;
  return new Request(`${BASIS}/api/auth${pfad}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: BASIS, "x-forwarded-for": `10.9.${nummer >> 8}.${nummer & 255}`, ...headers },
    body: JSON.stringify(body),
  });
}

describe.skipIf(!process.env.TEST_DATABASE_URL)("Anmeldung des Inhabers", () => {
  let testDb: BetriebTestDb;
  let handleAuth: typeof import("./auth.ts").handleAuth;
  let sitzung: typeof import("./auth.ts").sitzung;
  let inhaberMiddleware: typeof import("./middleware.ts").inhaberMiddleware;
  let cookie = "";

  const anlegen = (email: string, code?: string) =>
    handleAuth(anfrage("/sign-up/email", konto(email), code === undefined ? {} : { "x-betrieb-setup-code": code }));
  const konten = async () => (await testDb.sql("eigentuemer")`select email from innen.user`).map((zeile) => zeile.email as string);

  /** Ruft die Middleware so auf, wie TanStack Start es für eine Server Function täte; Status 200, wenn der Handler lief */
  async function serverFunction(headers: Headers): Promise<number> {
    start.anfrage = headers;
    start.status = 200;
    const server = (inhaberMiddleware as unknown as { options: { server: (o: { next: () => Promise<unknown> }) => Promise<unknown> } }).options.server;
    try {
      await server({ next: async () => ({ ok: true }) });
    } catch {
      if (start.status === 200) throw new Error("Middleware hat abgelehnt, ohne einen Status zu setzen");
    }
    return start.status;
  }

  beforeAll(async () => {
    const { betriebTestDb } = await import("./db/test-db.ts");
    testDb = await betriebTestDb();
    Object.assign(process.env, {
      BETRIEB_TEIL: "innen",
      BETRIEB_DATABASE_URL: testDb.url("innen"),
      BETRIEB_AUTH_URL: BASIS,
      BETRIEB_AUTH_SECRET: "test-geheimnis-mindestens-32-zeichen-lang",
      HABEN_API_URL: "http://haben.test/api",
      HABEN_API_TOKEN: "test-token",
      BETRIEB_DATEIEN: "/tmp/betrieb-test",
      BETRIEB_KUNDE_URL: "http://localhost:3101",
      BETRIEB_SETUP_CODE: CODE,
    });
    ({ handleAuth, sitzung } = await import("./auth.ts"));
    ({ inhaberMiddleware } = await import("./middleware.ts"));
  }, 60_000);

  afterAll(async () => {
    const { closeDatabase } = await import("./db/index.ts");
    await closeDatabase();
    await testDb?.close();
  });

  it("lehnt das Anlegen ohne Einrichtungscode ab", async () => {
    expect((await anlegen("inhaber@example.de")).status).toBe(403);
    expect(await konten()).toEqual([]);
  });

  it("lehnt das Anlegen mit falschem Einrichtungscode ab", async () => {
    expect((await anlegen("inhaber@example.de", "AAAA-BBBB-CCCC")).status).toBe(403);
    expect(await konten()).toEqual([]);
  });

  it("legt mit dem richtigen Code genau ein Konto an", async () => {
    expect((await anlegen("inhaber@example.de", CODE)).status).toBe(200);
    expect(await konten()).toEqual(["inhaber@example.de"]);
  });

  it("lehnt ein zweites Konto ab, auch mit dem richtigen Code", async () => {
    expect((await anlegen("zweites@example.de", CODE)).status).toBe(403);
    expect(await konten()).toEqual(["inhaber@example.de"]);
  });

  it("meldet mit E-Mail und Passwort an und setzt das Sitzungscookie", async () => {
    const antwort = await handleAuth(anfrage("/sign-in/email", { email: "inhaber@example.de", password: "ein-sehr-langes-passwort" }));
    expect(antwort.status).toBe(200);
    const gesetzt = antwort.headers.getSetCookie().find((c) => c.startsWith("better-auth.session_token="));
    expect(gesetzt).toBeDefined();
    cookie = gesetzt!.split(";")[0]!;
    expect(await sitzung(new Request(BASIS, { headers: { cookie } }))).toEqual({ userId: expect.any(String) });
  });

  it("lehnt zu große Bodys an /api/auth mit 413 ab", async () => {
    const gross = { email: "inhaber@example.de", password: "x".repeat(70 * 1024) };
    expect((await handleAuth(anfrage("/sign-in/email", gross))).status).toBe(413);
  });

  it("Server Function hinter inhaberMiddleware: ohne Cookie 401, mit Cookie 200", async () => {
    expect(await serverFunction(new Headers())).toBe(401);
    expect(await serverFunction(new Headers({ cookie: "better-auth.session_token=erfunden" }))).toBe(401);
    expect(await serverFunction(new Headers({ cookie }))).toBe(200);
  });

  it("die Datenbank lässt kein zweites Konto zu, auch an Better Auth vorbei", async () => {
    const sql = testDb.sql("innen");
    await expect(sql`insert into innen.user (id, name, email) values ('x', 'X', 'x@example.de')`).rejects.toThrow(/user_einziges_konto/);
  });

  it("legt bei gleichzeitigen Anfragen mit richtigem Code nur ein Konto an", async () => {
    await testDb.sql("eigentuemer")`delete from innen.user`;
    const antworten = await Promise.all(Array.from({ length: 6 }, (_, i) => anlegen(`gleichzeitig-${i}@example.de`, CODE)));
    const status = antworten.map((a) => a.status).sort();
    expect(status).toEqual([200, 403, 403, 403, 403, 403]);
    expect(await konten()).toHaveLength(1);
  });

  it("auch wenn alle Anfragen die Prüfung bestehen, bevor eine schreibt: ein Konto, die anderen 403", async () => {
    await testDb.sql("eigentuemer")`delete from innen.user`;
    const beobachter = testDb.sql("eigentuemer");
    const wartend = async () =>
      Number((await beobachter`select count(*) as n from pg_locks where not granted and relation = 'innen.user'::regclass`)[0]?.n ?? 0);
    let antworten: Promise<Response[]> | undefined;
    // SHARE lässt Lesen zu, hält aber jedes Schreiben an: alle sechs sehen noch kein Konto und warten dann vor dem Insert
    await testDb.sql("eigentuemer").begin(async (tx) => {
      await tx`lock table innen.user in share mode`;
      antworten = Promise.all(Array.from({ length: 6 }, (_, i) => anlegen(`wettlauf-${i}@example.de`, CODE)));
      await vi.waitFor(async () => expect(await wartend()).toBe(6), { timeout: 20_000, interval: 50 });
    });
    const status = (await antworten!).map((a) => a.status).sort();
    expect(status).toEqual([200, 403, 403, 403, 403, 403]);
    expect(await konten()).toHaveLength(1);
  }, 30_000);
});
