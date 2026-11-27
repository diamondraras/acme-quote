import { describe, it, expect } from "vitest";
import { chooseSupplier } from "../src/catalog/supplier";
import type { CatalogItem, ExtractedLine } from "../src/types";

const it_ = (supplier: string, pack: number, price: number, stock: number, lead = 5): CatalogItem => ({ sapRef: supplier, supplier, supplierRef: null, label: "x", family: "V", subfamily: "Vis métaux",
  diameter: 6, length: 20, material: "Inox A2", finish: null, norm: "DIN 933", packSize: pack, saleUnit: "boîte", purchasePrice: price, stock, leadTimeDays: lead, equivalenceKey: "k" });
const ln = (qty: number, qtyUnit: ExtractedLine["qtyUnit"]): ExtractedLine => ({ raw: "x", subfamily: "Vis métaux", norm: null, diameter: 6, length: 20, material: null, keywords: [], qty, qtyUnit, confidence: 1, fromHistory: false });

describe("chooseSupplier", () => {
  it("compares price per piece across different pack sizes", () => {
    // 100 pcs @ 111.24 (1.11/pc) vs 200 pcs @ 185.08 (0.93/pc)
    const c = chooseSupplier({ items: [it_("QP", 100, 111.24, 25), it_("BR", 200, 185.08, 150)], line: ln(200, "piece") })!;
    expect(c.chosen.supplier).toBe("BR");
    expect(c.qtyPacks).toBe(1);
  });
  it("skips suppliers without enough stock, then falls back to shortest lead time", () => {
    const c = chooseSupplier({ items: [it_("A", 100, 10, 0, 15), it_("B", 100, 12, 0, 2)], line: ln(3, "pack") })!;
    expect(c.chosen.supplier).toBe("B");
    expect(c.availability.inStock).toBe(false);
  });
  it("keeps the brand a client insists on", () => {
    const c = chooseSupplier({ items: [it_("A", 100, 10, 100), it_("B", 100, 12, 100)], line: ln(3, "pack"), brandLockedSupplier: "B" })!;
    expect(c.chosen.supplier).toBe("B");
  });
  it("notes the ambiguity of 'boîtes' when pack sizes differ", () => {
    const c = chooseSupplier({ items: [it_("A", 100, 10, 100), it_("B", 200, 18, 100)], line: ln(2, "pack") })!;
    expect(c.qtyNote).toMatch(/conditionnement variable/);
  });
});
