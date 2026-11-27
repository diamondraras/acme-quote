import { describe, it, expect } from "vitest";
import { parseRules } from "../src/parse/rules";

describe("parseRules", () => {
  it("reads sizes, norms, materials and pack quantities", () => {
    const p = parseRules("offre pour : 20 boîtes vis CHC M8x30 inox A2, 10 bt écrous M8 inox");
    expect(p.extraction.lines).toHaveLength(2);
    expect(p.extraction.lines[0]).toMatchObject({ subfamily: "Vis métaux", norm: "DIN 912", diameter: 8, length: 30, material: "Inox A2", qty: 20, qtyUnit: "pack" });
    expect(p.extraction.lines[1]).toMatchObject({ subfamily: "Écrous", norm: "DIN 934", diameter: 8, qty: 10 });
  });
  it("splits several sizes and inherits the product for attribute-only fragments", () => {
    const p = parseRules("30 bt autoforeuses 5,5x38 + 15 bt 6,3x25");
    expect(p.extraction.lines.map((l) => [l.diameter, l.length, l.qty])).toEqual([[5.5, 38, 30], [6.3, 25, 15]]);
  });
  it("detects history references, competitor and deadlines", () => {
    const p = parseRules("comme la derniere fois les vis bardage mais 8 boites. Chez Distrifix ils me font les disques 20% moins cher", null, new Date("2026-11-23T07:00:00"));
    expect(p.extraction.historyRef).toBe("same_as_last");
    expect(p.extraction.competitor?.discountPct).toBe(20);
    expect(parseRules("Livraison sous 5 jours").extraction.deadlineHours).toBe(120);
  });
  it("derives threaded-rod quantity from the usage", () => {
    const p = parseRules("les tiges en 12 qui vont avec, on fait 60 scellements, longueur 20 cm");
    const rod = p.extraction.lines.find((l) => l.subfamily === "Tiges filetées")!;
    expect(rod.qty).toBe(12);
    expect(rod.length).toBe(1000);
  });
  it("lowers confidence when the rules leave numbers or products unexplained (coverage check)", () => {
    const p = parseRules("20 paumelles 140 mm et 10 serrures à larder axe 40");
    expect(p.coverageIssues.length).toBeGreaterThan(0);
    expect(p.confidence).toBeLessThanOrEqual(0.5);
  });
});
