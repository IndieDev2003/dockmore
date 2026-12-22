import crypto from "node:crypto";
import type mongoose from "mongoose";
import { type BillingInterval, getDefaultPlan, type PlanCode } from "@/config/plans";
import type { BillingProviderName, VerifiedWebhook } from "@/lib/billing/contracts";
import { getBillingProviderAdapter } from "@/lib/billing/registry";
import { connectDB } from "@/lib/db/mongoose";
import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { BillingWebhookEventModel } from "@/models/billing-webhook-event.model";
import { InvoiceModel } from "@/models/invoice.model";
import { PaymentModel } from "@/models/payment.model";
import {
  type SubscriptionDocument,
  SubscriptionModel,
  type SubscriptionStatus,
} from "@/models/subscription.model";
import { recordActivity } from "@/modules/activity/activity.service";
import {
  getPlanByCode,
  getUserEntitlements,
  listActivePlans,
} from "@/modules/entitlements/entitlement.service";
import { createNotification } from "@/modules/notifications/notification.service";

export interface SubscriptionTransitionUpdate {
  planCode: PlanCode;
  status: SubscriptionStatus;
  billingProvider: string | null;
  providerCustomerId: string | null;
  providerSubscriptionId: string | null;
  billingInterval: BillingInterval | null;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  gracePeriodEndsAt: Date | null;
}

export function getGracePeriodDays(): number {
  const raw = Number.parseInt(process.env.BILLING_GRACE_PERIOD_DAYS ?? "5", 10);
  if (Number.isNaN(raw) || raw < 0) return 5;
  return Math.min(raw, 30);
}

/**
 * Pure state-machine transition for verified billing webhook events.
 */
export function applyBillingEventTransition(
  current: Pick<
    SubscriptionDocument,
    | "planCode"
    | "status"
    | "billingProvider"
    | "providerCustomerId"
    | "providerSubscriptionId"
    | "billingInterval"
    | "currentPeriodStart"
    | "currentPeriodEnd"
    | "cancelAtPeriodEnd"
    | "gracePeriodEndsAt"
  >,
  event: VerifiedWebhook,
  gracePeriodDays = getGracePeriodDays(),
  now = new Date(),
): SubscriptionTransitionUpdate {
  const next: SubscriptionTransitionUpdate = {
    planCode: current.planCode,
    status: current.status,
    billingProvider: event.provider || current.billingProvider,
    providerCustomerId: event.providerCustomerId ?? current.providerCustomerId,
    providerSubscriptionId: event.providerSubscriptionId ?? current.providerSubscriptionId,
    billingInterval: event.billingInterval ?? current.billingInterval,
    currentPeriodStart: event.currentPeriodStart ?? current.currentPeriodStart,
    currentPeriodEnd: event.currentPeriodEnd ?? current.currentPeriodEnd,
    cancelAtPeriodEnd: current.cancelAtPeriodEnd,
    gracePeriodEndsAt: current.gracePeriodEndsAt,
  };

  switch (event.eventType) {
    case "subscription.activated":
    case "subscription.renewed": {
      if (event.planCode) {
        next.planCode = event.planCode;
      }
      next.status = "active";
      next.cancelAtPeriodEnd = Boolean(event.cancelAtPeriodEnd);
      next.gracePeriodEndsAt = null;
      break;
    }

    case "subscription.payment_failed": {
      next.status = "past_due";
      if (!next.gracePeriodEndsAt) {
        next.gracePeriodEndsAt = new Date(now.getTime() + gracePeriodDays * 24 * 60 * 60 * 1000);
      }
      break;
    }

    case "subscription.cancelled": {
      next.status = "cancelled";
      next.cancelAtPeriodEnd = true;
      break;
    }

    case "subscription.expired": {
      // Downgrade gracefully to free tier; never delete connections or cloud files.
      next.planCode = "free";
      next.status = "active";
      next.providerSubscriptionId = null;
      next.billingInterval = null;
      next.cancelAtPeriodEnd = false;
      next.gracePeriodEndsAt = null;
      next.currentPeriodStart = null;
      next.currentPeriodEnd = null;
      break;
    }

    default:
      break;
  }

  return next;
}

export async function getWorkspaceSubscriptionDetails(workspaceId: mongoose.Types.ObjectId) {
  const [entitlements, plans] = await Promise.all([
    getUserEntitlements(workspaceId),
    listActivePlans(),
  ]);
  const adapter = getBillingProviderAdapter();

  return {
    subscription: entitlements.subscription,
    plan: entitlements.plan,
    availablePlans: plans,
    billingConfigured: adapter.isConfigured(),
    billingProvider: adapter.provider,
    gracePeriodDays: getGracePeriodDays(),
  };
}

