export type OptOneId = "community" | "pro" | "enterprise";
export type OptTwoId = "sha256" | "cosign";

export interface PlanSpec {
  optOne: OptOneId;
  optTwo: OptTwoId;
  units: number;
}

export interface PlanResult {
  totalCostCny: number;
  projectedGrossCny: number;
  breakevenRatio: number;
}

const OPT1_COST: Record<OptOneId, number> = { community: 280, pro: 460, enterprise: 740 };
const OPT1_SALE: Record<OptOneId, number> = { community: 1050, pro: 1620, enterprise: 2240 };
const OPT2_COST: Record<OptTwoId, number> = { sha256: 0, cosign: 520 };

export function calcEstimate(cfg: PlanSpec): PlanResult {
  const safeUnits = Math.max(1, Math.min(200, Math.round(cfg.units)));
  const unitCost = OPT1_COST[cfg.optOne] + OPT2_COST[cfg.optTwo];
  const totalCostCny = unitCost * safeUnits + 1600;
  const projectedGrossCny = OPT1_SALE[cfg.optOne] * safeUnits;
  const breakevenRatio = Number((projectedGrossCny / Math.max(1, totalCostCny)).toFixed(2));
  return { totalCostCny, projectedGrossCny, breakevenRatio };
}
