import type mongoose from "mongoose";
import type { UsageMetric } from "@/config/plans";
import { connectDB } from "@/lib/db/mongoose";
import { logger } from "@/lib/logger";
import { StorageConnectionModel } from "@/models/storage-connection.model";
import { UsageAggregationModel } from "@/models/usage-aggregation.model";
import { UsageRecordModel } from "@/models/usage-record.model";
import {
  type EnforceableUsageMetric,
  getCurrentMetricUsage,
  getMetricLimit,
  getUserEntitlements,
} from "@/modules/entitlements/entitlement.service";

export interface RecordUsageInput {
  ownerId: string;
  workspaceId: mongoose.Types.ObjectId;
  metric: UsageMetric;
  amount: number;
  source: string;
  referenceId?: string | null;
}

export async function recordUsage(input: RecordUsageInput): Promise<{ recorded: boolean }> {
  if (input.amount <= 0) {
    return { recorded: false };
  }

  await connectDB();
  const entitlements = await getUserEntitlements(input.workspaceId);

  try {
    await UsageRecordModel.create({
      ownerId: input.ownerId,
      workspaceId: input.workspaceId,
      metric: input.metric,
      quantity: input.amount,
      periodStart: entitlements.periodStart,
      periodEnd: entitlements.periodEnd,
      source: input.source,
      referenceId: input.referenceId ?? null,
    });
  } catch (error) {
    const code = (error as { code?: number })?.code;
    if (code === 11000 && input.referenceId) {
      // Idempotent duplicate event (e.g., retried background job): do not double count.
      return { recorded: false };
    }
    logger.warn("Failed to insert UsageRecord", { metric: input.metric, error });
    return { recorded: false };
  }

  await UsageAggregationModel.updateOne(
    {
      workspaceId: input.workspaceId,
      metric: input.metric,
      periodStart: entitlements.periodStart,
    },
    {
      $setOnInsert: {
        ownerId: input.ownerId,
        periodEnd: entitlements.periodEnd,
      },
      $inc: {
        totalQuantity: input.amount,
      },
    },
    { upsert: true },
  );

  return { recorded: true };
}

export async function getRemainingUsage(
  workspaceId: mongoose.Types.ObjectId,
  metric: EnforceableUsageMetric,
): Promise<{
  metric: EnforceableUsageMetric;
  used: number;
  limit: number;
  remaining: number;
  resetAt: string | null;
}> {
  const entitlements = await getUserEntitlements(workspaceId);
  const used = await getCurrentMetricUsage(workspaceId, metric, entitlements.periodStart);
  const limit = getMetricLimit(entitlements, metric);
  const resetAt =
    metric === "connections" || metric === "active_transfers"
      ? null
      : entitlements.periodEnd.toISOString();

  return {
    metric,
    used,
    limit,
    remaining: Math.max(0, limit - used),
    resetAt,
  };
}

export async function getWorkspaceUsageSummary(workspaceId: mongoose.Types.ObjectId) {
  await connectDB();
  const entitlements = await getUserEntitlements(workspaceId);

  const metrics: EnforceableUsageMetric[] = [
    "connections",
    "active_transfers",
    "transfer_jobs",
    "transfer_bytes_processed",
    "file_operations",
    "sync_executions",
    "indexing_operations",
  ];

  const [counters, activeConnectionsCount] = await Promise.all([
    Promise.all(
      metrics.map(async (metric) => {
        const used = await getCurrentMetricUsage(workspaceId, metric, entitlements.periodStart);
        const limit = getMetricLimit(entitlements, metric);
        return {
          metric,
          used,
          limit,
          remaining: Math.max(0, limit - used),
          percent: limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0,
          resetsMonthly: metric !== "connections" && metric !== "active_transfers",
        };
      }),
    ),
    StorageConnectionModel.countDocuments({
      workspaceId,
      status: { $ne: "disconnected" },
    }),
  ]);

  return {
    plan: {
      code: entitlements.subscription.effectivePlanCode,
      name: entitlements.plan.name,
      status: entitlements.subscription.status,
      inGracePeriod: entitlements.subscription.inGracePeriod,
    },
    periodStart: entitlements.periodStart.toISOString(),
    periodEnd: entitlements.periodEnd.toISOString(),
    dockmoreUsage: counters,
    externalStorageNote: {
      connectedAccounts: activeConnectionsCount,
      disclaimer:
        "Actual file storage capacity and bandwidth are provided and billed directly by your connected cloud storage providers, not DockMore.",
    },
  };
}

export async function getWorkspaceUsageHistory(
  workspaceId: mongoose.Types.ObjectId,
  limit = 50,
) {
  await connectDB();
  const docs = await UsageRecordModel.find({ workspaceId })
    .sort({ createdAt: -1 })
    .limit(Math.min(Math.max(limit, 1), 200))
    .lean();

  return docs.map((d) => ({
    id: d._id.toString(),
    metric: d.metric,
    quantity: d.quantity,
    source: d.source,
    referenceId: d.referenceId ?? null,
    periodStart: d.periodStart.toISOString(),
    periodEnd: d.periodEnd.toISOString(),
    createdAt: d.createdAt.toISOString(),
  }));
}