export async function createCheckoutSessionForWorkspace(params: {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  email: string;
  name: string;
  planCode: Exclude<PlanCode, "free">;
  billingInterval: BillingInterval;
  returnUrl: string;
  provider?: BillingProviderName;
}) {
  await connectDB();
  const plan = await getPlanByCode(params.planCode);
  if (!plan.active) {
    throw new ValidationError(`Plan "${params.planCode}" is currently unavailable`);
  }

  const sub = await SubscriptionModel.findOne({ workspaceId: params.workspaceId });
  const adapter = getBillingProviderAdapter(params.provider);

  const successUrl = `${params.returnUrl}?checkout=pending`;
  const cancelUrl = `${params.returnUrl}?checkout=cancelled`;
  const callbackUrl = `${new URL(params.returnUrl).origin}/api/v1/billing/payu/callback`;
  const planAmount = params.billingInterval === "yearly" ? plan.yearlyPrice : plan.monthlyPrice;
  const reusableCustomerId =
    sub?.billingProvider === adapter.provider ? sub.providerCustomerId : undefined;

  const result = await adapter.createCheckoutSession({
    userId: params.userId,
    workspaceId: params.workspaceId.toString(),
    email: params.email,
    name: params.name,
    planCode: params.planCode,
    planName: plan.name,
    billingInterval: params.billingInterval,
    amount: planAmount,
    currency: plan.currency,
    callbackUrl,
    providerCustomerId: reusableCustomerId,
    successUrl,
    cancelUrl,
  });

  if (
    sub &&
    result.providerCustomerId &&
    (!sub.providerCustomerId ||
      (sub.planCode === "free" && sub.billingProvider !== result.provider))
  ) {
    sub.providerCustomerId = result.providerCustomerId;
    sub.billingProvider = result.provider;
    await sub.save();
  }

  return result;
}

async function applyVerifiedBillingEvent(
  sub: SubscriptionDocument,
  verified: VerifiedWebhook,
  activityAction: string,
): Promise<void> {
  const transition = applyBillingEventTransition(sub, verified);
  const previousPlan = sub.planCode;
  const previousStatus = sub.status;

  sub.planCode = transition.planCode;
  sub.status = transition.status;
  sub.billingProvider = transition.billingProvider;
  sub.providerCustomerId = transition.providerCustomerId;
  sub.providerSubscriptionId = transition.providerSubscriptionId;
  sub.billingInterval = transition.billingInterval;
  sub.currentPeriodStart = transition.currentPeriodStart;
  sub.currentPeriodEnd = transition.currentPeriodEnd;
  sub.cancelAtPeriodEnd = transition.cancelAtPeriodEnd;
  sub.gracePeriodEndsAt = transition.gracePeriodEndsAt;
  if (verified.payment?.currency) {
    sub.currency = verified.payment.currency;
  }
  if (sub.planCode !== previousPlan) {
    const targetPlan = await getPlanByCode(sub.planCode);
    sub.planVersion = targetPlan.version;
  }
  await sub.save();

  if (verified.payment) {
    await PaymentModel.updateOne(
      {
        provider: verified.provider,
        providerPaymentId: verified.payment.providerPaymentId,
      },
      {
        $set: {
          ownerId: sub.ownerId,
          workspaceId: sub.workspaceId,
          providerOrderId: verified.payment.providerOrderId ?? null,
          amount: verified.payment.amount,
          currency: verified.payment.currency,
          status: verified.payment.status,
          description: verified.payment.description,
          paidAt: verified.payment.paidAt ?? null,
        },
      },
      { upsert: true },
    );
  }

  if (verified.invoice) {
    await InvoiceModel.updateOne(
      {
        provider: verified.provider,
        providerInvoiceId: verified.invoice.providerInvoiceId,
      },
      {
        $set: {
          ownerId: sub.ownerId,
          workspaceId: sub.workspaceId,
          invoiceNumber: verified.invoice.invoiceNumber ?? null,
          amount: verified.invoice.amount,
          currency: verified.invoice.currency,
          status: verified.invoice.status,
          hostedInvoiceUrl: verified.invoice.hostedInvoiceUrl ?? null,
          pdfUrl: verified.invoice.pdfUrl ?? null,
          issuedAt: verified.invoice.issuedAt,
        },
      },
      { upsert: true },
    );
  }

  if (verified.eventType === "subscription.activated" && previousPlan !== sub.planCode) {
    await createNotification({
      ownerId: sub.ownerId,
      workspaceId: sub.workspaceId,
      type: "subscription_activated",
      title: `Upgraded to ${sub.planCode.toUpperCase()} plan`,
      message:
        "Your subscription payment has been verified and your new plan allowances are active.",
      severity: "success",
      actionUrl: "/billing",
      sendEmail: true,
    }).catch(() => undefined);
  } else if (
    verified.eventType === "subscription.payment_failed" &&
    previousStatus !== "past_due"
  ) {
    await createNotification({
      ownerId: sub.ownerId,
      workspaceId: sub.workspaceId,
      type: "payment_failed",
      title: "Subscription payment failed",
      message: `Please update your payment method before ${sub.gracePeriodEndsAt?.toISOString().slice(0, 10) ?? "grace period end"} to keep paid features active. Your files and connections remain safe.`,
      severity: "error",
      actionUrl: "/billing",
      sendEmail: true,
    }).catch(() => undefined);
  }

  await recordActivity({
    userId: sub.ownerId,
    workspaceId: sub.workspaceId,
    action: activityAction,
    resourceType: "billing",
    resourceId: sub._id.toString(),
    status: "success",
    details: { provider: verified.provider, rawEventType: verified.rawEventType },
  });
}

