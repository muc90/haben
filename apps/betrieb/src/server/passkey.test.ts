import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { BetriebTestDb } from "./db/test-db.ts";

const CODE = "TEST-CODE-0042";
const BASIS = "http://localhost:3100";
const PASSWORT = "ein-sehr-langes-passwort";
const NUR_PASSKEY = "Das ist dein einziger Passkey und es gibt kein Passwort. Lege zuerst einen weiteren Passkey an.";

let nummer = 0;
/** Anfrage an /api/auth/<pfad>; jede von einer eigenen Adresse, damit das Rate-Limit die Tests nicht ausbremst */
function anfrage(pfad: string, body?: unknown, cookie?: string): Request {
  nummer++;
  const headers: Record<string, string> = { origin: BASIS, "x-forwarded-for": `10.8.${nummer >> 8}.${nummer & 255}` };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (cookie) headers.cookie = cookie;
  if (pfad.startsWith("/sign-up/")) headers["x-betrieb-setup-code"] = CODE;
  return new Request(`${BASIS}/api/auth${pfad}`, {
    method: body === undefined ? "GET" : "POST",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe.skipIf(!process.env.TEST_DATABASE_URL)("Passkeys des Inhabers", () => {
  let testDb: BetriebTestDb;
  let handleAuth: typeof import("./auth.ts").handleAuth;
  let cookie = "";
  let userId = "";

  const passkeys = async () => (await testDb.sql("eigentuemer")`select id from innen.passkey order by id`).map((z) => z.id as string);
  const einfuegen = (id: string) =>
    testDb.sql("eigentuemer")`
      insert into innen.passkey (id, name, public_key, user_id, credential_id, counter, device_type, backed_up, created_at)
      values (${id}, ${id}, 'k', ${userId}, ${`cred-${id}`}, 0, 'singleDevice', false, now())`;
  const entfernen = async (id: string) => handleAuth(anfrage("/passkey/delete-passkey", { id }, cookie));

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
    ({ handleAuth } = await import("./auth.ts"));
    const angelegt = await handleAuth(anfrage("/sign-up/email", { name: "Inhaber", email: "inhaber@example.de", password: PASSWORT }));
    expect(angelegt.status).toBe(200);
    const antwort = await handleAuth(anfrage("/sign-in/email", { email: "inhaber@example.de", password: PASSWORT }));
    cookie = antwort.headers
      .getSetCookie()
      .find((c) => c.startsWith("better-auth.session_token="))!
      .split(";")[0]!;
    userId = ((await testDb.sql("eigentuemer")`select id from innen.user`)[0]?.id as string) ?? "";
  }, 60_000);

  afterAll(async () => {
    const { closeDatabase } = await import("./db/index.ts");
    await closeDatabase();
    await testDb?.close();
  });

  it("ein Passkey lässt sich nur mit Sitzung anlegen", async () => {
    expect((await handleAuth(anfrage("/passkey/generate-register-options"))).status).toBe(401);
    expect((await handleAuth(anfrage("/passkey/generate-register-options", undefined, cookie))).status).toBe(200);
    const ohne = await handleAuth(anfrage("/passkey/verify-registration", { response: {}, name: "x" }));
    expect(ohne.status).toBe(401);
  });

  it("der Passkey trägt im Schlüsselbund die E-Mail des Kontos, auch wenn der Client einen anderen Namen schickt", async () => {
    const antwort = await handleAuth(anfrage("/passkey/generate-register-options?name=Betrieb", undefined, cookie));
    expect(antwort.status).toBe(200);
    expect(((await antwort.json()) as { user: { name: string } }).user.name).toBe("inhaber@example.de");
  });

  it("lehnt einen Namen über 60 Zeichen oder ohne Zeichen beim Umbenennen ab", async () => {
    await einfuegen("p1");
    expect((await handleAuth(anfrage("/passkey/update-passkey", { id: "p1", name: "x".repeat(61) }, cookie))).status).toBe(400);
    expect((await handleAuth(anfrage("/passkey/update-passkey", { id: "p1", name: "  " }, cookie))).status).toBe(400);
    expect((await handleAuth(anfrage("/passkey/update-passkey", { id: "p1", name: "Laptop" }, cookie))).status).toBe(200);
    await testDb.sql("eigentuemer")`delete from innen.passkey`;
  });

  it("erlaubt, den letzten Passkey zu entfernen, solange ein Passwort da ist", async () => {
    await einfuegen("p1");
    expect((await entfernen("p1")).status).toBe(200);
    expect(await passkeys()).toEqual([]);
  });

  it("lehnt das Entfernen des letzten Passkeys ohne Passwort ab, mit Meldung", async () => {
    await testDb.sql("eigentuemer")`update innen.account set password = null where provider_id = 'credential'`;
    await einfuegen("p1");
    const antwort = await entfernen("p1");
    expect(antwort.status).toBe(400);
    expect(await antwort.json()).toMatchObject({ code: "PASSKEY_MINIMUM", message: NUR_PASSKEY });
    expect(await passkeys()).toEqual(["p1"]);
  });

  it("ohne Passwort darf ein Passkey gehen, solange ein anderer bleibt", async () => {
    await einfuegen("p2");
    expect((await entfernen("p1")).status).toBe(200);
    expect(await passkeys()).toEqual(["p2"]);
  });
});
