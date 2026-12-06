import mongoose from "mongoose";
import { connectDB } from "@/lib/db/mongoose";
import { logger } from "@/lib/logger";
import { ActivityLogModel } from "@/models/activity-log.model";

export interface RecordActivityInput {
  userId: string;
  connectionId?: string | mongoose.Types.ObjectId;
  action: string;
  resourceType: "connection" | "file" | "folder" | "transfer" | "sync" | "account";
  resourceId?: string;
  resourceName?: string;
  status: "success" | "failure";
  details?: Record<string, unknown>;
}

export async function recordActivity(input: RecordActivityInput): Promise<void> {
  try {
    await connectDB();
    const connObjId =
      typeof input.connectionId === "string" && mongoose.isValidObjectId(input.connectionId)
        ? new mongoose.Types.ObjectId(input.connectionId)
        : input.connectionId instanceof mongoose.Types.ObjectId
          ? input.connectionId
          : undefined;

    await ActivityLogModel.create({
      userId: input.userId,
      connectionId: connObjId,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
      resourceName: input.resourceName,
      status: input.status,
      details: input.details
        ? (logger.redact(input.details) as Record<string, unknown>)
        : undefined,
    });
  } catch (error) {
    logger.warn("Failed to persist activity log entry", { action: input.action, error });
  }
}

export async function listRecentActivity(userId: string, limit = 20) {
  await connectDB();
  const docs = await ActivityLogModel.find({ userId })
    .sort({ createdAt: -1 })
    .limit(Math.min(Math.max(limit, 1), 100))
    .lean();

  return docs.map((doc) => ({
    id: doc._id.toString(),
    connectionId: doc.connectionId?.toString(),
    action: doc.action,
    resourceType: doc.resourceType,
    resourceId: doc.resourceId,
    resourceName: doc.resourceName,
    status: doc.status,
    details: doc.details,
    createdAt: doc.createdAt.toISOString(),
  }));
}
