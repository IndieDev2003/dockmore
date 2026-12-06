import mongoose from "mongoose";
import { connectDB } from "@/lib/db/mongoose";
import { ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { FileCacheModel } from "@/models/file-cache.model";
import { StorageConnectionModel } from "@/models/storage-connection.model";
import { SyncJobModel } from "@/models/sync-job.model";
import { recordActivity } from "@/modules/activity/activity.service";
import { resolveOwnedConnectionAdapter } from "@/modules/connections/connection.service";
import {
  checkEntitlement,
  checkUsageLimit,
} from "@/modules/entitlements/entitlement.service";
import { upsertFilesIntoCache } from "@/modules/files/file.service";
import { recordUsage } from "@/modules/usage/usage.service";

const MAX_INDEX_PAGES = 200;

export async function runConnectionSync(params: {
  userId: string;
  workspaceId: mongoose.Types.ObjectId;
  connectionId: string;
  mode?: "manual" | "scheduled" | "event";
  forceFull?: boolean;
}) {
  const mode = params.mode ?? "manual";
  await checkEntitlement(params.workspaceId, "metadataSyncEnabled", "Metadata Synchronization");
  if (mode === "scheduled") {
    await checkEntitlement(
      params.workspaceId,
      "scheduledSyncEnabled",
      "Scheduled Metadata Synchronization",
    );
  }
  await checkUsageLimit(params.workspaceId, "sync_executions", 1, params.userId);

  const { connection, adapter } = await resolveOwnedConnectionAdapter(
    params.workspaceId,
    params.connectionId,
  );

  const previousCompleted = await SyncJobModel.findOne({
    workspaceId: params.workspaceId,
    connectionId: connection._id,
    status: "completed",
    cursor: { $exists: true, $ne: null },
  })
    .sort({ completedAt: -1 })
    .lean();

  const job = await SyncJobModel.create({
    userId: params.userId,
    workspaceId: params.workspaceId,
    connectionId: connection._id,
    mode,
    status: "running",
    filesProcessed: 0,
    startedAt: new Date(),
  });

  try {
    let filesProcessed = 0;
    let finalCursor: string | undefined;

    const canUseIncremental =
      !params.forceFull &&
      Boolean(previousCompleted?.cursor) &&
      typeof adapter.listChanges === "function";

    if (canUseIncremental && previousCompleted?.cursor && adapter.listChanges) {
      let cursor = previousCompleted.cursor;
      let pages = 0;
      let hasMore = true;

      while (hasMore && pages < MAX_INDEX_PAGES) {
        const page = await adapter.listChanges(cursor);
        const toUpsert = page.changes
          .filter((c) => !c.removed && c.file)
          .map((c) => c.file as NonNullable<typeof c.file>);
        const toRemove = page.changes
          .filter((c) => c.removed)
          .map((c) => c.providerFileId);

        if (toUpsert.length > 0) {
          await upsertFilesIntoCache(params.userId, params.workspaceId, connection._id, toUpsert);
        }
        if (toRemove.length > 0) {
          await FileCacheModel.deleteMany({
            workspaceId: params.workspaceId,
            connectionId: connection._id,
            providerFileId: { $in: toRemove },
          });
        }

        filesProcessed += page.changes.length;
        cursor = page.nextCursor ?? cursor;
        hasMore = page.hasMore;
        pages += 1;
      }

      finalCursor = cursor;
    } else {
      if (typeof adapter.getStartSyncCursor === "function") {
        finalCursor = await adapter.getStartSyncCursor().catch(() => undefined);
      }

      const seenFileIds = new Set<string>();
      let pageToken: string | undefined;
      let pages = 0;

      do {
        const currentJob = await SyncJobModel.findById(job._id).select("status").lean();
        if (currentJob?.status === "cancelled") {
          return {
            syncJobId: job._id.toString(),
            status: "cancelled" as const,
            filesProcessed,
          };
        }

        const listed = await adapter.listFiles({
          recursive: true,
          pageSize: 200,
          pageToken,
        });

        await upsertFilesIntoCache(params.userId, params.workspaceId, connection._id, listed.items);
        for (const item of listed.items) {
          seenFileIds.add(item.providerFileId);
        }
        filesProcessed += listed.items.length;
        pageToken = listed.nextPageToken;
        pages += 1;
      } while (pageToken && pages < MAX_INDEX_PAGES);

      if (!pageToken) {
        await FileCacheModel.deleteMany({
          workspaceId: params.workspaceId,
          connectionId: connection._id,
          providerFileId: { $nin: Array.from(seenFileIds) },
        });
      }
    }

    const completedAt = new Date();
    job.status = "completed";
    job.filesProcessed = filesProcessed;
    job.cursor = finalCursor;
    job.completedAt = completedAt;
    await job.save();

    await StorageConnectionModel.updateOne(
      { _id: connection._id, workspaceId: params.workspaceId },
      { $set: { lastSyncedAt: completedAt, status: "active", lastError: undefined } },
    );

    const jobIdStr = job._id.toString();
    await Promise.all([
      recordUsage({
        ownerId: params.userId,
        workspaceId: params.workspaceId,
        metric: "sync_executions",
        amount: 1,
        source: `sync.${job.mode}`,
        referenceId: `sync:${jobIdStr}`,
      }),
      ...(filesProcessed > 0
        ? [
            recordUsage({
              ownerId: params.userId,
              workspaceId: params.workspaceId,
              metric: "indexing_operations",
              amount: filesProcessed,
              source: `index.${job.mode}`,
              referenceId: `index:${jobIdStr}`,
            }),
          ]
        : []),
      recordActivity({
        userId: params.userId,
        workspaceId: params.workspaceId,
        connectionId: connection._id,
        action: "sync.completed",
        resourceType: "sync",
        resourceId: jobIdStr,
        resourceName: connection.name,
        status: "success",
        details: { filesProcessed, mode: job.mode },
      }),
    ]);

    return {
      syncJobId: jobIdStr,
      status: "completed" as const,
      filesProcessed,
      completedAt: completedAt.toISOString(),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Metadata sync failed";
    job.status = "failed";
    job.error = message;
    job.completedAt = new Date();
    await job.save();

    logger.error("Metadata sync failed", {
      connectionId: connection._id.toString(),
      error,
    });

    await recordActivity({
      userId: params.userId,
      workspaceId: params.workspaceId,
      connectionId: connection._id,
      action: "sync.failed",
      resourceType: "sync",
      resourceId: job._id.toString(),
      resourceName: connection.name,
      status: "failure",
      details: { message },
    });

    throw error;
  }
}

export async function getConnectionSyncStatus(
  workspaceId: mongoose.Types.ObjectId,
  connectionId: string,
) {
  await connectDB();
  if (!mongoose.isValidObjectId(connectionId)) {
    throw new ValidationError("Invalid connection ID");
  }
  const objId = new mongoose.Types.ObjectId(connectionId);

  const [latestJobs, indexedCount] = await Promise.all([
    SyncJobModel.find({ workspaceId, connectionId: objId }).sort({ createdAt: -1 }).limit(5).lean(),
    FileCacheModel.countDocuments({ workspaceId, connectionId: objId, trashed: false }),
  ]);

  return {
    indexedCount,
    latestJob: latestJobs[0]
      ? {
          id: latestJobs[0]._id.toString(),
          mode: latestJobs[0].mode,
          status: latestJobs[0].status,
          filesProcessed: latestJobs[0].filesProcessed,
          error: latestJobs[0].error,
          startedAt: latestJobs[0].startedAt?.toISOString(),
          completedAt: latestJobs[0].completedAt?.toISOString(),
        }
      : null,
    history: latestJobs.map((j) => ({
      id: j._id.toString(),
      mode: j.mode,
      status: j.status,
      filesProcessed: j.filesProcessed,
      error: j.error,
      startedAt: j.startedAt?.toISOString(),
      completedAt: j.completedAt?.toISOString(),
    })),
  };
}

export async function getWorkspaceSyncOverview(workspaceId: mongoose.Types.ObjectId) {
  await connectDB();
  const [recentJobs, totalIndexed] = await Promise.all([
    SyncJobModel.find({ workspaceId }).sort({ createdAt: -1 }).limit(20).lean(),
    FileCacheModel.countDocuments({ workspaceId, trashed: false }),
  ]);

  return {
    totalIndexed,
    recentJobs: recentJobs.map((j) => ({
      id: j._id.toString(),
      connectionId: j.connectionId.toString(),
      mode: j.mode,
      status: j.status,
      filesProcessed: j.filesProcessed,
      error: j.error,
      startedAt: j.startedAt?.toISOString(),
      completedAt: j.completedAt?.toISOString(),
    })),
  };
}

export async function cancelConnectionSync(
  workspaceId: mongoose.Types.ObjectId,
  connectionId: string,
) {
  await connectDB();
  if (!mongoose.isValidObjectId(connectionId)) {
    throw new ValidationError("Invalid connection ID");
  }
  const objId = new mongoose.Types.ObjectId(connectionId);

  const updated = await SyncJobModel.updateMany(
    { workspaceId, connectionId: objId, status: { $in: ["queued", "running"] } },
    { $set: { status: "cancelled", completedAt: new Date() } },
  );

  return { cancelledCount: updated.modifiedCount };
}
