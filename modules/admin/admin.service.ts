import mongoose from "mongoose";
import { getDefaultPlan, type PlanCode, type PlanDefinition } from "@/config/plans";
import { connectDB } from "@/lib/db/mongoose";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { ActivityLogModel } from "@/models/activity-log.model";
import { AIContentGenerationModel } from "@/models/ai-content-generation.model";
import { BillingWebhookEventModel } from "@/models/billing-webhook-event.model";
import { BlogPostModel } from "@/models/blog-post.model";
import { PaymentModel } from "@/models/payment.model";
import { PlanDefinitionModel } from "@/models/plan-definition.model";
import { StorageConnectionModel } from "@/models/storage-connection.model";
import { SubscriptionModel } from "@/models/subscription.model";
import { SupportTicketModel } from "@/models/support-ticket.model";
import { TransferJobModel } from "@/models/transfer-job.model";
import { type AccountStatus, UserProfileModel, type UserRole } from "@/models/user-profile.model";
import { WorkspaceModel } from "@/models/workspace.model";
import { recordActivity } from "@/modules/activity/activity.service";
import { listActivePlans } from "@/modules/entitlements/entitlement.service";

export async function getAdminOverview() {
  await connectDB();

  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const [
    totalUsers,
    activeUsers,
    suspendedUsers,
    newRegistrations30d,
    totalWorkspaces,
    suspendedWorkspaces,
    totalConnections,
    connectionErrorCount,
    subscriptionAgg,
    paymentAgg,
    transferAgg,
    connectionsByProviderAgg,
    openSupportTickets,
    publishedBlogs,
    draftBlogs,
    aiGenerations30d,
  ] = await Promise.all([
    UserProfileModel.countDocuments(),
    UserProfileModel.countDocuments({ accountStatus: "active" }),
    UserProfileModel.countDocuments({ accountStatus: "suspended" }),
    UserProfileModel.countDocuments({ createdAt: { $gte: thirtyDaysAgo } }),
    WorkspaceModel.countDocuments({ status: { $ne: "deleted" } }),
    WorkspaceModel.countDocuments({ status: "suspended" }),
    StorageConnectionModel.countDocuments({ status: { $ne: "disconnected" } }),
    StorageConnectionModel.countDocuments({ status: "error" }),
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
    SupportTicketModel.countDocuments({
      status: { $in: ["open", "in_progress", "waiting_for_support"] },
    }),
    BlogPostModel.countDocuments({ status: "published" }),
    BlogPostModel.countDocuments({ status: { $in: ["draft", "in_review", "scheduled"] } }),
    AIContentGenerationModel.countDocuments({ createdAt: { $gte: thirtyDaysAgo } }),
  ]);

  return {
    periodLabel: "All-time totals & 30-day rolling activity",
    users: {
      total: totalUsers,
      active: activeUsers,
      suspended: suspendedUsers,
      newRegistrations30d,
    },
    workspaces: { total: totalWorkspaces, suspended: suspendedWorkspaces },
    connections: {
      total: totalConnections,
      errors: connectionErrorCount,
      byProvider: Object.fromEntries(connectionsByProviderAgg.map((e) => [e._id, e.count])),
    },
    subscriptionsByPlan: Object.fromEntries(subscriptionAgg.map((e) => [e._id, e.count])),
    payments: Object.fromEntries(
      paymentAgg.map((e) => [e._id, { count: e.count, totalAmount: e.totalAmount }]),
    ),
    transfersByStatus: Object.fromEntries(transferAgg.map((e) => [e._id, e.count])),
    support: { openTickets: openSupportTickets },
    blogs: { published: publishedBlogs, draftsAndPending: draftBlogs },
    ai: { generations30d: aiGenerations30d },
    systemHealth: {
      database: mongoose.connection.readyState === 1 ? "connected" : "degraded",
      redisConfigured: Boolean(process.env.REDIS_URL),
    },
  };
}