export async function verifyCheckoutPaymentForWorkspace(params: {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  provider?: BillingProviderName;
  paymentId: string;
  subscriptionId: string;
  signature: string;
}) {
  await connectDB();
  const adapter = getBillingProviderAdapter(params.provider);
  if (!adapter.verifyCheckoutPayment) {
    throw new ValidationError(
      `Direct checkout verification is not supported for billing provider "${adapter.provider}"`,
      undefined,
      "UNSUPPORTED_OPERATION",
    );
  }

  const { event } = await adapter.verifyCheckoutPayment({
    workspaceId: params.workspaceId.toString(),
    userId: params.userId,
    paymentId: params.paymentId,
    subscriptionId: params.subscriptionId,
    signature: params.signature,
  });

  const payloadHash = crypto
    .createHash("sha256")
    .update(
      JSON.stringify({
        provider: event.provider,
        subscriptionId: params.subscriptionId,
        paymentId: params.paymentId,
      }),
      "utf8",
    )
    .digest("hex");

  let duplicate = false;
  try {
    await BillingWebhookEventModel.create({
      provider: event.provider,
      eventId: event.eventId,
      eventType: event.rawEventType,
      status: "processed",
      payloadHash,
      processedAt: new Date(),
    });
  } catch (error) {
    const code = (error as { code?: number })?.code;
    if (code === 11000) {
      duplicate = true;
    } else {
      throw new ConflictError("Could not persist billing verification event");
    }
  }

  const sub = await SubscriptionModel.findOne({ workspaceId: params.workspaceId });
  if (!sub) {
    throw new NotFoundError("Workspace subscription not found");
  }

  if (!duplicate) {
    await applyVerifiedBillingEvent(sub, event, "billing.checkout.verified");
  }

  return {
    verified: true as const,
    duplicate,
    subscription: {
      planCode: sub.planCode,
      status: sub.status,
      billingProvider: sub.billingProvider,
      billingInterval: sub.billingInterval,
      currentPeriodEnd: sub.currentPeriodEnd?.toISOString() ?? null,
    },
  };
}

export async function createBillingPortalForWorkspace(params: {
  workspaceId: mongoose.Types.ObjectId;
  returnUrl: string;
}) {
  await connectDB();
  const sub = await SubscriptionModel.findOne({ workspaceId: params.workspaceId }).lean();
  if (!sub?.providerCustomerId) {
    throw new ValidationError(
      "No billing customer profile exists for this workspace yet. Upgrade to a paid plan first.",
      undefined,
      "NO_BILLING_CUSTOMER",
    );
  }

  const adapter = getBillingProviderAdapter(sub.billingProvider ?? undefined);
  return adapter.createPortalSession({
    providerCustomerId: sub.providerCustomerId,
    returnUrl: params.returnUrl,
  });
}

