/** Tenant pricing policy (stored as JSON on the tenant; values from Acme's "Règles commerciales" tab). */
export interface PricingRules {
  targetMargin: number; minMargin: number; maxMargin: number;
  managerMarginBelow: number; managerAmountAbove: number;
  volumeTiers: { minPacks: number; pts: number }[];
  urgentHours: number; urgencyPts: number; urgencyPtsOftenUrgent: number;
  priceSensitivePts: number;
  validityDays: number; validityDaysPublic: number;
  minHistoryForClientAnchor: number;
}

export const DEFAULT_RULES: PricingRules = {
  targetMargin: 0.30, minMargin: 0.10, maxMargin: 0.50,
  managerMarginBelow: 0.15, managerAmountAbove: 5000,
  volumeTiers: [{ minPacks: 50, pts: -0.05 }, { minPacks: 20, pts: -0.03 }],
  urgentHours: 48, urgencyPts: 0.03, urgencyPtsOftenUrgent: 0.05,
  priceSensitivePts: -0.02,
  validityDays: 30, validityDaysPublic: 60,
  minHistoryForClientAnchor: 2,
};
