/**
 * Supplier choice inside an equivalence group (Acme rule: cheapest in stock; if out of stock, shortest
 * lead time; some clients require their usual brand) + quantity normalisation.
 *
 * Key subtlety found in the data: the same product comes in boxes of 100 at one supplier and 200 at
 * another, so "20 boîtes" is not a stable quantity. We compare suppliers on price PER PIECE and convert
 * the request into pieces first, then into packs of the chosen supplier.
 */
import type { CatalogItem, ExtractedLine } from "../types";

export interface SupplierChoice {
  chosen: CatalogItem & { choiceWhy: string[] };
  qtyPacks: number;
  qtyPieces: number;
  qtyNote: string | null;
  availability: { inStock: boolean; leadTimeDays: number; note: string };
}

export function chooseSupplier(args: {
  items: CatalogItem[];
  line: ExtractedLine;
  brandLockedSupplier?: string | null;
  referencePackSize?: number | null; // pack size the client is used to (from history)
  deadlineHours?: number | null;
}): SupplierChoice | null {
  const { items, line } = args;
  if (!items.length || !line.qty) return null;
  const packSizes = [...new Set(items.map((i) => i.packSize))];
  const notes: string[] = [];

  // 1. requested quantity in pieces
  let pieces: number;
  let unit = line.qtyUnit;
  if (unit === "unknown") unit = packSizes.every((p) => p === 1) ? "piece" : line.qty >= Math.min(...packSizes) ? "piece" : "pack";
  if (unit === "piece") pieces = line.qty;
  else {
    const ref = args.referencePackSize ?? (packSizes.length === 1 ? packSizes[0] : null);
    const assumed = ref ?? Math.min(...packSizes);
    pieces = line.qty * assumed;
    if (packSizes.length > 1)
      notes.push(`« ${line.qty} boîtes » : conditionnement variable selon fournisseur (${packSizes.join(" / ")} pcs) — base retenue ${assumed} pcs/boîte${ref ? " (habitude du client)" : ""}, soit ${pieces} pcs`);
  }

  // 2. per-supplier option
  const options = items.map((it) => {
    const packs = Math.ceil(pieces / it.packSize);
    return { it, packs, total: packs * it.purchasePrice, perPiece: it.purchasePrice / it.packSize, enough: it.stock >= packs };
  });

  const why: string[] = [];
  let pick: (typeof options)[number] | undefined;
  if (args.brandLockedSupplier) {
    pick = options.find((o) => o.it.supplier === args.brandLockedSupplier);
    if (pick) why.push(`client attaché à sa marque : ${pick.it.supplier} (historique)`);
  }
  if (!pick) {
    const inStock = options.filter((o) => o.enough).sort((a, b) => a.total - b.total);
    if (inStock.length) {
      pick = inStock[0];
      why.push(`fournisseur le moins cher avec stock suffisant (${(pick.perPiece).toFixed(4)} €/pc)`);
      const cheaper = options.filter((o) => !o.enough && o.total < pick!.total);
      if (cheaper.length) why.push(`${cheaper.map((c) => c.it.supplier).join(", ")} moins cher mais stock insuffisant`);
    } else {
      pick = [...options].sort((a, b) => a.it.leadTimeDays - b.it.leadTimeDays || a.total - b.total)[0];
      why.push(`rupture chez tous les fournisseurs : délai le plus court (${pick.it.leadTimeDays} j ouvrés)`);
    }
  }
  if (options.length > 1) why.push(`comparé à : ${options.filter((o) => o !== pick).map((o) => `${o.it.supplier} ${o.total.toFixed(2)} €`).join(", ")}`);

  const leftover = pick.packs * pick.it.packSize - pieces;
  if (unit === "piece" && pick.it.packSize > 1)
    notes.push(`${pieces} pcs → ${pick.packs} × ${pick.it.saleUnit} de ${pick.it.packSize}${leftover ? ` (${leftover} pcs en plus, vente au conditionnement)` : ""}`);

  const inStock = pick.enough;
  let note = inStock ? `en stock (${pick.it.stock} cond.)` : pick.it.stock > 0
    ? `stock partiel ${pick.it.stock}/${pick.packs} cond., complément sous ${pick.it.leadTimeDays} j ouvrés`
    : `à commander, délai fournisseur ${pick.it.leadTimeDays} j ouvrés`;
  if (!inStock && args.deadlineHours != null && pick.it.leadTimeDays * 24 > args.deadlineHours)
    note += ` — ⚠ délai incompatible avec la date souhaitée`;

  return {
    chosen: { ...pick.it, choiceWhy: why },
    qtyPacks: pick.packs,
    qtyPieces: pieces,
    qtyNote: notes.join(" ; ") || null,
    availability: { inStock, leadTimeDays: inStock ? 1 : pick.it.leadTimeDays, note },
  };
}
