import mongoose from "mongoose";
import { getDefaultPlan, type PlanCode, type PlanDefinition } from "@/config/plans";
import { connectDB } from "@/lib/db/mongoose";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { ActivityLogModel } from "@/models/activity-log.model";
import { PaymentModel } from "@/models/payment.model";
import { PlanDefinitionModel } from "@/models/plan-definition.model";
import { StorageConnectionModel } from "@/models/storage-connection.model";
import { SubscriptionModel } from "@/models/subscription.model";
import { TransferJobModel } from "@/models/transfer-job.model";
import { UserProfileModel } from "@/models/user-profile.model";
import { WorkspaceModel } from "@/models/workspace.model";
import { recordActivity } from "@/modules/activity/activity.service";
import { listActivePlans } from "@/modules/entitlements/entitlement.service";

export async function getAdminOverview() {
  await connectDB();

  const [
    totalUsers,
    suspendedUsers,
    totalWorkspaces,
    suspendedWorkspaces,
    totalConnections,
    subscriptionAgg,
    paymentAgg,
    transferAgg,
    connectionsByProviderAgg,
  ] = await Promise.all([
    UserProfileModel.countDocuments(),
    UserProfileModel.countDocuments({ accountStatus: "suspended" }),
    WorkspaceModel.countDocuments({ status: { $ne: "deleted" } }),
    WorkspaceModel.countDocuments({ status: "suspended" }),
    StorageConnectionModel.countDocuments({ status: { $ne: "disconnected" } }),
    SubscriptionModel.aggregate<{ _id: string; count: number }>([
      { $group: { _id: "$planCode", count: { $sum: 1 } } },
    ]),
    PaymentModel.aggregate<{ _id: string; count: number; totalAmount: number }>([
      {
        $group: {
          _id: "$status",
          count: { $sum: 1 },
          totalAmount: { $sum: "$amount" },
        },
      },
    ]),
    TransferJobModel.aggregate<{ _id: string; count: number }>([
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    StorageConnectionModel.aggregate<{ _id: string; count: number }>([
      { $match: { status: { $ne: "disconnected" } } },
      { $group: { _id: "$provider", count: { $sum: 1 } } },
    ]),
  ]);

  return {
    users: { total: totalUsers, suspended: suspendedUsers },
    workspaces: { total: totalWorkspaces, suspended: suspendedWorkspaces },
    connections: {
      total: totalConnections,
      byProvider: Object.fromEntries(connectionsByProviderAgg.map((e) => [e._id, e.count])),
    },
    subscriptionsByPlan: Object.fromEntries(subscriptionAgg.map((e) => [e._id, e.count])),
    payments: Object.fromEntries(
      paymentAgg.map((e) => [e._id, { count: e.count, totalAmount: e.totalAmount }]),
    ),
    transfersByStatus: Object.fromEntries(transferAgg.map((e) => [e._id, e.count])),
    systemHealth: {
      database: mongoose.connection.readyState === 1 ? "connected" : "degraded",
      redisConfigured: Boolean(process.env.REDIS_URL),
    },
  };
}

export async function listAdminWorkspaces(page = 1, pageSize = 50) {
  await connectDB();
  const boundedPage = Math.max(page, 1);
  const boundedSize = Math.min(Math.max(pageSize, 1), 100);

  const [workspaces, total] = await Promise.all([
    WorkspaceModel.find({ status: { $ne: "deleted" } })
      .sort({ createdAt: -1 })
      .skip((boundedPage - 1) * boundedSize)
      .limit(boundedSize)
      .lean(),
    WorkspaceModel.countDocuments({ status: { $ne: "deleted" } }),
  ]);

  const workspaceIds = workspaces.map((w) => w._id);
  const ownerIds = workspaces.map((w) => w.ownerId);

  const [subs, profiles, connCounts] = await Promise.all([
    SubscriptionModel.find({ workspaceId: { $in: workspaceIds } }).lean(),
    UserProfileModel.find({ userId: { $in: ownerIds } }).lean(),
    StorageConnectionModel.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
      { $match: { workspaceId: { $in: workspaceIds }, status: { $ne: "disconnected" } } },
      { $group: { _id: "$workspaceId", count: { $sum: 1 } } },
    ]),
  ]);

  const subMap = new Map(subs.map((s) => [s.workspaceId.toString(), s]));
  const profileMap = new Map(profiles.map((p) => [p.userId, p]));
  const connCountMap = new Map(connCounts.map((c) => [c._id.toString(), c.count]));

  return {
    total,
    page: boundedPage,
    pageSize: boundedSize,
    workspaces: workspaces.map((w) => {
      const id = w._id.toString();
      const sub = subMap.get(id);
      const prof = profileMap.get(w.ownerId);
      return {
        id,
        name: w.name,
        slug: w.slug,
        type: w.type,
        status: w.status,
        ownerId: w.ownerId,
        ownerRole: prof?.role ?? "user",
        accountStatus: prof?.accountStatus ?? "active",
        planCode: sub?.planCode ?? "free",
        subscriptionStatus: sub?.status ?? "active",
        connectionCount: connCountMap.get(id) ?? 0,
        createdAt: w.createdAt.toISOString(),
      };
    }),
  };
}

