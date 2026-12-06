import type mongoose from "mongoose";
import {
  getDefaultPlan,
  listDefaultPlans,
  PLAN_ORDER,
  type PlanCode,
  type PlanDefinition,
  type PlanFeatureKey,
  type UsageMetric,
} from "@/config/plans";
import { connectDB } from "@/lib/db/mongoose";
import { EntitlementError, UsageLimitError } from "@/lib/errors";
import { PlanDefinitionModel } from "@/models/plan-definition.model";
import { StorageConnectionModel } from "@/models/storage-connection.model";
import { type SubscriptionDocument, SubscriptionModel } from "@/models/subscription.model";
import { TransferJobModel } from "@/models/transfer-job.model";
import { UsageAggregationModel } from "@/models/usage-aggregation.model";
import { createNotification } from "@/modules/notifications/notification.service";

export interface ResolvedEntitlements {
  subscription: {
    id: string;
    planCode: PlanCode;
    effectivePlanCode: PlanCode;
    status: SubscriptionDocument["status"];
    billingProvider: string | null;
    billingInterval: "monthly" | "yearly" | null;
    currency: string;
    currentPeriodStart: string | null;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
    gracePeriodEndsAt: string | null;
    planVersion: number;
    inGracePeriod: boolean;
  };
  plan: PlanDefinition;
  limits: PlanDefinition["limits"];
  features: PlanDefinition["features"];
  periodStart: Date;
  periodEnd: Date;
}

export function getBillingPeriodBounds(
  subscription?: Pick<SubscriptionDocument, "currentPeriodStart" | "currentPeriodEnd"> | null,
  now = new Date(),
): { periodStart: Date; periodEnd: Date } {
  if (
    subscription?.currentPeriodStart &&
    subscription?.currentPeriodEnd &&
    subscription.currentPeriodEnd > now
  ) {
    return {
      periodStart: new Date(subscription.currentPeriodStart),
      periodEnd: new Date(subscription.currentPeriodEnd),
    };
  }

  const periodStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
  const periodEnd = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0, 0),
  );
  return { periodStart, periodEnd };
}

export function resolveEffectivePlanCode(
  subscription: Pick<
    SubscriptionDocument,
    "planCode" | "status" | "currentPeriodEnd" | "gracePeriodEndsAt"
  > | null,
  now = new Date(),
): { effectivePlanCode: PlanCode; inGracePeriod: boolean } {
  if (!subscription) {
    return { effectivePlanCode: "free", inGracePeriod: false };
  }

  if (subscription.status === "suspended" || subscription.status === "expired") {
    return { effectivePlanCode: "free", inGracePeriod: false };
  }

  if (subscription.status === "past_due") {
    if (subscription.gracePeriodEndsAt && subscription.gracePeriodEndsAt > now) {
      return { effectivePlanCode: subscription.planCode, inGracePeriod: true };
    }
    return { effectivePlanCode: "free", inGracePeriod: false };
  }

  if (subscription.status === "cancelled") {
    if (subscription.currentPeriodEnd && subscription.currentPeriodEnd > now) {
      return { effectivePlanCode: subscription.planCode, inGracePeriod: false };
    }
    return { effectivePlanCode: "free", inGracePeriod: false };
  }

  // "active" or "trialing"
  return { effectivePlanCode: subscription.planCode, inGracePeriod: false };
}

export async function getPlanByCode(code: PlanCode): Promise<PlanDefinition> {
  await connectDB();
  const override = await PlanDefinitionModel.findOne({ code }).lean();
  const base = getDefaultPlan(code);
  if (!override) {
    return base;
  }

  return {
    code: override.code,
    name: override.name,
    description: override.description,
    active: override.active,
    version: override.version,
    monthlyPrice: override.monthlyPrice,
    yearlyPrice: override.yearlyPrice,
    currency: override.currency,
    limits: { ...base.limits, ...(override.limits ?? {}) },
    features: { ...base.features, ...(override.features ?? {}) },
  };
}

export async function listActivePlans(): Promise<PlanDefinition[]> {
  await connectDB();
  const overrides = await PlanDefinitionModel.find().lean();
  const overrideMap = new Map(overrides.map((p) => [p.code, p]));
  const defaults = listDefaultPlans();

  return PLAN_ORDER.map((code) => {
    const base = defaults.find((d) => d.code === code) ?? getDefaultPlan(code);
    const override = overrideMap.get(code);
    if (!override) return base;
    return {
      code: override.code,
      name: override.name,
      description: override.description,
      active: override.active,
      version: override.version,
      monthlyPrice: override.monthlyPrice,
      yearlyPrice: override.yearlyPrice,
      currency: override.currency,
      limits: { ...base.limits, ...(override.limits ?? {}) },
      features: { ...base.features, ...(override.features ?? {}) },
    };
  }).filter((p) => p.active);
}

