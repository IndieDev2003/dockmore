import crypto from "node:crypto";
import mongoose from "mongoose";
import { getDefaultPlan } from "@/config/plans";
import { connectDB } from "@/lib/db/mongoose";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { SubscriptionModel } from "@/models/subscription.model";
import {
  type UserProfileDocument,
  UserProfileModel,
  type UserRole,
} from "@/models/user-profile.model";
import { type WorkspaceDocument, WorkspaceModel } from "@/models/workspace.model";
import { createNotification } from "@/modules/notifications/notification.service";

export function isConfiguredAdminEmail(email: string): boolean {
  const raw = process.env.DOCKMORE_ADMIN_EMAILS?.trim();
  if (!raw) return false;
  const normalized = email.trim().toLowerCase();
  return raw
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean)
    .includes(normalized);
}

function makePersonalSlug(name: string, userId: string): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32) || "workspace";
  const suffix = crypto
    .createHash("sha256")
    .update(userId)
    .digest("hex")
    .slice(0, 8);
  return `${base}-${suffix}`;
}

export async function ensureUserBootstrap(user: {
  id: string;
  name: string;
  email: string;
}): Promise<{
  profile: UserProfileDocument;
  workspace: WorkspaceDocument;
}> {
  await connectDB();

  const desiredRole: UserRole = isConfiguredAdminEmail(user.email) ? "admin" : "user";

  let profile = await UserProfileModel.findOne({ userId: user.id });
  if (!profile) {
    profile = await UserProfileModel.create({
      userId: user.id,
      role: desiredRole,
      accountStatus: "active",
      locale: "en",
      timezone: "UTC",
      onboardingCompleted: false,
    });
  } else if (desiredRole === "admin" && profile.role !== "admin") {
    profile.role = "admin";
    await profile.save();
  }

  let workspace: WorkspaceDocument | null = null;
  if (profile.defaultWorkspaceId) {
    workspace = await WorkspaceModel.findOne({
      _id: profile.defaultWorkspaceId,
      ownerId: user.id,
    });
  }
  if (!workspace) {
    workspace = await WorkspaceModel.findOne({
      ownerId: user.id,
      type: "personal",
    });
  }

  let newlyCreatedWorkspace = false;
  if (!workspace) {
    const label = user.name?.trim() ? `${user.name.trim()}'s Workspace` : "Personal Workspace";
    workspace = await WorkspaceModel.create({
      name: label.slice(0, 100),
      slug: makePersonalSlug(user.name || "personal", user.id),
      type: "personal",
      ownerId: user.id,
      status: "active",
    });
    newlyCreatedWorkspace = true;
  }

  if (!profile.defaultWorkspaceId || !profile.defaultWorkspaceId.equals(workspace._id)) {
    profile.defaultWorkspaceId = workspace._id;
    await profile.save();
  }

  const existingSub = await SubscriptionModel.findOne({ workspaceId: workspace._id });
  if (!existingSub) {
    const freePlan = getDefaultPlan("free");
    await SubscriptionModel.create({
      ownerId: user.id,
      workspaceId: workspace._id,
      planCode: "free",
      status: "active",
      billingProvider: null,
      providerCustomerId: null,
      providerSubscriptionId: null,
      billingInterval: null,
      currency: freePlan.currency,
      currentPeriodStart: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      gracePeriodEndsAt: null,
      planVersion: freePlan.version,
    });
  }

  if (newlyCreatedWorkspace) {
    await createNotification({
      ownerId: user.id,
      workspaceId: workspace._id,
      type: "welcome",
      title: "Welcome to DockMore",
      message:
        "Your personal workspace is ready on the Free plan. Connect Cloudflare R2, Amazon S3, or Google Drive to get started.",
      severity: "info",
      actionUrl: "/connections",
      sendEmail: true,
      emailRecipient: user.email,
    }).catch(() => undefined);
  }

  return { profile, workspace };
}

export async function listUserWorkspaces(userId: string) {
  await connectDB();
  const docs = await WorkspaceModel.find({
    ownerId: userId,
    status: { $ne: "deleted" },
  })
    .sort({ createdAt: 1 })
    .lean();

  return docs.map((w) => ({
    id: w._id.toString(),
    name: w.name,
    slug: w.slug,
    type: w.type,
    status: w.status,
    createdAt: w.createdAt.toISOString(),
    updatedAt: w.updatedAt.toISOString(),
  }));
}

export async function getUserWorkspace(userId: string, workspaceId: string) {
  await connectDB();
  if (!mongoose.isValidObjectId(workspaceId)) {
    throw new ValidationError("Invalid workspace ID");
  }
  const doc = await WorkspaceModel.findOne({
    _id: new mongoose.Types.ObjectId(workspaceId),
    ownerId: userId,
    status: { $ne: "deleted" },
  }).lean();

  if (!doc) {
    throw new NotFoundError("Workspace not found");
  }

  return {
    id: doc._id.toString(),
    name: doc.name,
    slug: doc.slug,
    type: doc.type,
    status: doc.status,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export async function updateUserWorkspace(
  userId: string,
  workspaceId: string,
  input: { name: string },
) {
  await connectDB();
  if (!mongoose.isValidObjectId(workspaceId)) {
    throw new ValidationError("Invalid workspace ID");
  }
  const doc = await WorkspaceModel.findOneAndUpdate(
    {
      _id: new mongoose.Types.ObjectId(workspaceId),
      ownerId: userId,
      status: { $ne: "deleted" },
    },
    { $set: { name: input.name.trim() } },
    { new: true },
  ).lean();

  if (!doc) {
    throw new NotFoundError("Workspace not found");
  }

  return {
    id: doc._id.toString(),
    name: doc.name,
    slug: doc.slug,
    type: doc.type,
    status: doc.status,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export async function completeUserOnboarding(userId: string): Promise<{ onboardingCompleted: true }> {
  await connectDB();
  await UserProfileModel.updateOne(
    { userId },
    { $set: { onboardingCompleted: true } },
  );
  return { onboardingCompleted: true };
}
