import { connectDB } from "@/lib/db/mongoose";
import { FileCacheModel } from "@/models/file-cache.model";
import { StorageConnectionModel } from "@/models/storage-connection.model";
import { TransferJobModel } from "@/models/transfer-job.model";
import { listRecentActivity } from "@/modules/activity/activity.service";
import {
  resolveOwnedConnectionAdapter,
  serializeConnection,
} from "@/modules/connections/connection.service";
import { listRecentFiles } from "@/modules/recent/recent.service";
import type { QuotaInfo } from "@/providers/contracts/storage-provider";

export async function getDashboardSummary(userId: string) {
  await connectDB();

  const [
    connections,
    indexedFileCount,
    indexedBytesAgg,
    transferStatsAgg,
    recentActivity,
    recentFiles,
  ] = await Promise.all([
    StorageConnectionModel.find({ userId, status: { $ne: "disconnected" } })
      .sort({ createdAt: -1 })
      .lean(),
    FileCacheModel.countDocuments({ userId, trashed: false, isFolder: false }),
    FileCacheModel.aggregate<{
      _id: string;
      indexedBytes: number;
      fileCount: number;
    }>([
      { $match: { userId, trashed: false, isFolder: false } },
      {
        $group: {
          _id: { $toString: "$connectionId" },
          indexedBytes: { $sum: { $ifNull: ["$size", 0] } },
          fileCount: { $sum: 1 },
        },
      },
    ]),
    TransferJobModel.aggregate<{ _id: string; count: number }>([
      { $match: { userId } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    listRecentActivity(userId, 12),
    listRecentFiles(userId, 8),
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

  // Query real provider quotas only for providers that declare supportsQuota=true; never invent values.
  const providerBreakdown = await Promise.all(
    connections.map(async (conn) => {
      const id = conn._id.toString();
      const serialized = serializeConnection(conn);
      const indexed = indexedByConn.get(id);

      let quota: QuotaInfo = { available: false };
      if (conn.capabilities?.supportsQuota && conn.status === "active") {
        try {
          const { adapter } = await resolveOwnedConnectionAdapter(userId, id);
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
        (c) => c.status === "error" || c.status === "expired",
      ).length,
      totalIndexedFiles: indexedFileCount,
      totalIndexedBytes,
      activeTransfers,
      completedTransfers,
      failedTransfers,
      lastSyncedAt: syncDates[0]?.toISOString() ?? null,
    },
    providerBreakdown,
    recentFiles,
    recentActivity,
  };
}
