export const CLOUDFLARE_R2_FREE_TIER_BYTES = 10 * 1024 * 1024 * 1024; // 10 GB/mo free account-wide

export interface R2StorageAllowance {
  mode: "free_tier" | "custom_budget";
  usedBytes: number;
  limitBytes: number;
  remainingBytes: number;
  overLimitBytes: number;
  percent: number;
}

export function computeR2RemainingStorage(params: {
  usedBytes: number;
  customBudgetBytes?: number | null;
}): R2StorageAllowance {
  const usedBytes = Math.max(0, Number.isFinite(params.usedBytes) ? params.usedBytes : 0);
  const hasCustomBudget =
    typeof params.customBudgetBytes === "number" &&
    Number.isFinite(params.customBudgetBytes) &&
    params.customBudgetBytes > 0;

  const limitBytes = hasCustomBudget
    ? (params.customBudgetBytes as number)
    : CLOUDFLARE_R2_FREE_TIER_BYTES;

  const remainingBytes = Math.max(0, limitBytes - usedBytes);
  const overLimitBytes = Math.max(0, usedBytes - limitBytes);
  const percent = Math.min(100, Math.round((usedBytes / limitBytes) * 100));

  return {
    mode: hasCustomBudget ? "custom_budget" : "free_tier",
    usedBytes,
    limitBytes,
    remainingBytes,
    overLimitBytes,
    percent,
  };
}