export async function listAdminUsers(options?: {
  page?: number;
  pageSize?: number;
  search?: string;
}) {
  await connectDB();
  const page = Math.max(options?.page ?? 1, 1);
  const pageSize = Math.min(Math.max(options?.pageSize ?? 50, 1), 100);

  const query: Record<string, unknown> = {};
  if (options?.search?.trim()) {
    const regex = new RegExp(options.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    query.$or = [{ userId: regex }, { role: regex }, { accountStatus: regex }];
  }

  const [profiles, total] = await Promise.all([
    UserProfileModel.find(query)
      .sort({ createdAt: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .lean(),
    UserProfileModel.countDocuments(query),
  ]);

  const workspaceIds = profiles
    .map((p) => p.defaultWorkspaceId)
    .filter((id): id is mongoose.Types.ObjectId => Boolean(id));

  const [workspaces, subscriptions] = await Promise.all([
    WorkspaceModel.find({ _id: { $in: workspaceIds } })
      .select("name slug status")
      .lean(),
    SubscriptionModel.find({ workspaceId: { $in: workspaceIds } })
      .select("workspaceId planCode status billingProvider")
      .lean(),
  ]);

  const wsMap = new Map(workspaces.map((w) => [w._id.toString(), w]));
  const subMap = new Map(subscriptions.map((s) => [s.workspaceId.toString(), s]));

  return {
    total,
    page,
    pageSize,
    users: profiles.map((p) => {
      const wsId = p.defaultWorkspaceId?.toString() ?? null;
      const ws = wsId ? wsMap.get(wsId) : undefined;
      const sub = wsId ? subMap.get(wsId) : undefined;
      return {
        id: p._id.toString(),
        userId: p.userId,
        role: p.role,
        accountStatus: p.accountStatus,
        onboardingCompleted: p.onboardingCompleted,
        workspaceId: wsId,
        workspaceName: ws?.name ?? null,
        workspaceStatus: ws?.status ?? null,
        planCode: sub?.planCode ?? "free",
        subscriptionStatus: sub?.status ?? "active",
        createdAt: p.createdAt.toISOString(),
      };
    }),
  };
}

export async function updateAdminUser(params: {
  adminUserId: string;
  targetUserId: string;
  role?: UserRole;
  accountStatus?: AccountStatus;
}) {
  await connectDB();
  const profile = await UserProfileModel.findOne({ userId: params.targetUserId });
  if (!profile) {
    throw new NotFoundError("User profile not found");
  }

  if (params.role !== undefined) {
    profile.role = params.role;
  }
  if (params.accountStatus !== undefined) {
    profile.accountStatus = params.accountStatus;
    if (profile.defaultWorkspaceId) {
      await WorkspaceModel.updateOne(
        { _id: profile.defaultWorkspaceId, status: { $ne: "deleted" } },
        { $set: { status: params.accountStatus === "suspended" ? "suspended" : "active" } },
      );
    }
  }
  await profile.save();

  await recordActivity({
    userId: params.adminUserId,
    action: "admin.user.updated",
    resourceType: "admin",
    resourceId: profile.userId,
    resourceName: profile.userId,
    status: "success",
    details: { role: profile.role, accountStatus: profile.accountStatus },
  });

  return {
    userId: profile.userId,
    role: profile.role,
    accountStatus: profile.accountStatus,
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

export async function listAdminSubscriptions(limit = 50) {
  await connectDB();
  const docs = await SubscriptionModel.find()
    .sort({ updatedAt: -1 })
    .limit(Math.min(Math.max(limit, 1), 100))
    .lean();

  const wsIds = docs.map((d) => d.workspaceId);
  const workspaces = await WorkspaceModel.find({ _id: { $in: wsIds } })
    .select("name")
    .lean();
  const wsMap = new Map(workspaces.map((w) => [w._id.toString(), w.name]));

  return docs.map((s) => ({
    id: s._id.toString(),
    workspaceId: s.workspaceId.toString(),
    workspaceName: wsMap.get(s.workspaceId.toString()) ?? "Workspace",
    ownerId: s.ownerId,
    planCode: s.planCode,
    planVersion: s.planVersion,
    status: s.status,
    billingProvider: s.billingProvider,
    billingInterval: s.billingInterval,
    currency: s.currency,
    cancelAtPeriodEnd: s.cancelAtPeriodEnd,
    currentPeriodEnd: s.currentPeriodEnd ? s.currentPeriodEnd.toISOString() : null,
    updatedAt: s.updatedAt.toISOString(),
  }));
}

export async function listAdminPayments(limit = 50) {
  await connectDB();
  const bounded = Math.min(Math.max(limit, 1), 100);
  const [payments, webhookEvents] = await Promise.all([
    PaymentModel.find().sort({ createdAt: -1 }).limit(bounded).lean(),
    BillingWebhookEventModel.find().sort({ processedAt: -1 }).limit(bounded).lean(),
  ]);

  return {
    payments: payments.map((p) => ({
      id: p._id.toString(),
      workspaceId: p.workspaceId.toString(),
      provider: p.provider,
      providerPaymentId: p.providerPaymentId,
      amount: p.amount,
      currency: p.currency,
      status: p.status,
      description: p.description,
      paidAt: p.paidAt ? p.paidAt.toISOString() : null,
      createdAt: p.createdAt.toISOString(),
    })),
    webhookEvents: webhookEvents.map((e) => ({
      id: e._id.toString(),
      provider: e.provider,
      eventId: e.eventId,
      eventType: e.eventType,
      status: e.status,
      error: e.error ?? null,
      processedAt: e.processedAt.toISOString(),
    })),
  };
}

export async function listAdminConnections(limit = 60) {
  await connectDB();
  // Explicitly project safe operational fields only — NEVER credentialsEncrypted
  const docs = await StorageConnectionModel.find({ status: { $ne: "disconnected" } })
    .select(
      "workspaceId userId provider name status authType lastVerifiedAt lastSyncedAt lastError createdAt",
    )
    .sort({ createdAt: -1 })
    .limit(Math.min(Math.max(limit, 1), 100))
    .lean();

  return docs.map((c) => ({
    id: c._id.toString(),
    workspaceId: c.workspaceId.toString(),
    userId: c.userId,
    provider: c.provider,
    name: c.name,
    status: c.status,
    authType: c.authType,
    lastVerifiedAt: c.lastVerifiedAt ? c.lastVerifiedAt.toISOString() : null,
    lastSyncedAt: c.lastSyncedAt ? c.lastSyncedAt.toISOString() : null,
    lastError: c.lastError ?? null,
    createdAt: c.createdAt.toISOString(),
  }));
}

export async function listAdminTransfers(limit = 60) {
  await connectDB();
  const docs = await TransferJobModel.find()
    .sort({ createdAt: -1 })
    .limit(Math.min(Math.max(limit, 1), 100))
    .lean();

  return docs.map((t) => ({
    id: t._id.toString(),
    workspaceId: t.workspaceId.toString(),
    operation: t.operation,
    sourceFileName: t.sourceFileName,
    status: t.status,
    verificationStatus: t.verificationStatus ?? "pending",
    totalBytes: t.totalBytes ?? 0,
    transferredBytes: t.transferredBytes,
    progress: t.progress,
    partialCompletion: Boolean(t.partialCompletion),
    error: t.error ?? null,
    createdAt: t.createdAt.toISOString(),
  }));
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