export async function setAdminWorkspaceStatus(params: {
  adminUserId: string;
  workspaceId: string;
  status: "active" | "suspended";
}) {
  await connectDB();
  if (!mongoose.isValidObjectId(params.workspaceId)) {
    throw new ValidationError("Invalid workspace ID");
  }
  const objId = new mongoose.Types.ObjectId(params.workspaceId);
  const workspace = await WorkspaceModel.findById(objId);
  if (!workspace || workspace.status === "deleted") {
    throw new NotFoundError("Workspace not found");
  }

  workspace.status = params.status;
  await workspace.save();

  await UserProfileModel.updateOne(
    { userId: workspace.ownerId },
    { $set: { accountStatus: params.status === "suspended" ? "suspended" : "active" } },
  );

  await recordActivity({
    userId: params.adminUserId,
    workspaceId: workspace._id,
    action: `admin.workspace.${params.status}`,
    resourceType: "admin",
    resourceId: workspace._id.toString(),
    resourceName: workspace.name,
    status: "success",
  });

  return {
    id: workspace._id.toString(),
    status: workspace.status,
  };
}

export async function listAdminPlans(): Promise<PlanDefinition[]> {
  return listActivePlans();
}

export async function updateAdminPlan(params: {
  adminUserId: string;
  code: PlanCode;
  updates: Partial<
    Pick<
      PlanDefinition,
      | "name"
      | "description"
      | "active"
      | "monthlyPrice"
      | "yearlyPrice"
      | "currency"
      | "limits"
      | "features"
    >
  >;
}): Promise<PlanDefinition> {
  await connectDB();
  const base = getDefaultPlan(params.code);
  const existing = await PlanDefinitionModel.findOne({ code: params.code }).lean();
  const nextVersion = (existing?.version ?? base.version) + 1;

  const mergedLimits = {
    ...base.limits,
    ...(existing?.limits ?? {}),
    ...(params.updates.limits ?? {}),
  };
  const mergedFeatures = {
    ...base.features,
    ...(existing?.features ?? {}),
    ...(params.updates.features ?? {}),
  };

  const doc = await PlanDefinitionModel.findOneAndUpdate(
    { code: params.code },
    {
      $set: {
        name: params.updates.name ?? existing?.name ?? base.name,
        description: params.updates.description ?? existing?.description ?? base.description,
        active: params.updates.active ?? existing?.active ?? base.active,
        version: nextVersion,
        monthlyPrice: params.updates.monthlyPrice ?? existing?.monthlyPrice ?? base.monthlyPrice,
        yearlyPrice: params.updates.yearlyPrice ?? existing?.yearlyPrice ?? base.yearlyPrice,
        currency: params.updates.currency ?? existing?.currency ?? base.currency,
        limits: mergedLimits,
        features: mergedFeatures,
      },
    },
    { upsert: true, new: true },
  ).lean();

  await recordActivity({
    userId: params.adminUserId,
    action: "admin.plan.updated",
    resourceType: "admin",
    resourceId: params.code,
    resourceName: doc?.name ?? base.name,
    status: "success",
    details: { version: nextVersion },
  });

  return {
    code: params.code,
    name: doc?.name ?? base.name,
    description: doc?.description ?? base.description,
    active: doc?.active ?? base.active,
    version: doc?.version ?? nextVersion,
    monthlyPrice: doc?.monthlyPrice ?? base.monthlyPrice,
    yearlyPrice: doc?.yearlyPrice ?? base.yearlyPrice,
    currency: doc?.currency ?? base.currency,
    limits: mergedLimits,
    features: mergedFeatures,
  };
}

export async function listAdminAuditLogs(limit = 50) {
  await connectDB();
  const docs = await ActivityLogModel.find()
    .sort({ createdAt: -1 })
    .limit(Math.min(Math.max(limit, 1), 200))
    .lean();

  return docs.map((d) => ({
    id: d._id.toString(),
    userId: d.userId,
    workspaceId: d.workspaceId?.toString() ?? null,
    action: d.action,
    resourceType: d.resourceType,
    resourceId: d.resourceId ?? null,
    resourceName: d.resourceName ?? null,
    status: d.status,
    createdAt: d.createdAt.toISOString(),
  }));
}
