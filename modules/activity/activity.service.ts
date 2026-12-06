import mongoose from "mongoose";
import { connectDB } from "@/lib/db/mongoose";
import { logger } from "@/lib/logger";
import { ActivityLogModel } from "@/models/activity-log.model";

export interface RecordActivityInput {
  userId: string;
  workspaceId?: string | mongoose.Types.ObjectId;
  connectionId?: string | mongoose.Types.ObjectId;
  action: string;
  resourceType:
    | "connection"
    | "file"
    | "folder"
    | "transfer"
    | "sync"
    | "account"
    | "billing"
    | "workspace"
    | "admin";
  resourceId?: string;
  resourceName?: string;
  status: "success" | "failure";
  details?: Record<string, unknown>;
}

function toObjectId(val?: string | mongoose.Types.ObjectId): mongoose.Types.ObjectId | undefined {
  if (!val) return undefined;
  if (val instanceof mongoose.Types.ObjectId) return val;
  return mongoose.isValidObjectId(val) ? new mongoose.Types.ObjectId(val) : undefined;
}

export async function recordActivity(input: RecordActivityInput): Promise<void> {
  try {
    await connectDB();

    await ActivityLogModel.create({
      userId: input.userId,
      workspaceId: toObjectId(input.workspaceId),
      connectionId: toObjectId(input.connectionId),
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

export async function listRecentActivity(workspaceId: mongoose.Types.ObjectId, limit = 20) {
  await connectDB();
  const docs = await ActivityLogModel.find({ workspaceId })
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
