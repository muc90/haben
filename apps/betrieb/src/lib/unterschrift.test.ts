import { describe, expect, it } from "vitest";
import { unterschriftGueltig } from "./unterschrift.ts";

const PNG = "data:image/png;base64,";
/** Beginn jedes PNG (Signatur 89 50 4E 47 0D 0A 1A 0A) in Base64 */
const KOPF = "iVBORw0KGgo";

describe("unterschriftGueltig", () => {
  it("nimmt ein PNG als Data-URL zwischen 500 und 300 000 Zeichen, Base64 in Vierergruppen", () => {
    expect(unterschriftGueltig(`${PNG}${KOPF}${"A".repeat(501)}`)).toBe(true);
    expect(unterschriftGueltig(`${PNG}${KOPF}${"A".repeat(299_976 - KOPF.length - 1)}=`)).toBe(true);
  });

  it("lehnt zu kurz und zu lang ab", () => {
    expect(unterschriftGueltig(`${PNG}${KOPF}AAAA`)).toBe(false);
    expect(unterschriftGueltig(`${PNG}${KOPF}${"A".repeat(300_000)}`)).toBe(false);
  });

  it("lehnt andere Formate, ungültiges Base64 und Nicht-PNG-Inhalt ab", () => {
    expect(unterschriftGueltig(`data:image/jpeg;base64,${KOPF}${"A".repeat(601)}`)).toBe(false);
    expect(unterschriftGueltig(`data:image/svg+xml;base64,${KOPF}${"A".repeat(601)}`)).toBe(false);
    expect(unterschriftGueltig(`${PNG}${KOPF}${"A".repeat(600)}!`)).toBe(false);
    expect(unterschriftGueltig(`${PNG}${KOPF}${"A".repeat(599)}=A`)).toBe(false);
    expect(unterschriftGueltig(`${PNG}${"A".repeat(612)}`)).toBe(false);
    expect(unterschriftGueltig(` ${PNG}${KOPF}${"A".repeat(601)}`)).toBe(false);
  });
});
