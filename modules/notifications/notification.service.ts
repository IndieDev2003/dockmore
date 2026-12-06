import mongoose from "mongoose";
import { connectDB } from "@/lib/db/mongoose";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { NotificationModel, type NotificationSeverity } from "@/models/notification.model";

export interface CreateNotificationInput {
  ownerId: string;
  workspaceId: mongoose.Types.ObjectId;
  type: string;
  title: string;
  message: string;
  severity?: NotificationSeverity;
  actionUrl?: string;
  sendEmail?: boolean;
  emailRecipient?: string;
}

export interface PublicNotification {
  id: string;
  type: string;
  title: string;
  message: string;
  severity: NotificationSeverity;
  read: boolean;
  actionUrl?: string;
  createdAt: string;
}

export async function createNotification(input: CreateNotificationInput): Promise<PublicNotification> {
  await connectDB();
  const doc = await NotificationModel.create({
    ownerId: input.ownerId,
    workspaceId: input.workspaceId,
    type: input.type,
    title: input.title,
    message: input.message,
    severity: input.severity ?? "info",
    read: false,
    actionUrl: input.actionUrl,
  });

  if (input.sendEmail) {
    // Email provider adapter hook; structured delivery log without exposing sensitive tokens.
    logger.info("Transactional email notification queued", {
      type: input.type,
      ownerId: input.ownerId,
      workspaceId: input.workspaceId.toString(),
      recipient: input.emailRecipient,
      title: input.title,
    });
  }

  return {
    id: doc._id.toString(),
    type: doc.type,
    title: doc.title,
    message: doc.message,
    severity: doc.severity,
    read: doc.read,
    actionUrl: doc.actionUrl,
    createdAt: doc.createdAt.toISOString(),
  };
}

export async function listWorkspaceNotifications(
  workspaceId: mongoose.Types.ObjectId,
  limit = 30,
): Promise<{ notifications: PublicNotification[]; unreadCount: number }> {
  await connectDB();
  const boundedLimit = Math.min(Math.max(limit, 1), 100);

  const [docs, unreadCount] = await Promise.all([
    NotificationModel.find({ workspaceId })
      .sort({ createdAt: -1 })
      .limit(boundedLimit)
      .lean(),
    NotificationModel.countDocuments({ workspaceId, read: false }),
  ]);

  return {
    unreadCount,
    notifications: docs.map((d) => ({
      id: d._id.toString(),
      type: d.type,
      title: d.title,
      message: d.message,
      severity: d.severity,
      read: d.read,
      actionUrl: d.actionUrl,
      createdAt: d.createdAt.toISOString(),
    })),
  };
}

export async function markNotificationRead(
  workspaceId: mongoose.Types.ObjectId,
  notificationId: string,
): Promise<{ updated: true }> {
  await connectDB();
  if (!mongoose.isValidObjectId(notificationId)) {
    throw new ValidationError("Invalid notification ID");
  }
  const res = await NotificationModel.updateOne(
    { _id: new mongoose.Types.ObjectId(notificationId), workspaceId },
    { $set: { read: true } },
  );
  if (res.matchedCount === 0) {
    throw new NotFoundError("Notification not found");
  }
  return { updated: true };
}

export async function markAllNotificationsRead(
  workspaceId: mongoose.Types.ObjectId,
): Promise<{ modifiedCount: number }> {
  await connectDB();
  const res = await NotificationModel.updateMany(
    { workspaceId, read: false },
    { $set: { read: true } },
  );
  return { modifiedCount: res.modifiedCount };
}
