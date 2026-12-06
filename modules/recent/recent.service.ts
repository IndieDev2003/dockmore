import type mongoose from "mongoose";
import { connectDB } from "@/lib/db/mongoose";
import { FavoriteModel } from "@/models/favorite.model";
import { RecentFileModel } from "@/models/recent-file.model";
import { StorageConnectionModel } from "@/models/storage-connection.model";
import { checkEntitlement } from "@/modules/entitlements/entitlement.service";

export async function listRecentFiles(workspaceId: mongoose.Types.ObjectId, limit = 50) {
  await connectDB();
  await checkEntitlement(workspaceId, "recentFiles", "Recent Files");

  const [recentDocs, connections, favorites] = await Promise.all([
    RecentFileModel.find({ workspaceId })
      .sort({ accessedAt: -1 })
      .limit(Math.min(Math.max(limit, 1), 100))
      .lean(),
    StorageConnectionModel.find({ workspaceId, status: { $ne: "disconnected" } }).lean(),
    FavoriteModel.find({ workspaceId }).select("connectionId providerFileId").lean(),
  ]);

  const connMap = new Map(connections.map((c) => [c._id.toString(), c]));
  const favSet = new Set(favorites.map((f) => `${f.connectionId.toString()}::${f.providerFileId}`));

  return recentDocs
    .filter((doc) => connMap.has(doc.connectionId.toString()))
    .map((doc) => {
      const connIdStr = doc.connectionId.toString();
      const conn = connMap.get(connIdStr);
      const compositeId = `${connIdStr}::${doc.providerFileId}`;
      return {
        id: compositeId,
        connectionId: connIdStr,
        connectionName: conn?.name ?? "Unknown Storage",
        provider: conn?.provider ?? "s3",
        providerPreset:
          typeof conn?.providerConfig?.preset === "string"
            ? conn.providerConfig.preset
            : undefined,
        providerFileId: doc.providerFileId,
        name: doc.name,
        isFolder: doc.isFolder,
        mimeType: doc.mimeType,
        size: doc.size,
        parentId: doc.parentId,
        action: doc.action,
        accessedAt: doc.accessedAt.toISOString(),
        isFavorite: favSet.has(compositeId),
      };
    });
}
