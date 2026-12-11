import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { VerlaufReiter } from "./VerlaufReiter.tsx";

describe("VerlaufReiter", () => {
  it("ohne Einträge steht ein Satz statt einer leeren Liste", () => {
    const html = renderToStaticMarkup(createElement(VerlaufReiter, { eintraege: [] }));
    expect(html).toContain("Noch kein Verlauf.");
    expect(html).not.toContain("<ol");
  });

  it("mit Einträgen steht die Liste", () => {
    const html = renderToStaticMarkup(
      createElement(VerlaufReiter, { eintraege: [{ am: new Date("2026-12-03T10:00:00Z"), text: "Anfrage eingegangen", vomKunden: true }] }),
    );
    expect(html).toContain("<ol");
    expect(html).not.toContain("Noch kein Verlauf.");
  });
});
