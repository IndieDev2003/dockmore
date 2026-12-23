import { ObjectId } from "mongodb";
import mongoose from "mongoose";
import { getMongoDb } from "@/lib/db/mongo-client";
import { connectDB } from "@/lib/db/mongoose";
import { sanitizeEmailTagValue, sendEmail } from "@/lib/email/resend";
import { buildNotificationEmailTemplate, resolveAppUrl } from "@/lib/email/templates";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { NotificationModel, type NotificationSeverity } from "@/models/notification.model";

async function resolveUserEmail(userId: string): Promise<string | undefined> {
  try {
    const db = await getMongoDb();
    const filter = ObjectId.isValid(userId)
      ? { $or: [{ id: userId }, { _id: new ObjectId(userId) }] }
      : { id: userId };
    const userDoc = await db
      .collection<{ email?: string }>("user")
      .findOne(filter, { projection: { email: 1 } });
    return userDoc?.email?.trim() || undefined;
  } catch (error) {
    logger.warn("Unable to resolve user email for notification delivery", { userId, error });
    return undefined;
  }
}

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

export async function createNotification(
  input: CreateNotificationInput,
): Promise<PublicNotification> {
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
    const recipient = input.emailRecipient?.trim() || (await resolveUserEmail(input.ownerId));
    if (recipient) {
      await sendEmail({
        to: recipient,
        ...buildNotificationEmailTemplate({
          title: input.title,
          message: input.message,
          actionUrl: resolveAppUrl(input.actionUrl),
          severity: input.severity,
        }),
        idempotencyKey: `notification-${doc._id.toString()}`,
        tags: [
          { name: "category", value: "notification" },
          { name: "type", value: sanitizeEmailTagValue(input.type) },
        ],
      }).catch((error) => {
        logger.warn("Failed to deliver transactional notification email", {
          notificationId: doc._id.toString(),
          type: input.type,
          error,
        });
      });
    } else {
      logger.info("Skipping notification email delivery; recipient email unavailable", {
        type: input.type,
        ownerId: input.ownerId,
        workspaceId: input.workspaceId.toString(),
      });
    }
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
    NotificationModel.find({ workspaceId }).sort({ createdAt: -1 }).limit(boundedLimit).lean(),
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