export async function cancelWorkspaceSubscription(params: {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  immediate?: boolean;
}) {
  await connectDB();
  const sub = await SubscriptionModel.findOne({ workspaceId: params.workspaceId });
  if (!sub || sub.planCode === "free") {
    throw new ValidationError("Workspace is already on the Free plan.");
  }

  if (sub.providerSubscriptionId) {
    const adapter = getBillingProviderAdapter(sub.billingProvider ?? undefined);
    await adapter.cancelSubscription({
      providerSubscriptionId: sub.providerSubscriptionId,
      immediate: params.immediate,
    });
  }

  if (params.immediate) {
    const freePlan = getDefaultPlan("free");
    sub.planCode = "free";
    sub.status = "active";
    sub.providerSubscriptionId = null;
    sub.billingInterval = null;
    sub.cancelAtPeriodEnd = false;
    sub.gracePeriodEndsAt = null;
    sub.currentPeriodStart = null;
    sub.currentPeriodEnd = null;
    sub.planVersion = freePlan.version;
  } else {
    sub.cancelAtPeriodEnd = true;
    sub.status = "cancelled";
  }

  await sub.save();

  await Promise.all([
    recordActivity({
      userId: params.userId,
      workspaceId: params.workspaceId,
      action: "billing.subscription.cancelled",
      resourceType: "billing",
      resourceId: sub._id.toString(),
      status: "success",
      details: {
        immediate: Boolean(params.immediate),
        paidThrough: sub.currentPeriodEnd?.toISOString() ?? null,
        cloudFilesPreserved: true,
      },
    }),
    createNotification({
      ownerId: params.userId,
      workspaceId: params.workspaceId,
      type: "subscription_cancelled",
      title: "Subscription cancellation confirmed",
      message: params.immediate
        ? "Your workspace has returned to the Free plan. All storage connections and cloud files remain untouched."
        : `Your subscription will remain active until ${sub.currentPeriodEnd ? sub.currentPeriodEnd.toISOString().slice(0, 10) : "the end of your billing period"}, then return to the Free plan without deleting any connections or files.`,
      severity: "info",
      actionUrl: "/billing",
      sendEmail: true,
    }),
  ]);

  return {
    cancelled: true,
    cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
    status: sub.status,
    planCode: sub.planCode,
    currentPeriodEnd: sub.currentPeriodEnd?.toISOString() ?? null,
  };
}

export async function listWorkspacePayments(workspaceId: mongoose.Types.ObjectId) {
  await connectDB();
  const docs = await PaymentModel.find({ workspaceId }).sort({ createdAt: -1 }).limit(100).lean();

  return docs.map((p) => ({
    id: p._id.toString(),
    provider: p.provider,
    providerPaymentId: p.providerPaymentId,
    amount: p.amount,
    currency: p.currency,
    status: p.status,
    description: p.description,
    paidAt: p.paidAt?.toISOString() ?? null,
    createdAt: p.createdAt.toISOString(),
  }));
}

export async function listWorkspaceInvoices(workspaceId: mongoose.Types.ObjectId) {
  await connectDB();
  const docs = await InvoiceModel.find({ workspaceId }).sort({ issuedAt: -1 }).limit(100).lean();

  return docs.map((inv) => ({
    id: inv._id.toString(),
    provider: inv.provider,
    providerInvoiceId: inv.providerInvoiceId,
    invoiceNumber: inv.invoiceNumber,
    amount: inv.amount,
    currency: inv.currency,
    status: inv.status,
    hostedInvoiceUrl: inv.hostedInvoiceUrl,
    pdfUrl: inv.pdfUrl,
    issuedAt: inv.issuedAt.toISOString(),
  }));
}

export async function handleBillingWebhook(params: {
  provider: string;
  rawBody: string;
  headers: Record<string, string | undefined>;
}): Promise<{ received: true; duplicate: boolean; eventType: string }> {
  await connectDB();
  const adapter = getBillingProviderAdapter(params.provider);
  const verified = await adapter.verifyWebhook({
    rawBody: params.rawBody,
    headers: params.headers,
  });

  const payloadHash = crypto.createHash("sha256").update(params.rawBody, "utf8").digest("hex");

  // Deduplicate webhook events idempotently
  try {
    await BillingWebhookEventModel.create({
      provider: verified.provider,
      eventId: verified.eventId,
      eventType: verified.rawEventType,
      status: verified.eventType === "ignored" ? "ignored" : "processed",
      payloadHash,
      processedAt: new Date(),
    });
  } catch (error) {
    const code = (error as { code?: number })?.code;
    if (code === 11000) {
      return { received: true, duplicate: true, eventType: verified.rawEventType };
    }
    throw new ConflictError("Could not persist billing webhook event");
  }

  let sub: SubscriptionDocument | null = null;
  if (verified.workspaceId) {
    sub = await SubscriptionModel.findOne({ workspaceId: verified.workspaceId });
  }
  if (!sub && verified.providerSubscriptionId) {
    sub = await SubscriptionModel.findOne({
      providerSubscriptionId: verified.providerSubscriptionId,
    });
  }
  if (!sub && verified.providerCustomerId) {
    sub = await SubscriptionModel.findOne({
      providerCustomerId: verified.providerCustomerId,
    });
  }

  if (!sub) {
    logger.warn("Verified billing webhook matched no workspace subscription", {
      provider: verified.provider,
      eventId: verified.eventId,
      eventType: verified.rawEventType,
    });
    return { received: true, duplicate: false, eventType: verified.rawEventType };
  }

  await applyVerifiedBillingEvent(sub, verified, `billing.webhook.${verified.eventType}`);

  return { received: true, duplicate: false, eventType: verified.rawEventType };
}