export async function getUserEntitlements(
  workspaceId: mongoose.Types.ObjectId,
): Promise<ResolvedEntitlements> {
  await connectDB();
  const sub = await SubscriptionModel.findOne({ workspaceId }).lean();
  const now = new Date();
  const { effectivePlanCode, inGracePeriod } = resolveEffectivePlanCode(sub, now);
  const plan = await getPlanByCode(effectivePlanCode);
  const { periodStart, periodEnd } = getBillingPeriodBounds(sub, now);

  return {
    subscription: {
      id: sub?._id.toString() ?? "",
      planCode: sub?.planCode ?? "free",
      effectivePlanCode,
      status: sub?.status ?? "active",
      billingProvider: sub?.billingProvider ?? null,
      billingInterval: sub?.billingInterval ?? null,
      currency: sub?.currency ?? plan.currency,
      currentPeriodStart: sub?.currentPeriodStart?.toISOString() ?? null,
      currentPeriodEnd: sub?.currentPeriodEnd?.toISOString() ?? null,
      cancelAtPeriodEnd: Boolean(sub?.cancelAtPeriodEnd),
      gracePeriodEndsAt: sub?.gracePeriodEndsAt?.toISOString() ?? null,
      planVersion: sub?.planVersion ?? plan.version,
      inGracePeriod,
    },
    plan,
    limits: plan.limits,
    features: plan.features,
    periodStart,
    periodEnd,
  };
}

export function isFeatureEnabled(entitlements: ResolvedEntitlements, feature: PlanFeatureKey): boolean {
  switch (feature) {
    case "searchEnabled":
      return entitlements.limits.searchEnabled;
    case "advancedSearchEnabled":
      return entitlements.limits.advancedSearchEnabled;
    case "metadataSyncEnabled":
      return entitlements.limits.metadataSyncEnabled;
    case "scheduledSyncEnabled":
      return entitlements.limits.scheduledSyncEnabled;
    default:
      return Boolean(entitlements.features[feature]);
  }
}

export async function checkEntitlement(
  workspaceId: mongoose.Types.ObjectId,
  feature: PlanFeatureKey,
  humanLabel?: string,
): Promise<ResolvedEntitlements> {
  const entitlements = await getUserEntitlements(workspaceId);
  if (!isFeatureEnabled(entitlements, feature)) {
    const label = humanLabel ?? feature;
    throw new EntitlementError(
      `Your current ${entitlements.plan.name} plan does not include ${label}. Upgrade your subscription to unlock this feature.`,
      {
        feature,
        currentPlan: entitlements.subscription.effectivePlanCode,
        upgradeRecommended: true,
      },
    );
  }
  return entitlements;
}

export type EnforceableUsageMetric = UsageMetric | "active_transfers";

export async function getCurrentMetricUsage(
  workspaceId: mongoose.Types.ObjectId,
  metric: EnforceableUsageMetric,
  periodStart: Date,
): Promise<number> {
  if (metric === "connections") {
    return StorageConnectionModel.countDocuments({
      workspaceId,
      status: { $ne: "disconnected" },
    });
  }

  if (metric === "active_transfers") {
    return TransferJobModel.countDocuments({
      workspaceId,
      status: { $in: ["queued", "preparing", "transferring", "verifying"] },
    });
  }

  const agg = await UsageAggregationModel.findOne({
    workspaceId,
    metric,
    periodStart,
  })
    .select("totalQuantity")
    .lean();

  return agg?.totalQuantity ?? 0;
}

export function getMetricLimit(
  entitlements: ResolvedEntitlements,
  metric: EnforceableUsageMetric,
): number {
  switch (metric) {
    case "connections":
      return entitlements.limits.maxConnections;
    case "active_transfers":
      return entitlements.limits.maxActiveTransfers;
    case "transfer_jobs":
      return entitlements.limits.monthlyTransferJobs;
    case "transfer_bytes_processed":
      return entitlements.limits.monthlyTransferBytes;
    case "file_operations":
      return entitlements.limits.maxFileOperations;
    case "sync_executions":
      return entitlements.limits.monthlySyncExecutions;
    case "indexing_operations":
      return entitlements.limits.monthlyIndexingOperations;
  }
}

export async function checkUsageLimit(
  workspaceId: mongoose.Types.ObjectId,
  metric: EnforceableUsageMetric,
  requestedAmount = 1,
  ownerIdForNotice?: string,
): Promise<{
  allowed: true;
  currentUsage: number;
  limit: number;
  remaining: number;
  resetAt: string | null;
}> {
  const entitlements = await getUserEntitlements(workspaceId);
  const currentUsage = await getCurrentMetricUsage(workspaceId, metric, entitlements.periodStart);
  const limit = getMetricLimit(entitlements, metric);
  const resetAt =
    metric === "connections" || metric === "active_transfers"
      ? null
      : entitlements.periodEnd.toISOString();

  if (currentUsage + requestedAmount > limit) {
    const readableMetric = metric.replace(/_/g, " ");
    const message = resetAt
      ? `Monthly ${readableMetric} allowance reached (${currentUsage.toLocaleString()} / ${limit.toLocaleString()} on ${entitlements.plan.name} plan). Resets on ${entitlements.periodEnd.toISOString().slice(0, 10)}.`
      : `${readableMetric} limit reached (${currentUsage.toLocaleString()} / ${limit.toLocaleString()} on ${entitlements.plan.name} plan).`;

    if (ownerIdForNotice) {
      await createNotification({
        ownerId: ownerIdForNotice,
        workspaceId,
        type: "usage_limit_reached",
        title: `Plan limit reached: ${readableMetric}`,
        message,
        severity: "warning",
        actionUrl: "/billing",
      }).catch(() => undefined);
    }

    throw new UsageLimitError(message, {
      metric,
      currentUsage,
      limit,
      resetAt,
      upgradeRecommended: entitlements.subscription.effectivePlanCode !== "power",
    });
  }

  return {
    allowed: true,
    currentUsage,
    limit,
    remaining: Math.max(0, limit - currentUsage),
    resetAt,
  };
}
