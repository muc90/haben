import { describe, expect, it } from "vitest";
import { telefonSchluessel, telefonSuchSchluessel } from "./telefon.ts";

describe("telefonSchluessel", () => {
  it("macht verschiedene Schreibweisen derselben Nummer gleich", () => {
    const a = telefonSchluessel("+49 160 4471208");
    expect(a).toBe("01604471208");
    expect(telefonSchluessel("0160/4471208")).toBe(a);
    expect(telefonSchluessel("0160 4471208")).toBe(a);
    expect(telefonSchluessel("0049 160 4471208")).toBe(a);
    expect(telefonSchluessel("+49 (0)160 4471208")).toBe(a);
  });

  it("gibt für leere oder zu kurze Nummern null", () => {
    expect(telefonSchluessel(null)).toBeNull();
    expect(telefonSchluessel("")).toBeNull();
    expect(telefonSchluessel("123")).toBeNull();
    expect(telefonSchluessel("abc")).toBeNull();
  });
});

describe("telefonSuchSchluessel", () => {
  it("löst die Landesvorwahl schon bei kurzer Eingabe auf", () => {
    expect(telefonSuchSchluessel("+49 160")).toBe("0160");
    expect(telefonSuchSchluessel("0049 160")).toBe("0160");
    expect(telefonSuchSchluessel("0160")).toBe("0160");
  });

  it("gibt unter 3 Ziffern null", () => {
    expect(telefonSuchSchluessel("01")).toBeNull();
    expect(telefonSuchSchluessel(null)).toBeNull();
  });
});
