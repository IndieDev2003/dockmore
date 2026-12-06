import type mongoose from "mongoose";
import { connectDB } from "@/lib/db/mongoose";
import { FileCacheModel } from "@/models/file-cache.model";
import { NotificationModel } from "@/models/notification.model";
import { StorageConnectionModel } from "@/models/storage-connection.model";
import { TransferJobModel } from "@/models/transfer-job.model";
import { UserProfileModel } from "@/models/user-profile.model";
import { listRecentActivity } from "@/modules/activity/activity.service";
import {
  resolveOwnedConnectionAdapter,
  serializeConnection,
} from "@/modules/connections/connection.service";
import { listRecentFiles } from "@/modules/recent/recent.service";
import { getWorkspaceUsageSummary } from "@/modules/usage/usage.service";
import type { QuotaInfo } from "@/providers/contracts/storage-provider";

export async function getDashboardSummary(
  userId: string,
  workspaceId: mongoose.Types.ObjectId,
) {
  await connectDB();

  const [
    connections,
    indexedFileCount,
    indexedBytesAgg,
    transferStatsAgg,
    recentActivity,
    recentFiles,
    usageSummary,
    profile,
    unreadNotifications,
  ] = await Promise.all([
    StorageConnectionModel.find({ workspaceId, status: { $ne: "disconnected" } })
      .sort({ createdAt: -1 })
      .lean(),
    FileCacheModel.countDocuments({ workspaceId, trashed: false, isFolder: false }),
    FileCacheModel.aggregate<{
      _id: string;
      indexedBytes: number;
      fileCount: number;
    }>([
      { $match: { workspaceId, trashed: false, isFolder: false } },
      {
        $group: {
          _id: { $toString: "$connectionId" },
          indexedBytes: { $sum: { $ifNull: ["$size", 0] } },
          fileCount: { $sum: 1 },
        },
      },
    ]),
    TransferJobModel.aggregate<{ _id: string; count: number }>([
      { $match: { workspaceId } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    listRecentActivity(workspaceId, 12),
    listRecentFiles(workspaceId, 8).catch(() => []),
    getWorkspaceUsageSummary(workspaceId),
    UserProfileModel.findOne({ userId }).select("onboardingCompleted").lean(),
    NotificationModel.countDocuments({ workspaceId, read: false }),
  ]);

  const indexedByConn = new Map(indexedBytesAgg.map((entry) => [entry._id, entry]));

  const transferCounts = new Map(transferStatsAgg.map((entry) => [entry._id, entry.count]));
  const activeTransfers =
    (transferCounts.get("queued") ?? 0) +
    (transferCounts.get("preparing") ?? 0) +
    (transferCounts.get("transferring") ?? 0) +
    (transferCounts.get("verifying") ?? 0);
  const completedTransfers = transferCounts.get("completed") ?? 0;
  const failedTransfers = transferCounts.get("failed") ?? 0;

  const providerBreakdown = await Promise.all(
    connections.map(async (conn) => {
      const id = conn._id.toString();
      const serialized = serializeConnection(conn);
      const indexed = indexedByConn.get(id);

      let quota: QuotaInfo = { available: false };
      if (conn.capabilities?.supportsQuota && conn.status === "active") {
        try {
          const { adapter } = await resolveOwnedConnectionAdapter(workspaceId, id);
          quota = await adapter.getQuota();
        } catch {
          quota = { available: false };
        }
      }

      return {
        connection: serialized,
        indexedFileCount: indexed?.fileCount ?? 0,
        indexedBytes: indexed?.indexedBytes ?? 0,
        quota,
      };
    }),
  );

  const syncDates = connections
    .map((c) => c.lastSyncedAt)
    .filter((d): d is Date => d instanceof Date)
    .sort((a, b) => b.getTime() - a.getTime());

  const totalIndexedBytes = indexedBytesAgg.reduce((acc, item) => acc + item.indexedBytes, 0);

  return {
    stats: {
      totalConnections: connections.length,
      activeConnections: connections.filter((c) => c.status === "active").length,
      unhealthyConnections: connections.filter(
        (c) =>
          c.status === "error" ||
          c.status === "expired" ||
          c.status === "reauthorization_required",
      ).length,
      totalIndexedFiles: indexedFileCount,
      totalIndexedBytes,
      activeTransfers,
      completedTransfers,
      failedTransfers,
      lastSyncedAt: syncDates[0]?.toISOString() ?? null,
    },
    onboardingCompleted: Boolean(profile?.onboardingCompleted),
    unreadNotifications,
    usageSummary,
    providerBreakdown,
    recentFiles,
    recentActivity,
  };
}