export async function reconcileExpiredSubscriptions(now = new Date()): Promise<{
  downgradedCount: number;
}> {
  await connectDB();

  const expiredSubs = await SubscriptionModel.find({
    planCode: { $ne: "free" },
    $or: [
      { status: "past_due", gracePeriodEndsAt: { $ne: null, $lte: now } },
      { status: "cancelled", currentPeriodEnd: { $ne: null, $lte: now } },
    ],
  });

  let downgradedCount = 0;
  for (const sub of expiredSubs) {
    const prevPlan = sub.planCode;
    sub.planCode = "free";
    sub.status = "active";
    sub.providerSubscriptionId = null;
    sub.billingInterval = null;
    sub.cancelAtPeriodEnd = false;
    sub.gracePeriodEndsAt = null;
    sub.currentPeriodStart = null;
    sub.currentPeriodEnd = null;
    await sub.save();
    downgradedCount += 1;

    await createNotification({
      ownerId: sub.ownerId,
      workspaceId: sub.workspaceId,
      type: "subscription_downgraded",
      title: "Workspace returned to Free plan",
      message: `Your ${prevPlan.toUpperCase()} subscription period ended and your workspace moved to the Free tier. Your connected accounts and cloud files were preserved.`,
      severity: "warning",
      actionUrl: "/billing",
      sendEmail: true,
    }).catch(() => undefined);
  }

  return { downgradedCount };
}

export interface BillingAnomalySummary {
  failedWebhookCount: number;
  pastDueCount: number;
  stalePastDueCount: number;
  mismatchedPaidWorkspaces: number;
}

export function detectBillingAnomalies(input: {
  failedWebhookCount: number;
  subscriptions: Array<{
    workspaceId: string;
    planCode: string;
    status: string;
    gracePeriodEndsAt?: Date | null;
  }>;
  recentPaidWorkspaceIds: Set<string>;
  now?: Date;
}): BillingAnomalySummary {
  const now = input.now ?? new Date();
  let pastDueCount = 0;
  let stalePastDueCount = 0;
  let mismatchedPaidWorkspaces = 0;

  for (const sub of input.subscriptions) {
    if (sub.status === "past_due") {
      pastDueCount += 1;
      if (!sub.gracePeriodEndsAt || sub.gracePeriodEndsAt <= now) {
        stalePastDueCount += 1;
      }
    }
    if (sub.planCode === "free" && input.recentPaidWorkspaceIds.has(sub.workspaceId)) {
      mismatchedPaidWorkspaces += 1;
    }
  }

  return {
    failedWebhookCount: input.failedWebhookCount,
    pastDueCount,
    stalePastDueCount,
    mismatchedPaidWorkspaces,
  };
}

export async function runBillingReconciliationAudit(params: {
  adminUserId?: string;
  reason: "manual" | "scheduled";
}) {
  await connectDB();
  const now = new Date();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  const { downgradedCount } = await reconcileExpiredSubscriptions(now);

  const [failedWebhookCount, subscriptions, recentPaidPayments] = await Promise.all([
    BillingWebhookEventModel.countDocuments({ status: "failed" }),
    SubscriptionModel.find().select("workspaceId planCode status gracePeriodEndsAt").lean(),
    PaymentModel.find({
      status: "paid",
      createdAt: { $gte: thirtyDaysAgo },
    })
      .select("workspaceId")
      .lean(),
  ]);

  const recentPaidWorkspaceIds = new Set(recentPaidPayments.map((p) => p.workspaceId.toString()));

  const anomalies = detectBillingAnomalies({
    failedWebhookCount,
    subscriptions: subscriptions.map((s) => ({
      workspaceId: s.workspaceId.toString(),
      planCode: s.planCode,
      status: s.status,
      gracePeriodEndsAt: s.gracePeriodEndsAt ?? null,
    })),
    recentPaidWorkspaceIds,
    now,
  });

  if (params.adminUserId) {
    await recordActivity({
      userId: params.adminUserId,
      action: "admin.billing.reconciled",
      resourceType: "billing",
      resourceName: params.reason,
      status: "success",
      details: {
        downgradedCount,
        ...anomalies,
      },
    });
  }

  return {
    reconciledAt: now.toISOString(),
    reason: params.reason,
    downgradedCount,
    anomalies,
  };
}
