import { describe, expect, it } from "vitest";
import { AUTH_BODY_LIMIT, limitAuthBody, readBodyLimited } from "./body-limit.ts";

const chunked = (bytes: number) =>
  new Request("http://app:3100/api/auth/sign-out", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: new ReadableStream<Uint8Array>({
      start(controller) {
        for (let gesendet = 0; gesendet < bytes; gesendet += 16 * 1024) controller.enqueue(new Uint8Array(16 * 1024).fill(0x20));
        controller.close();
      },
    }),
    duplex: "half",
  } as RequestInit);

describe("limitAuthBody (/api/auth)", () => {
  it("die Grenze beträgt 64 KiB", () => {
    expect(AUTH_BODY_LIMIT).toBe(64 * 1024);
  });

  it("lehnt große Bodys ab, mit und ohne Content-Length", async () => {
    expect(await limitAuthBody(chunked(AUTH_BODY_LIMIT + 16 * 1024))).toBeNull();
    const angegeben = new Request("http://app:3100/api/auth/sign-in/email", {
      method: "POST",
      headers: { "Content-Length": String(AUTH_BODY_LIMIT + 1) },
      body: "{}",
    });
    expect(await limitAuthBody(angegeben)).toBeNull();
  });

  it("gibt kleine Bodys unverändert weiter, samt Methode, Headern und Adresse", async () => {
    const body = JSON.stringify({ email: "inhaber@example.de", password: "geheim" });
    const request = await limitAuthBody(
      new Request("http://app:3100/api/auth/sign-in/email", { method: "POST", headers: { "Content-Type": "application/json", Cookie: "a=b" }, body }),
    );
    expect(request?.method).toBe("POST");
    expect(request?.url).toBe("http://app:3100/api/auth/sign-in/email");
    expect(request?.headers.get("cookie")).toBe("a=b");
    expect(await request?.json()).toEqual(JSON.parse(body));
  });

  it("lässt GET ohne Body unverändert", async () => {
    const get = new Request("http://app:3100/api/auth/get-session");
    expect(await limitAuthBody(get)).toBe(get);
  });

  it("readBodyLimited bricht ab, sobald der Body größer wird", async () => {
    expect(await readBodyLimited(chunked(100 * 1024), AUTH_BODY_LIMIT)).toBeNull();
  });
});
