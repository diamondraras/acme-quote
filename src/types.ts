import { z } from "zod";

export const SUBFAMILIES = [
  "Vis métaux", "Écrous", "Rondelles", "Tiges filetées", "Vis bardage autoforeuses", "Vis bois",
  "Chevilles nylon", "Scellement chimique", "Forets métal", "Forets béton", "Disques", "Mastics", "Mousses", "Divers",
] as const;

/** One requested line, as understood from the client's message. */
export const ExtractedLine = z.object({
  raw: z.string().describe("Fragment du message correspondant à cette ligne"),
  subfamily: z.enum(SUBFAMILIES).nullable(),
  norm: z.string().nullable().describe("Norme DIN si identifiable, ex: 'DIN 912'"),
  diameter: z.number().nullable(),
  length: z.number().nullable().describe("Longueur en mm"),
  material: z.enum(["Inox A2", "Acier", "Polyester", "Vinylester", "Nylon"]).nullable(),
  keywords: z.array(z.string()).describe("Mots-clés produit utiles à la recherche catalogue"),
  qty: z.number().nullable(),
  qtyUnit: z.enum(["pack", "piece", "unknown"]).describe("pack = boîte/conditionnement/cartouche ; piece = pièces/unités"),
  confidence: z.number().describe("0 à 1 : certitude que la ligne est bien identifiée"),
  fromHistory: z.boolean().describe("true si la ligne est déduite de l historique client"),
});
export type ExtractedLine = z.infer<typeof ExtractedLine>;

export const Extraction = z.object({
  lines: z.array(ExtractedLine),
  historyRef: z.enum(["same_as_last", "same_price", "same_but_variant", "none"]).describe(
    "same_as_last: « comme la dernière fois » ; same_price: « même tarif » ; same_but_variant: « la même chose en inox »"),
  variant: z.object({ material: z.enum(["Inox A2", "Acier"]).nullable() }).nullable(),
  deadlineHours: z.number().nullable().describe("Délai demandé en heures ouvrées depuis la réception, si mentionné"),
  urgent: z.boolean(),
  competitor: z.object({ name: z.string().nullable(), discountPct: z.number().nullable(), scope: z.string().nullable() }).nullable(),
  asksLeadTime: z.boolean(),
  asksValidityDays: z.number().nullable(),
  customerReference: z.string().nullable().describe("N° de bon de demande / marché / chantier"),
  newClient: z.boolean(),
  missingInfo: z.array(z.string()).describe("Informations manquantes pour chiffrer, en français"),
  questionsFromClient: z.array(z.string()),
  wantsCallback: z.boolean(),
});
export type Extraction = z.infer<typeof Extraction>;

export interface CatalogItem {
  sapRef: string; supplier: string; supplierRef: string | null; label: string; family: string; subfamily: string;
  diameter: number | null; length: number | null; material: string | null; finish: string | null; norm: string | null;
  packSize: number; saleUnit: string; purchasePrice: number; stock: number; leadTimeDays: number; equivalenceKey: string;
}

export interface Candidate extends CatalogItem { score: number; why: string[] }

export interface ResolvedLine {
  index: number;
  request: ExtractedLine;
  equivalenceKey: string | null;
  matchConfidence: number;
  matchWhy: string[];
  alternatives: { sapRef: string; label: string; supplier: string; score: number }[];
  chosen: (CatalogItem & { choiceWhy: string[] }) | null;
  qtyPacks: number | null;
  qtyPieces: number | null;
  qtyNote: string | null;
  availability: { inStock: boolean; leadTimeDays: number; note: string } | null;
  historyPrice?: { unitSale: number; margin: number; quoteNo: string; date: string } | null;
}

export interface PricedLine extends ResolvedLine {
  margin: number;            // (PV-PA)/PV
  unitPurchase: number;      // per pack
  unitSale: number;          // per pack
  amount: number;
  explanation: string[];
}

export interface Flags {
  needsManager: boolean; managerReasons: string[];
  needsClarification: boolean; clarificationReasons: string[];
  lowConfidence: boolean; belowFloor: boolean; competitorAlignment: boolean;
  /** non-blocking questions (e.g. suggested by the LLM) for attributes the catalog already settles */
  optionalQuestions?: string[];
}

export interface Decision {
  action: "approve" | "modify" | "reject";
  by: string;
  role: "rep" | "manager";
  marginOverrides?: Record<number, number>; // line index -> margin
  qtyOverrides?: Record<number, number>;    // line index -> qty packs
  sapRefOverrides?: Record<number, string>; // line index -> sap ref
  comment?: string;
  at?: string;
}
